# Remote Chess ♞

A little place to play chess with a friend. Remote Chess is a lightweight, browser-based two-player chess app with direct peer-to-peer communication.

## Play

**GitHub Pages URL (after activation):** https://khemsinghbhati.github.io/remote-chess/

To publish it, enable GitHub Pages once in **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow in this repository then deploys the site automatically whenever code is pushed to `main`.

## Features

- Private player codes, challenge acceptance, and selectable White, Black, or Random colour preferences.
- Peer-to-peer connection using PeerJS / WebRTC.
- Legal chess moves powered by Chess.js.
- Drag-and-drop and click-to-move controls.
- Pawn promotion, check highlighting, checkmate and draw detection.
- In-game chat, draw offers, resignation, and rematches with fresh time-control and colour choices.
- Chess.com-style move history panel, automatic last-move highlighting, and an over-board game-over/rematch overlay with animated action feedback and ping sounds.
- Mobile game controls directly below the board, with the move list and chat following them.
- Move, capture, castling, check, game-over and chat notification sounds with a mute toggle.
- Hover previews of legal destinations and captures; mouse click/tap to select a piece and click/tap its destination on PC or mobile; right-click square markers and right-drag arrows.
- Preset or custom chess clocks (minutes + per-move increment), synchronized between players for each game.
- Responsive, pastel chess-room interface.

## How it works

The app keeps the original lightweight client-side architecture:

| Library | Responsibility |
| --- | --- |
| [Chessboard.js](https://chessboardjs.com/) | Board rendering and piece interaction |
| [Chess.js](https://github.com/jhlywa/chess.js) | Chess rules and game state |
| [PeerJS](https://peerjs.com/) | Peer-to-peer connection and message transport |

Each browser maintains its own Chess.js game state. Legal moves and game events are exchanged over a PeerJS data connection; there is no custom application server.

## Direct peer-to-peer networking

Remote Chess uses PeerJS only for the signaling handshake that lets two player codes find each other. Chess moves and chat travel directly between the two browsers over a WebRTC data channel; the app does not use a TURN relay or a server to carry game data.

The app automatically gathers local host candidates and server-reflexive candidates from multiple public STUN endpoints (Google and Cloudflare). ICE checks all gathered paths and prefers a working direct route; a small candidate pool is pre-gathered to reduce setup delays. This improves route discovery when an individual STUN endpoint is blocked or unavailable.

STUN only discovers addresses; it does not relay data. If a campus or guest Wi-Fi network isolates clients, blocks every direct peer-to-peer route, or blocks the necessary UDP traffic, a TURN relay is required. A static public GitHub Pages app cannot create a TURN relay or mint authenticated TURN credentials by itself, so those network policies cannot be bypassed from browser code alone. The app must not claim that every network can be traversed without a properly provisioned relay service.

PeerJS's public signaling service is still needed to exchange the initial connection handshake, so both devices need internet access. It does not carry the chess moves or chat after the direct data channel opens. The browser logs selected ICE candidate types without logging private IP addresses, which helps diagnose direct connection failures.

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
