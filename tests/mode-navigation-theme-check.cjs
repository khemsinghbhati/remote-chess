'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const rootIndex = read('index.html');
const secureConnect = read('connect.html');
const casualConnect = read('casual/connect.html');
const casualCode = read('casual/connecter.js');
const casualCss = read('casual/style.css');
const casualHelp = read('casual/help.html');
const theme = read('theme.js');

assert.ok(rootIndex.includes('id="mode-selector"'),
  'the root homepage exposes a stable anchor for mode selection');
assert.equal(fs.existsSync(path.join(root, 'casual/index.html')), false,
  'the redundant Casual landing page is not published');

assert.ok(casualConnect.includes('href="../index.html#mode-selector"'),
  'Casual brand and Home navigation return to the root mode selector');
assert.ok(casualHelp.includes('href="../index.html#mode-selector"'),
  'Casual help navigation also returns to the root mode selector');

const resetStart = casualCode.indexOf('function resetRoomAndReturnHome()');
assert.notEqual(resetStart, -1, 'Casual room reset handler exists');
const resetEnd = casualCode.indexOf('function setConnectedUi(', resetStart);
assert.notEqual(resetEnd, -1, 'Casual reset handler has a bounded function body');
const resetBody = casualCode.slice(resetStart, resetEnd);
const freshCodeIndex = resetBody.indexOf("storageSet('remoteChessFreshRoomCode', nextPlayerId)");
const selectorNavigationIndex = resetBody.indexOf("window.location.assign('../index.html#mode-selector')");
assert.ok(freshCodeIndex >= 0, 'reset stores the newly generated Casual player code');
assert.ok(selectorNavigationIndex > freshCodeIndex,
  'reset completes fresh-code storage before returning to the mode selector');

assert.ok(casualConnect.includes('href="style.css?v=20261226"'),
  'Casual room requests a fresh stylesheet so dark-mode rules are not hidden by an old cache');
assert.ok(casualConnect.includes('src="../theme.js?v=20261226"'),
  'Casual room loads the shared cross-mode theme preference script');
assert.ok(casualCss.includes(':root[data-theme="dark"]'),
  'Casual stylesheet defines dark-theme variables');
assert.ok(casualCss.includes(':root[data-theme="dark"] .app-page'),
  'Casual chess-room page receives dark-theme background and foreground styles');
assert.ok(theme.includes("window.localStorage.getItem('remoteChessTheme')") &&
          theme.includes("window.localStorage.setItem('remoteChessTheme'"),
  'mode selector and Casual room share the same persisted theme preference');

const rootCss = read('style.css');
const headerStart = rootIndex.indexOf('<header class="site-header">');
const headerEnd = rootIndex.indexOf('</header>', headerStart);
const sponsorButtonIndex = rootIndex.indexOf('class="sponsor-header-button"');
assert.ok(headerStart >= 0 && sponsorButtonIndex > headerStart && sponsorButtonIndex < headerEnd,
  'the Buy me a coffee call-to-action is visible in the homepage header');
for (const [label, page] of [['secure', secureConnect], ['casual', casualConnect]]) {
  const roomHeaderStart = page.indexOf('<header class="app-header">');
  const roomHeaderEnd = page.indexOf('</header>', roomHeaderStart);
  const roomButtonIndex = page.indexOf('class="sponsor-header-button"');
  assert.ok(roomHeaderStart >= 0 && roomButtonIndex > roomHeaderStart && roomButtonIndex < roomHeaderEnd,
    `the Buy me a coffee call-to-action is visible in the ${label} room header`);
}
assert.ok(rootIndex.includes('> Buy me a coffee') &&
          rootIndex.includes('href="https://github.com/sponsors/khemsinghbhati"') &&
          rootIndex.includes('target="_blank"') && rootIndex.includes('rel="noopener noreferrer"'),
  'the Buy me a coffee button opens the GitHub Sponsors page safely');
assert.ok(secureConnect.includes('> Buy me a coffee') && casualConnect.includes('> Buy me a coffee'),
  'both chess-room headers use the Buy me a coffee label');
assert.ok(!rootIndex.includes('github.com/sponsors/khemsinghbhati/button') &&
          !rootIndex.includes('sponsor-callout'),
  'the small embedded Sponsor iframe is removed from the footer');
assert.ok(rootCss.includes('.sponsor-header-button') &&
          rootCss.includes('#e5ff40') && rootCss.includes('0 0 30px rgba(178, 255, 42, .3)'),
  'the Buy me a coffee button has a bright neon treatment and visible glow');

console.log('Mode navigation and Casual theme regression checks passed.');
