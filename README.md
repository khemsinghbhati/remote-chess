# Remote Chess ♞

A little place to play chess with a friend. Remote Chess is a lightweight, browser-based two-player chess app with direct peer-to-peer communication.

## Play

**GitHub Pages URL (after activation):** https://khemsinghbhati.github.io/remote-chess/

To publish it, enable GitHub Pages once in **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow in this repository then deploys the site automatically whenever code is pushed to `main`.

## Features

- Private player codes and direct invitations.
- Peer-to-peer connection using PeerJS / WebRTC.
- Legal chess moves powered by Chess.js.
- Drag-and-drop and click-to-move controls.
- Pawn promotion, check highlighting, checkmate and draw detection.
- In-game chat, draw offers, resignation and rematches.
- Move, capture, castling, check, game-over and chat notification sounds with a mute toggle.
- Hover previews of legal destinations and captures, alongside tap-to-move, touch-release and drag-and-drop.
- Preset or custom chess clocks (minutes + per-move increment), synchronized between players and reset on rematch.
- Responsive, pastel chess-room interface.

## How it works

The app keeps the original lightweight client-side architecture:

| Library | Responsibility |
| --- | --- |
| [Chessboard.js](https://chessboardjs.com/) | Board rendering and piece interaction |
| [Chess.js](https://github.com/jhlywa/chess.js) | Chess rules and game state |
| [PeerJS](https://peerjs.com/) | Peer-to-peer connection and message transport |

Each browser maintains its own Chess.js game state. Legal moves and game events are exchanged over a PeerJS data connection; there is no custom application server.

## Network reliability and TURN relay

Remote Chess uses PeerJS for signaling and WebRTC for the browser-to-browser data channel. Direct STUN connections can fail on campus, guest, or corporate networks that isolate devices or block peer-to-peer traffic. A TURN relay lets the browser route the chess data through a relay server when a direct route cannot be established.

This project is hosted as a static site on **GitHub Pages through GitHub Actions**. GitHub Pages does not run server-side functions, so the site must not depend on a Netlify function or any other backend endpoint.

To enable the Metered TURN relay:

1. Create a TURN credential in your Metered dashboard.
2. Copy the Metered app name and that credential's **Credential API Key** (the key shown with the individual TURN credential). Do not use the account-level Secret Key. Metered documents the credential-scoped API key as safe for front-end use; it only retrieves the ICE servers for that one credential.
3. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables** and add:
   - `METERED_APP_NAME`: the app name, without `.metered.live`.
   - `METERED_CREDENTIAL_API_KEY`: the credential-scoped API key.
4. Push or merge to `main`. The GitHub Actions deployment creates `turn-config.js` in the published Pages artifact. The browser uses it to fetch the TURN ICE server list from Metered's credential endpoint, requesting the India region.

These are **GitHub Actions Variables**, not an account Secret Key. The Metered Credential API Key is intended to be delivered to the client. Never put your Metered account-level Secret Key in the repository or browser code.

After deployment, the room status should say that a backup relay is ready. If no relay configuration is present, the app continues with direct STUN only and restrictive networks may still fail. The relay uses Metered's free monthly allowance, subject to the provider's current limits.

## Run locally

Because the app uses browser APIs and loads its libraries from CDNs, serve the repository over HTTP rather than opening the HTML files directly.

For example:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in your browser.

## Hosting

GitHub Actions deploys the static site to GitHub Pages whenever changes are pushed to `main`. The repository's Pages setting must use **GitHub Actions** as its build and deployment source.

> Note: `remotechess.web.app` is a Firebase Hosting subdomain, not a GitHub Pages URL. GitHub Pages publishes this project at the `github.io` address above. Using the `.web.app` address requires access to the Firebase project that owns that site.

Have fun, play fair, and enjoy the game! ♥
