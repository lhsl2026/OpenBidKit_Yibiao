const fs = require('node:fs');
const path = require('node:path');
const { createPrivateKey, createPublicKey, sign, verify } = require('node:crypto');

async function main() {
  const raw = process.env.YIBIAO_LICENSE_PRIVATE_KEY_JWK;
  if (!raw) throw new Error('Release signing key is missing.');
  const privateJwk = JSON.parse(raw);
  const publicPath = process.argv[2] || path.resolve(__dirname, '../electron/resources/license-public-key.json');
  const publicJwk = JSON.parse(fs.readFileSync(publicPath, 'utf8'));

  for (const field of ['kty', 'crv', 'x', 'y']) {
    if (privateJwk[field] !== publicJwk[field]) {
      throw new Error('Release signing key does not match the committed license public key.');
    }
  }
  if (privateJwk.kty !== 'EC' || privateJwk.crv !== 'P-256' || !privateJwk.d) {
    throw new Error('Release signing key must be a P-256 private JWK.');
  }

  const privateKey = createPrivateKey({ key: privateJwk, format: 'jwk' });
  const publicKey = createPublicKey({ key: publicJwk, format: 'jwk' });
  const challenge = Buffer.from('OpenBidKit release signing key preflight');
  const signature = sign('sha256', challenge, privateKey);
  if (!verify('sha256', challenge, publicKey, signature)) {
    throw new Error('Release signing key cannot verify against the committed license public key.');
  }
  console.log('Release signing key matches the committed license public key.');
}

main().catch((error) => {
  const safeMessages = new Set([
    'Release signing key is missing.',
    'Release signing key does not match the committed license public key.',
    'Release signing key must be a P-256 private JWK.',
    'Release signing key cannot verify against the committed license public key.',
  ]);
  console.error(safeMessages.has(error.message) ? error.message : 'Invalid release signing key JSON or key data.');
  process.exitCode = 1;
});
