'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');

function loadEngine() {
  const context = vm.createContext({
    window: {
      crypto: webcrypto,
      isSecureContext: true,
      btoa: function (value) { return Buffer.from(value, 'binary').toString('base64'); },
      atob: function (value) { return Buffer.from(value, 'base64').toString('binary'); }
    },
    TextEncoder: TextEncoder,
    TextDecoder: TextDecoder,
    Uint8Array: Uint8Array,
    DataView: DataView,
    BigInt: BigInt,
    JSON: JSON,
    String: String,
    Number: Number,
    Error: Error,
    Promise: Promise
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'e2ee.js'), 'utf8');
  vm.runInContext(source, context, { filename: 'e2ee.js' });
  return context.window.ChessE2EE;
}

async function expectReject(promise, message) {
  let rejected = false;
  try { await promise; } catch (error) { rejected = true; }
  assert.equal(rejected, true, message);
}

async function main() {
  const engine = loadEngine();
  const phrase = 'correct horse battery staple - private chess';
  const alice = await engine.createSession(phrase);
  const bob = await engine.createSession(phrase);

  const alicePublic = alice.getPublicKeyBase64();
  const bobPublic = bob.getPublicKeyBase64();
  const codes = await Promise.all([
    alice.establish(bobPublic),
    bob.establish(alicePublic)
  ]);
  assert.equal(codes[0], codes[1], 'both peers must calculate the same safety code');

  const first = await alice.encryptPacket({ type: 'test', move: 'e4', counter: 1 });
  assert.equal(first.type, 'e2ee-msg');
  assert.equal(
    JSON.stringify(await bob.decryptPacket(first)),
    JSON.stringify({ type: 'test', move: 'e4', counter: 1 }),
    'peer must decrypt an authenticated application packet'
  );
  await expectReject(bob.decryptPacket(first), 'replayed packets must be rejected');

  const second = await alice.encryptPacket({ type: 'test', move: 'e5', counter: 2 });
  const tampered = {
    type: second.type,
    seq: second.seq,
    ct: (second.ct[0] === 'A' ? 'B' : 'A') + second.ct.slice(1)
  };
  await expectReject(
    bob.decryptPacket(tampered),
    'modified ciphertext must fail AES-GCM authentication'
  );
  assert.equal(
    JSON.stringify(await bob.decryptPacket(second)),
    JSON.stringify({ type: 'test', move: 'e5', counter: 2 }),
    'failed authentication must not advance the receive sequence'
  );

  const reply = await bob.encryptPacket({ type: 'test-reply', ok: true });
  assert.equal(
    JSON.stringify(await alice.decryptPacket(reply)),
    JSON.stringify({ type: 'test-reply', ok: true }),
    'directional keys must work in both directions'
  );

  const wrongAlice = await engine.createSession(phrase);
  const wrongBob = await engine.createSession('a completely different phrase');
  await Promise.all([
    wrongAlice.establish(wrongBob.getPublicKeyBase64()),
    wrongBob.establish(wrongAlice.getPublicKeyBase64())
  ]);
  const wrongPassphraseEnvelope = await wrongAlice.encryptPacket({ type: 'e2ee-ready' });
  await expectReject(
    wrongBob.decryptPacket(wrongPassphraseEnvelope),
    'mismatched passphrases must not decrypt the key-confirmation packet'
  );

  [alice, bob, wrongAlice, wrongBob].forEach(function (session) { session.destroy(); });
  console.log('E2EE smoke tests passed: ECDH/SAS, bidirectional AES-GCM, tamper, replay, and wrong passphrase.');
}

main().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
