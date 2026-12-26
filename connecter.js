/* Remote Chess
 * Peer-to-peer browser chess. Chess.js owns the rules and game state;
 * Chessboard.js renders the board; PeerJS carries typed game/chat messages.
 */
(function () {
  'use strict';

  // Fail visibly instead of crashing halfway through initialization when a CDN
  // dependency is blocked or has not loaded.
  if (typeof window.Chess !== 'function' ||
      typeof window.Chessboard !== 'function' ||
      typeof window.jQuery !== 'function' || typeof window.$ !== 'function') {
    const status = document.getElementById('connectionStatus');
    if (status) {
      status.textContent = 'A required chess library could not be loaded. Check your connection or content blocker, then reload.';
      status.classList.add('error');
    }
    return;
  }

  // Secure mode is unconditionally Zero-Trace: player IDs and match data are memory-only.
  const zeroTraceModeActive = true;
  function isPrivateGameStorageKey(key) {
    return key === 'myID' || key === 'remoteChessFreshRoomCode' ||
      (typeof key === 'string' && key.indexOf('remoteChessGame:') === 0);
  }
  function migrateLegacyCasualStorage() {
    try {
      const legacyKeys = ['myID', 'remoteChessFreshRoomCode', 'remoteChessMuted'];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key && key.indexOf('remoteChessGame:') === 0) legacyKeys.push(key);
      }
      legacyKeys.forEach(function (oldKey) {
        const value = window.localStorage.getItem(oldKey);
        if (value === null) return;
        const casualKey = 'remoteChessCasual:' + oldKey;
        if (window.localStorage.getItem(casualKey) === null) {
          window.localStorage.setItem(casualKey, value);
        }
        window.localStorage.removeItem(oldKey);
      });
    } catch (error) {
      console.warn('Could not preserve older Casual recovery data:', error);
    }
  }
  // This runs even when a player opens the Secure room directly rather than
  // entering through the home page. Move old Casual-only keys out of the
  // generic namespace before Zero-Trace cleanup removes those generic keys.
  migrateLegacyCasualStorage();

  function clearZeroTraceStorageArtifacts() {
    try {
      window.localStorage.removeItem('myID');
      window.localStorage.removeItem('remoteChessFreshRoomCode');
      const keys = [];
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (key && key.indexOf('remoteChessGame:') === 0) keys.push(key);
      }
      keys.forEach(function (key) { window.localStorage.removeItem(key); });
    } catch (error) {
      console.warn('Could not clear saved chess data for Zero-Trace Mode:', error);
    }
  }
  function storageGet(key) {
    if (zeroTraceModeActive && isPrivateGameStorageKey(key)) return null;
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }
  function storageSet(key, value) {
    if (zeroTraceModeActive && isPrivateGameStorageKey(key)) return false;
    try { window.localStorage.setItem(key, value); return true; } catch (error) { return false; }
  }
  function storageRemove(key) {
    try { window.localStorage.removeItem(key); return true; } catch (error) { return false; }
  }
  if (zeroTraceModeActive) clearZeroTraceStorageArtifacts();

  let playerId = (storageGet('myID') || '').trim();
  const validPlayerCode = /^[A-Za-z0-9]{1,12}$/.test(playerId);
  const legacyPlayerCode = /^[A-Za-z0-9]{13,64}$/.test(playerId);
  if (!validPlayerCode && !legacyPlayerCode) {
    try { storageRemove('myID'); } catch (error) {}
    playerId = '';
  } else if (legacyPlayerCode) {
    let hasActiveLegacyGame = false;
    try {
      const legacySession = JSON.parse(storageGet('remoteChessGame:' + playerId) || 'null');
      hasActiveLegacyGame = !!(legacySession &&
        legacySession.version === 1 &&
        legacySession.gameStarted === true &&
        legacySession.gameOver === false &&
        typeof legacySession.gameId === 'string' &&
        /^[A-Za-z0-9_-]{8,140}$/.test(legacySession.gameId) &&
        Array.isArray(legacySession.history) &&
        legacySession.history.length <= 600 &&
        legacySession.currentPly === legacySession.history.length &&
        typeof legacySession.fen === 'string' &&
        typeof legacySession.opponentId === 'string' &&
        /^[A-Za-z0-9]{1,64}$/.test(legacySession.opponentId));
    } catch (error) {}
    if (!hasActiveLegacyGame) {
      try { storageRemove('myID'); } catch (error) {}
      playerId = '';
    }
  }

  const el = {
    playerID: document.getElementById('playerID'),
    matchPassphrase: document.getElementById('matchPassphrase'),
    e2eeStatusBanner: document.getElementById('e2eeStatusBanner'),
    e2eeVerificationControls: document.getElementById('e2eeVerificationControls'),
    e2eeSafetyCode: document.getElementById('e2eeSafetyCode'),
    e2eeConfirmButton: document.getElementById('e2eeConfirmButton'),
    e2eeCancelButton: document.getElementById('e2eeCancelButton'),
    copyIDButton: document.getElementById('copyIDButton'),
    timePresets: document.querySelectorAll('.preset-button[data-min]'),
    customTimeButton: document.getElementById('customTimeButton'),
    customTimeFields: document.getElementById('customTimeFields'),
    customMinutes: document.getElementById('customMinutes'),
    customIncrement: document.getElementById('customIncrement'),
    applyCustomTime: document.getElementById('applyCustomTime'),
    customTimeError: document.getElementById('customTimeError'),
    selectedTimeLabel: document.getElementById('selectedTimeLabel'),
    preferredColour: document.getElementById('preferredColour'),
    incomingChallengePrompt: document.getElementById('incomingChallengePrompt'),
    incomingChallengeTitle: document.getElementById('incomingChallengeTitle'),
    incomingChallengeDetails: document.getElementById('incomingChallengeDetails'),
    acceptChallengeButton: document.getElementById('acceptChallengeButton'),
    declineChallengeButton: document.getElementById('declineChallengeButton'),
    playerClock: document.getElementById('player-clock'),
    opponentClock: document.getElementById('opponent-clock'),
    soundToggleButton: document.getElementById('soundToggleButton'),
    connectPanel: document.getElementById('connectPanel'),
    connectForm: document.getElementById('connectForm'),
    toConnectID: document.getElementById('toConnectID'),
    connectButton: document.getElementById('connectButton'),
    connectError: document.getElementById('connectError'),
    connectionStatus: document.getElementById('connectionStatus'),
    connectionPill: document.getElementById('connectionPill'),
    connectionPillText: document.getElementById('connectionPillText'),
    gameShell: document.getElementById('gameShell'),
    gameLayout: document.querySelector('.game-layout'),
    boardGameOverlay: document.getElementById('boardGameOverlay'),
    moveList: document.getElementById('moveList'),
    moveTotal: document.getElementById('moveTotal'),
    myBoard: document.getElementById('myBoard'),
    opponentLabel: document.getElementById('opponentLabel'),
    opponentColour: document.getElementById('opponentColour'),
    youLabel: document.getElementById('youLabel'),
    yourColour: document.getElementById('yourColour'),
    youStrip: document.querySelector('.you-strip'),
    moveCount: document.getElementById('moveCount'),
    boardHint: document.getElementById('boardHint'),
    promotionPanel: document.getElementById('promotionPanel'),
    drawButton: document.getElementById('drawButton'),
    resignButton: document.getElementById('resignButton'),
    drawPrompt: document.getElementById('drawPrompt'),
    acceptDrawButton: document.getElementById('acceptDrawButton'),
    declineDrawButton: document.getElementById('declineDrawButton'),
    rematchPrompt: document.getElementById('rematchPrompt'),
    acceptRematchButton: document.getElementById('acceptRematchButton'),
    declineRematchButton: document.getElementById('declineRematchButton'),
    rematchDetails: document.getElementById('rematchDetails'),
    rematchSetupPanel: document.getElementById('rematchSetupPanel'),
    rematchColourPreference: document.getElementById('rematchColourPreference'),
    rematchTimePresets: document.querySelectorAll('[data-rematch-min]'),
    rematchCustomTimeButton: document.getElementById('rematchCustomTimeButton'),
    rematchCustomTimeFields: document.getElementById('rematchCustomTimeFields'),
    rematchCustomMinutes: document.getElementById('rematchCustomMinutes'),
    rematchCustomIncrement: document.getElementById('rematchCustomIncrement'),
    rematchApplyCustomTime: document.getElementById('rematchApplyCustomTime'),
    rematchCustomTimeError: document.getElementById('rematchCustomTimeError'),
    rematchSelectedTimeLabel: document.getElementById('rematchSelectedTimeLabel'),
    sendRematchButton: document.getElementById('sendRematchButton'),
    cancelRematchSetupButton: document.getElementById('cancelRematchSetupButton'),
    gameOverCard: document.getElementById('gameOverCard'),
    gameOverIcon: document.querySelector('#gameOverCard .game-over-icon'),
    reconnectNowButton: document.getElementById('reconnectNowButton'),
    gameOverTitle: document.getElementById('gameOverTitle'),
    gameOverMessage: document.getElementById('gameOverMessage'),
    viewBoardButton: document.getElementById('viewBoardButton'),
    showResultButton: document.getElementById('showResultButton'),
    backToRoomButton: document.getElementById('backToRoomButton'),
    resetRoomButton: document.getElementById('resetRoomButton'),
    abandonSavedGameButton: document.getElementById('abandonSavedGameButton'),
    rematchButton: document.getElementById('rematchButton'),
    rematchStatus: document.getElementById('rematchStatus'),
    chatForm: document.getElementById('chatForm'),
    chatInput: document.getElementById('chatInput'),
    chatLog: document.getElementById('chatLog'),
    toast: document.getElementById('toast')
  };

  let peer = null;
  let isRoomResetting = false;
  let connection = null;
  let connectionRole = null;
  let pendingChallenge = null;
  let incomingChallenge = null;
  let connectionAttemptTimer = null;
  let peerStartupTimer = null;
  let opponentId = '';
  let completedGameId = null;
  let completedOpponentId = null;
  let myColour = 'white';
  let game = new Chess();
  let currentPly = 0;
  let gameId = '';
  let gameSyncReady = false;
  let savedGameSession = null;
  let pendingMovePackets = [];
  let moveRetryTimer = null;
  let gameEndRetryTimer = null;
  let pendingGameEndPacket = null;
  let gameEndRetryAttempts = 0;
  let sessionPersistenceTimer = null;
  let automaticReconnectTimer = null;
  let resumeRetryTimer = null;
  let handshakeRetryTimer = null;
  let handshakeRetryPacket = null;
  let peerReconnectTimer = null;
  let peerReconnectAttempts = 0;
  let gameOverOverlayTimer = null;
  let clockAwaitingReconciliation = false;
  let savedGameRestoreAttempted = false;
  let playerIdAllocationAttempts = 0;
  let gameResult = null;
  let e2eeSession = null;
  let e2eeInitPromise = null;
  let e2eeVerified = false;
  let e2eePeerHelloReceived = false;
  let e2eePeerReady = false;
  let e2eeLocalConfirmed = false;
  let e2eePeerConfirmed = false;
  let e2eeHelloSent = false;
  let e2eeHelloSending = false;
  let e2eeGeneration = 0;
  let e2eeSecurityError = '';
  let e2eeSendChain = Promise.resolve();
  let e2eeReceiveChain = Promise.resolve();
  let e2eePendingPackets = [];
  const MAX_E2EE_PENDING_PACKETS = 200;
  // Kept only in this tab's memory so a temporary network interruption can
  // establish a fresh E2EE session without asking the user to retype the phrase.
  // It is never written to localStorage, sessionStorage, cookies, or a server.
  let matchPassphraseInMemory = '';
  let lastChatMovePly = 0;
  let gameOverResultChatLogged = false;
  const GAME_SESSION_VERSION = 1;
  const MOVE_RETRY_INTERVAL_MS = 1200;
  const GAME_END_RETRY_INTERVAL_MS = 1000;
  const MAX_GAME_END_RETRIES = 12;
  let GAME_SESSION_STORAGE_KEY = playerId ? 'remoteChessGame:' + playerId : '';
  let board = null;
  let gameOver = false;
  let selectedSquare = null;
  let pendingPremove = null;
  let lastMove = null;
  let promotionChoice = 'q';
  let drawOfferSent = false;
  let drawOfferSentPly = null;
  let incomingDrawOffer = false;
  let incomingDrawOfferPly = null;
  let resumeRejectedSyncCount = 0;
  let pendingRematchId = null;
  let incomingRematchId = null;
  let nativeSignalSocket = null;
  let nativeSignalReady = false;
  let nativeSignalDisabled = false;
  let nativeSignalToken = '';
  let nativeSignalReconnectTimer = null;
  let nativeSignalHeartbeatTimer = null;
  let nativeSignalQueue = [];
  let nativeFallbackAttempted = false;
  let nativeFallbackPending = null;
  let nativeFallbackWaitTimer = null;
  const nativeConnections = new Map();
  // '~' is outside the player-code alphabet, preventing collision with another player's primary PeerJS ID.
  const nativeSignalSuffix = '~rcnative';
  const nativeDataChannelLabel = 'remote-chess-native-v1';
  let pendingRematchConfig = null;
  let incomingRematchConfig = null;
  let lastRematchId = null;
  let activeMatchToken = null;
  let suppressBoardClickUntil = 0;
  let toastTimer = null;
  let gameStarted = false;
  let readyReceived = false;
  let hoveredSquare = null;
  const explicitFeedbackAt = new WeakMap();
  const explicitPingAt = new WeakMap();
  let activeFeedbackClickButton = null;
  const markedSquares = new Set();
  const boardArrows = new Map();
  let annotationSvg = null;
  let annotationBoardElement = null;
  let rightPointerGesture = null;
  let activeBoardPointer = null;
  let activeBoardTouch = null;
  let interactionRevision = 0;
  let automaticReconnectAttempts = 0;
  const BOARD_DRAG_THRESHOLD = 16;
  let selectedTimeControl = { minutes: 3, increment: 2 };
  let rematchTimeControl = { minutes: 3, increment: 2 };

  const sideCode = function (colour) { return colour === 'white' ? 'w' : 'b'; };
  const otherColour = function (colour) { return colour === 'white' ? 'black' : 'white'; };
  const safeText = function (value, maxLength) {
    return typeof value === 'string' ? value.slice(0, maxLength || 500) : '';
  };


  function normalizeTimeControl(value) {
    if (!value || !Number.isInteger(value.minutes) || !Number.isInteger(value.increment)) return null;
    if (value.minutes === 0 && value.increment === 0) return { minutes: 0, increment: 0 };
    if (value.minutes < 1 || value.minutes > 180 || value.increment < 0 || value.increment > 60) return null;
    return { minutes: value.minutes, increment: value.increment };
  }

  function describeTimeControl(control) {
    if (control.minutes === 0) return 'No clock';
    return control.minutes + (control.minutes === 1 ? ' minute' : ' minutes') +
      ' + ' + control.increment + 's per move';
  }

  function updateTimeControlUi() {
    if (el.selectedTimeLabel) el.selectedTimeLabel.textContent = 'Selected: ' + describeTimeControl(selectedTimeControl);
    el.timePresets.forEach(function (button) {
      const active = Number(button.dataset.min) === selectedTimeControl.minutes &&
        Number(button.dataset.inc) === selectedTimeControl.increment;
      button.classList.toggle('active', active && button !== el.customTimeButton);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (el.customTimeButton) {
      const isCustom = ![ '1:0', '3:2', '5:0', '10:0', '15:10', '0:0' ].includes(
        selectedTimeControl.minutes + ':' + selectedTimeControl.increment
      );
      el.customTimeButton.classList.toggle('active', isCustom);
      el.customTimeButton.setAttribute('aria-pressed', isCustom ? 'true' : 'false');
    }
    if (typeof GameClock !== 'undefined') GameClock.render();
  }

  function updatePreGameControls() {
    const liveMatchInMemory = !!(gameId && gameStarted && !gameOver);
    const handshakePending = !!(connection && connection.open &&
      activeMatchToken && !gameStarted && !gameOver);
    const locked = !!(pendingChallenge || incomingChallenge || handshakePending || gameStarted);
    el.timePresets.forEach(function (button) { button.disabled = locked; });
    el.customTimeButton.disabled = locked;
    el.preferredColour.disabled = locked;
    el.toConnectID.readOnly = liveMatchInMemory;
    el.toConnectID.disabled = locked && !liveMatchInMemory;
    if (locked) el.customTimeFields.hidden = true;
  }

  function setTimeControl(minutes, increment) {
    const normalized = normalizeTimeControl({ minutes: minutes, increment: increment });
    if (!normalized || gameStarted || pendingChallenge || incomingChallenge ||
        (connection && connection.open && activeMatchToken && !gameOver)) return false;
    GameClock.stop();
    if (!GameClock.configure(normalized)) return false;
    selectedTimeControl = normalized;
    updateTimeControlUi();
    return true;
  }

  function resolveColourPreference(preference) {
    if (preference === 'white' || preference === 'black') return preference;
    return Math.random() < 0.5 ? 'white' : 'black';
  }

  function setRematchTimeControl(minutes, increment) {
    const normalized = normalizeTimeControl({ minutes: minutes, increment: increment });
    if (!normalized) return false;
    rematchTimeControl = normalized;
    if (el.rematchSelectedTimeLabel) {
      el.rematchSelectedTimeLabel.textContent = 'Selected: ' + describeTimeControl(normalized);
    }
    el.rematchTimePresets.forEach(function (button) {
      const active = Number(button.dataset.rematchMin) === normalized.minutes &&
        Number(button.dataset.rematchInc) === normalized.increment;
      button.classList.toggle('active', active && button !== el.rematchCustomTimeButton);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (el.rematchCustomTimeButton) {
      const custom = ![ '1:0', '3:2', '5:0', '10:0', '15:10', '0:0' ].includes(
        normalized.minutes + ':' + normalized.increment
      );
      el.rematchCustomTimeButton.classList.toggle('active', custom);
      el.rematchCustomTimeButton.setAttribute('aria-pressed', custom ? 'true' : 'false');
    }
    return true;
  }

  const SoundFX = (function () {
    const fallbackNotes = {
      move: [440],
      capture: [220, 165],
      castle: [330, 440],
      check: [660, 880],
      gameOver: [523, 659, 784],
      chat: [740, 988],
      ping: [880, 1175]
    };
    let muted = storageGet('remoteChessMuted') === 'true';
    let audioContext = null;

    function context() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      if (!audioContext) audioContext = new AudioContextClass();
      if (audioContext.state === 'suspended') audioContext.resume().catch(function () {});
      return audioContext;
    }

    function play(name) {
      if (muted) return;
      const ctx = context();
      if (!ctx || ctx.state !== 'running') return;
      const notes = fallbackNotes[name] || fallbackNotes.move;
      notes.forEach(function (frequency, index) {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + index * 0.085;
        oscillator.type = name === 'check' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.10, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.18);
      });
    }

    function renderToggle() {
      if (!el.soundToggleButton) return;
      el.soundToggleButton.setAttribute('aria-pressed', muted ? 'false' : 'true');
      el.soundToggleButton.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
      el.soundToggleButton.title = muted ? 'Turn game sounds on' : 'Mute game sounds';
    }

    return {
      unlock: function () { if (!muted) context(); },
      toggle: function () {
        muted = !muted;
        storageSet('remoteChessMuted', muted ? 'true' : 'false');
        renderToggle();
        if (!muted) context();
        return muted;
      },
      renderToggle: renderToggle,
      playMove: function (move, isCheck) {
        if (!move) return;
        if (isCheck) play('check');
        else if (move.captured) play('capture');
        else if (move.flags && (move.flags.includes('k') || move.flags.includes('q'))) play('castle');
        else play('move');
      },
      playGameOver: function () { play('gameOver'); },
      playChatNotification: function () { play('chat'); },
      playPing: function () { play('ping'); }
    };
  }());


  function bounceElement(element) {
    if (!element) return;
    const feedbackTime = Date.now();
    explicitFeedbackAt.set(element, feedbackTime);
    if (activeFeedbackClickButton) {
      explicitFeedbackAt.set(activeFeedbackClickButton, feedbackTime);
    }
    element.classList.remove('action-bounce');
    // Restart the keyframe even when the same control is triggered repeatedly.
    void element.offsetWidth;
    element.classList.add('action-bounce');
    window.setTimeout(function () {
      element.classList.remove('action-bounce');
    }, 750);
  }

  function pingAndBounce(element) {
    const pingTime = Date.now();
    if (element) explicitPingAt.set(element, pingTime);
    if (activeFeedbackClickButton) explicitPingAt.set(activeFeedbackClickButton, pingTime);
    SoundFX.playPing();
    bounceElement(element);
  }

  const GameClock = (function () {
    let enabled = true;
    let baseMs = 3 * 60 * 1000;
    let incrementMs = 2 * 1000;
    let remaining = { w: baseMs, b: baseMs };
    let activeColor = 'w';
    let running = false;
    let timerId = null;
    let lastTick = 0;
    let timeoutHandler = function () {};

    function stopTimer() {
      running = false;
      if (timerId !== null) window.clearInterval(timerId);
      timerId = null;
    }

    function formatTime(ms) {
      const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
    }

    function renderOne(element, side) {
      if (!element) return;
      element.textContent = enabled ? formatTime(remaining[side]) : 'No clock';
      element.classList.toggle('active-turn', enabled && running && activeColor === side);
      element.classList.toggle('low-time', enabled && running && remaining[side] <= 10000);
      element.classList.toggle('disabled-clock', !enabled);
    }

    function render() {
      const mine = sideCode(myColour);
      const opponent = mine === 'w' ? 'b' : 'w';
      renderOne(el.playerClock, mine);
      renderOne(el.opponentClock, opponent);
    }

    function snapshotWithoutTick() {
      return {
        enabled: enabled,
        whiteMs: Math.max(0, Math.round(remaining.w)),
        blackMs: Math.max(0, Math.round(remaining.b)),
        activeColor: activeColor || 'w'
      };
    }

    function isValidState(state) {
      return !!state && typeof state === 'object' && state.enabled === enabled &&
        Number.isFinite(state.whiteMs) && Number.isFinite(state.blackMs) &&
        state.whiteMs >= 0 && state.blackMs >= 0 &&
        state.whiteMs <= baseMs + incrementMs * 600 &&
        state.blackMs <= baseMs + incrementMs * 600 &&
        (state.activeColor === 'w' || state.activeColor === 'b');
    }

    function tick() {
      if (!running || !enabled || !activeColor) return;
      const now = performance.now();
      const elapsed = Math.max(0, now - lastTick);
      lastTick = now;
      remaining[activeColor] -= elapsed;

      if (remaining[activeColor] <= 0) {
        const expiredColor = activeColor;
        remaining[expiredColor] = 0;
        stopTimer();
        render();
        timeoutHandler(expiredColor);
        return;
      }
      render();
    }

    function configure(control) {
      if (running) return false;
      enabled = control.minutes > 0;
      baseMs = control.minutes * 60 * 1000;
      incrementMs = control.increment * 1000;
      reset();
      return true;
    }

    function reset() {
      stopTimer();
      remaining = { w: baseMs, b: baseMs };
      activeColor = 'w';
      render();
    }

    function start(initialState) {
      stopTimer();
      if (gameOver) return false;
      if (!enabled) {
        remaining = { w: 0, b: 0 };
        activeColor = 'w';
        render();
        return true;
      }
      if (initialState && !isValidState(initialState)) return false;
      remaining = initialState ?
        { w: initialState.whiteMs, b: initialState.blackMs } :
        { w: baseMs, b: baseMs };
      activeColor = initialState ? initialState.activeColor : 'w';
      running = true;
      lastTick = performance.now();
      timerId = window.setInterval(tick, 100);
      render();
      return true;
    }

    function completeMove(movedColor) {
      if (!enabled) return snapshotWithoutTick();
      if (!running || activeColor !== movedColor) return null;
      remaining[movedColor] += incrementMs;
      activeColor = movedColor === 'w' ? 'b' : 'w';
      lastTick = performance.now();
      render();
      return snapshotWithoutTick();
    }

    function applyRemoteState(state) {
      if (gameOver) {
        stopTimer();
        render();
        return false;
      }
      if (!enabled) return !!state && state.enabled === false;
      if (!isValidState(state)) return false;
      stopTimer();
      remaining = { w: state.whiteMs, b: state.blackMs };
      activeColor = state.activeColor;
      running = true;
      lastTick = performance.now();
      timerId = window.setInterval(tick, 100);
      render();
      return true;
    }

    function applyFrozenState(state) {
      if (!enabled) return !!state && state.enabled === false;
      if (!isValidState(state)) return false;
      stopTimer();
      remaining = { w: state.whiteMs, b: state.blackMs };
      activeColor = state.activeColor;
      render();
      return true;
    }

    function setExpired(colour) {
      if (!enabled || (colour !== 'w' && colour !== 'b')) return false;
      stopTimer();
      remaining[colour] = 0;
      render();
      return true;
    }

    // A snapshot is read-only. Call tick() explicitly when a caller needs to
    // process a timeout; merely reading clock state must never end a game.
    function snapshot() {
      const state = snapshotWithoutTick();
      if (running && enabled) {
        const elapsed = Math.max(0, performance.now() - lastTick);
        state[activeColor === 'w' ? 'whiteMs' : 'blackMs'] =
          Math.max(0, Math.round(remaining[activeColor] - elapsed));
      }
      return state;
    }

    return {
      configure: configure,
      reset: reset,
      start: start,
      stop: stopTimer,
      tick: tick,
      completeMove: completeMove,
      applyRemoteState: applyRemoteState,
      applyFrozenState: applyFrozenState,
      setExpired: setExpired,
      canApplyRemoteState: isValidState,
      canApplyStateForControl: function (state, control) {
        if (!state || !control || typeof state !== 'object') return false;
        const expectedEnabled = control.minutes > 0;
        const maxMs = control.minutes * 60000 + control.increment * 1000 * 600;
        return state.enabled === expectedEnabled &&
          Number.isFinite(state.whiteMs) && Number.isFinite(state.blackMs) &&
          state.whiteMs >= 0 && state.blackMs >= 0 &&
          state.whiteMs <= maxMs && state.blackMs <= maxMs &&
          (state.activeColor === 'w' || state.activeColor === 'b');
      },
      snapshot: snapshot,
      render: render,
      setTimeoutHandler: function (handler) { timeoutHandler = handler; },
      isEnabled: function () { return enabled; },
      isRunning: function () { return running; }
    };
  }());


  function applyFinalClockPacket(packet) {
    if (!packet || typeof packet !== 'object') return;
    const control = normalizeTimeControl(packet.timeControl);
    if (control && (control.minutes !== selectedTimeControl.minutes ||
        control.increment !== selectedTimeControl.increment)) {
      GameClock.stop();
      if (!GameClock.configure(control)) return;
      selectedTimeControl = control;
      updateTimeControlUi();
    }
    if (GameClock.isEnabled() && GameClock.canApplyRemoteState(packet.clockState)) {
      GameClock.applyFrozenState(packet.clockState);
    }
  }

  el.playerID.textContent = playerId || 'Assigning your code…';
  GameClock.configure(selectedTimeControl);
  updateTimeControlUi();
  SoundFX.renderToggle();
  GameClock.setTimeoutHandler(onClockTimeout);

  function setConnectionStatus(message, kind) {
    el.connectionStatus.textContent = message;
    el.connectionStatus.classList.toggle('error', kind === 'error');
    el.connectionStatus.classList.toggle('success', kind === 'success');
    el.connectionPill.classList.toggle('connected', kind === 'success');
    el.connectionPill.classList.toggle('ready', kind === 'ready');
    el.connectionPillText.textContent = kind === 'success' ? 'Connected' : (kind === 'error' ? 'Connection issue' : (kind === 'ready' ? 'Ready to play' : 'Connecting…'));
  }

  function showToast(message, kind) {
    window.clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.toggle('error', kind === 'error');
    el.toast.classList.add('visible');
    toastTimer = window.setTimeout(function () { el.toast.classList.remove('visible'); }, 2600);
  }

  function addChatMessage(sender, message, type) {
    const welcome = el.chatLog.querySelector('.chat-welcome');
    if (welcome) welcome.remove();

    const item = document.createElement('div');
    item.className = 'chat-message' + (type === 'mine' ? ' mine' : '') + (type === 'system' ? ' system' : '');

    if (type !== 'system') {
      const meta = document.createElement('span');
      meta.className = 'message-meta';
      meta.textContent = sender + ' · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      item.appendChild(meta);
    }

    const body = document.createElement('span');
    body.className = 'message-body';
    body.textContent = message;
    item.appendChild(body);
    el.chatLog.appendChild(item);

    while (el.chatLog.children.length > 70) {
      el.chatLog.removeChild(el.chatLog.firstElementChild);
    }
    el.chatLog.scrollTop = el.chatLog.scrollHeight;
  }

  function recordCurrentMoveInChat() {
    if (currentPly <= lastChatMovePly) return;
    const history = game.history({ verbose: true });
    const move = history[currentPly - 1];
    if (!move) return;
    const sender = move.color === sideCode(myColour) ? 'You' : (opponentId || 'Your friend');
    addChatMessage('Remote Chess', sender + ' played ' + move.san + '.', 'system');
    lastChatMovePly = currentPly;
  }

  function renderFinalMoveList() {
    try {
      renderMoveList();
    } catch (error) {
      console.error('Could not render the final move list:', error);
    }
  }

  function renderGameOverCard(winner, message) {
    el.gameLayout.classList.add('game-over');
    if (el.gameOverIcon) {
      el.gameOverIcon.textContent = winner === 'draw' ? '🤝' : (winner === myColour ? '🏆' : '♟');
    }
    el.gameOverTitle.textContent =
      winner === 'draw' ? 'A friendly draw!' : (winner === myColour ? 'You did it!' : 'Good game!');
    el.gameOverMessage.textContent = message;
    el.moveCount.textContent = 'Game over';
    el.boardHint.textContent = 'That was a good game. Fancy another?';
    el.rematchButton.disabled = !(connection && connection.open && e2eeVerified);
    el.rematchStatus.textContent = '';
    presentGameOverCard();
  }

  function setE2eeBanner(state, message) {
    if (!el.e2eeStatusBanner) return;
    el.e2eeStatusBanner.className = 'e2ee-banner e2ee-' + state;
    el.e2eeStatusBanner.textContent = message;
  }

  function resetE2EETransport(preserveError) {
    e2eeGeneration += 1;
    if (e2eeSession) {
      try { e2eeSession.destroy(); } catch (error) {}
    }
    e2eeSession = null;
    e2eeInitPromise = null;
    e2eeVerified = false;
    e2eePeerHelloReceived = false;
    e2eePeerReady = false;
    e2eeLocalConfirmed = false;
    e2eePeerConfirmed = false;
    e2eeHelloSent = false;
    e2eeHelloSending = false;
    e2eeSendChain = Promise.resolve();
    e2eeReceiveChain = Promise.resolve();
    e2eePendingPackets = [];
    if (!preserveError) e2eeSecurityError = '';
    if (el.e2eeVerificationControls) el.e2eeVerificationControls.hidden = true;
    if (el.e2eeConfirmButton) el.e2eeConfirmButton.disabled = true;
  }

  function abortSecurityViolation(reason) {
    if (e2eeSecurityError) return;
    e2eeSecurityError = safeText(String(reason || 'Unknown security error'), 240);
    console.error('Remote Chess security abort:', e2eeSecurityError);
    e2eeVerified = false;
    e2eePendingPackets = [];
    matchPassphraseInMemory = '';
    const activeConnection = connection;
    const wasOpen = !!(activeConnection && activeConnection.open);
    if (e2eeSession) {
      try { e2eeSession.destroy(); } catch (error) {}
      e2eeSession = null;
    }
    setE2eeBanner('error', 'Connection terminated: ' + e2eeSecurityError);
    if (activeConnection) {
      try { activeConnection.close(); } catch (error) {}
    }

    // Pre-open transports are not guaranteed to emit a close event.
    if (!wasOpen) {
      clearConnectionAttemptTimer();
      clearNativeFallbackWaitTimer();
      nativeFallbackPending = null;
      if (activeConnection && activeConnection.isNativeFallback) {
        nativeConnections.delete(activeConnection.nativeConnectionId);
      }
      if (connection === activeConnection) {
        connection = null;
        connectionRole = null;
      }
      resetE2EETransport(true);
      gameSyncReady = false;
      stopResumeRetryLoop();
      stopMoveRetryLoop();
      stopHandshakeRetry();
      pendingChallenge = null;
      incomingChallenge = null;
      if (el.incomingChallengePrompt) el.incomingChallengePrompt.hidden = true;
      if (el.connectButton) el.connectButton.disabled = false;

      if (gameId && gameStarted && !gameOver) {
        showConnectView();
        el.toConnectID.value = opponentId;
        el.toConnectID.readOnly = true;
        if (el.matchPassphrase) {
          el.matchPassphrase.value = '';
          el.matchPassphrase.focus();
        }
        if (el.boardHint) {
          el.boardHint.textContent = 'Your game remains in this tab’s memory. Re-enter the shared passphrase to reconnect.';
        }
      } else {
        showConnectView();
        if (el.matchPassphrase) el.matchPassphrase.value = '';
      }
      updatePreGameControls();
      updateControlAvailability();
    }
    setConnectionStatus('The encrypted connection failed verification. Reconnect and compare the safety code again.', 'error');
  }

  function getActiveMatchPassphrase() {
    const entered = el.matchPassphrase ? el.matchPassphrase.value.trim() : '';
    if (entered.length > 0) {
      if (entered.length >= 12) matchPassphraseInMemory = entered;
      return entered;
    }
    return matchPassphraseInMemory;
  }

  function beginE2EEHandshake(conn) {
    resetE2EETransport(false);
    const generation = e2eeGeneration;
    const passphrase = getActiveMatchPassphrase();
    if (passphrase.length < 12) {
      abortSecurityViolation('Enter the same passphrase (at least 12 characters) on both devices before connecting.');
      return;
    }
    if (!window.ChessE2EE || typeof window.ChessE2EE.createSession !== 'function') {
      abortSecurityViolation('The local E2EE engine did not load.');
      return;
    }
    setE2eeBanner('pending', 'Establishing encrypted link…');
    e2eeInitPromise = window.ChessE2EE.createSession(passphrase).then(function (session) {
      if (generation !== e2eeGeneration || connection !== conn) {
        session.destroy();
        return null;
      }
      e2eeSession = session;
      if (conn.open) sendE2EEHello(conn, generation);
      return session;
    }).catch(function (error) {
      if (connection !== conn || generation !== e2eeGeneration) return null;
      abortSecurityViolation(error && error.message ? error.message : 'Could not initialize Web Crypto.');
      return null;
    });
  }

  function sendE2EEHello(conn, generation) {
    if (e2eeHelloSent || e2eeHelloSending) return;
    const currentGeneration = typeof generation === 'number' ? generation : e2eeGeneration;
    const sessionPromise = e2eeInitPromise;
    e2eeHelloSending = true;
    Promise.resolve(sessionPromise).then(function (session) {
      if (!session || currentGeneration !== e2eeGeneration ||
          connection !== conn || !conn.open || e2eeHelloSent) {
        if (currentGeneration === e2eeGeneration) e2eeHelloSending = false;
        return;
      }
      conn.send({ type: 'e2ee-hello', pub: session.getPublicKeyBase64() });
      e2eeHelloSent = true;
      e2eeHelloSending = false;
    }).catch(function (error) {
      if (connection !== conn || currentGeneration !== e2eeGeneration) return;
      e2eeHelloSending = false;
      abortSecurityViolation(error && error.message ? error.message : 'Could not send ECDH hello.');
    });
  }

  function sendEncryptedHandshakePacket(packet, conn) {
    const activeConnection = conn || connection;
    const generation = e2eeGeneration;
    const activeSession = e2eeSession;
    e2eeSendChain = e2eeSendChain.then(async function () {
      if (!activeConnection || connection !== activeConnection || !activeConnection.open ||
          generation !== e2eeGeneration || !activeSession || !activeSession.isReady()) return;
      const envelope = await activeSession.encryptPacket(packet);
      if (connection === activeConnection && activeConnection.open && generation === e2eeGeneration) {
        activeConnection.send(envelope);
      }
    }).catch(function (error) {
      if (connection !== activeConnection || generation !== e2eeGeneration) return;
      abortSecurityViolation('Encryption failed: ' + (error && error.message ? error.message : 'unknown error'));
    });
    return e2eeSendChain;
  }

  function queueEncryptedApplicationPacket(packet, conn) {
    const activeConnection = conn || connection;
    const generation = e2eeGeneration;
    const activeSession = e2eeSession;
    e2eeSendChain = e2eeSendChain.then(async function () {
      if (!activeConnection || connection !== activeConnection || !activeConnection.open ||
          generation !== e2eeGeneration || !e2eeVerified || !activeSession) return;
      const envelope = await activeSession.encryptPacket(packet);
      if (connection === activeConnection && activeConnection.open && generation === e2eeGeneration && e2eeVerified) {
        activeConnection.send(envelope);
      }
    }).catch(function (error) {
      if (connection !== activeConnection || generation !== e2eeGeneration) return;
      abortSecurityViolation('Encrypted send failed: ' + (error && error.message ? error.message : 'unknown error'));
    });
    return e2eeSendChain;
  }

  function flushE2EEQueue() {
    if (!e2eeVerified || !connection || !connection.open) return Promise.resolve();
    const activeConnection = connection;
    const queued = e2eePendingPackets.splice(0, e2eePendingPackets.length);
    queued.forEach(function (packet) {
      queueEncryptedApplicationPacket(packet, activeConnection);
    });
    setE2eeBanner('verified', 'Verified & encrypted');
    return e2eeSendChain;
  }

  function startPendingChallengeTimeout(conn) {
    clearConnectionAttemptTimer();
    if (!conn || connection !== conn || !conn.open ||
        connectionRole !== 'outgoing' || !pendingChallenge || !e2eeVerified) return;

    connectionAttemptTimer = window.setTimeout(function () {
      if (connection === conn && pendingChallenge && e2eeVerified) {
        failPendingConnection(
          conn,
          'Your friend did not respond to the challenge. You can send another one.'
        );
      }
    }, 60000);
  }

  function resumeMatchAfterE2EE() {
    if (!connection || !connection.open || !e2eeVerified) return;

    if (gameOver && gameId && completedGameId === gameId &&
        completedOpponentId === opponentId && gameResult) {
      el.rematchButton.disabled = false;
      el.rematchStatus.textContent = '';
      setConnectionStatus('Connected securely.', 'success');
      sendPacket({
        type: 'resume-rejected',
        gameId: gameId,
        reason: 'game-ended',
        winner: gameResult.winner,
        resultType: gameResult.resultType || 'external',
        message: gameResult.message,
        fen: game.fen(),
        history: game.history(),
        currentPly: currentPly,
        timeControl: { minutes: selectedTimeControl.minutes, increment: selectedTimeControl.increment },
        clockState: GameClock.snapshot()
      });
      return;
    }

    if (gameId && gameStarted && !gameOver && opponentId === connection.peer) {
      setConnectionStatus('Syncing board and clocks…', 'ready');
      if (el.boardHint) el.boardHint.textContent = 'Syncing board and clocks…';
      startResumeRetryLoop();
      flushPendingMovePackets();
      startMoveRetryLoop();
      updateControlAvailability();
    }
  }

  function completeE2EEVerification() {
    if (e2eeVerified || !e2eeLocalConfirmed || !e2eePeerConfirmed || !e2eePeerReady) return;
    e2eeVerified = true;
    if (el.matchPassphrase) el.matchPassphrase.value = '';
    if (el.e2eeVerificationControls) el.e2eeVerificationControls.hidden = true;
    if (el.e2eeSafetyCode) el.e2eeSafetyCode.textContent = '----';
    if (el.e2eeConfirmButton) el.e2eeConfirmButton.disabled = true;
    const verifiedConnection = connection;
    flushE2EEQueue().then(function () {
      startPendingChallengeTimeout(verifiedConnection);
    });
    resumeMatchAfterE2EE();
    updateControlAvailability();
  }

  async function handleEncryptedTransport(conn, rawPacket, generation) {
    const currentGeneration = typeof generation === 'number' ? generation : e2eeGeneration;
    if (connection !== conn || currentGeneration !== e2eeGeneration) return;
    if (!rawPacket || typeof rawPacket !== 'object') throw new Error('Malformed data-channel packet');
    const sessionPromise = e2eeInitPromise;
    const session = await sessionPromise;
    if (connection !== conn || currentGeneration !== e2eeGeneration) return;
    if (!session) throw new Error('E2EE session initialization failed');

    if (rawPacket.type === 'e2ee-hello') {
      if (e2eePeerHelloReceived || e2eeVerified) throw new Error('Duplicate ECDH hello rejected');
      const safetyCode = await session.establish(rawPacket.pub);
      if (connection !== conn || currentGeneration !== e2eeGeneration) return;
      e2eePeerHelloReceived = true;
      if (el.e2eeSafetyCode) el.e2eeSafetyCode.textContent = safetyCode;
      if (el.e2eeVerificationControls) el.e2eeVerificationControls.hidden = false;
      setE2eeBanner('pending', 'Compare the safety code with your friend.');
      await sendEncryptedHandshakePacket({ type: 'e2ee-ready' }, conn);
      if (connection !== conn || currentGeneration !== e2eeGeneration) return;
      return;
    }

    if (rawPacket.type !== 'e2ee-msg') {
      throw new Error('Rejected unencrypted game packet: ' + safeText(rawPacket.type || 'unknown', 40));
    }
    let packet;
    try {
      packet = await session.decryptPacket(rawPacket);
    } catch (error) {
      if (connection !== conn || currentGeneration !== e2eeGeneration) return;
      throw new Error(e2eePeerReady ?
        'Encrypted packet authentication or sequence check failed' :
        'Passphrase mismatch or tampered key-confirmation packet');
    }
    if (connection !== conn || currentGeneration !== e2eeGeneration) return;
    if (!packet || typeof packet !== 'object' || typeof packet.type !== 'string') {
      throw new Error('Malformed decrypted packet');
    }
    if (packet.type === 'e2ee-ready') {
      if (!e2eePeerHelloReceived || e2eePeerReady) throw new Error('Unexpected E2EE key confirmation');
      e2eePeerReady = true;
      if (el.e2eeConfirmButton) el.e2eeConfirmButton.disabled = false;
      setE2eeBanner('pending', 'Passphrase matched. Confirm safety code.');
      return;
    }
    if (packet.type === 'e2ee-confirm') {
      if (!e2eePeerReady || e2eePeerConfirmed) throw new Error('Unexpected safety-code confirmation');
      e2eePeerConfirmed = true;
      completeE2EEVerification();
      if (!e2eeVerified) {
        setE2eeBanner('pending', 'Your friend confirmed the safety code. Waiting for your confirmation.');
      }
      return;
    }
    if (!e2eeVerified) throw new Error('Received game data before both players verified the safety code');
    handlePacket(packet);
  }

  function confirmE2EESafetyCode() {
    if (!e2eePeerReady || !e2eeSession || !e2eeSession.isReady() || e2eeLocalConfirmed) return;
    e2eeLocalConfirmed = true;
    if (el.e2eeConfirmButton) el.e2eeConfirmButton.disabled = true;
    setE2eeBanner('pending', 'You confirmed the safety code. Waiting for your friend to confirm…');
    sendEncryptedHandshakePacket({ type: 'e2ee-confirm' }, connection);
    completeE2EEVerification();
  }

  function sendPacket(packet) {
    if (!connection || !connection.open) {
      showToast('Your connection is not ready yet.', 'error');
      return false;
    }
    if (!e2eeVerified) {
      if (e2eePendingPackets.length >= MAX_E2EE_PENDING_PACKETS) {
        abortSecurityViolation('Too many messages were queued while encryption was unverified');
        return false;
      }
      e2eePendingPackets.push(packet);
      return true;
    }
    queueEncryptedApplicationPacket(packet, connection);
    return true;
  }

  function stopGameEndRetry() {
    if (gameEndRetryTimer !== null) {
      window.clearInterval(gameEndRetryTimer);
      gameEndRetryTimer = null;
    }
    pendingGameEndPacket = null;
    gameEndRetryAttempts = 0;
  }

  function startGameEndRetry(packet) {
    stopGameEndRetry();
    pendingGameEndPacket = packet;
    sendPacket(packet);
    gameEndRetryTimer = window.setInterval(function () {
      if (!pendingGameEndPacket || gameEndRetryAttempts >= MAX_GAME_END_RETRIES) {
        stopGameEndRetry();
        return;
      }
      gameEndRetryAttempts += 1;
      if (connection && connection.open) sendPacket(pendingGameEndPacket);
    }, GAME_END_RETRY_INTERVAL_MS);
  }

  function acknowledgeGameEnd(packet) {
    if (!packet || !pendingGameEndPacket ||
        packet.gameId !== pendingGameEndPacket.gameId ||
        packet.currentPly !== pendingGameEndPacket.currentPly ||
        packet.winner !== pendingGameEndPacket.winner) return;
    stopGameEndRetry();
  }

  function adjustedClockState(state, capturedAt) {
    if (!state || state.enabled !== true) return state;
    const elapsed = Number.isFinite(capturedAt) ?
      Math.max(0, Date.now() - capturedAt) : 0;
    const adjusted = Object.assign({}, state);
    const activeKey = state.activeColor === 'w' ? 'whiteMs' : 'blackMs';
    adjusted[activeKey] = Math.max(0, adjusted[activeKey] - elapsed);
    return adjusted;
  }

  function createGameSnapshot() {
    const clockState = GameClock.snapshot();
    return {
      version: GAME_SESSION_VERSION,
      gameId: gameId,
      opponentId: opponentId,
      myColour: myColour,
      timeControl: {
        minutes: selectedTimeControl.minutes,
        increment: selectedTimeControl.increment
      },
      gameStarted: gameStarted,
      gameOver: gameOver,
      result: gameOver && gameResult ? {
        winner: gameResult.winner,
        resultType: gameResult.resultType || 'external'
      } : null,
      fen: game.fen(),
      history: game.history(),
      currentPly: currentPly,
      clockState: clockState,
      clockCapturedAt: Date.now()
    };
  }

  function validateGameSnapshot(snapshot, expectedOpponentId) {
    if (!snapshot || typeof snapshot !== 'object' ||
        snapshot.version !== GAME_SESSION_VERSION ||
        typeof snapshot.gameId !== 'string' ||
        !/^[A-Za-z0-9_-]{8,140}$/.test(snapshot.gameId) ||
        typeof snapshot.opponentId !== 'string' ||
        !/^[A-Za-z0-9]{1,64}$/.test(snapshot.opponentId) ||
        // A saved game of our own names the friend as opponent; a snapshot
        // sent by the friend names us.
        (expectedOpponentId ? snapshot.opponentId !== expectedOpponentId :
          snapshot.opponentId === playerId) ||
        !['white', 'black'].includes(snapshot.myColour) ||
        typeof snapshot.fen !== 'string' || snapshot.fen.length > 120 ||
        !Array.isArray(snapshot.history) || snapshot.history.length > 600 ||
        snapshot.currentPly !== snapshot.history.length ||
        typeof snapshot.gameStarted !== 'boolean' ||
        typeof snapshot.gameOver !== 'boolean') return null;

    const activeSnapshot = snapshot.gameStarted === true && snapshot.gameOver === false;
    const terminalSnapshot = snapshot.gameStarted === false && snapshot.gameOver === true &&
      snapshot.result && ['white', 'black', 'draw'].includes(snapshot.result.winner) &&
      ['position-terminal', 'external', 'timeout', 'resignation', 'draw-agreement'].includes(snapshot.result.resultType);
    if (!activeSnapshot && !terminalSnapshot) return null;

    const control = normalizeTimeControl(snapshot.timeControl);
    if (!control) return null;
    const replacement = new Chess();
    for (const san of snapshot.history) {
      if (typeof san !== 'string' || san.length > 20 || !replacement.move(san)) return null;
    }
    if (replacement.fen() !== snapshot.fen) return null;
    const terminalResult = getTerminalResult(replacement);
    if (activeSnapshot && terminalResult) return null;
    if (terminalSnapshot && terminalResult && terminalResult.winner !== snapshot.result.winner) return null;

    const clock = snapshot.clockState;
    if (!clock || typeof clock !== 'object' ||
        clock.enabled !== (control.minutes > 0) ||
        (clock.activeColor !== 'w' && clock.activeColor !== 'b') ||
        !Number.isFinite(clock.whiteMs) || !Number.isFinite(clock.blackMs) ||
        clock.whiteMs < 0 || clock.blackMs < 0 ||
        (activeSnapshot && clock.enabled && clock.activeColor !== replacement.turn())) return null;
    const maxClockMs = control.minutes * 60000 + control.increment * 1000 * 600;
    if (clock.whiteMs > maxClockMs || clock.blackMs > maxClockMs) return null;

    const pending = activeSnapshot && Array.isArray(snapshot.pendingMoves) ?
      snapshot.pendingMoves.filter(function (packet) {
        return packet && packet.type === 'move' &&
          packet.gameId === snapshot.gameId &&
          Number.isInteger(packet.ply) &&
          packet.ply === snapshot.currentPly &&
          packet.moveId === snapshot.gameId + ':' + packet.ply &&
          typeof packet.from === 'string' && /^[a-h][1-8]$/.test(packet.from) &&
          typeof packet.to === 'string' && /^[a-h][1-8]$/.test(packet.to) &&
          ['q', 'r', 'b', 'n'].includes(packet.promotion) &&
          packet.clockState && typeof packet.clockState === 'object' &&
          packet.clockState.enabled === clock.enabled &&
          Number.isFinite(packet.clockState.whiteMs) &&
          Number.isFinite(packet.clockState.blackMs) &&
          packet.clockState.whiteMs >= 0 && packet.clockState.blackMs >= 0 &&
          (packet.clockState.activeColor === 'w' || packet.clockState.activeColor === 'b') &&
          (!clock.enabled || packet.clockState.activeColor === (packet.ply % 2 === 1 ? 'b' : 'w'));
      }).slice(0, 30) : [];

    return {
      game: replacement,
      timeControl: control,
      pendingMoves: pending,
      isTerminal: !!terminalSnapshot,
      terminalResult: terminalResult,
      result: terminalSnapshot ? snapshot.result : null
    };
  }

  function stopSessionPersistence() {
    if (sessionPersistenceTimer !== null) {
      window.clearInterval(sessionPersistenceTimer);
      sessionPersistenceTimer = null;
    }
  }

  function startSessionPersistence() {
    if (!gameStarted || gameOver || !gameId || !opponentId || sessionPersistenceTimer !== null) return;
    sessionPersistenceTimer = window.setInterval(function () {
      if (gameStarted && !gameOver && gameId) persistGameSession();
      else stopSessionPersistence();
    }, 1000);
  }

  function stopMoveRetryLoop() {
    if (moveRetryTimer !== null) {
      window.clearInterval(moveRetryTimer);
      moveRetryTimer = null;
    }
  }

  function stopResumeRetryLoop() {
    if (resumeRetryTimer !== null) {
      window.clearInterval(resumeRetryTimer);
      resumeRetryTimer = null;
    }
  }

  function stopHandshakeRetry() {
    if (handshakeRetryTimer !== null) {
      window.clearInterval(handshakeRetryTimer);
      handshakeRetryTimer = null;
    }
    handshakeRetryPacket = null;
  }

  function sendHandshakeWithRetry(packet) {
    stopHandshakeRetry();
    if (!sendPacket(packet)) return false;
    handshakeRetryPacket = Object.assign({}, packet);
    handshakeRetryTimer = window.setInterval(function () {
      if (!connection || !connection.open || isRoomResetting) {
        stopHandshakeRetry();
        return;
      }
      const current = handshakeRetryPacket;
      if (!current) {
        stopHandshakeRetry();
        return;
      }
      let waiting = false;
      if (current.type === 'ready') {
        waiting = !gameStarted && !gameOver && activeMatchToken === current.matchToken;
      } else if (current.type === 'rematch-ready') {
        waiting = !gameStarted && !gameOver && gameId === current.gameId &&
          lastRematchId === current.requestId;
      } else if (current.type === 'game-start') {
        waiting = gameStarted && !gameOver && gameId === current.gameId &&
          activeMatchToken === current.matchToken;
      }
      if (!waiting) {
        stopHandshakeRetry();
        return;
      }
      if (current.type === 'game-start' && currentPly === 0) {
        const snapshot = GameClock.snapshot();
        if (snapshot && snapshot.activeColor === 'w') {
          current.clockState = snapshot;
          current.clockCapturedAt = Date.now();
        }
      }
      sendPacket(current);
    }, 1000);
    return true;
  }

  function sendResumeSnapshot() {
    if (!connection || !connection.open || !gameId || !gameStarted || gameOver || gameSyncReady) return false;
    sendPacket({
      type: 'resume',
      protocol: 4,
      gameId: gameId,
      senderColour: myColour,
      snapshot: createGameSnapshot()
    });
    return true;
  }

  function startResumeRetryLoop() {
    stopResumeRetryLoop();
    if (!gameId || !gameStarted || gameOver || gameSyncReady) return;
    sendResumeSnapshot();
    resumeRetryTimer = window.setInterval(function () {
      if (gameSyncReady || !connection || !connection.open) {
        stopResumeRetryLoop();
        return;
      }
      sendResumeSnapshot();
      sendPacket({ type: 'sync-request', gameId: gameId });
    }, 1200);
  }

  function flushPendingMovePackets() {
    if (!connection || !connection.open || pendingMovePackets.length === 0) return;
    // Retries preserve the exact post-move clock snapshot captured with the move.
    pendingMovePackets.forEach(function (packet) {
      if (packet.gameId !== gameId) return;
      sendPacket(packet);
    });
  }

  function startMoveRetryLoop() {
    if (moveRetryTimer !== null || pendingMovePackets.length === 0) return;
    moveRetryTimer = window.setInterval(function () {
      if (pendingMovePackets.length === 0) {
        stopMoveRetryLoop();
        return;
      }
      flushPendingMovePackets();
    }, MOVE_RETRY_INTERVAL_MS);
  }

  function persistGameSession() {
    if (zeroTraceModeActive) {
      savedGameSession = null;
      return false;
    }
    // Tick explicitly before reading or writing a recovery snapshot. snapshot()
    // itself is now pure and cannot fire timeout handling as a side effect.
    if (gameStarted && !gameOver && GameClock.isRunning()) GameClock.tick();
    if (!gameId || !opponentId || !gameStarted || gameOver) {
      storageRemove(GAME_SESSION_STORAGE_KEY);
      savedGameSession = null;
      return false;
    }
    try {
      const snapshot = createGameSnapshot();
      if (!gameId || !gameStarted || gameOver) {
        storageRemove(GAME_SESSION_STORAGE_KEY);
        savedGameSession = null;
        return false;
      }
      snapshot.pendingMoves = pendingMovePackets.slice(0, 30);
      const stored = storageSet(GAME_SESSION_STORAGE_KEY, JSON.stringify(snapshot));
      if (!stored) {
        savedGameSession = null;
        return false;
      }
      savedGameSession = snapshot;
      return true;
    } catch (error) {
      console.error('Could not persist the current chess game:', error);
      return false;
    }
  }

  function clearActiveGameSession() {
    stopSessionPersistence();
    stopMoveRetryLoop();
    stopResumeRetryLoop();
    stopHandshakeRetry();
    automaticReconnectAttempts = 0;
    if (automaticReconnectTimer !== null) {
      window.clearTimeout(automaticReconnectTimer);
      automaticReconnectTimer = null;
    }
    try { storageRemove(GAME_SESSION_STORAGE_KEY); } catch (error) {}
    gameId = '';
    gameSyncReady = false;
    savedGameSession = null;
    pendingMovePackets = [];
    gameResult = null;
    activeMatchToken = null;
    completedGameId = null;
    completedOpponentId = null;
  }

  function restoreGameSnapshot(snapshot, perspective) {
    const validated = validateGameSnapshot(
      snapshot,
      perspective === 'remote' ? playerId : null
    );
    if (!validated) return null;

    const restoredClock = perspective === 'local' ?
      adjustedClockState(snapshot.clockState, snapshot.clockCapturedAt) :
      snapshot.clockState;
    const activeClockKey = restoredClock.activeColor === 'w' ? 'whiteMs' : 'blackMs';
    const offlineClockExpired = perspective === 'local' && !validated.isTerminal &&
      restoredClock.enabled === true && restoredClock[activeClockKey] <= 0;
    const shouldFreezeClock = validated.isTerminal || offlineClockExpired;
    const previousControl = selectedTimeControl;
    GameClock.stop();
    if (!GameClock.configure(validated.timeControl) ||
        !(shouldFreezeClock ? GameClock.applyFrozenState(restoredClock) : GameClock.start(restoredClock))) {
      GameClock.stop();
      GameClock.configure(previousControl);
      return null;
    }

    // Commit the validated snapshot only after its clock has been configured.
    // An offline-expired clock is deliberately held until the peer reconciles.
    game = validated.game;
    gameId = snapshot.gameId;
    lastRematchId = gameId.indexOf('rematch-') === 0 ? gameId.slice(8) : null;
    activeMatchToken = lastRematchId;
    opponentId = perspective === 'remote' ?
      ((connection && connection.peer) || opponentId) : snapshot.opponentId;
    myColour = perspective === 'remote' ? otherColour(snapshot.myColour) : snapshot.myColour;
    selectedTimeControl = validated.timeControl;
    currentPly = snapshot.history.length;
    gameStarted = !validated.isTerminal;
    gameOver = false;
    gameSyncReady = false;
    gameResult = null;
    clockAwaitingReconciliation = offlineClockExpired;
    pendingMovePackets = perspective === 'local' ? validated.pendingMoves : [];
    lastMove = null;
    selectedSquare = null;
    pendingPremove = null;
    const verboseHistory = game.history({ verbose: true });
    const latestMove = verboseHistory.length ? verboseHistory[verboseHistory.length - 1] : null;
    if (latestMove) lastMove = { from: latestMove.from, to: latestMove.to };

    updateTimeControlUi();
    savedGameSession = snapshot;
    return {
      isTerminal: validated.isTerminal,
      terminalResult: validated.isTerminal ? getTerminalResult(game) : validated.terminalResult,
      result: validated.result,
      clockExpiredOffline: offlineClockExpired
    };
  }

  function isHistoryPrefix(prefix, complete) {
    if (prefix.length > complete.length) return false;
    for (let index = 0; index < prefix.length; index += 1) {
      if (prefix[index] !== complete[index]) return false;
    }
    return true;
  }

  function sameHistory(first, second) {
    return first.length === second.length && isHistoryPrefix(first, second);
  }

  function applyRemoteGameSnapshot(snapshot, senderColour) {
    const validated = validateGameSnapshot(snapshot, playerId);
    if (!validated || snapshot.gameId !== gameId) return 'invalid';

    const localHistory = game.history();
    const remoteHistory = snapshot.history;
    const remoteIsNewer = remoteHistory.length > localHistory.length &&
      isHistoryPrefix(localHistory, remoteHistory);
    const localIsNewer = localHistory.length > remoteHistory.length &&
      isHistoryPrefix(remoteHistory, localHistory);
    const historiesMatch = sameHistory(localHistory, remoteHistory);

    if (gameOver) {
      return validated.isTerminal && gameResult &&
        gameResult.winner === validated.result.winner && historiesMatch ? 'same' : 'conflict';
    }

    const authoritativeConflict = !remoteIsNewer && !localIsNewer &&
      !historiesMatch && senderColour === 'white' && myColour === 'black';
    const terminalCanBeAdopted = validated.isTerminal && !localIsNewer &&
      (remoteIsNewer || historiesMatch || authoritativeConflict);
    if (!remoteIsNewer && !historiesMatch && !localIsNewer && !authoritativeConflict) {
      return 'conflict';
    }
    if (validated.isTerminal && !terminalCanBeAdopted) return 'conflict';

    const remoteGameIsRunning = snapshot.gameStarted === true && snapshot.gameOver !== true;
    const shouldAdoptRemote = remoteIsNewer || authoritativeConflict || terminalCanBeAdopted;
    const shouldAdoptRemoteLifecycle = remoteGameIsRunning && !gameStarted && historiesMatch;
    const shouldAdoptRemoteClock = validated.isTerminal || (remoteGameIsRunning &&
      (shouldAdoptRemote || shouldAdoptRemoteLifecycle || clockAwaitingReconciliation ||
        (historiesMatch && senderColour === 'white' && myColour === 'black')));

    if (!GameClock.canApplyStateForControl(snapshot.clockState, validated.timeControl)) return 'invalid';

    const sameControl = selectedTimeControl.minutes === validated.timeControl.minutes &&
      selectedTimeControl.increment === validated.timeControl.increment;
    if (shouldAdoptRemoteClock && (!sameControl ||
        !(validated.isTerminal ? GameClock.canApplyRemoteState(snapshot.clockState) :
          GameClock.canApplyRemoteState(snapshot.clockState)))) {
      GameClock.stop();
      if (!GameClock.configure(validated.timeControl)) return 'invalid';
    }

    if (shouldAdoptRemote) {
      cancelActiveBoardInteractions();
      game = validated.game;
      currentPly = remoteHistory.length;
      selectedTimeControl = validated.timeControl;
      gameStarted = remoteGameIsRunning;
      pendingPremove = null;
      selectedSquare = null;
      const verboseHistory = game.history({ verbose: true });
      const latestMove = verboseHistory.length ? verboseHistory[verboseHistory.length - 1] : null;
      lastMove = latestMove ? { from: latestMove.from, to: latestMove.to } : null;
      if (remoteIsNewer && latestMove) SoundFX.playMove(latestMove, game.in_check());
    } else if (shouldAdoptRemoteLifecycle) {
      gameStarted = true;
      selectedTimeControl = validated.timeControl;
    }

    if (shouldAdoptRemoteClock) {
      const clockApplied = validated.isTerminal ?
        GameClock.applyFrozenState(snapshot.clockState) :
        GameClock.applyRemoteState(snapshot.clockState);
      if (!clockApplied) return 'invalid';
      clockAwaitingReconciliation = false;
    }

    drawOfferSent = false;
    drawOfferSentPly = null;
    incomingDrawOffer = false;
    incomingDrawOfferPly = null;
    resumeRejectedSyncCount = 0;
    el.drawPrompt.hidden = true;
    const detectedTerminal = getTerminalResult();

    if (validated.isTerminal) {
      const winner = validated.result.winner;
      const message = getLocalResultMessage(winner, detectedTerminal, validated.result.resultType);
      finishGame(winner, message, false, true, validated.result.resultType || 'external');
      try {
        if (board) setBoardPosition(game.fen(), false);
        updateHighlights();
      } catch (error) {
        console.error('Could not render the restored terminal position:', error);
      }
      return 'terminal';
    }
    setBoardPosition(game.fen(), !game.in_check());
    updateHighlights();
    updateGameUi();
    if (detectedTerminal) {
      // A valid active snapshot should not end in a terminal board; request
      // authoritative final-state data rather than silently ending locally.
      return 'invalid';
    }
    persistGameSession();
    return shouldAdoptRemote ? 'remote-newer' : (localIsNewer ? 'local-newer' : 'same');
  }

  function handleResumePacket(packet, isResponse) {
    const snapshot = packet && packet.snapshot;
    const senderColour = packet && packet.senderColour;
    if (!snapshot || !['white', 'black'].includes(senderColour) ||
        snapshot.myColour !== senderColour || packet.gameId !== snapshot.gameId) return;

    if (gameOver && gameId && packet.gameId === gameId) {
      sendPacket({
        type: 'resume-rejected',
        gameId: gameId,
        reason: 'game-ended',
        winner: gameResult ? gameResult.winner : 'draw',
        resultType: gameResult ? gameResult.resultType : 'external',
        message: gameResult ? gameResult.message : 'This game has already ended.',
        fen: game.fen(),
        history: game.history(),
        currentPly: currentPly,
        timeControl: { minutes: selectedTimeControl.minutes, increment: selectedTimeControl.increment },
        clockState: GameClock.snapshot()
      });
      return;
    }

    if (!gameId) {
      const restored = restoreGameSnapshot(snapshot, 'remote');
      if (!restored) {
        sendPacket({ type: 'resume-rejected', gameId: packet.gameId, reason: 'invalid-snapshot' });
        return;
      }
      setConnectedUi(true);
      showGameView();
      updateHighlights();
      updateGameUi();
      if (restored.isTerminal) {
        finishGame(restored.result.winner,
          getLocalResultMessage(restored.result.winner, restored.terminalResult, restored.result.resultType),
          false, true, restored.result.resultType || 'external');
        return;
      }
      if (gameOver) return;
      persistGameSession();
    } else if (packet.gameId !== gameId || senderColour === myColour) {
      sendPacket({ type: 'resume-rejected', gameId: packet.gameId, reason: 'different-game' });
      return;
    } else {
      const status = applyRemoteGameSnapshot(snapshot, senderColour);
      if (status === 'conflict' || status === 'invalid') {
        gameSyncReady = false;
        startResumeRetryLoop();
        sendPacket({ type: 'sync-request', gameId: gameId });
        return;
      }
      if (isResponse && status === 'local-newer') {
        sendPacket({ type: 'state', gameId: gameId, snapshot: createGameSnapshot() });
      }
      if (status === 'terminal' || gameOver) {
        const wasSynced = gameSyncReady;
        gameSyncReady = true;
        stopResumeRetryLoop();
        if (!wasSynced) {
          setConnectionStatus('Connected securely.', 'success');
          addChatMessage('Remote Chess', 'Reconnected securely. Board and clocks synced.', 'system');
        }
        updateControlAvailability();
        return;
      }
    }

    if (!isResponse) {
      sendPacket({
        type: 'resume-state',
        protocol: 4,
        gameId: gameId,
        senderColour: myColour,
        snapshot: createGameSnapshot()
      });
    }
    if (!gameStarted && !gameOver && lastRematchId) {
      sendHandshakeWithRetry({ type: 'rematch-ready', protocol: 4, gameId: gameId, requestId: lastRematchId });
    }
    const wasSynced = gameSyncReady;
    gameSyncReady = true;
    stopResumeRetryLoop();
    if (!wasSynced) {
      setConnectionStatus('Connected securely.', 'success');
      addChatMessage('Remote Chess', 'Reconnected securely. Board and clocks synced.', 'system');
    }
    flushPendingMovePackets();
    startMoveRetryLoop();
    if (gameStarted && !gameOver) {
      startSessionPersistence();
      tryExecutePendingPremove();
    }
    updateControlAvailability();
  }

  function restoreSavedGame() {
    if (zeroTraceModeActive) return false;
    let snapshot = null;
    try {
      const raw = storageGet(GAME_SESSION_STORAGE_KEY);
      if (raw) snapshot = JSON.parse(raw);
    } catch (error) {
      console.warn('Could not read the saved chess game:', error);
    }
    if (!snapshot) return false;

    const restored = restoreGameSnapshot(snapshot, 'local');
    if (!restored) {
      storageRemove(GAME_SESSION_STORAGE_KEY);
      return false;
    }

    setConnectedUi(false);
    showGameView();
    el.toConnectID.value = opponentId;
    el.connectButton.disabled = false;
    updateHighlights();
    updateGameUi();
    if (restored.isTerminal) {
      finishGame(restored.result.winner,
        getLocalResultMessage(restored.result.winner, restored.terminalResult, restored.result.resultType),
        false, true, restored.result.resultType || 'external');
      return true;
    }
    if (gameOver || !gameStarted) {
      stopSessionPersistence();
      stopMoveRetryLoop();
      storageRemove(GAME_SESSION_STORAGE_KEY);
      return true;
    }

    if (playerId > opponentId) {
      el.abandonSavedGameButton.hidden = false;
      el.reconnectNowButton.hidden = false;
      el.reconnectNowButton.disabled = false;
      setConnectionStatus('Waiting for your friend to reconnect…', 'ready');
      el.boardHint.textContent = clockAwaitingReconciliation ?
        'Your clock expired while offline. The game is paused until your friend reconnects and the moves are reconciled.' :
        'Waiting for your friend to reconnect. You can reconnect manually.';
    } else {
      setConnectionStatus(
        'Reconnecting with ' + opponentId + '…',
        'ready'
      );
      el.boardHint.textContent = clockAwaitingReconciliation ?
        'Your clock expired while offline. It is paused until the other board confirms the final position.' :
        'Your match remains in this tab’s memory. Reconnecting…';
    }
    startSessionPersistence();
    startMoveRetryLoop();
    return true;
  }

  function scheduleAutomaticResume(delay) {
    if (!gameId || !gameStarted || gameOver || !opponentId) return;
    if (automaticReconnectTimer !== null) window.clearTimeout(automaticReconnectTimer);
    if (playerId > opponentId) {
      el.abandonSavedGameButton.hidden = false;
      el.reconnectNowButton.hidden = false;
      el.reconnectNowButton.disabled = false;
      el.boardHint.textContent = 'Waiting for your friend to reconnect. You can also reconnect manually.';
      return;
    }
    // Keep retrying while this in-memory game is active. Back off to 20s to
    // avoid hammering PeerServer during a long outage, but never give up.
    const wait = Number.isFinite(delay) ? delay :
      Math.min(1200 * Math.pow(2, Math.min(automaticReconnectAttempts, 5)), 20000);
    automaticReconnectTimer = window.setTimeout(function () {
      automaticReconnectTimer = null;
      if (connection && connection.open) return;
      automaticReconnectAttempts += 1;
      if (!peer || !peer.open) {
        scheduleAutomaticResume();
        return;
      }
      connectToOpponent(opponentId);
    }, wait);
  }

  function enqueueReliableMove(packet, persist) {
    if (!gameId) {
      sendPacket(packet);
      return;
    }
    const reliablePacket = Object.assign({}, packet, {
      gameId: gameId,
      moveId: gameId + ':' + packet.ply,
      clockCapturedAt: Date.now()
    });
    const existing = pendingMovePackets.find(function (pending) {
      return pending.moveId === reliablePacket.moveId;
    });
    if (!existing) pendingMovePackets.push(reliablePacket);
    if (persist !== false) persistGameSession();
    flushPendingMovePackets();
    startMoveRetryLoop();
  }

  function acknowledgeReliableMove(packet) {
    if (!packet || packet.gameId !== gameId || typeof packet.moveId !== 'string') return;
    const before = pendingMovePackets.length;
    pendingMovePackets = pendingMovePackets.filter(function (pending) {
      return pending.moveId !== packet.moveId;
    });
    if (pendingMovePackets.length !== before) persistGameSession();
    if (pendingMovePackets.length === 0) stopMoveRetryLoop();
  }

  function showConnectView() {
    cancelActiveBoardInteractions();
    el.connectPanel.hidden = false;
    el.gameShell.hidden = true;
    el.abandonSavedGameButton.hidden = true;
  }

  function showGameView() {
    el.connectPanel.hidden = true;
    el.gameShell.hidden = false;
    window.requestAnimationFrame(function () {
      if (board) board.resize();
      renderBoardAnnotations();
      updateHighlights();
    });
  }

  function showFinalBoard() {
    if (!gameOver) return;
    el.boardGameOverlay.hidden = true;
    el.showResultButton.hidden = false;
    window.requestAnimationFrame(function () {
      if (board) board.resize();
      renderBoardAnnotations();
      updateHighlights();
    });
  }

  function showGameResult() {
    if (!gameOver) return;
    el.boardGameOverlay.hidden = false;
    el.showResultButton.hidden = true;
  }

  function presentGameOverCard() {
    if (!gameOver) return;
    if (gameOverOverlayTimer !== null) {
      window.clearTimeout(gameOverOverlayTimer);
      gameOverOverlayTimer = null;
    }
    el.gameOverCard.hidden = false;
    el.boardGameOverlay.hidden = false;
    el.showResultButton.hidden = true;
  }

  function resetMatchForRoom(options) {
    const preserveVerifiedConnection = !!(options && options.preserveVerifiedConnection &&
      connection && connection.open && e2eeVerified);
    if (gameOverOverlayTimer !== null) {
      window.clearTimeout(gameOverOverlayTimer);
      gameOverOverlayTimer = null;
    }
    stopGameEndRetry();
    cancelActiveBoardInteractions();
    stopSessionPersistence();
    stopMoveRetryLoop();
    stopResumeRetryLoop();
    if (automaticReconnectTimer !== null) {
      window.clearTimeout(automaticReconnectTimer);
      automaticReconnectTimer = null;
    }
    clearActiveGameSession();
    if (!preserveVerifiedConnection) {
      matchPassphraseInMemory = '';
      if (el.matchPassphrase) el.matchPassphrase.value = '';
      setE2eeBanner('idle', 'Passphrase required to connect.');
    } else {
      setE2eeBanner('verified', 'Verified & encrypted');
    }
    game = new Chess();
    currentPly = 0;
    lastChatMovePly = 0;
    gameOverResultChatLogged = false;
    gameStarted = false;
    gameOver = false;
    gameSyncReady = false;
    readyReceived = false;
    gameResult = null;
    activeMatchToken = null;
    lastRematchId = null;
    pendingChallenge = null;
    incomingChallenge = null;
    incomingRematchId = null;
    incomingRematchConfig = null;
    pendingRematchId = null;
    pendingRematchConfig = null;
    pendingPremove = null;
    selectedSquare = null;
    lastMove = null;
    drawOfferSent = false;
    drawOfferSentPly = null;
    incomingDrawOffer = false;
    incomingDrawOfferPly = null;
    resumeRejectedSyncCount = 0;
    pendingMovePackets = [];
    opponentId = '';
    promotionChoice = 'q';
    GameClock.stop();
    GameClock.configure(selectedTimeControl);
    el.gameLayout.classList.remove('game-over');
    el.gameOverCard.hidden = true;
    el.boardGameOverlay.hidden = true;
    el.rematchPrompt.hidden = true;
    el.rematchSetupPanel.hidden = true;
    el.rematchCustomTimeFields.hidden = true;
    el.rematchCustomTimeError.classList.remove('visible');
    el.rematchCustomTimeButton.classList.remove('active');
    el.rematchCustomTimeButton.setAttribute('aria-pressed', 'false');
    el.rematchButton.hidden = false;
    el.rematchButton.disabled = false;
    el.drawPrompt.hidden = true;
    el.incomingChallengePrompt.hidden = true;
    el.promotionPanel.hidden = false;
    el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.dataset.promotion === 'q' ? 'true' : 'false');
    });
    el.showResultButton.hidden = true;
    el.abandonSavedGameButton.hidden = true;
    el.rematchStatus.textContent = '';
    el.toConnectID.value = '';
    el.connectButton.disabled = false;
    clearBoardAnnotations();
    if (board) {
      setBoardOrientation(myColour);
      setBoardPosition(game.fen());
    }
    updatePreGameControls();
    showConnectView();
    updateGameUi();
    updateControlAvailability();
    setConnectionStatus('Your room is ready. Share your code or connect to a friend.', 'ready');
  }

  function backToRoom() {
    if (!gameOver) return;
    closeActiveConnection(null);
    resetMatchForRoom();
  }

  function leaveSavedGame() {
    closeActiveConnection(null);
    resetMatchForRoom();
    showToast('The game was left. You are back in your room.');
  }

  function reconnectSavedGameNow() {
    if (!gameId || !opponentId || (!gameStarted && !gameOver)) return;
    if (connection && connection.open) return;
    if (!peer || !peer.open || peer.destroyed) {
      showToast('The connection service is still reconnecting. Try again shortly.', 'error');
      return;
    }
    el.reconnectNowButton.disabled = true;
    el.reconnectNowButton.textContent = 'Connecting…';
    connectToOpponent(opponentId);
    window.setTimeout(function () {
      if (!connection || connection.peer !== opponentId) {
        el.reconnectNowButton.disabled = false;
        el.reconnectNowButton.textContent = 'Reconnect now';
      }
    }, 1200);
  }

  async function resetRoomAndReturnHome() {
    if (isRoomResetting) return;
    if (!window.confirm(
      'Reset this room, disconnect from your friend, generate a new player code, and return to the home screen?'
    )) return;

    isRoomResetting = true;
    if (el.resetRoomButton) {
      el.resetRoomButton.disabled = true;
      el.resetRoomButton.setAttribute('aria-busy', 'true');
    }

    const oldPlayerId = playerId;
    const oldConnection = connection;
    const oldPeer = peer;
    matchPassphraseInMemory = '';

    // Stop retransmission loops, then finish the encrypted room-reset packet
    // before the connection and E2EE session are cleared.
    const roomResetPacket = oldConnection && oldConnection.open && gameId ?
      { type: 'room-reset', gameId: gameId } : null;

    gameStarted = false;
    gameOver = true;
    GameClock.stop();
    cancelActiveBoardInteractions();
    clearConnectionAttemptTimer();
    clearNativeFallbackWaitTimer();
    stopSessionPersistence();
    stopMoveRetryLoop();
    stopResumeRetryLoop();
    stopHandshakeRetry();
    if (peerReconnectTimer !== null) {
      window.clearTimeout(peerReconnectTimer);
      peerReconnectTimer = null;
    }

    if (peerStartupTimer !== null) {
      window.clearTimeout(peerStartupTimer);
      peerStartupTimer = null;
    }
    if (automaticReconnectTimer !== null) {
      window.clearTimeout(automaticReconnectTimer);
      automaticReconnectTimer = null;
    }
    if (nativeSignalReconnectTimer !== null) {
      window.clearTimeout(nativeSignalReconnectTimer);
      nativeSignalReconnectTimer = null;
    }
    if (nativeSignalHeartbeatTimer !== null) {
      window.clearInterval(nativeSignalHeartbeatTimer);
      nativeSignalHeartbeatTimer = null;
    }

    // Complete the final encrypted notification before tearing down the peer.
    await closeActiveConnection(roomResetPacket);

    // Detach peer references before closing signaling so its callbacks cannot
    // restart recovery for the room being abandoned.
    peer = null;
    nativeSignalDisabled = true;
    nativeSignalReady = false;
    nativeSignalQueue = [];
    nativeFallbackPending = null;
    nativeFallbackAttempted = false;

    const oldSignalSocket = nativeSignalSocket;
    nativeSignalSocket = null;

    // Clear all game data under the old identity before generating the new one.
    clearActiveGameSession();
    storageRemove('myID');
    storageRemove('remoteChessFreshRoomCode');

    let nextPlayerId = generateShortPlayerId();
    while (nextPlayerId === oldPlayerId) nextPlayerId = generateShortPlayerId();
    playerId = nextPlayerId;
    GAME_SESSION_STORAGE_KEY = 'remoteChessGame:' + nextPlayerId;
    storageRemove(GAME_SESSION_STORAGE_KEY);

    // The home page can show this code immediately. PeerJS will claim it when
    // the user opens the room; an ID collision is handled by auto-allocation.
    if (storageSet('myID', nextPlayerId)) {
      storageSet('remoteChessFreshRoomCode', nextPlayerId);
    }

    window.setTimeout(function () {
      nativeConnections.forEach(function (nativeConnection) {
        try { nativeConnection.close(); } catch (error) {}
      });
      nativeConnections.clear();
      try { if (oldSignalSocket) oldSignalSocket.close(); } catch (error) {}
      try { if (oldPeer) oldPeer.destroy(); } catch (error) {}
      window.location.assign('index.html');
    }, 0);
  }

  function setConnectedUi(isLiveConnection) {
    showGameView();
    el.opponentLabel.textContent = opponentId || 'Opponent';
    el.opponentColour.textContent = otherColour(myColour).charAt(0).toUpperCase() + otherColour(myColour).slice(1);
    el.youLabel.textContent = playerId;
    el.yourColour.textContent = myColour.charAt(0).toUpperCase() + myColour.slice(1);
    updatePromotionGlyphs();
    if (isLiveConnection !== false) {
      setConnectionStatus('You are connected with ' + opponentId + '. Have a lovely game!', 'success');
      addChatMessage('Remote Chess', 'You are connected. Good luck, and have fun!', 'system');
    } else {
      setConnectionStatus('Your match is in this tab’s memory. Reconnecting…', 'ready');
    }
    SoundFX.renderToggle();
    if (!board) {
      initializeBoard();
    } else {
      setBoardOrientation(myColour);
      setBoardPosition(game.fen());
      updateHighlights();
    }
    updateGameUi();
  }

  function initializeBoard() {
    const config = {
      // Mouse and touch dragging are managed by our own pointer/touch state
      // machines. Keeping Chessboard.js draggable disabled prevents its
      // temporary body-level drag image from competing with our handlers.
      draggable: false,
      position: game.fen(),
      orientation: myColour,
      showNotation: true,
      pieceTheme: 'img/chesspieces/wikipedia/{piece}.png'
    };
    board = Chessboard('myBoard', config);

    // Mobile touch gestures are handled in the capture phase: short touches
    // retain tap-to-select/tap-to-move, while longer finger movements drag pieces.
    el.myBoard.addEventListener('click', handleBoardClick);
    el.myBoard.addEventListener('touchstart', handleBoardTouchStart, { passive: false, capture: true });
    el.myBoard.addEventListener('touchmove', handleBoardTouchMove, { passive: false, capture: true });
    el.myBoard.addEventListener('touchend', handleBoardTouchEnd, { passive: false, capture: true });
    el.myBoard.addEventListener('touchcancel', handleBoardTouchCancel, { passive: false, capture: true });
    el.myBoard.addEventListener('dragstart', function (event) {
      event.preventDefault();
    }, true);
    window.addEventListener('blur', cancelActiveBoardInteractions);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) cancelActiveBoardInteractions();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      const hadActiveInteraction = !!(selectedSquare || pendingPremove || activeBoardPointer ||
        activeBoardTouch || rightPointerGesture);
      if (!hadActiveInteraction) return;
      cancelActiveBoardInteractions();
      selectedSquare = null;
      pendingPremove = null;
      updateHighlights();
      if (gameStarted && !gameOver) {
        el.boardHint.textContent = 'Selection and queued premove cancelled.';
      }
    });
    el.myBoard.addEventListener('pointerover', handleBoardPointerOver);
    el.myBoard.addEventListener('pointerout', handleBoardPointerOut);
    el.myBoard.addEventListener('pointerleave', clearHoverHighlights);

    // Right mouse button: click toggles a square marker; drag draws/toggles an arrow.
    el.myBoard.addEventListener('contextmenu', handleBoardContextMenu, true);
    el.myBoard.addEventListener('pointerdown', handleBoardRightPointerDown, true);
    el.myBoard.addEventListener('pointermove', handleBoardRightPointerMove, true);
    el.myBoard.addEventListener('pointerup', handleBoardRightPointerUp, true);
    el.myBoard.addEventListener('pointercancel', handleBoardRightPointerCancel, true);
    // Left-button clicks use the same select-then-destination behavior as
    // mobile taps. Real mouse drags are left to Chessboard.js.
    el.myBoard.addEventListener('pointerdown', handleBoardLeftPointerDown, true);
    el.myBoard.addEventListener('pointermove', handleBoardLeftPointerMove, true);
    el.myBoard.addEventListener('pointerup', handleBoardLeftPointerUp, true);
    el.myBoard.addEventListener('pointercancel', handleBoardLeftPointerCancel, true);
    el.myBoard.addEventListener('lostpointercapture', handleBoardLeftPointerCancel, true);

    window.requestAnimationFrame(function () {
      if (board) board.resize();
      initializeBoardAnnotations();
      updateHighlights();
    });
  }


  // Native fallback: the main PeerJS DataConnection path remains untouched.
  // On pre-open failure, this creates RTCPeerConnection/RTCDataChannel directly
  // and exchanges SDP/ICE over a separate PeerServer signaling WebSocket.
  function nativePeerId(baseId) {
    return baseId + nativeSignalSuffix;
  }

  function makeNativeConnectionId() {
    const bytes = new Uint8Array(12);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return 'rcnative-' + Array.from(bytes).map(function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('');
  }

  function sendNativeSignal(type, payload, targetId) {
    const message = { type: type, payload: payload, dst: nativePeerId(targetId) };
    if (!nativeSignalReady || !nativeSignalSocket ||
        nativeSignalSocket.readyState !== WebSocket.OPEN) {
      if (nativeSignalQueue.length < 80) nativeSignalQueue.push(message);
      return false;
    }
    try {
      nativeSignalSocket.send(JSON.stringify(message));
      return true;
    } catch (error) {
      console.warn('Native WebRTC signaling send failed:', error);
      if (nativeSignalQueue.length < 80) nativeSignalQueue.push(message);
      return false;
    }
  }

  function clearNativeFallbackWaitTimer() {
    if (nativeFallbackWaitTimer !== null) {
      window.clearTimeout(nativeFallbackWaitTimer);
      nativeFallbackWaitTimer = null;
    }
  }

  function failNativeFallbackWait(targetId) {
    if (!nativeFallbackPending || nativeFallbackPending.targetId !== targetId) return;
    nativeFallbackPending = null;
    clearNativeFallbackWaitTimer();
    connection = null;
    connectionRole = null;
    gameSyncReady = false;
    stopMoveRetryLoop();
    stopResumeRetryLoop();
    stopHandshakeRetry();
    resetE2EETransport(false);
    pendingChallenge = null;
    incomingChallenge = null;
    if (el.incomingChallengePrompt) el.incomingChallengePrompt.hidden = true;
    updatePreGameControls();
    el.connectButton.disabled = false;

    const hasMatchToPreserve = !!(gameId && (gameStarted || gameOver));
    if (!hasMatchToPreserve) {
      matchPassphraseInMemory = '';
      if (el.matchPassphrase) el.matchPassphrase.value = '';
      setE2eeBanner('idle', 'Passphrase required to connect.');
      opponentId = '';
      showConnectView();
    } else {
      setE2eeBanner('idle', 'Connection failed. Reconnect to resume securely.');
      if (gameStarted && !gameOver) {
        showGameView();
        el.toConnectID.value = opponentId;
        scheduleAutomaticResume(5000);
      } else {
        showGameView();
        el.toConnectID.value = completedOpponentId || opponentId;
        el.reconnectNowButton.hidden = false;
        el.reconnectNowButton.disabled = false;
        el.reconnectNowButton.textContent = 'Reconnect now';
      }
    }

    setConnectionStatus(
      'The automatic WebRTC fallback could not open a route. This network may require a relay route that it permits.',
      'error'
    );
    showToast('Could not establish a connection to your friend.', 'error');
    updateControlAvailability();
  }

  function launchNativeFallback() {
    if (!nativeFallbackPending) return;
    if (isRoomResetting || e2eeSecurityError || getActiveMatchPassphrase().length < 12) return;
    if (nativeSignalDisabled) {
      failNativeFallbackWait(nativeFallbackPending.targetId);
      return;
    }
    if (!nativeSignalReady) {
      setConnectionStatus('Preparing the independent WebRTC fallback route…');
      if (nativeFallbackWaitTimer === null) {
        const waitingFor = nativeFallbackPending.targetId;
        nativeFallbackWaitTimer = window.setTimeout(function () {
          failNativeFallbackWait(waitingFor);
        }, 55000);
      }
      return;
    }

    const pending = nativeFallbackPending;
    const targetId = pending.targetId;
    const appRole = pending.role;
    if (!targetId || !/^[A-Za-z0-9]{1,64}$/.test(targetId)) {
      failNativeFallbackWait(targetId);
      return;
    }

    // Deterministic offerer selection avoids simultaneous-offer glare.
    if (playerId < targetId) {
      clearNativeFallbackWaitTimer();
      nativeFallbackPending = null;
      const connectionId = makeNativeConnectionId();
      const nativeConn = createNativeRtcConnection(targetId, connectionId);
      nativeConnections.set(connectionId, nativeConn);
      setConnectionStatus('Direct PeerJS routing failed. Opening the independent native WebRTC route…');
      attachConnection(nativeConn, appRole);
      nativeConn.createOffer().catch(function (error) {
        console.error('Native WebRTC offer failed:', error);
        if (connection === nativeConn) {
          failPendingConnection(nativeConn, 'The independent WebRTC route could not be opened.');
        }
      });
    } else {
      setConnectionStatus('Waiting for your friend’s native WebRTC route…');
      if (nativeFallbackWaitTimer === null) {
        nativeFallbackWaitTimer = window.setTimeout(function () {
          failNativeFallbackWait(targetId);
        }, 55000);
      }
    }
  }

  function startNativeFallbackFromConnection(conn, reason) {
    if (isRoomResetting || e2eeSecurityError || !conn || connection !== conn ||
        conn.open || conn.isNativeFallback || nativeFallbackAttempted) return false;

    const targetId = conn.peer || opponentId;
    const appRole = connectionRole || 'outgoing';
    if (!targetId) return false;

    nativeFallbackAttempted = true;
    clearConnectionAttemptTimer();
    connection = null;
    connectionRole = null;
    try { conn.close(); } catch (error) {
      console.debug('Could not close the failed PeerJS route:', error);
    }

    nativeFallbackPending = { targetId: targetId, role: appRole };
    setConnectionStatus(
      'The first route failed. Automatically trying a separate native WebRTC connection…'
    );
    console.info('Starting native WebRTC fallback:', {
      reason: reason,
      target: targetId,
      applicationRole: appRole,
      fallbackOfferer: playerId < targetId ? playerId : targetId
    });
    launchNativeFallback();
    return true;
  }

  function createNativeRtcConnection(remoteId, connectionId) {
    const eventHandlers = Object.create(null);
    const remoteCandidateQueue = [];
    const localCandidateQueue = [];
    let remoteDescriptionReady = false;
    let localDescriptionSent = false;
    let dataChannel = null;
    let closed = false;
    let closeEventEmitted = false;

    const pc = new RTCPeerConnection(getIceConfiguration().config);
    const nativeConn = {
      peer: remoteId,
      open: false,
      isNativeFallback: true,
      nativeConnectionId: connectionId,
      peerConnection: pc,
      on: function (eventName, callback) {
        if (!eventHandlers[eventName]) eventHandlers[eventName] = [];
        eventHandlers[eventName].push(callback);
        return nativeConn;
      },
      emit: function (eventName, value) {
        (eventHandlers[eventName] || []).slice().forEach(function (callback) {
          try { callback(value); } catch (error) {
            console.error('Native WebRTC event handler failed:', error);
          }
        });
      },
      send: function (packet) {
        if (!nativeConn.open || !dataChannel || dataChannel.readyState !== 'open') {
          throw new Error('The native WebRTC data channel is not open.');
        }
        dataChannel.send(JSON.stringify(packet));
        return true;
      },
      close: function () {
        if (closed) return;
        closed = true;
        nativeConn.open = false;
        nativeConnections.delete(connectionId);
        try { if (dataChannel) dataChannel.close(); } catch (error) {}
        try { pc.close(); } catch (error) {}
        if (!closeEventEmitted) {
          closeEventEmitted = true;
          nativeConn.emit('close');
        }
      },
      createOffer: async function () {
        nativeConn._createDataChannel();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendNativeSignal('OFFER', {
          sdp: pc.localDescription,
          type: 'data',
          connectionId: connectionId,
          label: nativeDataChannelLabel,
          reliable: true,
          serialization: 'json'
        }, remoteId);
        localDescriptionSent = true;
        flushLocalCandidates();
      },
      acceptOffer: async function (sdp) {
        await pc.setRemoteDescription(sdp);
        remoteDescriptionReady = true;
        await flushRemoteCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendNativeSignal('ANSWER', {
          sdp: pc.localDescription,
          type: 'data',
          connectionId: connectionId
        }, remoteId);
        localDescriptionSent = true;
        flushLocalCandidates();
      },
      acceptAnswer: async function (sdp) {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription(sdp);
        remoteDescriptionReady = true;
        await flushRemoteCandidates();
      },
      addRemoteCandidate: async function (candidate) {
        if (!candidate) return;
        if (!remoteDescriptionReady) {
          remoteCandidateQueue.push(candidate);
          return;
        }
        try { await pc.addIceCandidate(candidate); } catch (error) {
          console.debug('Native WebRTC ignored an ICE candidate:', error);
        }
      },
      _createDataChannel: function () {
        bindDataChannel(pc.createDataChannel(nativeDataChannelLabel, { ordered: true }));
      }
    };

    function sendCandidate(candidate) {
      sendNativeSignal('CANDIDATE', {
        candidate: candidate,
        type: 'data',
        connectionId: connectionId
      }, remoteId);
    }

    function flushLocalCandidates() {
      while (localCandidateQueue.length) sendCandidate(localCandidateQueue.shift());
    }

    async function flushRemoteCandidates() {
      while (remoteCandidateQueue.length) {
        const candidate = remoteCandidateQueue.shift();
        try { await pc.addIceCandidate(candidate); } catch (error) {
          console.debug('Native WebRTC ignored a queued ICE candidate:', error);
        }
      }
    }

    function bindDataChannel(channel) {
      if (dataChannel && dataChannel !== channel) {
        try { dataChannel.close(); } catch (error) {}
      }
      dataChannel = channel;
      dataChannel.onopen = function () {
        if (closed || connection !== nativeConn) return;
        nativeConn.open = true;
        clearConnectionAttemptTimer();
        clearNativeFallbackWaitTimer();
        nativeFallbackPending = null;
        nativeConn.emit('open');
      };
      dataChannel.onmessage = function (event) {
        if (connection !== nativeConn) return;
        try {
          const packet = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          nativeConn.emit('data', packet);
        } catch (error) {
          console.warn('Ignored malformed native WebRTC packet:', error);
        }
      };
      dataChannel.onerror = function (error) {
        nativeConn.emit('error', error);
      };
      dataChannel.onclose = function () {
        // A local close() sets closed before the browser dispatches onclose.
        // Both local and remote closes must still drive the common cleanup path.
        closed = true;
        nativeConn.open = false;
        nativeConnections.delete(connectionId);
        try { pc.close(); } catch (error) {}
        if (!closeEventEmitted) {
          closeEventEmitted = true;
          nativeConn.emit('close');
        }
      };
    }

    pc.onicecandidate = function (event) {
      if (!event.candidate) return;
      const candidate = typeof event.candidate.toJSON === 'function' ?
        event.candidate.toJSON() : {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          usernameFragment: event.candidate.usernameFragment
        };
      if (localDescriptionSent) sendCandidate(candidate);
      else localCandidateQueue.push(candidate);
    };
    pc.oniceconnectionstatechange = function () {
      nativeConn.emit('iceStateChanged', pc.iceConnectionState);
    };
    pc.ondatachannel = function (event) {
      bindDataChannel(event.channel);
    };

    return nativeConn;
  }

  function handleNativeSignalingMessage(message) {
    if (!message || typeof message.type !== 'string' || typeof message.src !== 'string') return;
    if (!message.src.endsWith(nativeSignalSuffix)) return;
    const remoteId = message.src.slice(0, -nativeSignalSuffix.length);
    if (!/^[A-Za-z0-9]{1,64}$/.test(remoteId) || remoteId === playerId) return;

    const payload = message.payload || {};
    if (payload.type !== 'data' || (payload.label && payload.label !== nativeDataChannelLabel) ||
        typeof payload.connectionId !== 'string' ||
        !/^rcnative-[a-f0-9]{24}$/.test(payload.connectionId)) return;
    if (opponentId && opponentId !== remoteId &&
        (connection || (gameId && gameStarted && !gameOver))) return;

    if (message.type === 'OFFER') {
      if (isRoomResetting || getActiveMatchPassphrase().length < 12) return;
      if (!payload.sdp || typeof payload.sdp.sdp !== 'string') return;
      if (connection && connection.open) return;
      if (connection && !connection.isNativeFallback) {
        startNativeFallbackFromConnection(connection, 'the opponent opened the native route');
      }
      if (connection && connection.isNativeFallback) return;
      if (nativeFallbackPending && nativeFallbackPending.targetId !== remoteId) return;

      const appRole = nativeFallbackPending ? nativeFallbackPending.role : 'incoming';
      clearNativeFallbackWaitTimer();
      nativeFallbackPending = null;
      nativeFallbackAttempted = true;
      const nativeConn = createNativeRtcConnection(remoteId, payload.connectionId);
      nativeConnections.set(payload.connectionId, nativeConn);
      attachConnection(nativeConn, appRole);
      if (e2eeSecurityError || connection !== nativeConn) {
        nativeConnections.delete(payload.connectionId);
        try { nativeConn.close(); } catch (error) {}
        return;
      }
      nativeConn.acceptOffer(payload.sdp).catch(function (error) {
        console.error('Native WebRTC answer failed:', error);
        if (connection === nativeConn) {
          failPendingConnection(nativeConn, 'The independent WebRTC route could not be completed.');
        }
      });
      return;
    }

    const nativeConn = nativeConnections.get(payload.connectionId);
    if (!nativeConn || nativeConn.peer !== remoteId || connection !== nativeConn) return;
    if (message.type === 'ANSWER' && payload.sdp) {
      nativeConn.acceptAnswer(payload.sdp).catch(function (error) {
        console.error('Native WebRTC answer could not be applied:', error);
        if (connection === nativeConn) {
          failPendingConnection(nativeConn, 'The independent WebRTC answer was invalid.');
        }
      });
    } else if (message.type === 'CANDIDATE' && payload.candidate) {
      nativeConn.addRemoteCandidate(payload.candidate);
    }
  }

  function initializeNativeSignaling() {
    if (nativeSignalSocket || nativeSignalDisabled || typeof WebSocket !== 'function') return;
    if (!nativeSignalToken) {
      const tokenBytes = new Uint8Array(24);
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        window.crypto.getRandomValues(tokenBytes);
      } else {
        for (let i = 0; i < tokenBytes.length; i += 1) {
          tokenBytes[i] = Math.floor(Math.random() * 256);
        }
      }
      nativeSignalToken = Array.from(tokenBytes).map(function (value) {
        return value.toString(16).padStart(2, '0');
      }).join('');
    }
    // Native WebRTC signaling follows the same configurable PeerServer host,
    // port, path, and key as PeerJS DataConnections.
    const customServer = window.REMOTE_CHESS_CONFIG && window.REMOTE_CHESS_CONFIG.peerServer;
    let signalingBase = 'wss://0.peerjs.com:443/peerjs';
    let signalingKey = 'peerjs';
    if (customServer) {
      try {
        const options = getPeerServerOptions();
        signalingBase = 'wss://' + options.host + ':' + options.port + options.path;
        signalingKey = options.key;
      } catch (error) {
        console.error('Invalid custom PeerServer configuration:', error);
        setConnectionStatus(error.message, 'error');
        return;
      }
    }
    const url = signalingBase + '?key=' + encodeURIComponent(signalingKey) +
      '&id=' + encodeURIComponent(nativePeerId(playerId)) + '&token=' +
      encodeURIComponent(nativeSignalToken) + '&version=1.5.4';

    try { nativeSignalSocket = new WebSocket(url); } catch (error) {
      console.warn('Could not create native signaling WebSocket:', error);
      nativeSignalSocket = null;
      return;
    }

    nativeSignalSocket.onmessage = function (event) {
      let message;
      try { message = JSON.parse(event.data); } catch (error) { return; }
      if (message.type === 'OPEN') {
        nativeSignalReady = true;
        console.info('Native WebRTC signaling channel is ready.');
        if (nativeSignalHeartbeatTimer !== null) {
          window.clearInterval(nativeSignalHeartbeatTimer);
        }
        nativeSignalHeartbeatTimer = window.setInterval(function () {
          if (nativeSignalSocket && nativeSignalSocket.readyState === WebSocket.OPEN) {
            try { nativeSignalSocket.send(JSON.stringify({ type: 'HEARTBEAT' })); } catch (error) {}
          }
        }, 5000);
        while (nativeSignalQueue.length && nativeSignalSocket.readyState === WebSocket.OPEN) {
          try { nativeSignalSocket.send(JSON.stringify(nativeSignalQueue.shift())); } catch (error) { break; }
        }
        launchNativeFallback();
        return;
      }
      if (message.type === 'ID-TAKEN') {
        nativeSignalDisabled = true;
        nativeSignalReady = false;
        console.warn('The native fallback signaling identity is already in use.');
        if (nativeFallbackPending) failNativeFallbackWait(nativeFallbackPending.targetId);
        return;
      }
      if (message.type === 'ERROR') {
        console.warn('Native signaling server error:', message.payload);
        return;
      }
      handleNativeSignalingMessage(message);
    };

    nativeSignalSocket.onerror = function (event) {
      console.debug('Native signaling WebSocket reported an error:', event);
    };
    nativeSignalSocket.onclose = function () {
      nativeSignalReady = false;
      if (nativeSignalHeartbeatTimer !== null) {
        window.clearInterval(nativeSignalHeartbeatTimer);
        nativeSignalHeartbeatTimer = null;
      }
      nativeSignalSocket = null;
      if (nativeSignalDisabled) return;
      if (nativeSignalReconnectTimer !== null) window.clearTimeout(nativeSignalReconnectTimer);
      nativeSignalReconnectTimer = window.setTimeout(function () {
        nativeSignalReconnectTimer = null;
        initializeNativeSignaling();
      }, 2500);
    };
  }

  function clearConnectionAttemptTimer() {
    if (connectionAttemptTimer !== null) {
      window.clearTimeout(connectionAttemptTimer);
      connectionAttemptTimer = null;
    }
  }

  function failPendingConnection(conn, message) {
    if (connection !== conn) return;
    clearConnectionAttemptTimer();
    clearNativeFallbackWaitTimer();
    if (conn.isNativeFallback) nativeConnections.delete(conn.nativeConnectionId);
    nativeFallbackPending = null;
    connection = null;
    connectionRole = null;
    gameSyncReady = false;
    stopMoveRetryLoop();
    stopResumeRetryLoop();
    stopHandshakeRetry();
    resetE2EETransport(false);
    pendingChallenge = null;
    incomingChallenge = null;
    updatePreGameControls();
    el.incomingChallengePrompt.hidden = true;
    el.connectButton.disabled = false;
    try { conn.close(); } catch (error) {
      console.warn('Could not close the failed connection cleanly:', error);
    }

    const hasMatchToPreserve = !!(gameId && (gameStarted || gameOver));
    if (!hasMatchToPreserve) {
      matchPassphraseInMemory = '';
      if (el.matchPassphrase) el.matchPassphrase.value = '';
      setE2eeBanner('idle', 'Passphrase required to connect.');
      opponentId = '';
      showConnectView();
    } else {
      setE2eeBanner('idle', 'Connection failed. Reconnect to resume securely.');
      if (gameStarted && !gameOver) {
        persistGameSession();
        showGameView();
        el.toConnectID.value = opponentId;
        scheduleAutomaticResume(5000);
      } else {
        showGameView();
        el.toConnectID.value = completedOpponentId || opponentId;
        el.reconnectNowButton.hidden = false;
        el.reconnectNowButton.disabled = false;
        el.reconnectNowButton.textContent = 'Reconnect now';
      }
    }

    setConnectionStatus(message, 'error');
    showToast('Connection failed. You can try again.', 'error');
    updateControlAvailability();
  }

  function attachConnection(conn, role) {
    const liveMatchInMemory = !!(gameId && gameStarted && !gameOver);
    const preservingCompletedMatch = !!(gameOver && gameId &&
      completedOpponentId && conn.peer === completedOpponentId);
    const expectedOpponentId = opponentId;
    if (gameOver && gameId && completedOpponentId && conn.peer !== completedOpponentId) {
      if (role === 'outgoing') el.connectButton.disabled = false;
      try { conn.close(); } catch (error) {}
      setConnectionStatus('Only your previous opponent can reconnect to this completed match.', 'error');
      return;
    }
    if (liveMatchInMemory && conn.peer !== expectedOpponentId) {
      if (role === 'outgoing') el.connectButton.disabled = false;
      try { conn.close(); } catch (error) {}
      setConnectionStatus('Reconnect using the original opponent code to resume this match.', 'error');
      return;
    }
    if (role === 'incoming' && !liveMatchInMemory) {
      clearConnectionAttemptTimer();
      pendingChallenge = null;
      incomingChallenge = null;
    }
    if (gameId && gameStarted && !gameOver) {
      gameSyncReady = false;
      stopResumeRetryLoop();
      stopMoveRetryLoop();
    }
    if (connection && connection !== conn && connection.open) {
      if (gameId && opponentId === conn.peer) {
        const staleConnection = connection;
        connection = null;
        connectionRole = null;
        try { staleConnection.close(); } catch (error) {}
      } else {
        conn.close();
        return;
      }
    }

    clearConnectionAttemptTimer();
    connection = conn;
    connectionRole = role;
    opponentId = (liveMatchInMemory || preservingCompletedMatch) ?
      (preservingCompletedMatch ? completedOpponentId : expectedOpponentId) : (conn.peer || '');
    setConnectionStatus('Connecting…');

    let didOpen = false;
    let transportRecoveryTimer = null;
    function monitorTransportState(state) {
      if (!didOpen || connection !== conn) return;
      if (state === 'connected' || state === 'completed') {
        if (transportRecoveryTimer !== null) {
          window.clearTimeout(transportRecoveryTimer);
          transportRecoveryTimer = null;
        }
        return;
      }
      if (!['disconnected', 'failed', 'closed'].includes(state) ||
          transportRecoveryTimer !== null) return;
      if (state === 'failed' || state === 'closed') gameSyncReady = false;
      const delay = state === 'disconnected' ? 5000 : 500;
      transportRecoveryTimer = window.setTimeout(function () {
        transportRecoveryTimer = null;
        if (connection !== conn) return;
        const pc = conn.peerConnection;
        const currentStates = pc ?
          [pc.connectionState, pc.iceConnectionState] : [state];
        const stillBroken = currentStates.some(function (value) {
          return ['disconnected', 'failed', 'closed'].includes(value);
        });
        if (!stillBroken) return;
        setConnectionStatus('Connection interrupted. Reconnecting…', 'error');
        try { conn.close(); } catch (error) {
          console.warn('Could not close an interrupted connection:', error);
        }
      }, delay);
    }
    connectionAttemptTimer = window.setTimeout(function () {
      if (connection !== conn || conn.open || e2eeSecurityError) return;
      if (!conn.isNativeFallback) {
        startNativeFallbackFromConnection(conn, 'PeerJS route timed out');
      } else {
        failPendingConnection(
          conn,
          'The independent WebRTC route timed out. The network may block direct traffic and the available relay route.'
        );
      }
    }, conn.isNativeFallback ? 55000 : 30000);

    conn.on('iceStateChanged', function (state) {
      if (connection !== conn || conn.open) return;
      console.info('Remote Chess ICE state:', state);
      if (state === 'checking') {
        setConnectionStatus('Finding a network route to your friend…');
      } else if (state === 'failed' && !e2eeSecurityError) {
        if (!conn.isNativeFallback) {
          startNativeFallbackFromConnection(conn, 'PeerJS ICE state failed');
        } else {
          failPendingConnection(
            conn,
            'The independent WebRTC ICE route failed. The network may block direct traffic and the available relay route.'
          );
        }
      }
    });

    if (conn.peerConnection && typeof conn.peerConnection.addEventListener === 'function') {
      conn.peerConnection.addEventListener('icecandidateerror', function (event) {
        console.warn('Remote Chess ICE candidate error:', {
          url: event.url,
          errorCode: event.errorCode,
          errorText: event.errorText
        });
      });
      conn.peerConnection.addEventListener('connectionstatechange', function () {
        const state = conn.peerConnection.connectionState;
        console.info('Remote Chess WebRTC connection state:', state);
        monitorTransportState(state);
      });
      conn.peerConnection.addEventListener('iceconnectionstatechange', function () {
        monitorTransportState(conn.peerConnection.iceConnectionState);
      });
    }

    conn.on('open', function () {
      if (connection !== conn) return;
      didOpen = true;
      automaticReconnectAttempts = 0;
      sendE2EEHello(conn, e2eeGeneration);
      el.abandonSavedGameButton.hidden = true;
      el.reconnectNowButton.hidden = true;
      clearConnectionAttemptTimer();
      clearNativeFallbackWaitTimer();
      nativeFallbackPending = null;
      if (gameOver && gameId && completedGameId === gameId &&
          completedOpponentId && completedOpponentId === opponentId && gameResult) {
        showGameView();
        el.rematchButton.disabled = true;
        el.rematchStatus.textContent = 'Confirm the safety code before reconnecting.';
        setConnectionStatus('Verify the safety code to reconnect securely.', 'ready');
        updateControlAvailability();
        return;
      }

      const hasLiveInMemoryMatch = !!(gameId && gameStarted && !gameOver && opponentId === conn.peer);
      if (hasLiveInMemoryMatch) {
        gameSyncReady = false;
        stopResumeRetryLoop();
        stopMoveRetryLoop();
        showGameView();
        setConnectionStatus('Reconnected — verify the safety code to resume.', 'ready');
        el.boardHint.textContent = 'Confirm the safety code to unlock the board.';
        updateControlAvailability();
        return;
      }

      clearActiveGameSession();
      showConnectView();
      updatePreGameControls();
      game = new Chess();
      currentPly = 0;
      lastChatMovePly = 0;
      gameOverResultChatLogged = false;
      gameOver = false;
      gameStarted = false;
      gameSyncReady = false;
      readyReceived = false;
      selectedSquare = null;
      pendingPremove = null;
      cancelActiveBoardInteractions();
      lastMove = null;
      drawOfferSent = false;
      drawOfferSentPly = null;
      incomingDrawOffer = false;
      incomingDrawOfferPly = null;
      resumeRejectedSyncCount = 0;
      pendingRematchId = null;
      incomingRematchId = null;
      pendingRematchConfig = null;
      incomingRematchConfig = null;
      lastRematchId = null;
      GameClock.stop();
      GameClock.configure(selectedTimeControl);
      el.gameLayout.classList.remove('game-over');
      el.gameOverCard.hidden = true;
      el.boardGameOverlay.hidden = true;
      el.showResultButton.hidden = true;
      el.rematchPrompt.hidden = true;
      el.rematchSetupPanel.hidden = true;
      el.rematchButton.hidden = false;
      el.rematchButton.disabled = false;
      el.drawPrompt.hidden = true;
      el.promotionPanel.hidden = false;
      promotionChoice = 'q';
      el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (button) {
        button.setAttribute('aria-pressed', button.dataset.promotion === 'q' ? 'true' : 'false');
      });
      clearBoardAnnotations();
      el.rematchStatus.textContent = '';
      el.incomingChallengePrompt.hidden = true;
      if (board) {
        setBoardPosition(game.fen());
        setBoardOrientation(myColour);
      }
      updateHighlights();
      updateGameUi();
      addChatMessage('Remote Chess', '──────── New game ────────', 'system');
      window.setTimeout(function () { reportSelectedIceRoute(conn); }, 700);

      if (connectionRole === 'incoming') {
        clearConnectionAttemptTimer();
        pendingChallenge = null;
        updatePreGameControls();
      }

      if (connectionRole === 'outgoing') {
        const offer = {
          id: makeRequestId('challenge'),
          timeControl: { minutes: selectedTimeControl.minutes, increment: selectedTimeControl.increment },
          inviterColour: resolveColourPreference(el.preferredColour.value)
        };
        pendingChallenge = offer;
        updatePreGameControls();
        setConnectionStatus('Challenge sent to ' + opponentId + '. Waiting for acceptance…', 'ready');
        bounceElement(el.connectButton);
        if (!sendPacket({
          type: 'challenge',
          protocol: 4,
          challengeId: offer.id,
          timeControl: offer.timeControl,
          inviterColour: offer.inviterColour
        })) {
          failPendingConnection(conn, 'The challenge could not be sent. Please try again.');
          return;
        }
      } else {
        setConnectionStatus('Connected to ' + opponentId + '. Waiting for the challenge details…', 'ready');
      }
    });

    conn.on('data', function (rawPacket) {
      if (connection !== conn) return;
      const generation = e2eeGeneration;
      e2eeReceiveChain = e2eeReceiveChain.then(function () {
        if (connection !== conn || generation !== e2eeGeneration) return;
        return handleEncryptedTransport(conn, rawPacket, generation);
      }).catch(function (error) {
        if (connection !== conn || generation !== e2eeGeneration) return;
        abortSecurityViolation(error && error.message ? error.message : 'Encrypted packet validation failed');
      });
    });

    conn.on('close', function () {
      clearConnectionAttemptTimer();
      if (transportRecoveryTimer !== null) {
        window.clearTimeout(transportRecoveryTimer);
        transportRecoveryTimer = null;
      }
      if (connection !== conn) return;
      const securityFailure = e2eeSecurityError;
      const hasMatchToPreserve = !!(gameId && (gameStarted || gameOver));
      if (securityFailure || !hasMatchToPreserve) {
        matchPassphraseInMemory = '';
        if (el.matchPassphrase) el.matchPassphrase.value = '';
      }
      resetE2EETransport(!!securityFailure);
      if (securityFailure) {
        setE2eeBanner('error', 'Connection terminated: ' + securityFailure);
      } else if (hasMatchToPreserve) {
        setE2eeBanner('idle', 'Connection lost. Reconnecting…');
      } else {
        setE2eeBanner('idle', 'Passphrase required to connect.');
      }
      cancelActiveBoardInteractions();
      if (!didOpen && !conn.isNativeFallback && !securityFailure) {
        startNativeFallbackFromConnection(conn, 'PeerJS data connection closed before opening');
        return;
      }
      if (conn.isNativeFallback) nativeConnections.delete(conn.nativeConnectionId);
      connection = null;
      connectionRole = null;
      gameSyncReady = false;
      stopResumeRetryLoop();
      stopMoveRetryLoop();
      stopHandshakeRetry();
      if (el.reconnectNowButton) {
        el.reconnectNowButton.disabled = false;
        el.reconnectNowButton.textContent = 'Reconnect now';
      }
      pendingChallenge = null;
      incomingChallenge = null;
      updatePreGameControls();
      el.incomingChallengePrompt.hidden = true;
      el.connectButton.disabled = false;
      if (gameOver) {
        pendingRematchId = null;
        pendingRematchConfig = null;
        incomingRematchId = null;
        incomingRematchConfig = null;
        el.rematchPrompt.hidden = true;
        el.rematchSetupPanel.hidden = true;
        el.gameOverCard.hidden = false;
        el.rematchButton.hidden = false;
        el.rematchButton.disabled = true;
        el.rematchStatus.textContent = 'Your friend disconnected. Reconnect before starting a rematch.';
      }

      if (gameId && gameStarted && !gameOver) {
        if (securityFailure) {
          // Keep the in-memory board intact, but return to the passphrase form.
          // The failed secret was cleared by abortSecurityViolation(); the player
          // must enter it again before starting a fresh authenticated handshake.
          showConnectView();
          el.toConnectID.value = opponentId;
          el.toConnectID.disabled = false;
          el.connectButton.disabled = false;
          if (el.matchPassphrase) {
            el.matchPassphrase.value = '';
            el.matchPassphrase.focus();
          }
          setE2eeBanner(
            'error',
            'Security check failed. Re-enter the shared passphrase, then reconnect to resume this game.'
          );
          if (el.boardHint) el.boardHint.textContent = 'Your game is still in this tab’s memory. Re-enter the passphrase and reconnect.';
        } else {
          persistGameSession();
          showGameView();
          el.toConnectID.value = opponentId;
          if (playerId > opponentId) {
            el.reconnectNowButton.hidden = false;
            el.reconnectNowButton.disabled = false;
          }
        }
      } else if (gameOver && gameId) {
        if (securityFailure) {
          showConnectView();
          el.toConnectID.value = opponentId;
          el.toConnectID.disabled = false;
          el.connectButton.disabled = false;
          if (el.matchPassphrase) {
            el.matchPassphrase.value = '';
            el.matchPassphrase.focus();
          }
          setE2eeBanner(
            'error',
            'Security check failed. Re-enter the shared passphrase, then reconnect.'
          );
        } else {
          showGameView();
          if (opponentId) {
            el.toConnectID.value = opponentId;
            el.reconnectNowButton.hidden = false;
            el.reconnectNowButton.disabled = false;
          }
        }
      } else {
        showConnectView();
        opponentId = '';
      }

      if (!didOpen) {
        setConnectionStatus('The connection closed before the game could start. Check the player code and network, then try again.', 'error');
      } else if (securityFailure) {
        setConnectionStatus('Security check failed. Re-enter the shared passphrase and verify the safety code.', 'error');
      } else if (playerId < opponentId) {
        setConnectionStatus('Connection lost. Reconnecting…', 'ready');
      } else {
        setConnectionStatus('Waiting for your friend to reconnect…', 'ready');
      }
      if (board && !gameOver) {
        el.boardHint.textContent = gameId ?
          'Connection lost — your game remains in this tab’s memory. Reconnecting…' :
          'Connection lost — the board is paused.';
      }
      if (gameId && gameStarted && !gameOver && !securityFailure) scheduleAutomaticResume();
      else {
        stopResumeRetryLoop();
        if (gameOver) {
          stopMoveRetryLoop();
          pendingMovePackets = [];
        }
      }
      updateControlAvailability();
      addChatMessage('Remote Chess', 'The other player has disconnected.', 'system');
    });

    conn.on('error', function (error) {
      console.error('Peer connection error:', error);
      if (connection !== conn) return;
      if (didOpen) monitorTransportState('failed');
      if (!didOpen) {
        if (e2eeSecurityError) return;
        if (!conn.isNativeFallback) {
          startNativeFallbackFromConnection(conn, 'PeerJS connection error before opening');
        } else {
          failPendingConnection(
            conn,
            'The independent WebRTC route failed before opening. The network may block direct traffic and the available relay route.'
          );
        }
      } else {
        setConnectionStatus('The connection encountered a network error. Try reconnecting.', 'error');
      }
    });

    // Listeners are installed before E2EE setup can fail and close the
    // transport synchronously (for example, when Web Crypto is unavailable).
    if (connection !== conn) return;
    attachPeerConnectionDiagnostics(conn);
    beginE2EEHandshake(conn);
    if (e2eeSecurityError || connection !== conn) return;
  }

  function connectToOpponent(rawId) {
    if (connection || incomingChallenge || pendingChallenge) return;
    const passphrase = getActiveMatchPassphrase();
    if (passphrase.length < 12) {
      setE2eeBanner('error', 'Enter a shared passphrase of at least 12 characters before connecting.');
      if (el.matchPassphrase) el.matchPassphrase.focus();
      return;
    }
    const targetId = safeText((rawId || '').trim(), 64);
    if (!/^[A-Za-z0-9]{1,64}$/.test(targetId)) {
      el.connectError.classList.add('visible');
      el.toConnectID.setAttribute('aria-invalid', 'true');
      el.toConnectID.focus();
      return;
    }
    if (gameId && gameStarted && !gameOver && targetId !== opponentId) {
      el.toConnectID.value = opponentId;
      setConnectionStatus('This unfinished match can only reconnect to its original opponent.', 'error');
      return;
    }
    if (gameOver && gameId && completedOpponentId && targetId !== completedOpponentId) {
      el.toConnectID.value = completedOpponentId;
      setConnectionStatus('Only your previous opponent can reconnect to this completed match.', 'error');
      return;
    }
    if (targetId === playerId) {
      showToast('That is your own player code!', 'error');
      return;
    }
    if (!peer || !peer.open) {
      setConnectionStatus('Your room is still opening. Try again in a moment.', 'error');
      return;
    }

    el.connectError.classList.remove('visible');
    el.toConnectID.removeAttribute('aria-invalid');
    nativeFallbackAttempted = false;
    nativeFallbackPending = null;
    clearNativeFallbackWaitTimer();
    el.connectButton.disabled = true;
    setConnectionStatus('Sending your invite to ' + targetId + '…');
    try {
      const conn = peer.connect(targetId, { reliable: true, serialization: 'json' });
      if (!conn) throw new Error('PeerJS did not create a data connection.');
      attachConnection(conn, 'outgoing');
    } catch (error) {
      console.error('Could not create the peer connection:', error);
      el.connectButton.disabled = false;
      setConnectionStatus('Could not start the connection. Please retry.', 'error');
      showToast('Could not start the connection.', 'error');
    }
  }

  function handlePacket(packet) {
    if (!packet || typeof packet !== 'object' || typeof packet.type !== 'string') {
      console.warn('Ignored malformed peer packet.');
      return;
    }

    switch (packet.type) {
      case 'room-reset': {
        if (packet.gameId && packet.gameId === gameId) {
          closeActiveConnection(null);
          resetMatchForRoom();
          setConnectionStatus('Your friend reset their room. The match has ended.', 'error');
        }
        break;
      }

      case 'hello':
        setConnectionStatus('The other browser is using an older version. Refresh both pages before connecting.', 'error');
        if (connection) {
          const outdatedConnection = connection;
          connection = null;
          connectionRole = null;
          outdatedConnection.close();
        }
        el.connectButton.disabled = false;
        break;

      case 'challenge': {
        clearConnectionAttemptTimer();
        pendingChallenge = null;
        if (connectionRole !== 'incoming' || packet.protocol !== 4 ||
            typeof packet.challengeId !== 'string' ||
            !/^[A-Za-z0-9_-]{8,100}$/.test(packet.challengeId)) {
          setConnectionStatus('The incoming challenge is invalid or uses an older version. Refresh both pages and retry.', 'error');
          break;
        }
        const control = normalizeTimeControl(packet.timeControl);
        if (!control || !['white', 'black'].includes(packet.inviterColour)) {
          setConnectionStatus('The incoming challenge contains invalid game settings.', 'error');
          break;
        }
        if (gameId && gameStarted && !gameOver) {
          sendPacket({ type: 'challenge-rejected', challengeId: packet.challengeId });
          break;
        }
        if (gameOver) {
          // The friend started afresh (for example after a reload), so leave
          // the finished match before showing the new challenge.
          const challengerId = opponentId;
          resetMatchForRoom({ preserveVerifiedConnection: true });
          opponentId = challengerId;
        }
        showConnectView();
        incomingChallenge = {
          id: packet.challengeId,
          timeControl: control,
          inviterColour: packet.inviterColour
        };
        updatePreGameControls();
        el.connectButton.disabled = true;
        el.incomingChallengeTitle.textContent = (opponentId || 'Your friend') + ' challenged you.';
        el.incomingChallengeDetails.textContent =
          'Time control: ' + describeTimeControl(control) + '. You will play ' +
          otherColour(packet.inviterColour) + '.';
        el.incomingChallengePrompt.hidden = false;
        pingAndBounce(el.incomingChallengePrompt);
        setConnectionStatus('Your friend has sent a chess challenge. Accept or decline it.', 'ready');
        break;
      }

      case 'challenge-accepted':
        if (connectionRole === 'outgoing' && pendingChallenge &&
            packet.protocol === 4 && packet.challengeId === pendingChallenge.id) {
          clearConnectionAttemptTimer();
          myColour = pendingChallenge.inviterColour;
          selectedTimeControl = pendingChallenge.timeControl;
          activeMatchToken = pendingChallenge.id;
          pendingChallenge = null;
          updatePreGameControls();
          GameClock.stop();
          GameClock.configure(selectedTimeControl);
          updateTimeControlUi();
          setConnectedUi(true);
          pingAndBounce(el.youStrip);
          if (!sendHandshakeWithRetry({ type: 'ready', protocol: 4, matchToken: activeMatchToken })) {
            failPendingConnection(connection, 'The game handshake could not be completed.');
            break;
          }
          if (readyReceived && myColour === 'white') startAuthoritativeGame();
        }
        break;

      case 'challenge-rejected':
        if (connectionRole === 'outgoing' && pendingChallenge &&
            packet.challengeId === pendingChallenge.id) {
          clearConnectionAttemptTimer();
          pendingChallenge = null;
          updatePreGameControls();
          el.connectButton.disabled = false;
          setConnectionStatus('Your friend declined the challenge.', 'error');
          showConnectView();
          opponentId = '';
          pingAndBounce(el.connectButton);
          closeActiveConnection(null);
        }
        break;

      case 'ready':
        if (connection && connection.open && !pendingChallenge && !incomingChallenge &&
            packet.protocol === 4 && packet.matchToken === activeMatchToken &&
            activeMatchToken && !gameOver && !gameStarted && !readyReceived) {
          readyReceived = true;
          if (myColour === 'white') startAuthoritativeGame();
        }
        break;

      case 'game-start': {
        if (connection && connection.open && !pendingChallenge && !incomingChallenge &&
            packet.protocol === 4 && myColour === 'black' &&
            !gameOver && typeof packet.gameId === 'string' &&
            packet.matchToken === activeMatchToken && activeMatchToken) {
          if (gameStarted && gameId === packet.gameId) {
            sendPacket({ type: 'game-start-ack', protocol: 4, gameId: gameId, matchToken: activeMatchToken });
            break;
          }
          if (!gameStarted && (!gameId || packet.gameId === gameId)) {
            const receivedControl = normalizeTimeControl(packet.timeControl);
            const initialClock = packet.clockState;
            if (!receivedControl || !/^[A-Za-z0-9_-]{8,140}$/.test(packet.gameId) ||
                !initialClock || initialClock.activeColor !== 'w' ||
                !GameClock.canApplyStateForControl(initialClock, receivedControl)) {
              setConnectionStatus('The received game settings or clock state were invalid. Please reconnect.', 'error');
              break;
            }
            const previousControl = selectedTimeControl;
            GameClock.stop();
            if (!GameClock.configure(receivedControl) || !GameClock.start(initialClock)) {
              GameClock.stop();
              GameClock.configure(previousControl);
              setConnectionStatus('The received clock state could not be started. Please reconnect.', 'error');
              break;
            }
            stopHandshakeRetry();
            readyReceived = true;
            gameId = packet.gameId;
            selectedTimeControl = receivedControl;
            updateTimeControlUi();
            gameStarted = true;
            gameSyncReady = true;
            updatePreGameControls();
            gameResult = null;
            addChatMessage('Remote Chess', 'The clocks are running. Good luck!', 'system');
            updateGameUi();
            persistGameSession();
            startSessionPersistence();
            sendPacket({ type: 'game-start-ack', protocol: 4, gameId: gameId, matchToken: activeMatchToken });
          }
        }
        break;
      }

      case 'game-start-ack':
        if (connection && connection.open && myColour === 'white' &&
            packet.protocol === 4 && packet.gameId === gameId &&
            packet.matchToken === activeMatchToken) {
          stopHandshakeRetry();
        }
        break;

      case 'timeout':
        if (gameStarted && !gameOver && packet.gameId === gameId &&
            GameClock.isEnabled() &&
            packet.losingColor === sideCode(otherColour(myColour))) {
          if (game.turn() !== packet.losingColor) {
            // A newer move may already have arrived. Do not apply a stale
            // timeout to a position where the opponent is no longer to move.
            gameSyncReady = false;
            clockAwaitingReconciliation = true;
            sendPacket({ type: 'sync-request', gameId: gameId });
            break;
          }
          GameClock.setExpired(packet.losingColor);
          finishOnTimeout(packet.losingColor, false);
        }
        break;

      case 'game-end': {
        if (packet.gameId !== gameId) break;
        // The final move can reach us before this terminal packet and finish
        // the game locally. Reassert the frozen clocks and visible result card,
        // then acknowledge the already-applied result.
        if (gameOver) {
          GameClock.stop();
          GameClock.render();
          const localHistory = game.history();
          const exactHistoryMatch = Array.isArray(packet.history) &&
            packet.history.length === localHistory.length &&
            packet.history.every(function (san, index) { return san === localHistory[index]; });
          if (gameResult && gameResult.winner === packet.winner &&
              packet.currentPly === currentPly && packet.fen === game.fen() &&
              packet.currentPly === localHistory.length && exactHistoryMatch) {
            sendPacket({
              type: 'game-end-ack',
              gameId: gameId,
              currentPly: currentPly,
              winner: gameResult.winner
            });
          } else {
            sendPacket({ type: 'sync-request', gameId: gameId });
          }
          break;
        }
        if (!gameStarted) break;
        let candidate = null;
        let terminal = null;
        let valid = Array.isArray(packet.history) && typeof packet.fen === 'string' &&
          packet.fen.length <= 120 && packet.history.length <= 600 &&
          packet.currentPly === packet.history.length &&
          isHistoryPrefix(game.history(), packet.history);
        if (valid) {
          candidate = new Chess();
          for (const san of packet.history) {
            if (typeof san !== 'string' || san.length > 20 || !candidate.move(san)) {
              valid = false;
              break;
            }
          }
          valid = valid && candidate.fen() === packet.fen;
        }
        if (valid) terminal = getTerminalResult(candidate);
        if (valid && terminal && ['white', 'black', 'draw'].includes(packet.winner) &&
            packet.winner === terminal.winner) {
          // Commit only after the entire replay, FEN and terminal winner agree.
          cancelActiveBoardInteractions();
          game = candidate;
          currentPly = packet.history.length;
          const moves = game.history({ verbose: true });
          const last = moves.length ? moves[moves.length - 1] : null;
          lastMove = last ? { from: last.from, to: last.to } : null;
          selectedSquare = null;
          pendingPremove = null;
          applyFinalClockPacket(packet);
          finishGame(packet.winner, terminal.message, false, true, 'position-terminal');
          try {
            if (board) setBoardPosition(game.fen(), false);
            updateHighlights();
          } catch (error) {
            console.error('Could not render the terminal game-end position:', error);
          }
          sendPacket({
            type: 'game-end-ack',
            gameId: gameId,
            currentPly: currentPly,
            winner: packet.winner
          });
        } else {
          sendPacket({ type: 'sync-request', gameId: gameId });
        }
        break;
      }

      case 'move':
        receiveMove(packet);
        break;

      case 'move-ack':
        acknowledgeReliableMove(packet);
        break;

      case 'game-end-ack':
        acknowledgeGameEnd(packet);
        break;

      case 'resume':
        handleResumePacket(packet, false);
        break;

      case 'resume-state':
        handleResumePacket(packet, true);
        break;

      case 'resume-rejected': {
        if (!gameId) break;
        if (packet.gameId === gameId && packet.reason === 'game-ended' &&
            ['white', 'black', 'draw'].includes(packet.winner)) {
          const localHistory = game.history();
          const nonPositionalEnd = ['draw-agreement', 'resignation', 'timeout', 'external']
            .includes(packet.resultType);
          const remoteExtendsLocal = Array.isArray(packet.history) &&
            isHistoryPrefix(localHistory, packet.history);
          const localHasOneRacedMove = nonPositionalEnd && Array.isArray(packet.history) &&
            isHistoryPrefix(packet.history, localHistory) &&
            localHistory.length - packet.history.length === 1;

          let candidate = null;
          let valid = Array.isArray(packet.history) && typeof packet.fen === 'string' &&
            packet.fen.length <= 120 && packet.history.length <= 600 &&
            packet.currentPly === packet.history.length &&
            (remoteExtendsLocal || localHasOneRacedMove);
          if (valid) {
            candidate = new Chess();
            for (const san of packet.history) {
              if (typeof san !== 'string' || san.length > 20 || !candidate.move(san)) {
                valid = false;
                break;
              }
            }
            valid = valid && candidate.fen() === packet.fen;
          }
          const terminal = valid ? getTerminalResult(candidate) : null;
          if (valid && (!terminal || terminal.winner === packet.winner)) {
            resumeRejectedSyncCount = 0;
            cancelActiveBoardInteractions();
            game = candidate;
            currentPly = packet.history.length;
            const moves = game.history({ verbose: true });
            const last = moves.length ? moves[moves.length - 1] : null;
            lastMove = last ? { from: last.from, to: last.to } : null;
            selectedSquare = null;
            pendingPremove = null;
            applyFinalClockPacket(packet);
            finishGame(
              packet.winner,
              getLocalResultMessage(packet.winner, terminal, packet.resultType),
              false,
              !localHasOneRacedMove,
              terminal ? 'position-terminal' : (packet.resultType || 'external')
            );
            try {
              if (board) setBoardPosition(game.fen(), false);
              updateHighlights();
            } catch (error) {
              console.error('Could not render the recovered terminal position:', error);
            }
          } else if (resumeRejectedSyncCount < 2) {
            resumeRejectedSyncCount += 1;
            sendPacket({ type: 'sync-request', gameId: gameId });
          } else {
            setConnectionStatus('Could not reconcile the final game state automatically.', 'error');
          }
        } else {
          setConnectionStatus(
            'The other browser has a different match. Reconnect using the same match on both devices.',
            'error'
          );
        }
        break;
      }

      case 'chat': {
        if (packet.gameId !== gameId) break;
        const message = safeText(packet.message, 500);
        if (message.trim()) {
          addChatMessage(opponentId || 'Friend', message, 'theirs');
          SoundFX.playChatNotification();
        }
        break;
      }

      case 'draw-offer':
        if (gameStarted && !gameOver && packet.gameId === gameId && !incomingDrawOffer) {
          const offerPly = Number.isInteger(packet.offerPly) ? packet.offerPly : currentPly;
          // Offers only apply to the exact position in which they were created.
          if (offerPly !== currentPly) {
            if (offerPly < currentPly) {
              sendPacket({ type: 'draw-decline', gameId: gameId, offerPly: offerPly });
            } else {
              sendPacket({ type: 'sync-request', gameId: gameId });
            }
            break;
          }
          if (drawOfferSent && drawOfferSentPly === offerPly) {
            // Simultaneous offers for the same position are mutual agreement.
            if (sendPacket({ type: 'draw-accept', gameId: gameId, offerPly: offerPly })) {
              finishGame('draw', 'You both offered a draw. Good game!', false, false, 'draw-agreement');
              break;
            }
          }
          incomingDrawOffer = true;
          incomingDrawOfferPly = offerPly;
          el.drawPrompt.hidden = false;
          pingAndBounce(el.drawPrompt);
          showToast('Your friend offered a draw.');
          addChatMessage('Remote Chess', 'Your friend offered a draw.', 'system');
        }
        break;

      case 'draw-accept':
        if (gameStarted && !gameOver && packet.gameId === gameId && drawOfferSent) {
          const acceptedPly = Number.isInteger(packet.offerPly) ?
            packet.offerPly : drawOfferSentPly;
          if (acceptedPly === drawOfferSentPly && currentPly === drawOfferSentPly) {
            finishGame('draw', 'Draw agreed. Good game!', false, false, 'draw-agreement');
          }
        }
        break;

      case 'draw-decline':
        if (!gameStarted || gameOver || packet.gameId !== gameId || !drawOfferSent) break;
        if (Number.isInteger(packet.offerPly) && packet.offerPly !== drawOfferSentPly) break;
        drawOfferSent = false;
        drawOfferSentPly = null;
        el.drawButton.disabled = gameOver;
        pingAndBounce(el.drawButton);
        addChatMessage('Remote Chess', 'Your draw offer was declined.', 'system');
        showToast('Your friend wants to keep playing.');
        break;

      case 'resign':
        if (gameStarted && !gameOver && packet.gameId === gameId) {
          finishGame(myColour, 'Your friend resigned. You win this one!', false, false, 'resignation');
        }
        break;

      case 'rematch-request': {
        const control = normalizeTimeControl(packet.timeControl);
        if (gameOver && packet.gameId === gameId && typeof packet.requestId === 'string' &&
            /^[A-Za-z0-9_-]{8,100}$/.test(packet.requestId) &&
            packet.requestId !== lastRematchId && control &&
            ['white', 'black'].includes(packet.requesterColour)) {
          if (pendingRematchId) {
            if (playerId < opponentId) break;
            pendingRematchId = null;
            pendingRematchConfig = null;
            el.rematchSetupPanel.hidden = true;
            el.rematchButton.hidden = false;
            el.rematchButton.disabled = false;
            el.rematchStatus.textContent = 'Your friend also requested a rematch. Using their offer.';
          }
          incomingRematchId = packet.requestId;
          incomingRematchConfig = {
            timeControl: control,
            requesterColour: packet.requesterColour
          };
          el.rematchDetails.textContent =
            'Time control: ' + describeTimeControl(control) + '. You will play ' +
            otherColour(packet.requesterColour) + '.';
          el.gameOverCard.hidden = true;
          el.showResultButton.hidden = true;
          el.rematchSetupPanel.hidden = true;
          el.rematchButton.hidden = false;
          el.boardGameOverlay.hidden = false;
          el.rematchPrompt.hidden = false;
          pingAndBounce(el.rematchPrompt);
          addChatMessage('Remote Chess', 'Your friend would like a rematch.', 'system');
        }
        break;
      }

      case 'rematch-accept':
        if (gameOver && packet.gameId === gameId &&
            packet.requestId === pendingRematchId && pendingRematchConfig) {
          const config = pendingRematchConfig;
          pendingRematchConfig = null;
          startRematch(packet.requestId, config.requesterColour, config.timeControl);
          pingAndBounce(el.youStrip);
        }
        break;

      case 'rematch-decline':
        if (gameOver && packet.gameId === gameId && packet.requestId === pendingRematchId) {
          pendingRematchId = null;
          pendingRematchConfig = null;
          el.rematchButton.disabled = false;
          el.rematchButton.hidden = false;
          el.rematchSetupPanel.hidden = true;
          el.rematchStatus.textContent = 'Your friend declined this time.';
          pingAndBounce(el.gameOverCard);
          addChatMessage('Remote Chess', 'Your friend declined the rematch.', 'system');
        }
        break;

      case 'rematch-ready':
        if (!gameOver && packet.protocol === 4 && packet.gameId === gameId &&
            packet.requestId === lastRematchId && !readyReceived) {
          readyReceived = true;
          if (myColour === 'white' && !gameStarted) startAuthoritativeGame();
        }
        break;

      case 'sync-request':
        if (!gameId || packet.gameId !== gameId) break;
        if (gameOver && gameResult) {
          sendPacket({
            type: 'resume-rejected',
            gameId: gameId,
            reason: 'game-ended',
            winner: gameResult.winner,
            resultType: gameResult.resultType || 'external',
            message: gameResult.message,
            fen: game.fen(),
            history: game.history(),
            currentPly: currentPly,
            timeControl: { minutes: selectedTimeControl.minutes, increment: selectedTimeControl.increment },
            clockState: GameClock.snapshot()
          });
        } else if (gameStarted) {
          sendPacket({
            type: 'state',
            gameId: gameId,
            snapshot: createGameSnapshot(),
            fen: game.fen(),
            history: game.history(),
            clockState: GameClock.snapshot(),
            clockCapturedAt: Date.now()
          });
        }
        break;

      case 'state':
        receiveState(packet);
        break;

      default:
        console.warn('Ignored unknown peer message type:', packet.type);
    }
  }

  function receiveMove(packet) {
    if (!packet) return;
    if (packet.gameId !== gameId || !gameId) {
      sendPacket({ type: 'sync-request', gameId: gameId });
      return;
    }
    if (typeof packet.from !== 'string' || !/^[a-h][1-8]$/.test(packet.from) ||
        typeof packet.to !== 'string' || !/^[a-h][1-8]$/.test(packet.to) ||
        !['q', 'r', 'b', 'n'].includes(packet.promotion)) {
      gameSyncReady = false;
      sendPacket({ type: 'sync-request', gameId: gameId });
      return;
    }
    if (!Number.isInteger(packet.ply) || packet.ply < 1 ||
        packet.moveId !== gameId + ':' + packet.ply) {
      gameSyncReady = false;
      sendPacket({ type: 'sync-request', gameId: gameId });
      return;
    }

    if (packet.ply <= currentPly) {
      const knownMove = game.history({ verbose: true })[packet.ply - 1];
      const matchesKnownMove = knownMove && knownMove.from === packet.from &&
        knownMove.to === packet.to &&
        (!knownMove.promotion || knownMove.promotion === packet.promotion);
      if (matchesKnownMove) {
        if (!gameOver) persistGameSession();
        sendPacket({ type: 'move-ack', gameId: gameId, moveId: packet.moveId, ply: packet.ply });
      } else {
        sendPacket({ type: 'sync-request', gameId: gameId });
      }
      return;
    }

    if (gameOver) {
      // A move already in flight when a terminal result was committed must not
      // disappear silently; return the terminal snapshot so both boards agree.
      if (gameResult && connection && connection.open) {
        sendPacket({
          type: 'resume-rejected',
          gameId: gameId,
          reason: 'game-ended',
          winner: gameResult.winner,
          resultType: gameResult.resultType || 'external',
          message: gameResult.message,
          fen: game.fen(),
          history: game.history(),
          currentPly: currentPly,
          timeControl: { minutes: selectedTimeControl.minutes, increment: selectedTimeControl.increment },
          clockState: GameClock.snapshot()
        });
      }
      return;
    }
    if (!gameStarted) {
      sendPacket({ type: 'sync-request', gameId: gameId });
      return;
    }
    if (packet.ply !== currentPly + 1 ||
        game.turn() !== sideCode(otherColour(myColour))) {
      gameSyncReady = false;
      sendPacket({ type: 'sync-request', gameId: gameId });
      return;
    }

    cancelActiveBoardInteractions();
    const move = game.move({ from: packet.from, to: packet.to, promotion: packet.promotion });
    if (!move) {
      gameSyncReady = false;
      sendPacket({ type: 'sync-request', gameId: gameId });
      return;
    }

    const terminal = getTerminalResult();
    if (terminal) {
      // Freeze before processing any late clock synchronization or UI work.
      GameClock.stop();
      storageRemove(GAME_SESSION_STORAGE_KEY);
      savedGameSession = null;
    }
    const remoteClock = packet.clockState;
    if (GameClock.isEnabled()) {
      const clockValid = GameClock.canApplyRemoteState(remoteClock) &&
        remoteClock.activeColor === sideCode(myColour);
      if (!clockValid && !terminal) {
        game.undo();
        gameSyncReady = false;
        sendPacket({ type: 'sync-request', gameId: gameId });
        return;
      }
      if (clockValid) {
        if (terminal) GameClock.applyFrozenState(remoteClock);
        else GameClock.applyRemoteState(remoteClock);
        clockAwaitingReconciliation = false;
      } else {
        GameClock.stop();
      }
    }

    currentPly += 1;
    gameSyncReady = true;
    stopResumeRetryLoop();
    if (drawOfferSent) {
      drawOfferSent = false;
      drawOfferSentPly = null;
      updateControlAvailability();
    }
    if (incomingDrawOffer) {
      incomingDrawOffer = false;
      incomingDrawOfferPly = null;
      el.drawPrompt.hidden = true;
      addChatMessage('Remote Chess', 'Your friend withdrew the draw offer by playing a move.', 'system');
    }
    pendingMovePackets = pendingMovePackets.filter(function (pending) {
      return pending.ply >= packet.ply;
    });
    lastMove = { from: move.from, to: move.to };
    selectedSquare = null;
    if (!terminal) SoundFX.playMove(move, game.in_check());
    recordCurrentMoveInChat();

    // The receiving client commits the move and result before asking the board
    // renderer to animate or rebuild anything.
    if (terminal) {
      renderFinalMoveList();
      finishGame(terminal.winner, terminal.message, false, true, 'position-terminal');
      try {
        if (board) setBoardPosition(game.fen(), false);
        updateHighlights();
      } catch (error) {
        console.error('Could not render the received checkmate position:', error);
      }
    } else {
      const receivedMoveGivesCheck = game.in_check();
      if (board) setBoardPosition(game.fen(), !receivedMoveGivesCheck);
      updateHighlights();
      updateGameUi();
    }

    if (!gameOver) {
      const stored = persistGameSession();
      if (!zeroTraceModeActive && !stored) {
        console.warn('Move was applied but local recovery storage is unavailable.');
      }
    }
    sendPacket({ type: 'move-ack', gameId: gameId, moveId: packet.moveId, ply: packet.ply });

    if (gameStarted && !gameOver) {
      startSessionPersistence();
      tryExecutePendingPremove();
    }
  }

  function receiveState(packet) {
    if (!packet || typeof packet !== 'object' || packet.gameId !== gameId) return;
    if (packet.snapshot) {
      const snapshot = packet.snapshot;
      if (snapshot.gameId !== gameId || snapshot.myColour === myColour) return;
      const status = applyRemoteGameSnapshot(snapshot, snapshot.myColour);
      if (status === 'conflict' || status === 'invalid') {
        gameSyncReady = false;
        sendPacket({
          type: 'resume',
          protocol: 4,
          gameId: gameId,
          senderColour: myColour,
          snapshot: createGameSnapshot()
        });
      } else {
        gameSyncReady = true;
        clockAwaitingReconciliation = false;
        resumeRejectedSyncCount = 0;
        stopResumeRetryLoop();
        setConnectionStatus('Connected securely.', 'success');
        if (status === 'remote-newer' || status === 'same') {
          addChatMessage('Remote Chess', 'The board and clocks were synchronised.', 'system');
        }
        updateGameUi();
        updateControlAvailability();
        tryExecutePendingPremove();
      }
      return;
    }

    // Compatibility path for a state packet from an older client.
    if (gameOver || !gameStarted) return;
    if (typeof packet.fen !== 'string' || packet.fen.length > 120 ||
        !Array.isArray(packet.history) || packet.history.length > 600) return;
    const replacement = new Chess();
    for (const san of packet.history) {
      if (typeof san !== 'string' || san.length > 20 || !replacement.move(san)) return;
    }
    if (replacement.fen() !== packet.fen || packet.history.length < currentPly ||
        !isHistoryPrefix(game.history(), packet.history)) return;
    // Wall-clock timestamps are local-device data; use the peer's clock snapshot as sent.
    const remoteClock = packet.clockState;
    const remotePositionIsTerminal = replacement.game_over() ||
      replacement.moves().length === 0 || replacement.insufficient_material() ||
      replacement.in_threefold_repetition() || replacement.in_draw();
    if (GameClock.isEnabled()) {
      const clockValid = GameClock.canApplyRemoteState(remoteClock) &&
        (remotePositionIsTerminal || remoteClock.activeColor === sideCode(myColour));
      if (!clockValid) return;
      if (remotePositionIsTerminal) GameClock.applyFrozenState(remoteClock);
      else GameClock.applyRemoteState(remoteClock);
    }
    cancelActiveBoardInteractions();
    game = replacement;
    gameSyncReady = true;
    currentPly = packet.history.length;
    pendingPremove = null;
    const verboseHistory = game.history({ verbose: true });
    const latestMove = verboseHistory.length ? verboseHistory[verboseHistory.length - 1] : null;
    lastMove = latestMove ? { from: latestMove.from, to: latestMove.to } : null;
    selectedSquare = null;
    clockAwaitingReconciliation = false;
    resumeRejectedSyncCount = 0;
    setConnectionStatus('Connected securely.', 'success');
    if (board) setBoardPosition(game.fen());
    updateHighlights();
    updateGameUi();
    updateControlAvailability();
    persistGameSession();
    addChatMessage('Remote Chess', 'The board was resynchronised.', 'system');
    tryExecutePendingPremove();
  }

  function isBoardInteractive() {
    return !!gameId && gameSyncReady && e2eeVerified &&
      !!connection && connection.open && gameStarted && !gameOver;
  }

  function isPlayersTurn() {
    return isBoardInteractive() && game.turn() === sideCode(myColour);
  }

  function canQueuePremove() {
    return isBoardInteractive() && game.turn() !== sideCode(myColour);
  }

  function getSquareFromTarget(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const squareElement = target.closest('.square-55d63');
    if (!squareElement || !el.myBoard.contains(squareElement)) return null;

    const squareClass = Array.from(squareElement.classList).find(function (name) {
      return /^square-[a-h][1-8]$/.test(name);
    });
    return squareClass ? squareClass.slice(7) : null;
  }

  // Resolve a square by its visible rectangle rather than the hit-test target.
  // Chessboard.js temporarily moves a dragged-piece image to <body>, where it
  // can sit above the square that the user is clicking.
  function getSquareFromPoint(x, y) {
    const squares = el.myBoard.querySelectorAll('.square-55d63');
    for (let i = 0; i < squares.length; i += 1) {
      const rect = squares[i].getBoundingClientRect();
      if (x >= rect.left && x < rect.right &&
          y >= rect.top && y < rect.bottom) {
        return getSquareFromTarget(squares[i]);
      }
    }
    return null;
  }

  function getSquareCenter(square) {
    if (!annotationBoardElement) return null;
    const squareElement = el.myBoard.querySelector('.square-' + square);
    if (!squareElement) return null;
    const boardRect = annotationBoardElement.getBoundingClientRect();
    const squareRect = squareElement.getBoundingClientRect();
    return {
      x: squareRect.left + squareRect.width / 2 - boardRect.left,
      y: squareRect.top + squareRect.height / 2 - boardRect.top
    };
  }

  function createSvgElement(name, attributes) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attributes || {}).forEach(function (key) {
      node.setAttribute(key, attributes[key]);
    });
    return node;
  }

  function drawAnnotationArrow(from, to, preview) {
    const start = getSquareCenter(from);
    const end = getSquareCenter(to);
    if (!start || !end || !annotationSvg) return;

    const line = createSvgElement('line', {
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      class: preview ? 'board-user-arrow board-user-arrow-preview' : 'board-user-arrow',
      'marker-end': 'url(#remote-chess-arrow-head)'
    });
    annotationSvg.appendChild(line);
  }

  function renderBoardAnnotations(preview) {
    if (!annotationBoardElement || !annotationSvg) return;
    // board.resize() and board.orientation() rebuild the squares, which drops
    // the arrow layer and square marks. Put them back before drawing.
    if (annotationSvg.parentNode !== annotationBoardElement) {
      annotationBoardElement.appendChild(annotationSvg);
    }
    markedSquares.forEach(function (square) {
      const squareElement = el.myBoard.querySelector('.square-' + square);
      if (squareElement) squareElement.classList.add('square-user-marked');
    });
    const rect = annotationBoardElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    annotationSvg.setAttribute('viewBox', '0 0 ' + rect.width + ' ' + rect.height);
    annotationSvg.setAttribute('width', rect.width);
    annotationSvg.setAttribute('height', rect.height);

    while (annotationSvg.firstChild) annotationSvg.removeChild(annotationSvg.firstChild);

    const defs = createSvgElement('defs');
    const marker = createSvgElement('marker', {
      id: 'remote-chess-arrow-head',
      viewBox: '0 0 10 10',
      refX: '8',
      refY: '5',
      markerWidth: '5',
      markerHeight: '5',
      orient: 'auto-start-reverse',
      markerUnits: 'strokeWidth'
    });
    marker.appendChild(createSvgElement('path', {
      d: 'M 0 0 L 10 5 L 0 10 z',
      class: 'board-user-arrow-head'
    }));
    defs.appendChild(marker);
    annotationSvg.appendChild(defs);

    boardArrows.forEach(function (arrow) {
      drawAnnotationArrow(arrow.from, arrow.to, false);
    });

    if (preview && preview.from && preview.to && preview.from !== preview.to) {
      drawAnnotationArrow(preview.from, preview.to, true);
    }
  }

  function initializeBoardAnnotations() {
    if (annotationSvg && annotationSvg.parentNode) annotationSvg.parentNode.removeChild(annotationSvg);
    annotationSvg = null;
    annotationBoardElement = el.myBoard.querySelector('.board-b72b1');
    if (!annotationBoardElement) return;
    annotationBoardElement.style.position = 'relative';

    annotationSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    annotationSvg.setAttribute('class', 'board-annotation-layer');
    annotationSvg.setAttribute('aria-hidden', 'true');
    annotationSvg.setAttribute('focusable', 'false');
    annotationBoardElement.appendChild(annotationSvg);

    markedSquares.forEach(function (square) {
      const squareElement = el.myBoard.querySelector('.square-' + square);
      if (squareElement) squareElement.classList.add('square-user-marked');
    });
    renderBoardAnnotations();
  }

  function toggleSquareAnnotation(square) {
    const squareElement = el.myBoard.querySelector('.square-' + square);
    if (!squareElement) return;
    if (markedSquares.has(square)) {
      markedSquares.delete(square);
      squareElement.classList.remove('square-user-marked');
    } else {
      markedSquares.add(square);
      squareElement.classList.add('square-user-marked');
    }
  }

  function toggleArrowAnnotation(from, to) {
    const key = from + '>' + to;
    if (boardArrows.has(key)) boardArrows.delete(key);
    else boardArrows.set(key, { from: from, to: to });
    renderBoardAnnotations();
  }

  function clearBoardAnnotations() {
    markedSquares.clear();
    boardArrows.clear();
    el.myBoard.querySelectorAll('.square-user-marked').forEach(function (square) {
      square.classList.remove('square-user-marked');
    });
    renderBoardAnnotations();
  }

  function handleBoardContextMenu(event) {
    event.preventDefault();
  }

  function handleBoardRightPointerDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 2 ||
        activeBoardPointer || activeBoardTouch || (event.buttons & 1)) return;
    const square = getSquareFromTarget(event.target);
    if (!square) return;

    event.preventDefault();
    event.stopPropagation();
    rightPointerGesture = {
      pointerId: event.pointerId,
      from: square,
      to: square
    };
    try {
      el.myBoard.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is optional; elementFromPoint still resolves the release square.
    }
  }

  function handleBoardRightPointerMove(event) {
    if (!rightPointerGesture || event.pointerId !== rightPointerGesture.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const square = getSquareFromTarget(target);
    rightPointerGesture.to = square;
    renderBoardAnnotations(
      square && square !== rightPointerGesture.from ?
        { from: rightPointerGesture.from, to: square } :
        null
    );
  }

  function handleBoardRightPointerUp(event) {
    if (!rightPointerGesture || event.pointerId !== rightPointerGesture.pointerId) return;
    event.preventDefault();
    event.stopPropagation();

    const gesture = rightPointerGesture;
    rightPointerGesture = null;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const destination = getSquareFromTarget(target);

    if (destination) {
      if (destination === gesture.from) toggleSquareAnnotation(gesture.from);
      else toggleArrowAnnotation(gesture.from, destination);
    }
    try {
      el.myBoard.releasePointerCapture(event.pointerId);
    } catch (error) {
      // The pointer may already have been released by the browser.
    }
    renderBoardAnnotations();
  }

  function handleBoardRightPointerCancel(event) {
    if (!rightPointerGesture || event.pointerId !== rightPointerGesture.pointerId) return;
    rightPointerGesture = null;
    try { el.myBoard.releasePointerCapture(event.pointerId); } catch (error) {}
    renderBoardAnnotations();
  }

  function processSquareTap(square) {
    if (!square || !isBoardInteractive()) return;
    clearHoverHighlights();
    const piece = game.get(square);

    // Allow selecting a friendly piece on either turn. On the opponent's turn,
    // the destination is queued as a premove rather than sent immediately.
    if (!selectedSquare) {
      if (!isPlayersTurn() && pendingPremove &&
          (pendingPremove.from === square || pendingPremove.to === square)) {
        pendingPremove = null;
        updateHighlights();
        el.boardHint.textContent = 'Premove cancelled.';
        return;
      }
      if (piece && piece.color === sideCode(myColour)) {
        if (isPlayersTurn() && game.moves({ square: square }).length === 0) {
          if (!showCheckResolutionFeedback()) showToast('That piece has no legal move in this position.');
          return;
        }
        selectSquare(square);
      }
      return;
    }

    if (square === selectedSquare) {
      clearSelection();
      return;
    }

    if (piece && piece.color === sideCode(myColour)) {
      selectSquare(square);
      return;
    }

    const result = submitBoardMove(selectedSquare, square, false);
    if (result) {
      clearSelection();
      updateHighlights();
    } else if (!piece) {
      clearSelection();
    }
  }

  function queuePremove(from, to) {
    if (!canQueuePremove() || !/^[a-h][1-8]$/.test(from) ||
        !/^[a-h][1-8]$/.test(to) || from === to) return false;
    const piece = game.get(from);
    if (!piece || piece.color !== sideCode(myColour)) return false;
    pendingPremove = { from: from, to: to, promotion: promotionChoice };
    selectedSquare = null;
    updateHighlights();
    el.boardHint.textContent = 'Premove queued: ' + from + ' → ' + to +
      '. It will play automatically if legal. Tap the source square to cancel.';
    return true;
  }

  function submitBoardMove(from, to, fromDrag) {
    if (isPlayersTurn()) return playMove(from, to, fromDrag);
    if (canQueuePremove() && queuePremove(from, to)) return { premove: true };
    return null;
  }

  function tryExecutePendingPremove() {
    if (!pendingPremove || !isPlayersTurn()) return false;
    const premove = pendingPremove;
    pendingPremove = null;
    const previousPromotion = promotionChoice;
    promotionChoice = premove.promotion || 'q';
    const move = playMove(premove.from, premove.to, false);
    promotionChoice = previousPromotion;
    if (!move) {
      if (gameOver || !isPlayersTurn()) return false;
      updateHighlights();
      el.boardHint.textContent = 'Premove could not be played. It was not legal in the new position.';
      showToast('Your premove was not legal after your friend’s move.');
      return false;
    }
    return true;
  }

  function handleBoardPointerOver(event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    if (selectedSquare || !isPlayersTurn()) {
      clearHoverHighlights();
      return;
    }

    const square = getSquareFromTarget(event.target);
    if (!square || square === hoveredSquare) return;
    clearHoverHighlights();

    const piece = game.get(square);
    if (!piece || piece.color !== sideCode(myColour)) return;

    const moves = game.moves({ square: square, verbose: true });
    if (!moves.length) return;

    hoveredSquare = square;
    const origin = el.myBoard.querySelector('.square-' + square);
    if (origin) origin.classList.add('square-hover-origin');

    moves.forEach(function (move) {
      const target = el.myBoard.querySelector('.square-' + move.to);
      if (target) target.classList.add(move.captured ? 'square-hover-capture' : 'square-hover-target');
    });
  }

  function handleBoardPointerOut(event) {
    if (event.relatedTarget && el.myBoard.contains(event.relatedTarget)) return;
    clearHoverHighlights();
  }

  function clearHoverHighlights() {
    hoveredSquare = null;
    if (!el.myBoard) return;
    el.myBoard.querySelectorAll('.square-hover-origin, .square-hover-target, .square-hover-capture')
      .forEach(function (square) {
        square.classList.remove('square-hover-origin', 'square-hover-target', 'square-hover-capture');
      });
  }

  function startMousePieceDrag(gesture, event) {
    if (!gesture || gesture.dragging || !gesture.sourceImage) return false;
    const rect = gesture.sourceImage.getBoundingClientRect();
    const ghost = gesture.sourceImage.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.classList.add('touch-drag-ghost');
    Object.assign(ghost.style, {
      position: 'fixed',
      left: event.clientX + 'px',
      top: event.clientY + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
      maxWidth: 'none',
      maxHeight: 'none',
      margin: '0',
      zIndex: '10000',
      opacity: '0.96',
      transform: 'translate(-50%, -50%) scale(1.06)',
      pointerEvents: 'none',
      objectFit: 'contain'
    });
    document.body.appendChild(ghost);
    gesture.dragging = true;
    gesture.ghost = ghost;
    gesture.sourceOpacity = gesture.sourceImage.style.opacity;
    gesture.sourceImage.style.opacity = '0.22';
    return true;
  }

  function handleBoardLeftPointerDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const square = getSquareFromTarget(event.target);
    if (!square || !isBoardInteractive()) {
      activeBoardPointer = null;
      return;
    }
    const piece = game.get(square);
    const canMoveOrPremove = piece && piece.color === sideCode(myColour) &&
      (canQueuePremove() || game.moves({ square: square }).length > 0);
    const squareElement = el.myBoard.querySelector('.square-' + square);
    const sourceImage = squareElement && canMoveOrPremove ? squareElement.querySelector('img') : null;
    activeBoardPointer = {
      pointerId: event.pointerId,
      revision: interactionRevision,
      square: square,
      startX: event.clientX,
      startY: event.clientY,
      sourceImage: piece && piece.color === sideCode(myColour) ? sourceImage : null,
      dragging: false,
      ghost: null,
      sourceOpacity: '',
      destination: null
    };
    try { el.myBoard.setPointerCapture(event.pointerId); } catch (error) {}
  }

  function handleBoardLeftPointerMove(event) {
    const gesture = activeBoardPointer;
    if (!gesture || event.pointerType !== 'mouse' || event.pointerId !== gesture.pointerId ||
        gesture.revision !== interactionRevision) return;
    const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    if (!gesture.dragging && distance >= BOARD_DRAG_THRESHOLD && gesture.sourceImage) {
      startMousePieceDrag(gesture, event);
    }
    if (!gesture.dragging) return;
    if (event.cancelable) event.preventDefault();
    if (gesture.ghost) {
      gesture.ghost.style.left = event.clientX + 'px';
      gesture.ghost.style.top = event.clientY + 'px';
    }
    clearHoverHighlights();
    const origin = el.myBoard.querySelector('.square-' + gesture.square);
    if (origin) origin.classList.add('square-hover-origin');
    const destination = getSquareFromPoint(event.clientX, event.clientY);
    gesture.destination = destination;
    if (destination && destination !== gesture.square) {
      const target = el.myBoard.querySelector('.square-' + destination);
      const targetPiece = game.get(destination);
      if (target && !targetPiece) target.classList.add('square-hover-target');
      else if (target && targetPiece.color !== sideCode(myColour)) {
        target.classList.add('square-hover-capture');
      }
    }
  }

  function cleanupMousePieceDrag(gesture) {
    if (!gesture) return;
    if (gesture.ghost && gesture.ghost.parentNode) gesture.ghost.parentNode.removeChild(gesture.ghost);
    if (gesture.sourceImage) gesture.sourceImage.style.opacity = gesture.sourceOpacity || '';
    clearHoverHighlights();
  }

  function handleBoardLeftPointerUp(event) {
    const gesture = activeBoardPointer;
    if (!gesture || event.pointerType !== 'mouse' || event.pointerId !== gesture.pointerId) return;
    activeBoardPointer = null;
    suppressBoardClickUntil = Date.now() + 600;
    const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    const destination = getSquareFromPoint(event.clientX, event.clientY);
    try { el.myBoard.releasePointerCapture(event.pointerId); } catch (error) {}
    if (gesture.revision !== interactionRevision || !isBoardInteractive()) {
      cleanupMousePieceDrag(gesture);
      return;
    }

    if (gesture.dragging) {
      cleanupMousePieceDrag(gesture);
      if (destination && destination !== gesture.square) {
        const targetPiece = game.get(destination);
        if (targetPiece && targetPiece.color === sideCode(myColour)) {
          selectSquare(destination);
        } else {
          selectedSquare = null;
          submitBoardMove(gesture.square, destination, true);
        }
      } else if (destination === gesture.square) {
        processSquareTap(gesture.square);
      } else {
        selectedSquare = null;
      }
      // Accepted moves update the board in playMove(); failed drops and
      // premoves leave its position unchanged, so only refresh the overlays.
      updateHighlights();
      return;
    }

    cleanupMousePieceDrag(gesture);
    if (distance < BOARD_DRAG_THRESHOLD) {
      processSquareTap(gesture.square);
    } else if (isPlayersTurn()) {
      const piece = game.get(gesture.square);
      if (piece && piece.color === sideCode(myColour) &&
          game.moves({ square: gesture.square }).length === 0) {
        if (!showCheckResolutionFeedback()) {
          showToast('That piece has no legal move in this position.');
        }
      }
    }
  }

  function handleBoardLeftPointerCancel(event) {
    if (!activeBoardPointer || event.pointerId !== activeBoardPointer.pointerId) return;
    const gesture = activeBoardPointer;
    activeBoardPointer = null;
    try { el.myBoard.releasePointerCapture(event.pointerId); } catch (error) {}
    cleanupMousePieceDrag(gesture);
    setBoardPosition(game.fen());
    updateHighlights();
  }

  function handleBoardClick(event) {
    if (Date.now() < suppressBoardClickUntil) return;
    clearHoverHighlights();
    processSquareTap(getSquareFromTarget(event.target));
  }

  function findTouchById(touchList, identifier) {
    if (!touchList) return null;
    for (let index = 0; index < touchList.length; index += 1) {
      if (touchList[index].identifier === identifier) return touchList[index];
    }
    return null;
  }

  function updateTouchDragPreview(gesture, touch) {
    if (!gesture || !gesture.dragging || !touch) return;

    if (gesture.ghost) {
      gesture.ghost.style.left = touch.clientX + 'px';
      gesture.ghost.style.top = touch.clientY + 'px';
    }

    clearHoverHighlights();
    if (gesture.square) {
      const origin = el.myBoard.querySelector('.square-' + gesture.square);
      if (origin) origin.classList.add('square-hover-origin');
    }

    const destination = getSquareFromPoint(touch.clientX, touch.clientY);
    gesture.destination = destination;
    if (destination && destination !== gesture.square) {
      const destinationElement = el.myBoard.querySelector('.square-' + destination);
      const targetPiece = game.get(destination);
      if (destinationElement && !targetPiece) {
        destinationElement.classList.add('square-hover-target');
      } else if (destinationElement && targetPiece.color !== sideCode(myColour)) {
        destinationElement.classList.add('square-hover-capture');
      }
    }
  }

  function startTouchPieceDrag(gesture, touch) {
    if (!gesture || gesture.dragging || !gesture.sourceImage) return false;

    const rect = gesture.sourceImage.getBoundingClientRect();
    const ghost = gesture.sourceImage.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.classList.add('touch-drag-ghost');
    ghost.style.position = 'fixed';
    ghost.style.left = touch.clientX + 'px';
    ghost.style.top = touch.clientY + 'px';
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.maxWidth = 'none';
    ghost.style.maxHeight = 'none';
    ghost.style.margin = '0';
    ghost.style.zIndex = '10000';
    ghost.style.opacity = '0.96';
    ghost.style.transform = 'translate(-50%, -50%) scale(1.06)';
    ghost.style.pointerEvents = 'none';
    ghost.style.objectFit = 'contain';
    document.body.appendChild(ghost);

    gesture.dragging = true;
    gesture.ghost = ghost;
    gesture.sourceOpacity = gesture.sourceImage.style.opacity;
    gesture.sourceImage.style.opacity = '0.22';
    updateTouchDragPreview(gesture, touch);
    return true;
  }

  function cleanupTouchPieceDrag(gesture) {
    if (!gesture) return;
    if (gesture.ghost && gesture.ghost.parentNode) {
      gesture.ghost.parentNode.removeChild(gesture.ghost);
    }
    if (gesture.sourceImage) {
      gesture.sourceImage.style.opacity = gesture.sourceOpacity || '';
    }
    clearHoverHighlights();
  }

  function cancelActiveBoardInteractions() {
    const mouseGesture = activeBoardPointer;
    const touchGesture = activeBoardTouch;
    const rightGesture = rightPointerGesture;
    activeBoardPointer = null;
    activeBoardTouch = null;
    rightPointerGesture = null;
    interactionRevision += 1;
    if (mouseGesture) {
      try { el.myBoard.releasePointerCapture(mouseGesture.pointerId); } catch (error) {}
    }
    if (rightGesture) {
      try { el.myBoard.releasePointerCapture(rightGesture.pointerId); } catch (error) {}
    }
    cleanupMousePieceDrag(mouseGesture);
    cleanupTouchPieceDrag(touchGesture);
    clearHoverHighlights();
    renderBoardAnnotations();
    document.querySelectorAll('body > .touch-drag-ghost').forEach(function (node) {
      node.remove();
    });
  }

  function setBoardPosition(fen, animate) {
    cancelActiveBoardInteractions();
    if (!board) return;
    board.position(fen, animate !== false);
    window.requestAnimationFrame(function () {
      renderBoardAnnotations();
      updateHighlights();
    });
  }

  function setBoardOrientation(colour) {
    cancelActiveBoardInteractions();
    if (!board) return;
    board.orientation(colour);
    initializeBoardAnnotations();
    window.requestAnimationFrame(function () {
      if (board) board.resize();
      renderBoardAnnotations();
      updateHighlights();
    });
  }

  function handleBoardTouchStart(event) {
    if (!isBoardInteractive()) {
      cleanupTouchPieceDrag(activeBoardTouch);
      activeBoardTouch = null;
      return;
    }
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();

    if (event.touches.length !== 1) {
      cleanupTouchPieceDrag(activeBoardTouch);
      activeBoardTouch = null;
      return;
    }

    const touch = event.touches[0];
    const square = getSquareFromPoint(touch.clientX, touch.clientY) ||
      getSquareFromTarget(document.elementFromPoint(touch.clientX, touch.clientY) || event.target);
    const piece = square ? game.get(square) : null;
    const touchCanDrag = piece && piece.color === sideCode(myColour) &&
      (canQueuePremove() || game.moves({ square: square }).length > 0);
    const squareElement = square ? el.myBoard.querySelector('.square-' + square) : null;
    const sourceImage = squareElement && touchCanDrag ? squareElement.querySelector('img') : null;

    activeBoardTouch = {
      identifier: touch.identifier,
      revision: interactionRevision,
      square: square,
      startX: touch.clientX,
      startY: touch.clientY,
      sourceImage: piece && piece.color === sideCode(myColour) && isBoardInteractive() ?
        sourceImage : null,
      dragging: false,
      ghost: null,
      sourceOpacity: '',
      destination: null
    };
  }

  function handleBoardTouchMove(event) {
    const gesture = activeBoardTouch;
    if (!gesture) return;
    if (!isBoardInteractive()) {
      cleanupTouchPieceDrag(gesture);
      activeBoardTouch = null;
      return;
    }
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();

    const touch = findTouchById(event.touches, gesture.identifier);
    if (!touch) return;

    const distance = Math.hypot(
      touch.clientX - gesture.startX,
      touch.clientY - gesture.startY
    );
    if (!gesture.dragging && distance >= BOARD_DRAG_THRESHOLD && gesture.sourceImage) {
      startTouchPieceDrag(gesture, touch);
    }
    if (gesture.dragging) updateTouchDragPreview(gesture, touch);
  }

  function handleBoardTouchEnd(event) {
    const gesture = activeBoardTouch;
    if (!gesture) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();

    const touch = findTouchById(event.changedTouches, gesture.identifier);
    activeBoardTouch = null;
    suppressBoardClickUntil = Date.now() + 500;
    if (!touch) {
      cleanupTouchPieceDrag(gesture);
      return;
    }

    const distance = Math.hypot(
      touch.clientX - gesture.startX,
      touch.clientY - gesture.startY
    );

    if (gesture.dragging) {
      const destination = getSquareFromPoint(touch.clientX, touch.clientY);
      cleanupTouchPieceDrag(gesture);
      if (gesture.revision !== interactionRevision || !isBoardInteractive()) return;

      if (destination && destination !== gesture.square) {
        const targetPiece = game.get(destination);
        if (targetPiece && targetPiece.color === sideCode(myColour)) {
          selectSquare(destination);
        } else {
          selectedSquare = null;
          submitBoardMove(gesture.square, destination, true);
        }
      } else if (destination === gesture.square) {
        processSquareTap(gesture.square);
      } else {
        selectedSquare = null;
      }

      updateHighlights();
      return;
    }

    // A short touch remains the original tap-select / tap-destination gesture.
    if (distance < BOARD_DRAG_THRESHOLD &&
        gesture.revision === interactionRevision && isBoardInteractive()) {
      processSquareTap(gesture.square);
    }
  }

  function handleBoardTouchCancel(event) {
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    cleanupTouchPieceDrag(activeBoardTouch);
    activeBoardTouch = null;
    suppressBoardClickUntil = Date.now() + 500;
    setBoardPosition(game.fen());
  }


  const BOARD_FILES = 'abcdefgh';

  function findKingSquare(color) {
    for (let rank = 8; rank >= 1; rank -= 1) {
      for (let fileIndex = 0; fileIndex < 8; fileIndex += 1) {
        const square = BOARD_FILES.charAt(fileIndex) + String(rank);
        const piece = game.get(square);
        if (piece && piece.type === 'k' && piece.color === color) {
          return square;
        }
      }
    }
    return null;
  }

  function showCheckResolutionFeedback() {
    if (!game.in_check()) return false;
    el.boardHint.textContent = 'You are in check. Choose a legal move that gets your king out of check.';
    showToast('That move does not resolve check. Move your king to safety, block the check, or capture the checking piece.', 'error');
    const kingSquare = findKingSquare(game.turn());
    const kingElement = kingSquare && el.myBoard.querySelector('.square-' + kingSquare);
    if (kingElement) {
      kingElement.classList.remove('check-attempt-pulse');
      void kingElement.offsetWidth;
      kingElement.classList.add('check-attempt-pulse');
      window.setTimeout(function () {
        kingElement.classList.remove('check-attempt-pulse');
      }, 900);
    }
    return true;
  }

  function selectSquare(square) {
    if (!square || !isBoardInteractive()) return;
    if (isPlayersTurn() && game.moves({ square: square }).length === 0) {
      selectedSquare = null;
      updateHighlights();
      if (!showCheckResolutionFeedback()) showToast('That piece has no legal move in this position.');
      return;
    }
    selectedSquare = square;
    updateHighlights();
  }

  function clearSelection() {
    selectedSquare = null;
    updateHighlights();
  }

  function playMove(from, to, fromDrag) {
    if (!isPlayersTurn()) return null;
    GameClock.tick();
    if (gameOver || !gameStarted) return null;
    const move = game.move({ from: from, to: to, promotion: promotionChoice });
    if (!move) {
      showCheckResolutionFeedback();
      return null;
    }
    const clockState = GameClock.completeMove(move.color);
    if (GameClock.isEnabled() && !clockState) {
      game.undo();
      sendPacket({ type: 'sync-request', gameId: gameId });
      return null;
    }
    let terminal = getTerminalResult();
    // chess.js also marks a mating SAN with '#'. Keep this local-move fallback
    // so the player who delivered mate never depends only on a later peer packet.
    if (!terminal && typeof move.san === 'string' && /#$/.test(move.san)) {
      const winner = move.color === 'w' ? 'white' : 'black';
      terminal = {
        winner: winner,
        message: winner === myColour ?
          'Checkmate! Lovely play — you win!' :
          'Checkmate. Your friend takes this one!'
      };
    }
    if (terminal) {
      GameClock.stop();
      storageRemove(GAME_SESSION_STORAGE_KEY);
      savedGameSession = null;
    }
    currentPly += 1;
    pendingPremove = null;
    lastMove = { from: move.from, to: move.to };
    selectedSquare = null;
    clearHoverHighlights();
    if (incomingDrawOffer) {
      sendPacket({
        type: 'draw-decline',
        gameId: gameId,
        offerPly: incomingDrawOfferPly
      });
      incomingDrawOffer = false;
      incomingDrawOfferPly = null;
      el.drawPrompt.hidden = true;
    }
    if (drawOfferSent) {
      drawOfferSent = false;
      drawOfferSentPly = null;
      updateControlAvailability();
    }
    enqueueReliableMove({
      type: 'move',
      from: move.from,
      to: move.to,
      promotion: move.promotion || promotionChoice,
      ply: currentPly,
      clockState: clockState
    }, !terminal);
    const givesCheck = game.in_check();
    if (!terminal) SoundFX.playMove(move, givesCheck);
    recordCurrentMoveInChat();

    // Finalize a mating move before board animation/cleanup can interrupt the
    // result UI. The completed position is then rendered beneath the popup.
    if (terminal) {
      renderFinalMoveList();
      try {
        finishGame(terminal.winner, terminal.message, true, true);
      } catch (error) {
        console.error('Could not complete the local checkmate transition:', error);
      }

      // Enforce the delivering player's terminal UI locally as well. This is
      // intentionally idempotent with finishGame() and cannot wait for an ACK.
      gameOver = true;
      gameStarted = false;
      if (!gameResult) {
        gameResult = {
          winner: terminal.winner,
          message: terminal.message,
          resultType: 'position-terminal'
        };
      }
      GameClock.stop();
      GameClock.render();
      recordCurrentMoveInChat();
      renderFinalMoveList();
      if (!gameOverResultChatLogged) {
        addChatMessage('Remote Chess', gameResult.message, 'system');
        gameOverResultChatLogged = true;
      }
      renderGameOverCard(gameResult.winner, gameResult.message);
      try {
        if (board) setBoardPosition(game.fen(), false);
        updateHighlights();
      } catch (error) {
        console.error('Could not render the final checkmate position:', error);
      }
    } else {
      if (board) setBoardPosition(game.fen(), !fromDrag && !givesCheck);
      updateHighlights();
      updateGameUi();
    }
    return move;
  }

  function updateHighlights() {
    const squares = Array.from(el.myBoard.querySelectorAll('.square-55d63'));
    squares.forEach(function (square) {
      square.classList.remove(
        'selected-square', 'last-move', 'in-check', 'premove-source',
        'premove-target', 'selected-legal-target', 'selected-legal-capture',
        'square-hover-origin', 'square-hover-target', 'square-hover-capture'
      );
      square.removeAttribute('data-check-highlight');
      // Clear the previous check tile's inline override before recalculating.
      square.style.removeProperty('background-color');
      square.style.removeProperty('background-image');
      square.style.removeProperty('box-shadow');
      square.style.removeProperty('outline');
      square.style.removeProperty('outline-offset');
    });

    if (lastMove) {
      const fromSquare = el.myBoard.querySelector('.square-' + lastMove.from);
      const toSquare = el.myBoard.querySelector('.square-' + lastMove.to);
      if (fromSquare) fromSquare.classList.add('last-move');
      if (toSquare) toSquare.classList.add('last-move');
    }
    if (selectedSquare) {
      const selected = el.myBoard.querySelector('.square-' + selectedSquare);
      if (selected) selected.classList.add('selected-square');
      if (isPlayersTurn()) {
        game.moves({ square: selectedSquare, verbose: true }).forEach(function (move) {
          const target = el.myBoard.querySelector('.square-' + move.to);
          if (target) target.classList.add(
            move.captured ? 'selected-legal-capture' : 'selected-legal-target'
          );
        });
      }
    }

    if (pendingPremove) {
      const source = el.myBoard.querySelector('.square-' + pendingPremove.from);
      const target = el.myBoard.querySelector('.square-' + pendingPremove.to);
      if (source) source.classList.add('premove-source');
      if (target) target.classList.add('premove-target');
    }

    function paintCheckedKingSquare() {
      const currentSquares = Array.from(el.myBoard.querySelectorAll('.square-55d63'));
      currentSquares.forEach(function (square) {
        square.classList.remove('in-check');
        square.removeAttribute('data-check-highlight');
      });
      if (!game.in_check()) return;

      const kingSquareName = findKingSquare(game.turn());
      if (!kingSquareName) return;

      const kingSquare = currentSquares.find(function (square) {
        return square.classList.contains('square-' + kingSquareName) ||
          square.getAttribute('data-square') === kingSquareName;
      });
      if (!kingSquare) {
        console.warn('Could not find the rendered square for the checked king:', kingSquareName);
        return;
      }
      kingSquare.classList.add('in-check');
      kingSquare.setAttribute('data-check-highlight', 'true');
    }

    paintCheckedKingSquare();
    window.requestAnimationFrame(paintCheckedKingSquare);
  }

  function renderMoveList() {
    if (!el.moveList || !el.moveTotal) return;
    const history = game.history();
    el.moveTotal.textContent = Math.ceil(history.length / 2) + (Math.ceil(history.length / 2) === 1 ? ' move' : ' moves');
    el.moveList.replaceChildren();

    if (history.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'move-list-empty';
      empty.textContent = 'Moves will appear here.';
      el.moveList.appendChild(empty);
      return;
    }

    for (let index = 0; index < history.length; index += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';

      const number = document.createElement('span');
      number.className = 'move-number';
      number.textContent = String(Math.floor(index / 2) + 1) + '.';
      row.appendChild(number);

      const whiteMove = document.createElement('span');
      whiteMove.className = 'move-cell' + (index === history.length - 1 ? ' last-move' : '');
      whiteMove.textContent = history[index];
      row.appendChild(whiteMove);

      const blackMove = document.createElement('span');
      blackMove.className = 'move-cell' + (index + 1 === history.length - 1 ? ' last-move' : '') +
        (typeof history[index + 1] === 'undefined' ? ' empty' : '');
      blackMove.textContent = history[index + 1] || ' ';
      row.appendChild(blackMove);
      el.moveList.appendChild(row);
    }

    window.requestAnimationFrame(function () {
      el.moveList.scrollTop = el.moveList.scrollHeight;
    });
  }

  function updateGameUi() {
    renderMoveList();
    const moveNumber = Math.max(1, Math.ceil(currentPly / 2));
    el.moveCount.textContent = gameOver ? 'Game over' : 'Move ' + moveNumber;

    if (gameOver) {
      updateControlAvailability();
      GameClock.render();
      return;
    }
    if (!gameStarted) {
      el.boardHint.textContent = 'Waiting for both players to sync the time control.';
      updateControlAvailability();
      GameClock.render();
      return;
    }
    el.boardHint.textContent = pendingPremove ?
      'Premove queued: ' + pendingPremove.from + ' → ' + pendingPremove.to +
        '. It will play automatically if legal. Tap either marked square to cancel.' :
      'Last move is highlighted on the board.';
    updateControlAvailability();
    GameClock.render();

    const terminal = getTerminalResult();
    if (terminal) finishGame(terminal.winner, terminal.message, true, true);
  }

  function getTerminalResult(position) {
    const currentPosition = position || game;
    const legalMoves = currentPosition.moves();
    if (legalMoves.length === 0) {
      if (currentPosition.in_check()) {
        const winner = currentPosition.turn() === 'w' ? 'black' : 'white';
        return {
          winner: winner,
          message: winner === myColour ?
            'Checkmate! Lovely play — you win!' :
            'Checkmate. Your friend takes this one!'
        };
      }
      return { winner: 'draw', message: 'Stalemate. Neither side can make a legal move.' };
    }
    if (currentPosition.insufficient_material()) {
      return { winner: 'draw', message: 'Not enough pieces left to force checkmate.' };
    }
    if (currentPosition.in_threefold_repetition()) {
      return { winner: 'draw', message: 'The same position appeared three times.' };
    }
    if (currentPosition.in_draw()) {
      return { winner: 'draw', message: 'The game is drawn. Good game!' };
    }
    return null;
  }

  function getLocalResultMessage(winner, terminalResult, resultType) {
    if (terminalResult) return terminalResult.message;
    if (resultType === 'resignation') {
      return winner === myColour ? 'Your friend resigned. You win this one!' : 'You resigned. Your friend wins this one.';
    }
    if (resultType === 'timeout') {
      return winner === 'draw' ? 'Time ran out, but neither side had enough material to checkmate.' :
        (winner === myColour ? 'Your friend ran out of time. You win!' : 'You ran out of time. Your friend wins.');
    }
    if (winner === 'draw') return 'The game ended in a draw. Good game!';
    return winner === myColour ?
      'Your friend ended the game. You win!' :
      'The game has ended in your friend’s favour.';
  }

  function updatePromotionGlyphs() {
    const glyphs = myColour === 'black' ? ['♛', '♜', '♝', '♞'] : ['♕', '♖', '♗', '♘'];
    el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (button) {
      const index = ['q', 'r', 'b', 'n'].indexOf(button.dataset.promotion);
      if (index >= 0) button.textContent = glyphs[index];
    });
  }

  function updateControlAvailability() {
    const connected = !!connection && connection.open && e2eeVerified;
    el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (button) {
      button.disabled = !isBoardInteractive();
    });
    el.drawButton.disabled = !connected || !gameStarted || gameOver || drawOfferSent;
    el.resignButton.disabled = !connected || !gameStarted || gameOver;
    const chatUnavailable = !connected || (!gameStarted && !gameOver);
    el.chatInput.disabled = chatUnavailable;
    const sendButton = el.chatForm.querySelector('button');
    if (sendButton) sendButton.disabled = chatUnavailable;
  }

  function finishGame(winner, message, notifyPeer, preserveFinalMove, resultType) {
    if (gameOver) {
      // A repeated terminal signal completes any final UI work that may have
      // been interrupted after the clocks were frozen.
      GameClock.stop();
      GameClock.render();
      recordCurrentMoveInChat();
      renderFinalMoveList();
      if (gameResult && !gameOverResultChatLogged) {
        addChatMessage('Remote Chess', gameResult.message, 'system');
        gameOverResultChatLogged = true;
      }
      if (gameResult) renderGameOverCard(gameResult.winner, gameResult.message);
      else presentGameOverCard();
      return;
    }
    const terminalResult = getTerminalResult();
    resultType = resultType || (terminalResult ? 'position-terminal' : 'external');
    message = safeText(message, 300) || getLocalResultMessage(winner, terminalResult);

    // Capture the precise remaining time, then freeze locally before any
    // networking, animation, or result-card work can leave the interval alive.
    const finalClockState = GameClock.snapshot();
    GameClock.applyFrozenState(finalClockState);
    GameClock.stop();
    GameClock.render();

    if (notifyPeer && connection && connection.open && gameId) {
      startGameEndRetry({
        type: 'game-end',
        gameId: gameId,
        winner: winner,
        resultType: resultType,
        message: safeText(message, 300),
        fen: game.fen(),
        history: game.history(),
        currentPly: currentPly,
        timeControl: { minutes: selectedTimeControl.minutes, increment: selectedTimeControl.increment },
        clockState: finalClockState
      });
    }
    gameOver = true;
    gameStarted = false;
    gameResult = { winner: winner, message: safeText(message, 300), resultType: resultType };
    completedGameId = gameId || null;
    completedOpponentId = opponentId || null;
    // Commit the visible result and terminal move before board cleanup. A
    // rendering issue must not leave a completed game looking unfinished.
    GameClock.stop();
    GameClock.render();
    recordCurrentMoveInChat();
    renderFinalMoveList();
    if (!gameOverResultChatLogged) {
      addChatMessage('Remote Chess', message, 'system');
      gameOverResultChatLogged = true;
    }
    renderGameOverCard(winner, message);
    // Keep this second stop as a defensive guard against any clock state
    // changes triggered while the terminal packet was being delivered.
    GameClock.stop();
    GameClock.render();
    SoundFX.playGameOver();
    stopHandshakeRetry();
    clockAwaitingReconciliation = false;
    selectedSquare = null;
    pendingPremove = null;
    cancelActiveBoardInteractions();
    clearHoverHighlights();
    stopSessionPersistence();
    stopResumeRetryLoop();
    if (automaticReconnectTimer !== null) {
      window.clearTimeout(automaticReconnectTimer);
      automaticReconnectTimer = null;
    }
    try {
      if (GAME_SESSION_STORAGE_KEY) storageRemove(GAME_SESSION_STORAGE_KEY);
    } catch (error) {}
    savedGameSession = null;
    if (preserveFinalMove && connection && connection.open) {
      pendingMovePackets = pendingMovePackets.filter(function (packet) {
        return packet.gameId === gameId && packet.ply === currentPly;
      });
      if (pendingMovePackets.length) startMoveRetryLoop();
      else stopMoveRetryLoop();
    } else {
      stopMoveRetryLoop();
      pendingMovePackets = [];
    }
    drawOfferSent = false;
    drawOfferSentPly = null;
    incomingDrawOffer = false;
    incomingDrawOfferPly = null;
    resumeRejectedSyncCount = 0;
    el.drawPrompt.hidden = true;
    el.rematchPrompt.hidden = true;
    el.rematchButton.hidden = false;
    el.rematchSetupPanel.hidden = true;
    el.rematchCustomTimeFields.hidden = true;
    el.rematchCustomTimeError.classList.remove('visible');
    pendingRematchId = null;
    pendingRematchConfig = null;
    incomingRematchId = null;
    incomingRematchConfig = null;
    el.viewBoardButton.hidden = false;
    el.showResultButton.hidden = true;
    el.abandonSavedGameButton.hidden = true;
    if ((!connection || !connection.open) && (completedOpponentId || opponentId)) {
      el.reconnectNowButton.hidden = false;
      el.reconnectNowButton.disabled = false;
      el.reconnectNowButton.textContent = 'Reconnect now';
    } else {
      el.reconnectNowButton.hidden = true;
    }
    bounceElement(el.gameOverCard);
    try {
      updateControlAvailability();
    } catch (error) {
      console.error('Could not update game controls after game over:', error);
    }
    try {
      updateHighlights();
    } catch (error) {
      console.error('Could not update board highlights after game over:', error);
    }
  }

  // A lone king can never mate, and a single bishop or knight cannot mate a
  // lone king.
  function canStillWinOnTime(colour) {
    const own = [];
    const others = [];
    for (let rank = 8; rank >= 1; rank -= 1) {
      for (let fileIndex = 0; fileIndex < 8; fileIndex += 1) {
        const piece = game.get(BOARD_FILES.charAt(fileIndex) + String(rank));
        if (!piece || piece.type === 'k') continue;
        if (piece.color === colour) own.push(piece);
        else others.push(piece);
      }
    }
    if (own.length === 0) return false;
    return !(others.length === 0 && own.length === 1 && (own[0].type === 'b' || own[0].type === 'n'));
  }

  function finishOnTimeout(losingColor, notifyPeer) {
    if (gameOver || (losingColor !== 'w' && losingColor !== 'b')) return;
    if (notifyPeer) sendPacket({ type: 'timeout', gameId: gameId, losingColor: losingColor });

    if (game.insufficient_material() || !canStillWinOnTime(losingColor === 'w' ? 'b' : 'w')) {
      finishGame('draw', 'Time ran out, but there was not enough material to checkmate. It is a draw.', false, false, 'timeout');
      return;
    }

    const winnerColor = losingColor === 'w' ? 'black' : 'white';
    finishGame(
      winnerColor,
      winnerColor === myColour ? 'Your friend ran out of time. You win!' : 'You ran out of time. Your friend wins.',
      false, false, 'timeout'
    );
  }

  function onClockTimeout(losingColor) {
    if (!gameStarted || gameOver || !gameId) return;

    // Only the player whose own clock reaches zero declares a timeout.
    // The other browser has only an estimate of that clock; pause and ask its
    // owner for an authoritative position/clock snapshot instead.
    if (losingColor !== sideCode(myColour)) {
      GameClock.stop();
      gameSyncReady = false;
      clockAwaitingReconciliation = true;
      setConnectionStatus('Checking the opponent’s clock with their browser…', 'ready');
      if (el.boardHint) el.boardHint.textContent = 'The opponent’s clock appears to have expired. Waiting for their authoritative clock and position.';
      updateControlAvailability();
      if (connection && connection.open && e2eeVerified) {
        sendPacket({ type: 'sync-request', gameId: gameId });
      }
      return;
    }

    finishOnTimeout(losingColor, true);
  }

  function startAuthoritativeGame() {
    if (myColour !== 'white' || gameOver || gameStarted || !activeMatchToken ||
        !readyReceived || !connection || !connection.open) return;
    stopHandshakeRetry();
    gameId = gameId || makeRequestId('game');
    gameStarted = true;
    updatePreGameControls();
    gameResult = null;
    if (!GameClock.start()) {
      gameStarted = false;
      updatePreGameControls();
      return;
    }
    const packet = {
      type: 'game-start',
      protocol: 4,
      gameId: gameId,
      matchToken: activeMatchToken,
      timeControl: selectedTimeControl,
      clockState: GameClock.snapshot(),
      clockCapturedAt: Date.now()
    };
    // Save the session before the first game-start packet leaves this browser.
    persistGameSession();
    if (!sendHandshakeWithRetry(packet)) {
      gameStarted = false;
      gameSyncReady = false;
      GameClock.stop();
      persistGameSession();
      return;
    }
    gameSyncReady = true;
    addChatMessage('Remote Chess', 'The clocks are running. Good luck!', 'system');
    updateGameUi();
    persistGameSession();
    startSessionPersistence();
  }

  function offerDraw() {
    if (!gameStarted || gameOver || drawOfferSent) return;
    const offerPly = currentPly;
    if (sendPacket({ type: 'draw-offer', gameId: gameId, offerPly: offerPly })) {
      drawOfferSent = true;
      drawOfferSentPly = offerPly;
      el.drawButton.disabled = true;
      addChatMessage('Remote Chess', 'You offered a draw.', 'system');
      showToast('Draw offer sent.');
    }
  }

  function acceptDraw() {
    if (!incomingDrawOffer || !gameStarted || gameOver ||
        !connection || !connection.open) return;
    const offerPly = incomingDrawOfferPly;
    if (!Number.isInteger(offerPly) || offerPly !== currentPly ||
        !sendPacket({ type: 'draw-accept', gameId: gameId, offerPly: offerPly })) return;
    incomingDrawOffer = false;
    incomingDrawOfferPly = null;
    el.drawPrompt.hidden = true;
    finishGame('draw', 'Draw agreed. Good game!', false, false, 'draw-agreement');
  }

  function declineDraw() {
    if (!incomingDrawOffer) return;
    const offerPly = incomingDrawOfferPly;
    incomingDrawOffer = false;
    incomingDrawOfferPly = null;
    el.drawPrompt.hidden = true;
    sendPacket({ type: 'draw-decline', gameId: gameId, offerPly: offerPly });
    addChatMessage('Remote Chess', 'You declined the draw offer.', 'system');
  }

  function resign() {
    if (!gameStarted || gameOver || !connection || !connection.open) return;
    if (!window.confirm('Resign this game? Your friend will win.')) return;
    // confirm() pauses timers and network events, so validate everything again.
    if (!gameStarted || gameOver || !connection || !connection.open) return;
    if (!sendPacket({ type: 'resign', gameId: gameId })) return;
    finishGame(otherColour(myColour), 'You resigned. Your friend wins this one.', false, false, 'resignation');
  }

  function makeRequestId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return (prefix || 'request') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function acceptIncomingChallenge() {
    if (!incomingChallenge || !connection || !connection.open) return;
    const challenge = incomingChallenge;
    clearConnectionAttemptTimer();
    pendingChallenge = null;
    // Acknowledge before mutating UI/global state so a failed send leaves the
    // invitation available for retry instead of half-accepting the challenge.
    if (!sendPacket({
      type: 'challenge-accepted',
      protocol: 4,
      challengeId: challenge.id
    })) {
      setConnectionStatus('The challenge acceptance could not be sent. Please retry.', 'error');
      return;
    }

    myColour = otherColour(challenge.inviterColour);
    selectedTimeControl = challenge.timeControl;
    incomingChallenge = null;
    activeMatchToken = challenge.id;
    el.incomingChallengePrompt.hidden = true;
    GameClock.stop();
    GameClock.configure(selectedTimeControl);
    updateTimeControlUi();
    updatePreGameControls();
    setConnectedUi(true);
    bounceElement(el.youStrip);
    if (!sendHandshakeWithRetry({ type: 'ready', protocol: 4, matchToken: activeMatchToken })) {
      failPendingConnection(connection, 'The game handshake could not be completed.');
    }
  }

  function closeActiveConnection(finalPacket) {
    const activeConn = connection;
    const sentFinalPacket = !!(activeConn && activeConn.open && e2eeVerified && finalPacket);
    const sendPromise = activeConn && activeConn.open && e2eeVerified ?
      (finalPacket ? queueEncryptedApplicationPacket(finalPacket, activeConn) : e2eeSendChain) :
      Promise.resolve();

    return Promise.resolve(sendPromise).catch(function (error) {
      console.warn('Could not finish the final encrypted packet:', error);
    }).then(function () {
      if (connection === activeConn) {
        stopMoveRetryLoop();
        stopResumeRetryLoop();
        stopHandshakeRetry();
        gameSyncReady = false;
        resetE2EETransport(false);
        connection = null;
        connectionRole = null;
      }

      const closeNow = function () {
        if (!activeConn) return;
        if (activeConn.isNativeFallback) nativeConnections.delete(activeConn.nativeConnectionId);
        try { activeConn.close(); } catch (error) {
          console.warn('Could not close the active connection:', error);
        }
      };

      if (!sentFinalPacket) {
        closeNow();
        return;
      }

      // A brief flush window gives the transport time to hand off the final
      // encrypted envelope. It is not a delivery acknowledgement.
      return new Promise(function (resolve) {
        window.setTimeout(function () {
          closeNow();
          resolve();
        }, 150);
      });
    });
  }

  function cancelE2EEVerification() {
    // The connection close handler may no longer own this connection by the
    // time closeActiveConnection() closes it, so release all pre-game locks here.
    if (!(gameId && gameStarted && !gameOver)) {
      matchPassphraseInMemory = '';
      if (el.matchPassphrase) el.matchPassphrase.value = '';
    }
    clearConnectionAttemptTimer();
    pendingChallenge = null;
    incomingChallenge = null;
    if (el.incomingChallengePrompt) el.incomingChallengePrompt.hidden = true;
    if (el.connectButton) el.connectButton.disabled = false;
    updatePreGameControls();

    closeActiveConnection(null).then(function () {
      setE2eeBanner('idle', 'Passphrase required to connect.');
      setConnectionStatus('Disconnected.', 'ready');
      if (gameId && gameStarted && !gameOver) {
        showGameView();
        el.reconnectNowButton.hidden = false;
        el.reconnectNowButton.disabled = false;
        el.boardHint.textContent = 'Disconnected. Reconnect to resume.';
      } else {
        showConnectView();
      }
      if (el.connectButton) el.connectButton.disabled = false;
      updatePreGameControls();
      updateControlAvailability();
    });
  }

  function declineIncomingChallenge() {
    if (!incomingChallenge || !connection) return;
    const challenge = incomingChallenge;
    incomingChallenge = null;
    updatePreGameControls();
    opponentId = '';
    el.incomingChallengePrompt.hidden = true;
    el.connectButton.disabled = false;
    showConnectView();
    setConnectionStatus('You declined the challenge.', 'error');
    bounceElement(el.connectButton);
    closeActiveConnection({ type: 'challenge-rejected', challengeId: challenge.id });
  }

  function requestRematch() {
    if (!gameOver || pendingRematchId) return;
    el.rematchCustomTimeFields.hidden = true;
    el.rematchCustomTimeError.classList.remove('visible');
    el.rematchCustomTimeButton.classList.remove('active');
    el.rematchCustomTimeButton.setAttribute('aria-pressed', 'false');
    bounceElement(el.rematchSetupPanel);
    rematchTimeControl = {
      minutes: selectedTimeControl.minutes,
      increment: selectedTimeControl.increment
    };
    el.rematchButton.hidden = true;
    el.rematchSetupPanel.hidden = false;
    el.rematchStatus.textContent = '';
    setRematchTimeControl(rematchTimeControl.minutes, rematchTimeControl.increment);
  }

  function cancelRematchSetup() {
    if (pendingRematchId) return;
    el.rematchSetupPanel.hidden = true;
    el.rematchButton.hidden = false;
    bounceElement(el.rematchButton);
  }

  function sendRematchRequest() {
    if (!gameOver || pendingRematchId) return;
    const requestId = makeRequestId('rematch');
    const config = {
      requestId: requestId,
      gameId: gameId,
      timeControl: { minutes: rematchTimeControl.minutes, increment: rematchTimeControl.increment },
      requesterColour: resolveColourPreference(el.rematchColourPreference.value)
    };
    pendingRematchId = requestId;
    pendingRematchConfig = config;
    if (sendPacket({
      type: 'rematch-request',
      gameId: config.gameId,
      requestId: config.requestId,
      timeControl: config.timeControl,
      requesterColour: config.requesterColour
    })) {
      el.rematchSetupPanel.hidden = true;
      el.rematchButton.disabled = true;
      el.rematchStatus.textContent = 'Waiting for your friend…';
      bounceElement(el.rematchStatus);
      addChatMessage('Remote Chess', 'You asked for a rematch.', 'system');
    } else {
      pendingRematchId = null;
      pendingRematchConfig = null;
      el.rematchSetupPanel.hidden = false;
      el.rematchButton.hidden = true;
      el.rematchButton.disabled = false;
      el.rematchStatus.textContent = 'The offer could not be sent. Check the connection and retry.';
    }
  }

  function acceptRematch() {
    if (!incomingRematchId || !incomingRematchConfig || !gameOver) return;
    const requestId = incomingRematchId;
    const config = incomingRematchConfig;
    if (!sendPacket({ type: 'rematch-accept', gameId: gameId, requestId: requestId })) return;
    incomingRematchId = null;
    incomingRematchConfig = null;
    el.rematchPrompt.hidden = true;
    startRematch(requestId, otherColour(config.requesterColour), config.timeControl);
    bounceElement(el.youStrip);
  }

  function declineRematch() {
    if (!incomingRematchId) return;
    const requestId = incomingRematchId;
    incomingRematchId = null;
    incomingRematchConfig = null;
    el.rematchPrompt.hidden = true;
    el.rematchSetupPanel.hidden = true;
    el.rematchButton.hidden = false;
    el.gameOverCard.hidden = false;
    bounceElement(el.gameOverCard);
    sendPacket({ type: 'rematch-decline', gameId: gameId, requestId: requestId });
    addChatMessage('Remote Chess', 'You declined the rematch.', 'system');
  }

  function startRematch(requestId, assignedColour, timeControl) {
    if (!gameOver || requestId === lastRematchId ||
        !['white', 'black'].includes(assignedColour) || !normalizeTimeControl(timeControl)) return;
    if (gameOverOverlayTimer !== null) {
      window.clearTimeout(gameOverOverlayTimer);
      gameOverOverlayTimer = null;
    }
    stopGameEndRetry();
    lastRematchId = requestId;
    gameId = 'rematch-' + requestId;
    activeMatchToken = requestId;
    pendingPremove = null;
    pendingMovePackets = [];
    stopMoveRetryLoop();
    stopSessionPersistence();
    pendingRematchId = null;
    pendingRematchConfig = null;
    incomingRematchId = null;
    incomingRematchConfig = null;
    myColour = assignedColour;
    updatePromotionGlyphs();
    selectedTimeControl = normalizeTimeControl(timeControl);
    cancelActiveBoardInteractions();
    game = new Chess();
    currentPly = 0;
    lastChatMovePly = 0;
    gameOverResultChatLogged = false;
    gameOver = false;
    gameStarted = false;
    gameSyncReady = false;
    gameResult = null;
    readyReceived = false;
    GameClock.stop();
    if (!GameClock.configure(selectedTimeControl)) return;
    updateTimeControlUi();
    updatePreGameControls();
    lastMove = null;
    selectedSquare = null;
    drawOfferSent = false;
    drawOfferSentPly = null;
    incomingDrawOffer = false;
    incomingDrawOfferPly = null;
    resumeRejectedSyncCount = 0;
    promotionChoice = 'q';
    el.gameLayout.classList.remove('game-over');
    el.gameOverCard.hidden = true;
    el.viewBoardButton.hidden = true;
    el.showResultButton.hidden = true;
    el.abandonSavedGameButton.hidden = true;
    el.reconnectNowButton.hidden = true;
    el.drawPrompt.hidden = true;
    el.rematchPrompt.hidden = true;
    el.rematchSetupPanel.hidden = true;
    el.boardGameOverlay.hidden = true;
    el.rematchButton.hidden = false;
    el.rematchButton.disabled = false;
    el.promotionPanel.hidden = false;
    el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.dataset.promotion === 'q' ? 'true' : 'false');
    });
    clearBoardAnnotations();
    el.rematchStatus.textContent = '';
    el.opponentColour.textContent = otherColour(myColour).charAt(0).toUpperCase() + otherColour(myColour).slice(1);
    el.yourColour.textContent = myColour.charAt(0).toUpperCase() + myColour.slice(1);
    if (board) {
      setBoardOrientation(myColour);
      setBoardPosition(game.fen());
    }
    el.boardHint.textContent = 'Waiting for both players to sync the time control.';
    addChatMessage('Remote Chess', '──────── New game ────────', 'system');
    addChatMessage('Remote Chess', 'The rematch is ready. Good luck!', 'system');
    updateHighlights();
    updateGameUi();
    if (!sendHandshakeWithRetry({ type: 'rematch-ready', protocol: 4, gameId: gameId, requestId: requestId })) {
      el.boardHint.textContent = 'The rematch could not be announced. Reconnect to continue.';
      showToast('Could not start the rematch.', 'error');
    }
  }

  function sendChatMessage(message) {
    const trimmed = safeText(message.trim(), 500);
    if (!trimmed || !connection || !connection.open) return;
    if (sendPacket({ type: 'chat', gameId: gameId, message: trimmed })) {
      addChatMessage('You', trimmed, 'mine');
    }
  }

  el.timePresets.forEach(function (button) {
    button.addEventListener('click', function () {
      if (gameStarted) return;
      el.customTimeFields.hidden = true;
      el.customTimeError.classList.remove('visible');
      setTimeControl(Number(button.dataset.min), Number(button.dataset.inc));
    });
  });

  el.customTimeButton.addEventListener('click', function () {
    if (pendingChallenge || incomingChallenge) return;
    el.customTimeFields.hidden = !el.customTimeFields.hidden;
    if (!el.customTimeFields.hidden) {
      el.customTimeButton.classList.add('active');
      el.customTimeButton.setAttribute('aria-pressed', 'true');
      el.customMinutes.focus();
    } else {
      updateTimeControlUi();
    }
  });

  el.customMinutes.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); el.applyCustomTime.click(); }
  });
  el.customIncrement.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); el.applyCustomTime.click(); }
  });

  el.applyCustomTime.addEventListener('click', function () {
    const minutes = Number(el.customMinutes.value);
    const increment = Number(el.customIncrement.value);
    const control = normalizeTimeControl({ minutes: minutes, increment: increment });
    if (!control || control.minutes === 0) {
      el.customTimeError.classList.add('visible');
      return;
    }
    el.customTimeError.classList.remove('visible');
    setTimeControl(control.minutes, control.increment);
    el.customTimeFields.hidden = true;
  });

  el.rematchTimePresets.forEach(function (button) {
    button.addEventListener('click', function () {
      el.rematchCustomTimeFields.hidden = true;
      el.rematchCustomTimeError.classList.remove('visible');
      setRematchTimeControl(Number(button.dataset.rematchMin), Number(button.dataset.rematchInc));
    });
  });

  el.rematchCustomTimeButton.addEventListener('click', function () {
    el.rematchCustomTimeFields.hidden = !el.rematchCustomTimeFields.hidden;
    const open = !el.rematchCustomTimeFields.hidden;
    el.rematchCustomTimeButton.classList.toggle('active', open);
    el.rematchCustomTimeButton.setAttribute('aria-pressed', open ? 'true' : 'false');
    if (open) el.rematchCustomMinutes.focus();
    else setRematchTimeControl(rematchTimeControl.minutes, rematchTimeControl.increment);
  });

  el.rematchCustomMinutes.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); el.rematchApplyCustomTime.click(); }
  });
  el.rematchCustomIncrement.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); el.rematchApplyCustomTime.click(); }
  });

  el.rematchApplyCustomTime.addEventListener('click', function () {
    const control = normalizeTimeControl({
      minutes: Number(el.rematchCustomMinutes.value),
      increment: Number(el.rematchCustomIncrement.value)
    });
    if (!control || control.minutes === 0) {
      el.rematchCustomTimeError.classList.add('visible');
      return;
    }
    el.rematchCustomTimeError.classList.remove('visible');
    setRematchTimeControl(control.minutes, control.increment);
    el.rematchCustomTimeFields.hidden = true;
  });

  el.soundToggleButton.addEventListener('click', function () {
    SoundFX.toggle();
  });

  document.addEventListener('pointerdown', SoundFX.unlock, { once: true, passive: true });
  document.addEventListener('keydown', SoundFX.unlock, { once: true });

  el.connectForm.addEventListener('submit', function (event) {
    event.preventDefault();
    SoundFX.unlock();
    if (pendingChallenge || incomingChallenge || connection) return;
    connectToOpponent(el.toConnectID.value);
  });

  el.toConnectID.addEventListener('input', function () {
    el.connectError.classList.remove('visible');
    el.toConnectID.removeAttribute('aria-invalid');
  });

  el.copyIDButton.addEventListener('click', async function () {
    try {
      await navigator.clipboard.writeText(playerId);
      showToast('Your code was copied!');
    } catch (error) {
      const temporary = document.createElement('textarea');
      temporary.value = playerId;
      temporary.style.position = 'fixed';
      temporary.style.opacity = '0';
      document.body.appendChild(temporary);
      temporary.select();
      const copied = document.execCommand('copy');
      temporary.remove();
      showToast(copied ? 'Your code was copied!' : 'Copy failed — please select the code.');
    }
  });

  el.drawButton.addEventListener('click', offerDraw);
  el.resignButton.addEventListener('click', resign);
  el.acceptDrawButton.addEventListener('click', acceptDraw);
  el.declineDrawButton.addEventListener('click', declineDraw);
  el.acceptRematchButton.addEventListener('click', acceptRematch);
  el.declineRematchButton.addEventListener('click', declineRematch);
  el.rematchButton.addEventListener('click', requestRematch);
  el.viewBoardButton.addEventListener('click', showFinalBoard);
  el.showResultButton.addEventListener('click', showGameResult);
  el.backToRoomButton.addEventListener('click', backToRoom);
  el.resetRoomButton.addEventListener('click', resetRoomAndReturnHome);
  el.abandonSavedGameButton.addEventListener('click', leaveSavedGame);
  el.reconnectNowButton.addEventListener('click', reconnectSavedGameNow);
  el.sendRematchButton.addEventListener('click', sendRematchRequest);
  el.cancelRematchSetupButton.addEventListener('click', cancelRematchSetup);
  el.acceptChallengeButton.addEventListener('click', acceptIncomingChallenge);
  el.declineChallengeButton.addEventListener('click', declineIncomingChallenge);

  document.addEventListener('click', function (event) {
    activeFeedbackClickButton = event.target && typeof event.target.closest === 'function' ?
      event.target.closest('.action-feedback') : null;
  }, true);

  document.addEventListener('click', function (event) {
    const actionButton = event.target && typeof event.target.closest === 'function' ?
      event.target.closest('.action-feedback') : null;
    if (!actionButton || actionButton.disabled) return;
    const bouncedAt = explicitFeedbackAt.get(actionButton) || 0;
    if (Date.now() - bouncedAt < 120) {
      const pingedAt = explicitPingAt.get(actionButton) || 0;
      if (Date.now() - pingedAt >= 120) SoundFX.playPing();
      activeFeedbackClickButton = null;
      return;
    }
    pingAndBounce(actionButton);
    activeFeedbackClickButton = null;
  });

  el.chatForm.addEventListener('submit', function (event) {
    event.preventDefault();
    sendChatMessage(el.chatInput.value);
    el.chatInput.value = '';
    // Do not forcibly refocus after a touch submission; mobile browsers may
    // reopen the software keyboard after the user intended to dismiss it.
  });

  el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (button.disabled || !isBoardInteractive()) return;
      promotionChoice = button.dataset.promotion;
      if (pendingPremove) pendingPremove.promotion = promotionChoice;
      el.promotionPanel.querySelectorAll('[data-promotion]').forEach(function (item) {
        item.setAttribute('aria-pressed', item === button ? 'true' : 'false');
      });
      if (pendingPremove) {
        el.boardHint.textContent = 'Premove queued: ' + pendingPremove.from + ' → ' +
          pendingPremove.to + ' (' + promotionChoice.toUpperCase() +
          '). It will play automatically if legal. Tap either marked square to cancel.';
      }
    });
  });

  setRematchTimeControl(rematchTimeControl.minutes, rematchTimeControl.increment);
  updatePreGameControls();
  updateControlAvailability();

  if (el.e2eeConfirmButton) {
    el.e2eeConfirmButton.addEventListener('click', confirmE2EESafetyCode);
  }
  if (el.e2eeCancelButton) {
    el.e2eeCancelButton.addEventListener('click', cancelE2EEVerification);
  }

  // ICE automatically checks local host candidates and server-reflexive
  // candidates. Multiple STUN endpoints improve route discovery when one
  // provider is unreachable; a small candidate pool pre-gathers candidates
  // as the peer connection is created, before its SDP offer is generated.
  //
  // The PeerJS TURN endpoints below use the library's shared public
  // credentials. They are best-effort; a private TURN service is needed when
  // those relays are blocked or unavailable. STUN itself cannot relay traffic.
  const automaticIceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    {
      urls: [
        'turn:eu-0.turn.peerjs.com:3478',
        'turn:us-0.turn.peerjs.com:3478'
      ],
      username: 'peerjs',
      credential: 'peerjsp'
    }
  ];

  function getIceConfiguration() {
    const runtimeConfig = window.REMOTE_CHESS_CONFIG || {};
    const configuredIceServers = Array.isArray(runtimeConfig.iceServers) &&
      runtimeConfig.iceServers.length ? runtimeConfig.iceServers : automaticIceServers.slice();
    const policy = runtimeConfig.iceTransportPolicy === 'relay' ? 'relay' : 'all';
    console.info('Remote Chess network mode:', runtimeConfig.iceServers ? 'configured ICE servers' : 'public STUN/TURN fallback');
    return {
      mode: runtimeConfig.iceServers ? 'configured' : 'automatic-direct',
      config: {
        iceServers: configuredIceServers,
        iceTransportPolicy: policy,
        iceCandidatePoolSize: 4,
        sdpSemantics: 'unified-plan'
      }
    };
  }

  function getPeerServerOptions() {
    const server = window.REMOTE_CHESS_CONFIG && window.REMOTE_CHESS_CONFIG.peerServer;
    if (!server) return {};
    const host = typeof server.host === 'string' ? server.host.trim() : '';
    const path = typeof server.path === 'string' ? server.path.trim() : '/peerjs';
    const port = Number(server.port);
    const key = typeof server.key === 'string' && server.key.trim() ? server.key.trim() : 'peerjs';
    if (!/^[A-Za-z0-9.-]{1,253}$/.test(host) || !Number.isInteger(port) ||
        port < 1 || port > 65535 || !/^\/[A-Za-z0-9/_-]*$/.test(path)) {
      throw new Error('Invalid custom PeerServer settings in remote-chess-config.js');
    }
    return { host: host, port: port, path: path, secure: true, key: key };
  }

  async function reportSelectedIceRoute(conn, attempt) {
    attempt = attempt || 0;
    if (connection !== conn || !conn.peerConnection ||
        typeof conn.peerConnection.getStats !== 'function') return;
    try {
      const stats = await conn.peerConnection.getStats();
      let selectedPair = null;
      stats.forEach(function (report) {
        if (report.type === 'transport' && report.selectedCandidatePairId) {
          selectedPair = stats.get(report.selectedCandidatePairId) || null;
        }
      });
      if (!selectedPair) {
        stats.forEach(function (report) {
          if (!selectedPair && report.type === 'candidate-pair' &&
              report.state === 'succeeded' && report.nominated) selectedPair = report;
        });
      }
      if (!selectedPair) {
        if (attempt < 5) window.setTimeout(function () {
          reportSelectedIceRoute(conn, attempt + 1);
        }, 500);
        return;
      }
      const local = stats.get(selectedPair.localCandidateId);
      const remote = stats.get(selectedPair.remoteCandidateId);
      if (!local || !remote) return;
      const route = {
        localCandidate: local.candidateType || 'unknown',
        remoteCandidate: remote.candidateType || 'unknown',
        protocol: local.protocol || remote.protocol || 'unknown'
      };
      console.info('Remote Chess selected direct ICE route:', route);
      const usedRelay = route.localCandidate === 'relay' || route.remoteCandidate === 'relay';
      const routeMessage = usedRelay ?
        'Connected through a TURN relay.' :
        (route.localCandidate === 'host' && route.remoteCandidate === 'host' ?
          'Connected directly over your local network.' :
          'Connected directly peer-to-peer.');
      console.info('Remote Chess route selected:', routeMessage);
    } catch (error) {
      console.debug('Could not inspect the selected ICE route:', error.message);
    }
  }

  function attachPeerConnectionDiagnostics(conn) {
    let attempts = 0;
    function tryAttach() {
      if (connection !== conn) return;
      const pc = conn.peerConnection;
      if (!pc || typeof pc.addEventListener !== 'function') {
        attempts += 1;
        if (attempts < 40) window.setTimeout(tryAttach, 100);
        return;
      }
      if (pc.__remoteChessDiagnosticsAttached) return;
      pc.__remoteChessDiagnosticsAttached = true;
      pc.addEventListener('icecandidate', function (event) {
        if (!event.candidate || !event.candidate.candidate) return;
        const match = event.candidate.candidate.match(/\btyp\s+(host|srflx|prflx|relay)\b/);
        console.debug('Remote Chess gathered ICE candidate type:', match ? match[1] : 'unknown');
      });
      pc.addEventListener('icecandidateerror', function (event) {
        console.warn('Remote Chess ICE candidate error:', {
          url: event.url, errorCode: event.errorCode, errorText: event.errorText
        });
      });
      pc.addEventListener('iceconnectionstatechange', function () {
        console.info('Remote Chess ICE connection state:', pc.iceConnectionState);
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          reportSelectedIceRoute(conn);
        }
        if (pc.iceConnectionState === 'failed') {
          console.warn('Remote Chess ICE checks failed; no direct candidate pair worked.');
        }
      });
      pc.addEventListener('connectionstatechange', function () {
        console.info('Remote Chess peer connection state:', pc.connectionState);
      });
    }
    tryAttach();
  }

  function generateShortPlayerId() {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const values = new Uint8Array(7);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(values);
    } else {
      for (let index = 0; index < values.length; index += 1) {
        values[index] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(values, function (value) {
      return alphabet[value % alphabet.length];
    }).join('');
  }

  function schedulePeerSignalingReconnect() {
    if (isRoomResetting || !peer || peer.destroyed || peer.open || peerReconnectTimer !== null) return;

    const reconnectPeer = peer;
    const delay = Math.min(1000 * Math.pow(2, Math.min(peerReconnectAttempts, 4)), 15000);
    peerReconnectAttempts += 1;
    setConnectionStatus('Connection service interrupted. Retrying room registration…', 'ready');

    peerReconnectTimer = window.setTimeout(function () {
      peerReconnectTimer = null;
      if (isRoomResetting || peer !== reconnectPeer || !peer || peer.destroyed || peer.open) return;

      try {
        reconnectPeer.reconnect();
      } catch (error) {
        console.warn('Peer reconnect attempt failed:', error);
      }

      // PeerJS can report a failed reconnect through an error event rather than
      // emitting another disconnected event. Watch for a missing open event
      // and schedule another bounded-backoff attempt.
      peerReconnectTimer = window.setTimeout(function () {
        peerReconnectTimer = null;
        if (isRoomResetting || peer !== reconnectPeer || !peer || peer.destroyed || peer.open) return;
        schedulePeerSignalingReconnect();
      }, 8000);
    }, delay);
  }

  async function initializePeer() {
    if (typeof Peer !== 'function') {
      setConnectionStatus('PeerJS could not load. Check your internet connection and reload.', 'error');
      return;
    }

    const network = getIceConfiguration();
    setConnectionStatus('Opening your room and preparing automatic network discovery…');
    const needsAutomaticPlayerId = !playerId || storageGet('remoteChessFreshRoomCode') === playerId;
    const requestedPlayerId = playerId || generateShortPlayerId();
    let peerServerOptions;
    try {
      peerServerOptions = getPeerServerOptions();
    } catch (error) {
      setConnectionStatus(error.message, 'error');
      return;
    }
    peer = new Peer(requestedPlayerId, Object.assign({
      debug: 2,
      config: network.config
    }, peerServerOptions));

    let initialPeerOpenHandled = false;
    peerStartupTimer = window.setTimeout(function () {
      if (peer && !peer.open) {
        setConnectionStatus('The connection service is taking too long to respond. Check internet access and reload.', 'error');
      }
    }, 15000);

    peer.on('open', function (id) {
      if (isRoomResetting || !peer || peer.destroyed) return;
      if (peerReconnectTimer !== null) {
        window.clearTimeout(peerReconnectTimer);
        peerReconnectTimer = null;
      }
      peerReconnectAttempts = 0;
      const initialPeerOpen = !initialPeerOpenHandled;
      initialPeerOpenHandled = true;
      window.clearTimeout(peerStartupTimer);
      peerStartupTimer = null;

      if (initialPeerOpen && needsAutomaticPlayerId) {
        if (!/^[A-Za-z0-9]{1,12}$/.test(id)) {
          setConnectionStatus('The connection service returned an invalid player code. Please reload and try again.', 'error');
          try { peer.destroy(); } catch (error) {}
          return;
        }
        playerId = id;
        GAME_SESSION_STORAGE_KEY = 'remoteChessGame:' + playerId;
        nativeSignalDisabled = false;
        storageRemove('remoteChessFreshRoomCode');
        playerIdAllocationAttempts = 0;
        try {
          storageSet('myID', playerId);
        } catch (error) {
          console.warn('Could not save the automatically assigned player code:', error);
        }
        if (!savedGameRestoreAttempted) {
          savedGameRestoreAttempted = true;
          restoreSavedGame();
        }
        initializeNativeSignaling();
      }

      el.playerID.textContent = id || 'Assigning your code…';
      el.copyIDButton.disabled = !id;
      if (connection && connection.open) {
        setConnectionStatus('You are connected with ' + opponentId + '. Have a lovely game!', 'success');
        return;
      }
      if (connection || pendingChallenge || incomingChallenge) {
        // A PeerJS signaling reconnect is not a new room/game event. Preserve
        // any challenge or in-flight data connection already being negotiated.
        return;
      }
      const savedOpponentId = savedGameSession && savedGameSession.opponentId ? savedGameSession.opponentId :
        (gameId && gameStarted && !gameOver ? opponentId : '');
      if (gameId && gameStarted && !gameOver && savedOpponentId) {
        el.toConnectID.value = savedOpponentId;
        if (playerId < savedOpponentId) {
          setConnectionStatus('Your match is ready. Reconnecting with ' + savedOpponentId + '…', 'ready');
          window.setTimeout(function () {
            if (gameStarted && !gameOver && (!connection || !connection.open)) {
              connectToOpponent(savedOpponentId);
            }
          }, 350);
        } else {
          el.abandonSavedGameButton.hidden = false;
          el.reconnectNowButton.hidden = false;
          el.reconnectNowButton.disabled = false;
          setConnectionStatus('Waiting for your friend to reconnect…', 'ready');
          el.boardHint.textContent = 'Waiting for your friend to reconnect. You can reconnect manually.';
        }
      } else {
        setConnectionStatus('Your room is ready. Game traffic connects directly to the other browser.', 'ready');
      }
    });

    peer.on('connection', function (conn) {
      const incomingPassphrase = getActiveMatchPassphrase();
      if (incomingPassphrase.length < 12) {
        setE2eeBanner('error', 'Incoming connection rejected. Enter the shared passphrase first.');
        try { conn.close(); } catch (error) {}
        return;
      }
      if (isRoomResetting) {
        try { conn.close(); } catch (error) {}
        return;
      }
      // Opening a connection from someone else would clear the unfinished game.
      if (gameId && gameStarted && !gameOver && conn.peer !== opponentId) {
        conn.close();
        return;
      }
      if (gameOver && gameId && completedOpponentId && conn.peer !== completedOpponentId) {
        conn.close();
        return;
      }
      if (connection && connection !== conn) {
        if (gameOver && !gameStarted &&
            conn.peer === (completedOpponentId || opponentId)) {
          const completedConnection = connection;
          connection = null;
          connectionRole = null;
          try { completedConnection.close(); } catch (error) {}
        } else if (connectionRole === 'outgoing' && connection.peer === conn.peer) {
          // The same deterministic glare rule applies whether either
          // PeerJS channel is still pending or both have already opened.
          if (playerId < conn.peer) {
            conn.close();
            return;
          }
          const staleOutgoing = connection;
          clearConnectionAttemptTimer();
          pendingChallenge = null;
          incomingChallenge = null;
          if (el.incomingChallengePrompt) el.incomingChallengePrompt.hidden = true;
          connection = null;
          connectionRole = null;
          updatePreGameControls();
          try { staleOutgoing.close(); } catch (error) {}
        } else if (gameId && opponentId === conn.peer && gameStarted && !gameOver) {
          const staleConnection = connection;
          connection = null;
          connectionRole = null;
          try { staleConnection.close(); } catch (error) {}
        } else {
          conn.close();
          return;
        }
      }
      if (nativeFallbackPending && nativeFallbackPending.targetId === conn.peer) {
        conn.close();
        return;
      }
      nativeFallbackAttempted = false;
      attachConnection(conn, 'incoming');
    });

    peer.on('disconnected', function () {
      schedulePeerSignalingReconnect();
    });

    peer.on('error', function (error) {
      if (isRoomResetting || !peer || peer.destroyed) return;
      console.error('PeerJS error:', error);
      if (initialPeerOpenHandled && !peer.open &&
          ['network', 'socket-error', 'server-error'].includes(error.type)) {
        schedulePeerSignalingReconnect();
      }
      if (!connection && !incomingChallenge && !pendingChallenge) {
        el.connectButton.disabled = false;
      }

      const messages = {
        'peer-unavailable': 'That player code is not online. Check the code and try again.',
        'unavailable-id': 'This player code is already active in another browser tab. Close the other room or retry.',
        'invalid-id': 'That player code is not valid. Return to the room and choose another one.',
        'network': 'Could not reach the PeerJS signaling service. Both devices need internet access.',
        'socket-error': 'The signaling connection was blocked or interrupted by the network.',
        'server-error': 'The PeerJS signaling service returned an error. Please retry.',
        'webrtc': 'The browser could not create a WebRTC connection. Update the browser and retry.',
        'browser-incompatible': 'This browser does not support the connection features needed for online play.'
      };
      if (needsAutomaticPlayerId && error.type === 'unavailable-id') {
        window.clearTimeout(peerStartupTimer);
        peerStartupTimer = null;
        playerIdAllocationAttempts += 1;
        if (playerIdAllocationAttempts <= 20) {
          setConnectionStatus('That short code is already taken. Generating another available code…');
          playerId = '';
          storageRemove('myID');
          storageRemove('remoteChessFreshRoomCode');
          GAME_SESSION_STORAGE_KEY = '';
          nativeSignalDisabled = true;
          nativeSignalReady = false;
          nativeSignalQueue = [];
          if (nativeSignalReconnectTimer !== null) {
            window.clearTimeout(nativeSignalReconnectTimer);
            nativeSignalReconnectTimer = null;
          }
          if (nativeSignalHeartbeatTimer !== null) {
            window.clearInterval(nativeSignalHeartbeatTimer);
            nativeSignalHeartbeatTimer = null;
          }
          const staleSignalSocket = nativeSignalSocket;
          nativeSignalSocket = null;
          try { if (staleSignalSocket) staleSignalSocket.close(); } catch (socketError) {}
          try { peer.destroy(); } catch (destroyError) {}
          window.setTimeout(initializePeer, 150 + playerIdAllocationAttempts * 50);
          return;
        }
        setConnectionStatus('Could not find an available short code. Please reload to try again.', 'error');
        return;
      }

      const message = messages[error.type] || 'Something went wrong while connecting. Please try again.';
      if (connection && !connection.open && !e2eeSecurityError &&
          ['peer-unavailable', 'network', 'socket-error', 'webrtc'].includes(error.type)) {
        if (error.type === 'webrtc') {
          startNativeFallbackFromConnection(connection, 'PeerJS provider WebRTC error');
        } else {
          failPendingConnection(connection, message);
        }
        return;
      }
      setConnectionStatus(message, 'error');
      showToast(message, 'error');
    });
  }

  // Returning players keep their saved code so friends and interrupted games
  // can find the same room. New players receive a unique ID from PeerServer.
  if (playerId) {
    savedGameRestoreAttempted = true;
    restoreSavedGame();
    initializeNativeSignaling();
  }
  initializePeer();

  window.addEventListener('pagehide', function () {
    persistGameSession();
  });

  window.addEventListener('beforeunload', function () {
    persistGameSession();
    if (e2eeSession) e2eeSession.destroy();
    if (el.matchPassphrase) el.matchPassphrase.value = '';
    matchPassphraseInMemory = '';
    nativeSignalDisabled = true;
    if (peerReconnectTimer !== null) window.clearTimeout(peerReconnectTimer);
    peerReconnectTimer = null;
    if (nativeSignalReconnectTimer !== null) window.clearTimeout(nativeSignalReconnectTimer);
    if (nativeSignalHeartbeatTimer !== null) window.clearInterval(nativeSignalHeartbeatTimer);
    try { if (nativeSignalSocket) nativeSignalSocket.close(); } catch (error) {}
  });

  window.addEventListener('resize', function () {
    // A redraw replaces the squares, so drop any drag that refers to the old ones.
    cancelActiveBoardInteractions();
    if (board) board.resize();
    renderBoardAnnotations();
    updateHighlights();
  });
}());