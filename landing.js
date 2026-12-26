(function () {
  var freshCard = document.getElementById('freshRoomCodeCard');
  var codeElement = document.getElementById('freshRoomCode');
  var copyButton = document.getElementById('copyFreshRoomCodeButton');
  var roomLink = document.getElementById('openSelectedRoomButton');
  var roomModePrivacyNote = document.getElementById('roomModePrivacyNote');
  var modeInputs = document.querySelectorAll('input[name="roomMode"]');
  var freshCode = '';
  var CASUAL_STORAGE_PREFIX = 'remoteChessCasual:';

  // Preserve any saved game from the previous Casual build before Secure
  // mode's memory-only cleanup runs. Casual data now has its own key namespace.
  function migrateLegacyCasualStorage() {
    try {
      var legacyKeys = ['myID', 'remoteChessFreshRoomCode', 'remoteChessMuted'];
      for (var index = 0; index < window.localStorage.length; index += 1) {
        var key = window.localStorage.key(index);
        if (key && key.indexOf('remoteChessGame:') === 0) legacyKeys.push(key);
      }
      legacyKeys.forEach(function (oldKey) {
        var value = window.localStorage.getItem(oldKey);
        if (value === null) return;
        var newKey = CASUAL_STORAGE_PREFIX + oldKey;
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value);
        }
        window.localStorage.removeItem(oldKey);
      });
    } catch (error) {
      // Storage may be unavailable in private or restricted browser contexts.
    }
  }

  migrateLegacyCasualStorage();

  function selectedMode() {
    var selected = document.querySelector('input[name="roomMode"]:checked');
    return selected ? selected.value : 'casual';
  }

  function updateRoomMode() {
    var secure = selectedMode() === 'secure';

    if (roomLink) {
      // Secure runs at the site root. Casual remains a saved-game app
      // under /casual so the two storage policies stay separate.
      roomLink.href = secure ? 'connect.html' : 'casual/connect.html';
      roomLink.textContent = secure ? 'Open Secure room →' : 'Open Casual room →';
    }

    if (roomModePrivacyNote) {
      roomModePrivacyNote.textContent = secure ?
        'Compare safety codes with your friend before playing.' :
        'Share your player code with a friend to connect.';
    }

    if (freshCard) freshCard.hidden = secure || !freshCode;
  }

  try {
    freshCode = window.localStorage.getItem(CASUAL_STORAGE_PREFIX + 'remoteChessFreshRoomCode') || '';
  } catch (error) {
    freshCode = '';
  }

  if (/^[A-Za-z0-9]{1,12}$/.test(freshCode)) {
    if (codeElement) codeElement.textContent = freshCode;
  } else {
    freshCode = '';
  }

  if (copyButton) {
    copyButton.addEventListener('click', function () {
      if (!freshCode || !navigator.clipboard ||
          typeof navigator.clipboard.writeText !== 'function') {
        if (copyButton) copyButton.textContent = 'Select the code above';
        return;
      }

      navigator.clipboard.writeText(freshCode).then(function () {
        copyButton.textContent = 'Copied';
      }).catch(function () {
        copyButton.textContent = 'Select the code above';
      });
    });
  }

  modeInputs.forEach(function (input) {
    input.addEventListener('change', updateRoomMode);
  });

  updateRoomMode();
}());
