const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const script = path.join(__dirname, 'verify-release-signing-key.cjs');
function pair() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { privateJwk: privateKey.export({ format: 'jwk' }), publicJwk: publicKey.export({ format: 'jwk' }) };
}

function run(privateJwk, publicJwk) {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-key-test-'));
  try {
    const publicPath = path.join(dir, 'public.json');
    writeFileSync(publicPath, JSON.stringify(publicJwk));
    return spawnSync(process.execPath, [script, publicPath], {
      encoding: 'utf8',
      env: { ...process.env, YIBIAO_LICENSE_PRIVATE_KEY_JWK: privateJwk === null ? '' : JSON.stringify(privateJwk) },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('release signing key must correspond to committed public key', () => {
  const first = pair();
  const second = pair();
  assert.equal(run(first.privateJwk, first.publicJwk).status, 0);
  assert.notEqual(run(second.privateJwk, first.publicJwk).status, 0);
});

test('release preflight rejects absent, malformed, and inconsistent private key', () => {
  const first = pair();
  assert.notEqual(run(null, first.publicJwk).status, 0);
  assert.notEqual(run({ kty: 'EC' }, first.publicJwk).status, 0);
  assert.notEqual(run({ ...first.privateJwk, d: pair().privateJwk.d }, first.publicJwk).status, 0);
});

test('release preflight never prints malformed secret content', () => {
  const marker = 'TOP_SECRET_VALUE_MUST_NOT_APPEAR';
  const publicJwk = pair().publicJwk;
  const dir = mkdtempSync(path.join(tmpdir(), 'release-key-test-'));
  try {
    const publicPath = path.join(dir, 'public.json');
    writeFileSync(publicPath, JSON.stringify(publicJwk));
    const result = spawnSync(process.execPath, [script, publicPath], {
      encoding: 'utf8',
      env: { ...process.env, YIBIAO_LICENSE_PRIVATE_KEY_JWK: marker },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid release signing key JSON or key data\./);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(marker));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
