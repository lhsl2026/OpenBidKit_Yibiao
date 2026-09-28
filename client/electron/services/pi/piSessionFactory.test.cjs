const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createPiSession } = require('./piSessionFactory.cjs');

test('upgraded Pi SDK creates the isolated local session and custom tools', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yibiao-pi-'));
  const workspaceDir = path.join(root, 'workspace');
  const agentDir = path.join(root, 'agent');
  const sessionsDir = path.join(root, 'sessions');
  await Promise.all([workspaceDir, agentDir, sessionsDir].map(dir => fs.mkdir(dir)));
  let session;
  try {
    const result = await createPiSession({
      workspaceDir,
      sessionsDir,
      environment: {
        shellPath: process.platform === 'win32' ? 'powershell.exe' : '/bin/sh',
        shellCommandPrefix: '',
        env: {},
        layout: { agentDir },
        instructions: 'Use the local workspace only.',
      },
      proxyInfo: { baseUrl: 'http://127.0.0.1:1', token: 'test-token', port: 1 },
      config: { context_length_limit: 4096 },
      timeoutMs: 1000,
    });
    session = result.session;
    assert.equal(result.snapshot.model.provider, 'yibiao');
    assert.ok(result.snapshot.active_tools.includes('json-validation'));
    assert.ok(result.snapshot.active_tools.includes('ask-user'));
  } finally {
    await session?.dispose?.();
    await fs.rm(root, { recursive: true, force: true });
  }
});
