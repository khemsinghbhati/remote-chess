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

Remote Chess uses PeerJS for signaling and WebRTC for the browser-to-browser data channel. PeerJS's public signaling service is separate from TURN relaying; the PeerJS maintainers discontinued their free TURN service in December 2023. This repository therefore does not rely on that retired relay.

The app first tries a direct WebRTC route using STUN. For networks that block direct peer traffic (including some guest Wi-Fi networks), the Netlify deployment can provide a managed TURN relay:

1. Create a Metered TURN/Open Relay app and generate TURN credentials in its dashboard.
2. In the Netlify project, add these environment variables:
   - `METERED_APP_NAME`: the Metered app's subdomain/name (without `.metered.live`).
   - `METERED_TURN_API_KEY`: the TURN credentials API key.
3. Trigger a new Netlify deployment. The `/api/turn-credentials` function retrieves relay credentials server-side; the API key is never sent to the browser.

The app will show whether a TURN backup relay was loaded. Without these Netlify variables, direct connections are still attempted, but networks that require TURN may fail. Do not put the Metered API key in client-side JavaScript, HTML, or a committed file.

The serverless endpoint in this repository is Netlify-specific. A GitHub Pages or other static-host deployment needs an equivalent server-side endpoint to provide TURN credentials securely.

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
