# Remote Chess

**A complete chess room for friendly games, serious practice, and private preparation.**

Remote Chess lets two people play in their browsers with live clocks, move history, chat, annotations, premoves and rematches. No account or desktop installation is required.

[**Open Remote Chess**](https://khemsinghbhati.github.io/remote-chess/) and choose the experience that suits the match.

## Choose your mode

Both players must use the same mode. The selector is hosted at the site root: Secure opens the encrypted room there, while Casual opens the saved-game room under `/casual/`. Both modes are published by one GitHub Pages deployment. On the hosted site, Casual opens the standard room and Secure opens the dedicated Security-branch room.

| | Casual | Secure |
| --- | --- | --- |
| Designed for | Friends, family, regular games and convenience | Private training, opening preparation and focused practice |
| Match transport | WebRTC data channel | WebRTC plus application-level end-to-end encryption |
| Local match state | Player code and unfinished game can be saved in the browser | Player code and match state stay in the active tab's memory |
| Reload recovery | An unfinished game can be restored in the same browser | No reload or closed-tab recovery |
| Network interruption | Reconnection and local recovery are supported | The tab can reconnect; verify the fresh safety code before resuming |

### Casual

Choose **Casual** when convenience matters most. The browser can retain your player code and an unfinished game, making it easier to return after a reload or temporary interruption.

Casual mode is appropriate for everyday games. It does not add the Secure mode's passphrase and safety-code verification.

### Secure

Choose **Secure** when you want the app to keep no recoverable local record of the match. This is useful for private training sessions, testing opening ideas, or playing a preparation game without leaving a saved game in the app's browser storage.

Secure mode adds:

- **End-to-end encryption** for chess, clock, and chat application packets.
- **A shared passphrase** of at least 12 characters, entered independently by both players.
- **A safety-code comparison** that both players must complete before game traffic is unlocked.
- **Memory-only match state** in the active tab, rather than a saved local game.
- **Fresh verification after reconnecting**, before play resumes on a newly established encrypted connection.

**Important:** Keep the Secure room open for the entire match. Reloading the page, closing the tab, or closing the browser destroys the in-memory match state. A temporary network interruption can be retried while the tab remains open, but the players must verify the new safety code.

Secure mode is intended for privacy-conscious play, not as an anti-cheat system. It does not hide moves from your opponent, prevent screenshots or external recording, or prevent the opponent from keeping their own notes.

## Start a game

1. Open the home page and select **Casual** or **Secure**.
2. Open your room and share the player code shown there.
3. Enter your opponent's code and connect.
4. Accept the incoming challenge when prompted.
5. Choose a colour and time control, then play.

For Secure matches, both players must first enter the same passphrase. When the safety-code prompt appears, compare the complete code through a separate trusted channel (for example, a voice call). Confirm only when every digit matches. Repeat this check after every fresh connection, including after a network interruption.

## Chess features

- Legal chess moves, check, checkmate, stalemate, promotion and draw detection.
- Mouse drag-and-drop, click-to-move, and touch selection.
- Premoves that execute when they become legal.
- Preset and custom time controls, with increment or no clock.
- White, Black or Random colour preference.
- Move history, last-move highlighting and checked-king highlighting.
- Square markings and arrows for discussing positions.
- In-game chat; Secure mode encrypts chat payloads.
- Draw offers, resignation and rematches with new colour and clock settings.
- Sound effects with a mute control.
- Responsive desktop and mobile layout, with light and dark themes.

## Secure-mode design

The current Secure-mode implementation uses the browser Web Crypto API:

| Building block | Purpose |
| --- | --- |
| Ephemeral P-256 ECDH | Establish fresh shared key material |
| PBKDF2-HMAC-SHA-256 | Derive key material from the shared passphrase (600,000 iterations) |
| HKDF-SHA-256 | Derive separate directional encryption keys |
| AES-256-GCM | Encrypt and authenticate application packets |
| Per-direction sequence numbers | Reject replayed, duplicated or out-of-order packets |

The safety code is derived from the fresh key-exchange transcript. The comparison is an important manual check: the players should independently compare the code and both confirm it before the application releases game traffic.

### Understand the privacy limits

“Memory-only” describes the Secure-mode app's handling of player codes and match state. It is not a promise of forensic erasure, total anonymity, or invisibility on the network.

The browser, operating system, hosting provider, PeerJS signaling service, and STUN/TURN infrastructure may process or retain connection metadata such as network addresses, connection times, and routing information. End-to-end encryption protects application payloads; it does not conceal who is connecting, their IP addresses, or connection timing.

The opponent receives the live position and can save their own record. Secure mode cannot stop screen capture, external recording, analysis engines, or other forms of cheating. The project has not been represented as independently security-audited or formally certified. Use a unique passphrase, compare the safety codes carefully, and disconnect if they do not match.

## Connection help

- Keep both browsers open and connected to the internet. Signaling is needed even when both devices are on the same Wi-Fi.
- Some campus, office, hotel, and guest networks isolate devices or restrict WebRTC. Try another trusted network when possible.
- A network may require a TURN relay. Whether a relay route is available depends on the configured infrastructure.
- Do not disable your firewall or browser security protections to make a connection work.
- In Secure mode, a new connection requires a new safety-code comparison. Do not continue unless the codes match.

See [Help and troubleshooting](help.html) for step-by-step guidance.

## Run locally

Serve the repository over HTTP rather than opening the HTML files directly:

~~~bash
python3 -m http.server 8000
~~~

Then open [http://localhost:8000](http://localhost:8000). Secure mode requires a secure browser context: HTTPS hosting or localhost. Plain HTTP on a LAN address is not sufficient for the Web Crypto APIs used by the encryption layer.

## Technology

- **Chess.js** provides legal chess rules and game state.
- **Chessboard.js** renders the board.
- **PeerJS** helps discover peers and exchange connection setup information.
- **WebRTC** carries the live browser-to-browser data channel.
- **Web Crypto API** provides Secure-mode key agreement, key derivation and authenticated encryption.

The site is a static browser application. It does not require player accounts or a Remote Chess game-history backend.

## Project documentation

The detailed player and technical guide is available as [documentation.pdf](documentation.pdf). Its LaTeX source is [documentation.tex](documentation.tex).

---

**Choose Casual for continuity. Choose Secure for a memory-only, encrypted training match.**