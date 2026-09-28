import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeAgentError } from '../src/services/agentErrorStore.js';

test('concurrent copies of one report leave the winning diagnostic object readable', async () => {
  const objects = new Map();
  const rows = new Map();
  let waiting = 0;
  let releaseWrites;
  const writesReady = new Promise(resolve => { releaseWrites = resolve; });
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('FROM agent_error_logs')) {
                const row = rows.get(args[0]);
                return row ? { id: row.id, object_key: row.objectKey } : null;
              }
              throw new Error(`unexpected first: ${sql}`);
            },
            async run() {
              if (sql.includes('UPDATE agent_error_settings')) return { meta: { changes: 1 } };
              if (sql.includes('INSERT INTO agent_error_logs')) {
                if (rows.has(args[0])) throw new Error('UNIQUE constraint failed: agent_error_logs.id');
                rows.set(args[0], { id: args[0], objectKey: args[17] });
                return { meta: { changes: 1 } };
              }
              throw new Error(`unexpected run: ${sql}`);
            },
          };
        },
      };
    },
  };
  const bucket = {
    async put(key, body) {
      objects.set(key, body);
      waiting += 1;
      if (waiting === 2) releaseWrites();
      await writesReady;
    },
    async delete(key) { objects.delete(key); },
  };
  const meta = {
    reportId: '11111111-1111-4111-8111-111111111111', projectName: 'yibiao-client',
    version: '0.1.0', clientId: 'client', clientCreatedAt: '2026-09-28', runtime: 'pi',
    model: '', platform: 'win32', arch: 'x64', occurredAt: '2026-09-28T00:00:00Z',
    errorName: 'Error', errorCode: 'test', errorSummary: 'synthetic',
    originalBytes: 3, compressedBytes: 3,
  };
  const results = await Promise.all([
    storeAgentError({ ANALYTICS_DB: db, AGENT_ERROR_BUCKET: bucket }, meta, new Uint8Array([1, 2, 3])),
    storeAgentError({ ANALYTICS_DB: db, AGENT_ERROR_BUCKET: bucket }, meta, new Uint8Array([1, 2, 3])),
  ]);
  assert.equal(results.filter(result => result.accepted && !result.duplicate).length, 1);
  assert.equal(results.filter(result => result.duplicate).length, 1);
  assert.equal(objects.size, 1);
  assert.ok(objects.has(rows.get(meta.reportId).objectKey));
});

test('uncertain insert response preserves the object referenced by the committed row', async () => {
  const objects = new Map();
  let usedBytes = 0;
  let committed;
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('FROM agent_error_logs')) return committed;
              throw new Error(`unexpected first: ${sql}`);
            },
            async run() {
              if (sql.includes('UPDATE agent_error_settings') && sql.includes('used_bytes +')) {
                usedBytes += args[0]; return { meta: { changes: 1 } };
              }
              if (sql.includes('UPDATE agent_error_settings') && sql.includes('used_bytes -')) {
                usedBytes -= args[0]; return { meta: { changes: 1 } };
              }
              if (sql.includes('INSERT INTO agent_error_logs')) {
                committed = { id: args[0], object_key: args[17] };
                throw new Error('response lost after commit');
              }
              throw new Error(`unexpected run: ${sql}`);
            },
          };
        },
      };
    },
  };
  const bucket = {
    async put(key, body) { objects.set(key, body); },
    async delete(key) { objects.delete(key); },
  };
  const meta = {
    reportId: '22222222-2222-4222-8222-222222222222', projectName: 'yibiao-client',
    version: '0.1.0', clientId: 'client', clientCreatedAt: '2026-09-28', runtime: 'pi',
    model: '', platform: 'win32', arch: 'x64', occurredAt: '2026-09-28T00:00:00Z',
    errorName: 'Error', errorCode: 'test', errorSummary: 'synthetic',
    originalBytes: 3, compressedBytes: 3,
  };
  const result = await storeAgentError({ ANALYTICS_DB: db, AGENT_ERROR_BUCKET: bucket }, meta, new Uint8Array([1, 2, 3]));
  assert.deepEqual(result, { accepted: true, reportId: meta.reportId });
  assert.ok(objects.has(committed.object_key));
  assert.equal(usedBytes, 3);
});
