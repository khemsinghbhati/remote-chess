# Security branch: testing and deployment

This branch is isolated from `main`. Changes made here do not replace the existing GitHub Pages deployment.

## What is included

- Light/dark theme toggle on the landing, room, and help pages. The initial theme follows the operating-system preference; the toggle is currently session-only.
- Local copies of jQuery 3.5.1, chess.js 0.10.2, Chessboard.js 1.0.0, and PeerJS 1.5.5 under `vendor/`.
- Local chess piece images from `img/chesspieces/wikipedia/`.
- Local Web Audio sound synthesis instead of remote chess.com audio files.
- A page Content Security Policy. The room page currently permits the public PeerJS signaling endpoint because that is still the configured default.
- ECDH P-256 + PBKDF2-HMAC-SHA256 (600,000 iterations) + HKDF-SHA256 + directional AES-256-GCM packet encryption.
- An encrypted key-confirmation step and a safety code that both players must compare out-of-band and confirm before game packets are released.
- Strict monotonically increasing packet sequence numbers, authenticated additional data, ordered data-channel delivery, and rejection of replay/out-of-order packets.
- Zero-Trace Mode (checked by default) to keep the player ID and saved game snapshots out of localStorage.

## How to establish an encrypted match

1. Open the Security preview over HTTPS. Web Crypto requires a secure context; `http://localhost` is also supported, but plain LAN HTTP is not.
2. Both players agree on a unique, strong passphrase using a separate trusted channel. The current UI requires at least 12 characters; use a longer random phrase rather than a memorable or reused password.
3. Both players enter the exact same phrase before connecting. The phrase is never sent as a packet.
4. Wait for the safety code to appear on both screens. Compare all eight digits using a separate trusted channel (for example, a voice call). Do not confirm if the codes differ.
5. Each player presses **The codes match — verify peer** only after comparing the code. The app unlocks game messages only after both peers have confirmed.

The ECDH hello packet exposes ephemeral public keys to the signaling/data transport, but chess moves, chat, clocks, and other application packets are sent as AES-GCM ciphertext after the safety-code confirmation. A wrong passphrase or tampered encrypted packet fails authentication and closes the connection.

## Zero-Trace Mode scope

When enabled, the app removes existing `myID`, `remoteChessFreshRoomCode`, and `remoteChessGame:*` localStorage entries, does not read or write those keys, and does not restore or save game snapshots. This also means a refresh or closed tab cannot restore an unfinished game. The separate sound preference key `remoteChessMuted` is still stored.

This is not a general browser-forensics eraser: it does not clear browser history, caches, operating-system logs, network logs, signaling/TURN metadata, or data already retained by the other browser. It is a limited local-storage mode for player IDs and game snapshots.

## Security preview on Cloudflare Pages

The workflow is `.github/workflows/security-preview.yml`. Each push to `Security` runs JavaScript syntax checks and the E2EE crypto smoke tests, then creates a static preview artifact. When the Cloudflare credentials are available, it also creates (if needed) a separate Pages project named `remote-chess-security` and deploys branch alias `security`.

Add these two repository Actions secrets in GitHub:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with Account-level Cloudflare Pages Edit permission.
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID.

No secrets are stored in this repository. After both secrets are added, the next push to this branch triggers the deployment. The expected preview alias is:

`https://security.remote-chess-security.pages.dev`

If the secrets are absent, the workflow still validates the code and uploads a seven-day downloadable preview artifact, but it deliberately skips the hosted deployment.

The Cloudflare project is separate from the repository's existing GitHub Pages site. Its production branch is set to `main`; the workflow explicitly deploys the `security` preview branch.

## Private signaling and TURN

The static-site deployment is separate from signaling and TURN. The current default still uses the public PeerJS service at `0.peerjs.com` plus the public STUN/TURN list in `connecter.js`. This means connection metadata (including IP/connection timing information) is still visible to those infrastructure providers. E2EE protects game payloads; it does not conceal IP addresses, who is connecting, or connection timing.

The code supports a private PeerServer and custom ICE configuration through `remote-chess-config.js`. For example, after you have a TLS-protected server and a TURN deployment, set:

```js
window.REMOTE_CHESS_CONFIG = {
  peerServer: {
    host: 'signal.example.com',
    port: 443,
    path: '/signal',
    key: 'peerjs'
  },
  iceServers: [
    { urls: 'stun:turn.example.com:3478' },
    {
      urls: 'turns:turn.example.com:5349',
      username: 'SHORT_LIVED_USERNAME',
      credential: 'SHORT_LIVED_CREDENTIAL'
    }
  ],
  iceTransportPolicy: 'relay'
};
```

Replace the example values with your own infrastructure. The `relay` policy forces media/data-channel traffic through TURN rather than direct host candidates, which reduces direct peer IP exposure but makes the match dependent on TURN availability and performance. Use short-lived TURN credentials issued by a backend; never commit long-lived TURN passwords to this public repository.

The room page's CSP must also explicitly allow your PeerServer's `https://` and `wss://` origins in `connect-src`. Do not broadly allow all external origins.

The PeerServer container command from the implementation guide can be used behind a TLS-terminating reverse proxy:

```bash
docker run -d --name chess-signal \
  --restart unless-stopped \
  -p 127.0.0.1:9000:9000 \
  peerjs/peerjs-server \
  --port 9000 \
  --path /signal \
  --proxied true
```

This repository does not provision a VPS, domain, TLS certificate, reverse proxy, or TURN service. Those are infrastructure-specific and remain to be configured before the app can stop using the public PeerJS/STUN/TURN services.

## Automated crypto checks

`node tests/e2ee-smoke-test.cjs` verifies matching ECDH safety codes, bidirectional AES-GCM encryption/decryption, tamper rejection, replay rejection, and rejection of a mismatched passphrase. The GitHub Action runs this test on every push to `Security`.

Browser-level and two-device end-to-end testing is still required before treating this branch as production-ready.
