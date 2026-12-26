# Remote Chess ♞

**Two players. One board. Play casually—or keep your match private.**

Remote Chess is a browser-based chess room for playing someone remotely. It brings together the things you need for a proper game—live clocks, move history, chat, premoves and rematches—with two ways to play:

- **Casual** for convenience and game recovery.
- **Secure** for end-to-end encrypted matches that the app keeps in the current browser tab's memory only.

No desktop installation is needed. Open the site, share your player code and play.

## Play Remote Chess

**[Open Remote Chess and choose a mode](https://khemsinghbhati.github.io/remote-chess/security/)**

Both players must use the same mode for a match. From the mode selector, Casual opens the standard production room and Secure opens the private, memory-only room.

### Start a game

1. Open the site and choose **Casual** or **Secure**.
2. Open your room. It will show your player code; send that code to your opponent.
3. Enter your opponent's code and connect. Accept the challenge when prompted.
4. Choose your preferred colour and time control, then play.

In **Secure** mode, both players must also enter the same strong passphrase of at least 12 characters. When the encrypted connection is established, compare the safety code shown on both screens and confirm that it matches. Do this again after a fresh connection is negotiated, including after a network interruption.

## Choose how you want to play

| | Casual | Secure |
| --- | --- | --- |
| Best for | Friendly games, regular opponents and convenience | Private training games, opening preparation and sensitive practice |
| Connection protection | Standard WebRTC transport | End-to-end encrypted game and chat payloads, in addition to WebRTC transport |
| Game data | Player code and unfinished game are saved locally in the browser | Match data stays in the active tab's memory; the app does not save the player code or match to browser storage |
| Reload or close the tab | An unfinished game can be restored from that browser | The unfinished game is lost. Keep the tab open; do not reload or close it |
| Temporary network loss | Reconnection and game recovery are supported | The tab can retry a temporary reconnect; both players must verify the new safety code before play resumes |

### Casual: get straight to the game

Casual mode is for playing friends, family or regular opponents without extra setup. Your player code and unfinished match are stored in that browser, so you can return to a game after a reload or temporary interruption. It is the convenient choice when you value continuity over keeping a match out of local browser storage.

### Secure: for private games and preparation

Secure mode is designed for players who want to test opening ideas, explore unfamiliar positions or play a private training match without the app retaining a saved game record.

- **End-to-end encryption:** the app encrypts chess and chat messages before sending them through the WebRTC data channel.
- **Shared-secret authentication:** both players enter the same 12+ character passphrase. It contributes to the key derivation; it is not stored in browser storage or sent to a game-history database.
- **Safety-code check:** both players compare the displayed code through a separate trusted channel and explicitly confirm it. Game traffic stays locked until both confirmations are received.
- **Memory-only match:** the player code, board state, moves, clocks and chat are kept in the active page's memory rather than saved as a recoverable match.
- **Fresh verification after reconnect:** a new encrypted session requires a new safety-code comparison before the board and clocks resume.

**Secure-mode reminder:** do not reload or close the tab during a match. Secure mode deliberately has no reload recovery.

For competitive players, this means you can use the room to test a line or play a preparation game without the Remote Chess app creating a persistent local game archive. It does **not** hide moves from the opponent: both players see the live board and move list, and either player can independently record or remember the game.

## Chess features

Remote Chess is built for more than a bare board:

- Legal chess movement, check and checkmate handling, promotion and draw detection.
- Drag-and-drop on desktop, plus tap-to-select and tap-to-move on touch screens.
- Premoves that queue during the opponent's turn and execute when legal.
- Preset and custom clocks with per-move increment, including untimed games.
- White, Black or Random colour preference.
- Live move list, last-move highlighting and checked-king highlighting.
- Board annotations: mark squares and draw arrows to discuss plans.
- In-game chat, with encrypted messages in Secure mode.
- Draw offers, resignation, rematches and fresh time/colour settings for the next game.
- Move, capture, check, game-end and chat sounds, with a mute control.
- Responsive layout for desktop and mobile browsers.

## How Secure mode protects a match

Secure mode adds an application-level encryption layer to the browser-to-browser WebRTC data channel.

The current implementation uses browser Web Crypto APIs with:

- Ephemeral **P-256 ECDH** key agreement.
- **PBKDF2-HMAC-SHA-256** with 600,000 iterations to derive key material from the shared passphrase.
- **HKDF-SHA-256** to derive separate directional encryption keys.
- **AES-256-GCM** to encrypt and authenticate application packets.
- Per-direction sequence tracking to reject duplicated, replayed or out-of-order encrypted packets.

The safety code is derived from the fresh key-exchange transcript. Comparing it lets the players detect when their browsers have not established the same peer key. Both players must confirm the matching code before chess or chat messages are accepted.

### What the privacy language means

“Memory-only” and “Zero-Trace” describe how the Secure-mode application handles match data: it does not save the player code, match state or chat as a recoverable game in browser storage, and it does not operate a cloud game-history database.

They are **not** a promise of forensic erasure or total anonymity. The browser, operating system, hosting provider, signaling service or network may handle ordinary connection metadata or retain their own logs. The other player can see the moves and can make their own copy. Secure mode is not an anti-cheat system and cannot prevent screenshots, screen recording or external recording.

The project has not been presented as independently security-audited or formally certified. Use a strong, unique passphrase and compare safety codes carefully. If the codes do not match, do not confirm—disconnect instead.

## Networking

Remote Chess uses PeerJS for player presence and connection signaling, and WebRTC data channels for the live match. The app attempts browser-to-browser connectivity; depending on network conditions, WebRTC may select a direct route or a TURN relay. PeerServer helps the browsers exchange connection setup information; it is not the app's chess-game database.

Some campus, office, hotel and public networks restrict WebRTC traffic. A relay route may be needed, and no browser-only application can guarantee connectivity through every firewall or network policy.

## Technology

| Technology | Role |
| --- | --- |
| [Chessboard.js](https://chessboardjs.com/) | Board rendering and piece interaction |
| [Chess.js](https://github.com/jhlywa/chess.js) | Legal chess rules and game state |
| [PeerJS](https://peerjs.com/) | Peer discovery and WebRTC connection setup |
| WebRTC | Browser-to-browser data transport |
| Web Crypto API | Secure-mode key agreement, derivation and authenticated encryption |

The site is a static browser application. It does not require players to create accounts or send match records to a Remote Chess application backend.

## Run locally

Serve the repository over HTTP rather than opening the HTML files directly:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

Secure mode requires a secure browser context. HTTPS hosting and localhost are supported; plain HTTP on a LAN address is not sufficient for the Web Crypto APIs used by the encryption layer.

## Hosting

The project is published with GitHub Pages and GitHub Actions. The mode selector is available at the Security preview URL above; Casual mode routes to the standard production room.

---

**For a quick game with a friend, choose Casual. For a private training match where the app should not retain the game, choose Secure.** Enjoy the game—and play fair. ♥
