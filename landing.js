(function () {
  var card = document.getElementById('freshRoomCodeCard');
  var codeElement = document.getElementById('freshRoomCode');
  var copyButton = document.getElementById('copyFreshRoomCodeButton');
  var freshCode = '';

  try {
    freshCode = window.localStorage.getItem('remoteChessFreshRoomCode') || '';
  } catch (error) {
    return;
  }

  if (!/^[A-Za-z0-9]{1,12}$/.test(freshCode)) return;
  codeElement.textContent = freshCode;
  card.hidden = false;

  copyButton.addEventListener('click', function () {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(freshCode).then(function () {
        copyButton.textContent = 'Copied';
      }).catch(function () {
        copyButton.textContent = 'Select the code above';
      });
    } else {
      copyButton.textContent = 'Select the code above';
    }
  });
}());
