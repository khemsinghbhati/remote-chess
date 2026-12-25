/* Remote Chess E2EE transport: ephemeral P-256 ECDH + PBKDF2 + HKDF + AES-256-GCM. */
(function () {
  'use strict';

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const VERSION = 'remote-chess-e2ee-v1';
  const PBKDF2_ITERATIONS = 600000;
  const MAX_SEQUENCE = Number.MAX_SAFE_INTEGER;

  function concatBytes() {
    const arrays = Array.prototype.slice.call(arguments);
    const output = new Uint8Array(arrays.reduce(function (total, part) {
      return total + part.length;
    }, 0));
    let offset = 0;
    arrays.forEach(function (part) {
      output.set(part, offset);
      offset += part.length;
    });
    return output;
  }

  function compareBytes(left, right) {
    const length = Math.min(left.length, right.length);
    for (let index = 0; index < length; index += 1) {
      if (left[index] !== right[index]) return left[index] - right[index];
    }
    return left.length - right.length;
  }

  function toBase64(bytes) {
    let binary = '';
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return window.btoa(binary);
  }

  function fromBase64(value, maxLength) {
    const limit = typeof maxLength === 'number' ? maxLength : 200000;
    if (typeof value !== 'string' || value.length === 0 || value.length > limit) {
      throw new Error('Invalid or oversized Base64 value');
    }
    const binary = window.atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  function fromPublicKeyBase64(value) {
    const bytes = fromBase64(value, 256);
    if (bytes.length !== 65 || bytes[0] !== 4) {
      throw new Error('Invalid P-256 public key');
    }
    return bytes;
  }

  function makeIv(direction, sequence) {
    const iv = new Uint8Array(12);
    const view = new DataView(iv.buffer);
    view.setUint32(0, direction, false);
    view.setBigUint64(4, BigInt(sequence), false);
    return iv;
  }

  async function digest(bytes) {
    return new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes));
  }

  async function createSession(passphrase) {
    if (!window.isSecureContext || !window.crypto || !window.crypto.subtle) {
      throw new Error('Web Crypto requires HTTPS or localhost. Plain LAN HTTP is not supported.');
    }
    let secret = String(passphrase || '').trim();
    if (secret.length < 12) {
      throw new Error('Use a shared passphrase with at least 12 characters.');
    }

    let keyPair = await window.crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    const publicKeyBytes = new Uint8Array(
      await window.crypto.subtle.exportKey('raw', keyPair.publicKey)
    );
    let sendKey = null;
    let receiveKey = null;
    let sendDirection = 0;
    let receiveDirection = 0;
    let sendSequence = 0;
    let lastReceiveSequence = 0;
    let safetyCode = null;
    let destroyed = false;

    async function deriveDirectionalKey(hkdfKey, salt, label, usage) {
      return window.crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: salt, info: encoder.encode(label) },
        hkdfKey,
        { name: 'AES-GCM', length: 256 },
        false,
        [usage]
      );
    }

    return {
      getPublicKeyBase64: function () {
        if (destroyed) throw new Error('E2EE session destroyed');
        return toBase64(publicKeyBytes);
      },

      isReady: function () {
        return !destroyed && Boolean(sendKey && receiveKey);
      },

      getSafetyCode: function () {
        return safetyCode;
      },

      establish: async function (peerPublicKeyBase64) {
        if (destroyed) throw new Error('E2EE session destroyed');
        if (sendKey || receiveKey) throw new Error('Duplicate ECDH handshake rejected');

        const peerPublicBytes = fromPublicKeyBase64(peerPublicKeyBase64);
        const order = compareBytes(publicKeyBytes, peerPublicBytes);
        if (order === 0) throw new Error('Peer public key matches this browser');
        const peerPublicKey = await window.crypto.subtle.importKey(
          'raw',
          peerPublicBytes,
          { name: 'ECDH', namedCurve: 'P-256' },
          false,
          []
        );
        const sharedSecret = new Uint8Array(await window.crypto.subtle.deriveBits(
          { name: 'ECDH', public: peerPublicKey },
          keyPair.privateKey,
          256
        ));

        const amLow = order < 0;
        const lowPublic = amLow ? publicKeyBytes : peerPublicBytes;
        const highPublic = amLow ? peerPublicBytes : publicKeyBytes;
        const transcript = concatBytes(encoder.encode(VERSION), lowPublic, highPublic);
        const pskSalt = await digest(concatBytes(encoder.encode(VERSION + ':psk:'), transcript));
        const passphraseBytes = encoder.encode(secret);
        const passphraseKey = await window.crypto.subtle.importKey(
          'raw',
          passphraseBytes,
          'PBKDF2',
          false,
          ['deriveBits']
        );
        const pskBits = new Uint8Array(await window.crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            hash: 'SHA-256',
            salt: pskSalt,
            iterations: PBKDF2_ITERATIONS
          },
          passphraseKey,
          256
        ));
        passphraseBytes.fill(0);
        secret = '';
        const inputKeyMaterial = concatBytes(sharedSecret, pskBits);
        const hkdfKey = await window.crypto.subtle.importKey(
          'raw',
          inputKeyMaterial,
          'HKDF',
          false,
          ['deriveKey']
        );
        const salt = await digest(concatBytes(encoder.encode(VERSION + ':salt:'), transcript));

        sendDirection = amLow ? 1 : 2;
        receiveDirection = amLow ? 2 : 1;
        sendKey = await deriveDirectionalKey(
          hkdfKey, salt, amLow ? 'low-to-high' : 'high-to-low', 'encrypt'
        );
        receiveKey = await deriveDirectionalKey(
          hkdfKey, salt, amLow ? 'high-to-low' : 'low-to-high', 'decrypt'
        );

        const sasDigest = await digest(concatBytes(encoder.encode(VERSION + ':safety-code:'), transcript));
        const numeric = new DataView(sasDigest.buffer, sasDigest.byteOffset, sasDigest.byteLength)
          .getUint32(0, false) % 100000000;
        const digits = String(numeric).padStart(8, '0');
        safetyCode = digits.slice(0, 4) + '-' + digits.slice(4);

        sharedSecret.fill(0);
        pskBits.fill(0);
        inputKeyMaterial.fill(0);
        return safetyCode;
      },

      encryptPacket: async function (packet) {
        if (!this.isReady()) throw new Error('E2EE session is not ready');
        if (sendSequence >= MAX_SEQUENCE) throw new Error('E2EE send sequence exhausted');
        sendSequence += 1;
        const iv = makeIv(sendDirection, sendSequence);
        const aad = encoder.encode(VERSION + '|dir:' + sendDirection + '|seq:' + sendSequence);
        const plaintext = encoder.encode(JSON.stringify(packet));
        const encrypted = new Uint8Array(await window.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv: iv, additionalData: aad, tagLength: 128 },
          sendKey,
          plaintext
        ));
        return { type: 'e2ee-msg', seq: sendSequence, ct: toBase64(encrypted) };
      },

      decryptPacket: async function (envelope) {
        if (!this.isReady()) throw new Error('E2EE session is not ready');
        if (!envelope || envelope.type !== 'e2ee-msg' ||
            !Number.isSafeInteger(envelope.seq) || envelope.seq < 1 ||
            typeof envelope.ct !== 'string' || envelope.ct.length > 200000) {
          throw new Error('Malformed encrypted envelope');
        }
        if (envelope.seq !== lastReceiveSequence + 1) {
          throw new Error('Replay, duplicate, or out-of-order packet detected');
        }
        const iv = makeIv(receiveDirection, envelope.seq);
        const aad = encoder.encode(VERSION + '|dir:' + receiveDirection + '|seq:' + envelope.seq);
        const plaintext = await window.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: iv, additionalData: aad, tagLength: 128 },
          receiveKey,
          fromBase64(envelope.ct)
        );
        lastReceiveSequence = envelope.seq;
        return JSON.parse(decoder.decode(plaintext));
      },

      destroy: function () {
        destroyed = true;
        secret = '';
        if (publicKeyBytes) publicKeyBytes.fill(0);
        keyPair = null;
        sendKey = null;
        receiveKey = null;
        safetyCode = null;
      }
    };
  }

  window.ChessE2EE = { createSession: createSession };
}());
