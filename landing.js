(function () {
  var freshCard = document.getElementById('freshRoomCodeCard');
  var codeElement = document.getElementById('freshRoomCode');
  var copyButton = document.getElementById('copyFreshRoomCodeButton');
  var roomLink = document.getElementById('openSelectedRoomButton');
  var roomModeHelp = document.getElementById('roomModeHelp');
  var roomModePrivacyNote = document.getElementById('roomModePrivacyNote');
  var modeInputs = document.querySelectorAll('input[name="roomMode"]');
  var freshCode = '';

  function selectedMode() {
    var selected = document.querySelector('input[name="roomMode"]:checked');
    return selected ? selected.value : 'casual';
  }

  function updateRoomMode() {
    var secure = selectedMode() === 'secure';

    if (roomLink) {
      // The Security preview lives at /remote-chess/security/. Casual uses
      // the production implementation at /remote-chess/, Secure stays here.
      roomLink.href = secure ? 'connect.html' : '../connect.html';
      roomLink.textContent = secure ? 'Open Secure room →' : 'Open Casual room →';
    }

    if (roomModeHelp) {
      roomModeHelp.textContent = secure ?
        'Secure mode uses end-to-end encryption and Zero-Trace. Your player ID and game stay in memory only; reloading loses the unfinished game.' :
        'Casual mode uses the familiar chess experience and saves your player code and unfinished game in this browser.';
    }

    if (roomModePrivacyNote) {
      roomModePrivacyNote.textContent = secure ?
        'Zero-Trace is on by default. No player ID or game state is saved in this browser.' :
        'Share your generated player code with a friend to connect.';
    }

    if (freshCard) freshCard.hidden = secure || !freshCode;
  }

  try {
    freshCode = window.localStorage.getItem('remoteChessFreshRoomCode') || '';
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
