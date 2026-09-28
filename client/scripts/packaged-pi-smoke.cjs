const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function main() {
  const asarPath = path.resolve(process.argv[2] || path.join(__dirname, '..', 'release', 'win-unpacked', 'resources', 'app.asar'));
  const { createPiSession } = require(path.join(asarPath, 'electron', 'services', 'pi', 'piSessionFactory.cjs'));
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yibiao-packaged-pi-'));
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
    console.log('[packaged-pi-smoke] packaged Pi SDK created a local session');
  } finally {
    await session?.dispose?.();
    await fs.rm(root, { recursive: true, force: true });
  }
}

const timeout = setTimeout(() => {
  console.error('[packaged-pi-smoke] timed out');
  process.exit(1);
}, 60000);
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => clearTimeout(timeout));
