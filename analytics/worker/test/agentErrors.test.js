import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAgentErrorIngest, readBoundedBody } from '../src/routes/agentErrors.js';
import { signPayload } from '../src/services/licenseCrypto.js';

test('diagnostic upload stops reading when the body exceeds its declared size', async () => {
  let reads = 0;
  const stream = new ReadableStream({
    pull(controller) {
      reads += 1;
      controller.enqueue(new Uint8Array(reads === 1 ? 3 : 100));
      if (reads === 2) controller.close();
    },
  });
  const request = new Request('https://example.invalid/agent-errors', { method: 'POST', body: stream, duplex: 'half' });
  await assert.rejects(readBoundedBody(request, 3), error => error.code === 'body_too_large');
  assert.equal(reads, 2);
});

test('diagnostic upload accepts only the exact declared body length', async () => {
  const request = new Request('https://example.invalid/agent-errors', { method: 'POST', body: new Uint8Array([1, 2, 3]), duplex: 'half' });
  assert.deepEqual([...await readBoundedBody(request, 3)], [1, 2, 3]);
});

test('authenticated oversized diagnostic upload returns 413 before storage', async () => {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const payload = { status: 'active', sourceTrusted: true, projectName: 'test', clientId: 'client', expiresAt: '2099-01-01T00:00:00.000Z' };
  const license = { payload, signature: await signPayload({ LICENSE_PRIVATE_KEY_JWK: JSON.stringify(privateJwk) }, payload) };
  const meta = { schemaVersion: 1, reportId: '11111111-1111-4111-8111-111111111111', projectName: 'test', occurredAt: '2026-09-28T00:00:00.000Z', version: '1.0.0', clientId: 'client', runtime: 'electron', originalBytes: 4, compressedBytes: 3 };
  let stored = false;
  const env = {
    LICENSE_PUBLIC_KEY_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', keyPair.publicKey)),
    ANALYTICS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ retentionDays: 7, maxStorageBytes: 100, usedBytes: 0 }) }) }) },
    AGENT_ERROR_BUCKET: { put: async () => { stored = true; } },
  };
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2, 3, 4])); controller.close(); } });
  const request = new Request('https://example.invalid/agent-errors', {
    method: 'POST', duplex: 'half', body,
    headers: { 'Content-Type': 'application/gzip', 'X-Yibiao-Report-Meta': Buffer.from(JSON.stringify(meta)).toString('base64url'), 'X-Yibiao-License': Buffer.from(JSON.stringify(license)).toString('base64url') },
  });
  const response = await handleAgentErrorIngest(request, env, new URL(request.url));
  assert.equal(response.status, 413);
  assert.equal(stored, false);
});
