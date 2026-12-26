'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'connecter.js'), 'utf8');

function mustContain(fragment, description) {
  assert.ok(source.includes(fragment), 'Missing security lifecycle invariant: ' + description);
}

mustContain("current.type === 'game-start' && currentPly === 0", 'game-start retry freezes its initial clock after ply zero');
mustContain("snapshot.activeColor === 'w'", 'game-start retry refreshes only a White-to-move initial snapshot');
mustContain('function resetMatchForRoom(options)', 'room reset accepts preservation options');
mustContain('preserveVerifiedConnection &&', 'verified live transport is explicitly checked before preservation');
mustContain('resetMatchForRoom({ preserveVerifiedConnection: true })', 'fresh challenge preserves an already verified transport');
mustContain('const sentFinalPacket = !!(', 'final encrypted packet is tracked before closing');
mustContain('}, 150);', 'final packet receives a bounded flush window');
mustContain('const hasMatchToPreserve = !!(gameId && (gameStarted || gameOver));', 'live and completed matches are both preserved on transport failure');
mustContain('targetId !== completedOpponentId', 'completed match opponent identity is protected before connecting');
mustContain("role === 'outgoing') el.connectButton.disabled = false;", 'rejected outgoing transport re-enables the connect control');
mustContain('const exactHistoryMatch = Array.isArray(packet.history)', 'duplicate game-end packets require exact history validation');
mustContain('if (!zeroTraceModeActive && !stored)', 'Zero-Trace mode does not emit a false local-storage warning');
mustContain('el.rematchButton.disabled = !(connection && connection.open && e2eeVerified);', 'rematch requires an authenticated transport');
mustContain("function migrateLegacyCasualStorage()", 'Secure startup preserves legacy Casual browser data before cleanup');
mustContain("const casualKey = 'remoteChessCasual:' + oldKey;", 'legacy Casual recovery data moves to its isolated namespace');
mustContain('migrateLegacyCasualStorage();', 'legacy Casual migration runs before Zero-Trace cleanup');

const gameEndStart = source.indexOf("case 'game-end':");
assert.notEqual(gameEndStart, -1, 'game-end packet handler exists');
const gameEndAckArea = source.slice(gameEndStart, source.indexOf("if (!gameStarted) break;", gameEndStart));
assert.ok(!gameEndAckArea.includes('finishGame('), 'duplicate game-end path must not reopen the result overlay');

console.log('Security lifecycle regression checks passed.');
