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

## Direct peer-to-peer networking

Remote Chess uses PeerJS only for the signaling handshake that lets two player codes find each other. Once a connection is established, chess moves and chat travel directly between the two browsers; the app does not use a TURN relay or a server to carry game data.

### Same Wi-Fi / college LAN

On the connection screen, enable **Both devices are on the same Wi-Fi / LAN** on both devices. Reloading applies the setting. In this mode, WebRTC is configured with an empty ICE-server list, so it gathers and tries local host candidates only. It does not contact STUN or TURN servers.

This mode requires both devices to be allowed to communicate with one another on the local network. Some campus and guest Wi-Fi networks enable client isolation, VLAN separation, or firewall rules that block device-to-device traffic. A browser app cannot bypass those network restrictions; the network administrator would need to allow peer-to-peer traffic between clients.

### Direct peer-to-peer over different networks

Leave LAN-only mode unchecked. The browser gathers local host candidates and also uses Google's public STUN server to discover a server-reflexive address. There is still no TURN relay: if the networks cannot establish a direct peer-to-peer route, the connection will fail rather than relay game data through a third party.

PeerJS's public signaling service is still needed to exchange the initial connection handshake, so both devices need internet access. It does not carry the chess moves or chat after the direct data channel opens.

When a game connects, the browser logs the selected ICE candidate types (without logging private IP addresses). A host-to-host candidate pair indicates that the selected route is local/direct.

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
