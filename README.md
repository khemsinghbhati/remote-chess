# Remote Chess ♞

A little place to play chess with a friend. Remote Chess is a lightweight, browser-based two-player chess app with direct peer-to-peer communication.

## Play

Open the app and enter your chess room; a random 7-character letters-and-numbers player code is generated and checked for availability before it is saved in that browser for future visits. Share that code with your friend, then enter your friend's code to send a challenge. You no longer need to choose or type your own code.

**GitHub Pages URL (after activation):** https://khemsinghbhati.github.io/remote-chess/

To publish it, enable GitHub Pages once in **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow in this repository then deploys the site automatically whenever code is pushed to `main`.

## Features

- Automatically assigned, randomly generated 7-character alphanumeric player codes (with availability checks), challenge acceptance, and selectable White, Black, or Random colour preferences.
- Automatic PeerJS/WebRTC connections with an independent native WebRTC fallback.
- Legal chess moves powered by Chess.js.
- Drag-and-drop on desktop and touch screens, with tap-to-select and tap-to-move retained on mobile.
- Premoves: queue a move during the opponent's turn; it is played automatically when it becomes legal on your turn.
- Clear checked-king square highlighting, checkmate and draw detection.
- In-game chat, draw offers, resignation, and rematches with fresh time-control and colour choices.
- Chess.com-style move history panel, automatic last-move highlighting, and an over-board game-over/rematch overlay with animated action feedback and ping sounds.
- Mobile game controls directly below the board, with the move list and chat following them.
- Move, capture, castling, check, game-over and chat notification sounds with a mute toggle.
- Hover previews of legal destinations and captures; mouse click/tap to select a piece and click/tap its destination on PC or mobile; right-click square markers and right-drag arrows.
- Preset or custom chess clocks (minutes + per-move increment), synchronized between players for each game.
- Saved game recovery after reload or temporary connection loss, including move history, board position, time control, and clock state.
- Move delivery acknowledgements with automatic retries; duplicate move packets are safely ignored and acknowledged again.
- Responsive, pastel chess-room interface.

## How it works

The app keeps the original lightweight client-side architecture:

| Library | Responsibility |
| --- | --- |
| [Chessboard.js](https://chessboardjs.com/) | Board rendering and piece interaction |
| [Chess.js](https://github.com/jhlywa/chess.js) | Chess rules and game state |
| [PeerJS](https://peerjs.com/) | Peer-to-peer connection and message transport |

Each browser maintains its own Chess.js game state. The original PeerJS data connection is tried first. If it fails before opening, the app creates a native RTCPeerConnection and ordered RTCDataChannel directly; its SDP and ICE candidates are exchanged through a second PeerServer signaling WebSocket identity. The native fallback bypasses the PeerJS data-connection wrapper while keeping the existing game packet protocol unchanged.

## Game recovery and reliable moves

Recovery is deliberately limited to a game that has actually started and has not ended. During that game, each browser stores its own game ID, move history and position, player colour, time control, clock snapshot, and any move that has not yet been acknowledged. A page reload restores the active board. When the connection returns, one player automatically initiates a reconnect and both browsers exchange snapshots to reconcile the move history and clocks.

Moves are assigned a game ID and move number. The receiver applies a move once, saves the updated position, and then acknowledges it. Until that acknowledgement arrives, the sender retries the move. A repeated move is recognised from the stored history and acknowledged again rather than applied twice. This also lets a missed move be recovered after a connection drop or reload.

As soon as a game ends, its recovery snapshot and reconnect timers are cleared. No pre-game challenge or finished result is persisted. Opening a room does not initiate a new match connection to a previous opponent; the only automatic reconnect is recovery of an unfinished game saved on that browser. Rematches are negotiated on the existing live connection. Recovery is browser-local, not cloud backup: each device must retain its site storage and its automatically assigned player code. Clearing site data or changing browsers/devices can remove an active saved match. The clocks continue to account for elapsed time while an active game page is closed; reloading does not pause a timed game.

## Direct peer-to-peer networking

Remote Chess automatically checks local host candidates and server-reflexive candidates from Google and Cloudflare STUN endpoints. It also restores the two TURN relay endpoints published in PeerJS's own default ICE configuration. Direct LAN or internet routes are preferred when available; a TURN candidate is used only when the browser selects a relay path.

If the PeerJS data-connection handshake fails before opening, the app automatically starts a separate native WebRTC implementation. It creates RTCPeerConnection and RTCDataChannel directly, and exchanges SDP offers/answers and ICE candidates over a second PeerServer WebSocket identity. It does not use PeerJS's Peer or DataConnection classes for this fallback, and it keeps the same chess/challenge packet protocol as the primary path.

A TURN relay is not a direct peer-to-peer path: it forwards encrypted WebRTC packets when direct routes cannot work. The built-in PeerJS TURN endpoints use shared public credentials and are best-effort; availability, rate limits, and firewall policy are outside this app's control. If a campus network isolates clients and blocks both direct ICE and the available TURN endpoints, a browser-only app cannot bypass that network policy without another reachable relay service.

PeerServer is still used for presence/signaling only. The native fallback uses its WebSocket message broker to exchange connection descriptions and ICE candidates; the actual game packets flow over the WebRTC data channel, either directly or through the selected TURN relay. The browser logs selected ICE candidate types without logging private IP addresses.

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
