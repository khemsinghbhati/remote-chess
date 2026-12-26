# Development notes for the Security branch

This document is for contributors maintaining the Secure-mode implementation. It is separate from the player-facing guide in [README.md](README.md).

## Branch boundary

- Work on the case-sensitive branch named **Security**.
- Do not commit or merge these changes into **main** unless that is a separate, explicit decision.
- The existing main branch and its standard Casual experience remain independent.
- The Security preview is a static build. This workflow does not configure or deploy to Cloudflare.

## Project structure

| Path | Responsibility |
| --- | --- |
| README.md | Player-facing overview and mode comparison |
| index.html | Casual / Secure mode selector |
| connect.html | Secure-mode room and chess UI |
| connecter.js | Game rules integration, clocks, reliable packets, reconnects and UI state |
| e2ee.js | Secure-mode cryptographic session |
| theme.js, style.css | Theme preference and responsive styling |
| landing.js | Home-page mode routing and fresh room-code UI |
| help.html | Player guidance and troubleshooting |
| documentation.tex | LaTeX source for the project guide |
| documentation.pdf | Generated player and technical guide |
| tests/ | Crypto smoke tests and static regression guards |

Third-party browser libraries and chess-piece images are kept under vendor/ and img/ so the pages do not need remote script or stylesheet dependencies.

## Secure-mode protocol

Secure mode uses an application-level cryptographic layer over the WebRTC data channel:

1. Each browser creates an ephemeral P-256 ECDH key pair.
2. Both sides enter the same shared passphrase. PBKDF2-HMAC-SHA-256 (600,000 iterations) contributes to key derivation.
3. HKDF-SHA-256 derives separate directional AES-256-GCM keys.
4. The peers derive a safety code from the key-exchange transcript and compare it through a separate trusted channel.
5. Each peer must explicitly confirm the matching code before normal game packets are released.
6. Authenticated packet sequence numbers are checked to reject replay and out-of-order traffic.

Do not describe this as a certified security product. The manual safety-code comparison matters, and end-to-end encryption does not hide connection metadata from signaling or network infrastructure.

## Zero-Trace scope

The Secure room intentionally does not read or write the player ID, fresh-room-code, or game-session keys in local storage. Match state remains in the active page's memory. A reload or closed tab therefore loses the unfinished match.

The app may still store non-match preferences, such as the theme and sound preference. This is not a browser-forensics eraser: it does not clear browser history, caches, operating-system logs, network logs, signaling/TURN metadata, or data already retained by another participant.

## Networking configuration

The default configuration uses the public PeerJS signaling service and the public STUN/TURN list in connecter.js. These services can process connection metadata. A private PeerServer and custom ICE configuration can be supplied through remote-chess-config.js.

Example configuration (replace every example value; do not commit long-lived TURN credentials):

~~~js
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
~~~

The relay policy requires a TURN relay and reduces direct host-candidate exposure, but it also makes the match dependent on that relay's availability and performance. Prefer short-lived TURN credentials issued by a backend. The room page Content Security Policy must explicitly allow the PeerServer's HTTPS and WSS origins in connect-src.

This repository does not provision a VPS, domain, TLS certificate, reverse proxy, private PeerServer, or TURN service.

## Local checks

Run the following from the repository root:

~~~bash
node --check connecter.js
node --check e2ee.js
node --check theme.js
node --check landing.js
node tests/e2ee-smoke-test.cjs
node tests/security-regression-check.cjs
~~~

The crypto smoke test covers matching ECDH safety codes, bidirectional AES-GCM encryption/decryption, tamper rejection, replay rejection, and a mismatched passphrase.

The static regression check protects critical source invariants. Neither test replaces a real browser test. Before release, test two separate browsers/devices through initial connection, challenge acceptance, first-move handshake retry, network loss, verified reconnect, completed-game reconnect, rematch, and room reset.

## Documentation build

The tracked PDF is generated from documentation.tex using pdfLaTeX / latexmk. The Security workflow installs the TeX packages, builds the PDF, and commits the generated documentation.pdf back to this branch when it changes.

For a local build:

~~~bash
latexmk -pdf -interaction=nonstopmode -halt-on-error documentation.tex
~~~

## Release checklist

- Confirm the target branch is Security.
- Inspect the complete diff and confirm main is unchanged.
- Run the JavaScript syntax checks and both tests.
- Build and visually inspect the PDF.
- Confirm the Security workflow completes successfully.
- Complete the two-browser scenarios listed above before describing the branch as production-ready.