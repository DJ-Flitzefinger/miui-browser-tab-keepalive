// ==UserScript==
// @name         MIUI Browser Tab KeepAlive
// @namespace    https://github.com/DJ-Flitzefinger/miui-browser-tab-keepalive
// @version      3.2.0
// @description  Tampermonkey userscript that helps prevent MIUI/HyperOS from killing mobile browser tabs. No root required.
// @license      GPL-3.0-or-later
// @match        https://youtube.com/*
// @match        https://*.youtube.com/*
// @match        https://youtu.be/*
// @match        https://vimeo.com/*
// @match        https://*.vimeo.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_getTab
// @grant        GM_saveTab
// @grant        GM.getValue
// @grant        GM.setValue
// ==/UserScript==

(function () {
  'use strict';

  // ========================
  // MIUI Browser Tab KeepAlive 3.2.0, modified 2026-12-22 (GPL-3.0-or-later).
  // Changes in 3.2.0: KeepAlive keeps running in this tab when tab
  // coordination fails, only audible page media makes the helper tone yield,
  // Firefox requestFrame(), retry backoff, progress watchdog, automatic retry
  // of blocked playback on the next page interaction, fewer storage writes,
  // wall-clock ordering, ownership release for temporary tab IDs, an
  // "active in another tab" badge state, and taps that work during startup.
  // PROFILE CONFIGURATION
  // ========================
  // Short tap: enable Profile 1 (white lock) or disable KeepAlive.
  // Long press: Profile 2 is activated as soon as LongPressMs is
  // reached. On release, retry any playback blocked during the press.
  //
  // Matching tabs agree on a single owner after synchronization.
  // Activating either profile in another matching tab transfers ownership.
  // A dashed badge with a dimmed lock means: active in another tab.
  //
  // Profile 1 defaults to the muted canvas-video workaround.
  // Profile 2 adds an unmuted but effectively inaudible audio stream.
  // Adjust the profile and interaction settings in this section.
  // ========================

  var PROFILE_1 = {
    // ------------------------
    // VIDEO KEEPALIVE
    // ------------------------
    VideoKeepAlive: true,      // Hidden canvas video on/off
    CanvasStreamFps: 0.2,      // 0.2 FPS = one requested frame every 5 seconds
    // The canvas stream has no audio track, so the helper video is always
    // muted. The former VideoMuted/VideoVolume options had no effect.

    // ------------------------
    // AUDIO KEEPALIVE
    // ------------------------
    AudioKeepAlive: false,     // Profile 1 uses video only by default
    AudioFrequencyHz: 8,       // Subsonic default; keep above 0
    AudioPcmAmplitude: 8192,   // Clean source sine amplitude (1..32767)
    AudioVolume: 0.00025,      // Final HTMLAudioElement volume (0..1, must be > 0)
    AudioSampleRate: 8000,     // WAV sample rate
    // Minimum 4. Firefox ignores media shorter than 3 seconds for its media
    // control, which would silently defeat the audio KeepAlive.
    AudioLoopDurationSeconds: 4,
    // false: restart the helper tone after every pause from outside (default).
    // true: when the system or another app pauses the tone, leave it paused
    // until you return to the tab or touch the badge. The video keeps running.
    AudioYieldToExternalPause: false,

    // ------------------------
    // MEDIA SESSION + WATCHDOG
    // ------------------------
    MediaSession: true,        // Advertise an active media session to Firefox/Android
    MediaSessionReclaim: true, // Recheck media after a real video pauses
    MediaSessionReclaimDelayMs: 250,
    MediaSessionReclaimRetryMs: 1500,
    MediaSessionReclaimFinalRetryMs: 5000,
    RetryWatchdog: true,       // Restart a stopped dummy stream when possible
    RetryDelayMs: 1200,        // First delay after an unexpected pause/error
    RetryMaxDelayMs: 30000,    // Delay doubles per failure up to this limit
    RetryIntervalMs: 5000,
    ProgressWatchdog: true,    // Rebuild a stream whose position no longer advances
    ProgressStallTicks: 3      // Watchdog rounds without progress before a rebuild
  };

  var PROFILE_2 = {
    // ------------------------
    // VIDEO KEEPALIVE
    // ------------------------
    VideoKeepAlive: true,
    CanvasStreamFps: 0.2,

    // ------------------------
    // AUDIO KEEPALIVE
    // ------------------------
    AudioKeepAlive: true,
    // 8 Hz is below the normal audible range. The generated WAV also uses
    // complete cycles and a heavily attenuated output volume to avoid clicks
    // and audible quantisation artefacts while keeping playback technically active.
    AudioFrequencyHz: 8,
    AudioPcmAmplitude: 8192,
    AudioVolume: 0.00025,
    AudioSampleRate: 8000,
    AudioLoopDurationSeconds: 4,
    AudioYieldToExternalPause: false,

    // ------------------------
    // MEDIA SESSION + WATCHDOG
    // ------------------------
    MediaSession: true,
    MediaSessionReclaim: true,
    MediaSessionReclaimDelayMs: 250,
    MediaSessionReclaimRetryMs: 1500,
    MediaSessionReclaimFinalRetryMs: 5000,
    RetryWatchdog: true,
    RetryDelayMs: 1200,
    RetryMaxDelayMs: 30000,
    RetryIntervalMs: 5000,
    ProgressWatchdog: true,
    ProgressStallTicks: 3
  };

  // Interaction, coordination and real-media observation values.
  var GENERAL_SETTINGS = {
    LongPressMs: 550,
    MoveLimitPx: 14,
    CoordinationPollIntervalMs: 5000,
    CoordinationRetryMaxMs: 60000,     // Upper limit between attempts while storage fails
    RealMediaHeartbeatIntervalMs: 4000,
    RealMediaStaleAfterMs: 12000,
    IgnoreMutedRealMedia: true,        // Muted page videos do not pause the helper tone
    OwnerHeartbeatIntervalMs: 30000    // Sign of life for the badge in other tabs; 0 = off
  };

  if (window.top !== window.self) return;
  if (globalThis.__miuiBrowserTabKeepAliveLoaded || globalThis.__miuiBrowserTabKeepAliveV310Loaded) return;
  globalThis.__miuiBrowserTabKeepAliveLoaded = true;

  var BADGE_ID = 'miui-browser-tab-keepalive-circle';
  var VIDEO_ID = 'miui-browser-tab-keepalive-canvas-video';
  var AUDIO_ID = 'miui-browser-tab-keepalive-subsonic-audio';
  // The storage schema is unchanged since 3.1, so the keys stay compatible
  // with tabs that still run 3.1.0 until they are reloaded.
  var MASTER_STATE_KEY = 'miui-browser-tab-keepalive-v31-master-state';
  var REAL_MEDIA_SIGNAL_KEY = 'miui-browser-tab-keepalive-v31-real-media-signal';
  var OWNER_BEAT_KEY = 'miui-browser-tab-keepalive-v31-owner-beat';
  var TAB_DATA_ID_KEY = 'miuiBrowserTabKeepAliveV31TabId';

  // A second installed copy (for example an older version) runs in its own
  // sandbox. Its badge in the document is the only reliable sign of it.
  try {
    if (document.getElementById(BADGE_ID)) {
      console.warn('[MIUI Browser Tab KeepAlive] In diesem Dokument läuft bereits eine andere Instanz. Bitte nur eine Version installiert lassen.');
      return;
    }
  } catch (error) {}

  var VERSION = '3.2.0';
  var KINDS = ['audio', 'video'];
  var GESTURE_EVENTS = ['pointerup', 'touchend', 'keydown', 'click'];
  var LONG_PRESS_MS = clampInteger(GENERAL_SETTINGS.LongPressMs, 100, 60000, 550);
  var MOVE_LIMIT = clampNumber(GENERAL_SETTINGS.MoveLimitPx, 0, 500, 14);
  var COORDINATION_POLL_MS = clampInteger(GENERAL_SETTINGS.CoordinationPollIntervalMs, 1000, 60000, 5000);
  var COORDINATION_RETRY_MAX_MS = clampInteger(GENERAL_SETTINGS.CoordinationRetryMaxMs, 2000, 600000, 60000);
  var REAL_MEDIA_HEARTBEAT_MS = clampInteger(GENERAL_SETTINGS.RealMediaHeartbeatIntervalMs, 1000, 60000, 4000);
  var REAL_MEDIA_STALE_MS = clampInteger(GENERAL_SETTINGS.RealMediaStaleAfterMs,
    REAL_MEDIA_HEARTBEAT_MS * 2, 600000, 12000);
  var IGNORE_MUTED_REAL_MEDIA = GENERAL_SETTINGS.IgnoreMutedRealMedia !== false;
  var OWNER_HEARTBEAT_MS = finiteNumber(GENERAL_SETTINGS.OwnerHeartbeatIntervalMs, 30000) <= 0 ? 0 :
    clampInteger(GENERAL_SETTINGS.OwnerHeartbeatIntervalMs, 10000, 600000, 30000);
  var MIN_AUDIO_LOOP_SECONDS = 4;
  var CONFIRM_DELAY_MS = 150;       // Wait before confirming a committed state
  var FRESH_INTENT_MS = 1500;       // A tap this recent is the newest action by definition
  var STABLE_PLAYBACK_MS = 30000;   // Playback this long resets the retry backoff
  var PENDING_PLAY_TIMEOUT_MS = 15000;
  var GESTURE_RETRY_MIN_GAP_MS = 300;
  var PROGRESS_CONFIRM_MS = 700;    // Off-beat second look that rules out loop aliasing
  var PROGRESS_MIN_SAMPLE_GAP_MS = 1500;
  var PROGRESS_GOOD_TICKS = 6;
  var PROGRESS_MAX_REBUILDS = 2;
  var REPLACEMENT_START_TIMEOUT_MS = 8000;

  // Local playback state. "enabled" means that this document currently runs
  // the dummy media. The shared master state below decides whether it may do so.
  var enabled = false;
  var profile = 1;
  var badge = null;
  var lockSvg = null;
  var lockFront = [];
  var statusDot = null;
  var canvas = null;
  var context = null;
  var stream = null;
  var track = null;
  var video = null;
  var audio = null;
  var audioUrl = null;
  var frameCounter = 0;
  var lastError = '';
  var channels = { audio: newChannel(), video: newChannel() };
  // Backoff and progress history outlive a rebuilt element, so they are kept
  // apart from the per-element channel objects.
  var retryState = { audio: newRetryState(), video: newRetryState() };
  var progress = { audio: newProgress(), video: newProgress() };
  // A replacement stream that is being started next to a stalled one.
  var replacements = { audio: null, video: null };
  var stallRebuildCount = 0;
  var audioExternalHold = false;
  var gestureRetryArmed = false;
  var lastGestureRetryAt = -Infinity;
  var frameTimer = null;
  var retryTimer = null;
  var watchdogTimer = null;
  var mountObserver = null;
  var reclaimTimers = [];
  var sessionClaim = null;
  var sessionReplaced = false;
  var pageSuspended = false;
  var lastUiState = '';
  var repairFailures = 0;
  var temporaryTabId = false;

  // Cross-tab coordination state. "coordinationFailed" is a temporary
  // condition: KeepAlive keeps running in this tab and storage is retried.
  var tabId = '';
  var coordinationReady = false;
  var coordinationFailed = false;
  var coordinationError = '';
  var coordinationRetryTimer = null;
  var coordinationRetryFailures = 0;
  var storageListenersActive = false;
  var storageListenerKeys = {};
  var masterState = createInitialDisabledMasterState();
  var pendingLocalIntent = null;
  // The last tap made before initialisation finished. It is applied locally
  // at once and committed as soon as the tab ID and stored state are known.
  var preReadyIntent = null;
  var actionQueue = Promise.resolve();
  var repairTimer = null;
  var repairRequested = false;
  var lastIssuedAtUs = 0;
  var ownerBeat = null;
  var lastOwnerBeatSentAt = 0;

  // Real media state. Every matching tab reports when its genuine page media
  // starts/stops. The KeepAlive owner yields while real media is active and
  // explicitly reclaims Firefox's media controller after the final pause.
  var localRealMediaElements = new Set();
  var localRealMediaToken = '';
  var localRealMediaHeartbeatTimer = null;
  var realMediaByTab = new Map();
  // A stopped token remains tombstoned briefly so a delayed/reordered heartbeat
  // for that exact playback session cannot resurrect it after the pause event.
  var stoppedRealMediaTokens = new Map();

  function activeProfileConfig() {
    return profile === 2 ? PROFILE_2 : PROFILE_1;
  }

  function finiteNumber(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clampNumber(value, minimum, maximum, fallback) {
    return Math.min(maximum, Math.max(minimum, finiteNumber(value, fallback)));
  }

  function clampInteger(value, minimum, maximum, fallback) {
    return Math.round(clampNumber(value, minimum, maximum, fallback));
  }

  // Local intervals only. This clock pauses while the device sleeps, which is
  // fine for timeouts but not for ordering actions across tabs.
  function monotonicNow() {
    try { return performance.now(); } catch (error) { return Date.now(); }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function describeError(error) {
    if (error === null || error === undefined) return 'unbekannter Fehler';
    if (typeof error === 'string') return error;
    var name = typeof error.name === 'string' && error.name !== 'Error' ? error.name : '';
    var message = typeof error.message === 'string' ? error.message : '';
    var text;
    if (name === 'NotAllowedError' || name === 'NotSupportedError' || name === 'AbortError') {
      text = name;                 // The name says it all; browser texts are long.
    } else if (name) {
      text = message ? name + ': ' + message : name;
    } else if (typeof error.code === 'number') {
      text = 'MediaError ' + error.code + (message ? ': ' + message : '');
    } else {
      text = message || String(error);
    }
    return text.length > 160 ? text.slice(0, 157) + '...' : text;
  }

  function randomId() {
    try {
      var words = new Uint32Array(4);
      crypto.getRandomValues(words);
      return Array.prototype.map.call(words, function (word) {
        return word.toString(16).padStart(8, '0');
      }).join('');
    } catch (error) {
      return String(Date.now()) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
    }
  }

  function nextIssuedAtUs() {
    // The wall clock is the same in every tab. A clock built on
    // performance.now() stops during device sleep on Android, so tabs of
    // different age would disagree by hours.
    var value = Math.floor(Date.now() * 1000);
    if (!Number.isSafeInteger(value) || value <= 0) value = 1;

    // Lamport-style floor: an action must remain newer even if the device clock
    // was corrected backwards or another tab already issued a future timestamp.
    var knownFloor = Math.max(lastIssuedAtUs, masterState.issuedAtUs,
      pendingLocalIntent ? pendingLocalIntent.state.issuedAtUs : 0);
    if (value <= knownFloor) value = knownFloor + 1;
    lastIssuedAtUs = value;
    return value;
  }

  function createInitialDisabledMasterState() {
    return {
      schema: 1,
      enabled: false,
      ownerId: null,
      ownerToken: null,
      profile: 1,
      issuedAtUs: 0,
      revision: 'initial',
      releasedOwnerId: null,
      releasedOwnerToken: null
    };
  }

  function createActiveMasterState(selectedProfile) {
    var token = randomId();
    return {
      schema: 1,
      enabled: true,
      ownerId: tabId,
      ownerToken: token,
      profile: selectedProfile === 2 ? 2 : 1,
      issuedAtUs: nextIssuedAtUs(),
      revision: token,
      releasedOwnerId: null,
      releasedOwnerToken: null
    };
  }

  function createDisabledMasterState(releasedState) {
    var token = randomId();
    return {
      schema: 1,
      enabled: false,
      ownerId: null,
      ownerToken: null,
      profile: 1,
      issuedAtUs: nextIssuedAtUs(),
      revision: token,
      activationAtUs: releasedState.issuedAtUs,
      releasedOwnerId: releasedState.ownerId,
      releasedOwnerToken: releasedState.ownerToken
    };
  }

  function normalizeMasterState(value) {
    if (!value || value.schema !== 1 ||
        typeof value.revision !== 'string' || !value.revision ||
        !Number.isSafeInteger(value.issuedAtUs) || value.issuedAtUs <= 0) {
      return createInitialDisabledMasterState();
    }
    var issuedAtUs = value.issuedAtUs;
    var revision = value.revision;
    if (value.enabled === true && typeof value.ownerId === 'string' && value.ownerId &&
        typeof value.ownerToken === 'string' && value.ownerToken) {
      return {
        schema: 1,
        enabled: true,
        ownerId: value.ownerId,
        ownerToken: value.ownerToken,
        profile: value.profile === 2 ? 2 : 1,
        issuedAtUs: issuedAtUs,
        revision: revision,
        releasedOwnerId: null,
        releasedOwnerToken: null
      };
    }
    if (value.enabled !== false ||
        !Number.isSafeInteger(value.activationAtUs) || value.activationAtUs <= 0 ||
        value.activationAtUs >= issuedAtUs ||
        typeof value.releasedOwnerId !== 'string' || !value.releasedOwnerId ||
        typeof value.releasedOwnerToken !== 'string' || !value.releasedOwnerToken) {
      return createInitialDisabledMasterState();
    }
    return {
      schema: 1,
      enabled: false,
      ownerId: null,
      ownerToken: null,
      profile: 1,
      issuedAtUs: issuedAtUs,
      activationAtUs: value.activationAtUs,
      revision: revision,
      releasedOwnerId: value.releasedOwnerId,
      releasedOwnerToken: value.releasedOwnerToken
    };
  }

  function activationTokenOf(state) {
    return (state.enabled ? state.ownerToken : state.releasedOwnerToken) || '';
  }

  // Order whole activations, including their release. A tab can miss the
  // handover A -> B and receive only "B off". That still supersedes A.
  // A delayed "A off" never supersedes B, even if written much later.
  function compareMasterOrder(left, right) {
    function activationTime(state) {
      return state.enabled ? state.issuedAtUs : (state.activationAtUs || 0);
    }
    var time = activationTime(left) - activationTime(right);
    if (time) return Math.sign(time);
    var a = activationTokenOf(left);
    var b = activationTokenOf(right);
    if (a !== b) return a > b ? 1 : -1;
    if (left.enabled !== right.enabled) return left.enabled ? -1 : 1;
    if (left.issuedAtUs !== right.issuedAtUs) return left.issuedAtUs > right.issuedAtUs ? 1 : -1;
    if (left.revision === right.revision) return 0;
    return left.revision > right.revision ? 1 : -1;
  }

  function sameMasterRevision(left, right) {
    return !!(left && right && left.revision && left.revision === right.revision);
  }

  function isThisTabMaster(state) {
    return !!(state && state.enabled && tabId && state.ownerId === tabId);
  }

  function isPendingActivationNewerThanMaster() {
    return !!(
      pendingLocalIntent && pendingLocalIntent.kind === 'activate' &&
      compareMasterOrder(pendingLocalIntent.state, masterState) > 0
    );
  }

  function isPendingDeactivationNewerThanMaster() {
    return !!(
      pendingLocalIntent && pendingLocalIntent.kind === 'deactivate' &&
      compareMasterOrder(pendingLocalIntent.state, masterState) > 0
    );
  }

  function hasPreReadyActivation() {
    return !!(preReadyIntent && preReadyIntent.kind === 'activate');
  }

  function isAuthoritativeLocalOwner() {
    return isThisTabMaster(masterState) || isPendingActivationNewerThanMaster() || hasPreReadyActivation();
  }

  // Greasemonkey-4-style managers only offer the promise based GM.* variants.
  function modernGmFunction(name) {
    try {
      if (typeof GM === 'object' && GM && typeof GM[name] === 'function') return GM[name].bind(GM);
    } catch (error) {}
    return null;
  }

  async function gmGetRaw(key, defaultValue) {
    var result;
    if (typeof GM_getValue === 'function') {
      result = GM_getValue(key, defaultValue);
    } else {
      var modernGet = modernGmFunction('getValue');
      if (!modernGet) throw new Error('GM_getValue ist nicht verfügbar');
      result = modernGet(key, defaultValue);
    }
    if (result && typeof result.then === 'function') return await result;
    return result;
  }

  async function gmSetRaw(key, value) {
    var result;
    if (typeof GM_setValue === 'function') {
      result = GM_setValue(key, value);
    } else {
      var modernSet = modernGmFunction('setValue');
      if (!modernSet) throw new Error('GM_setValue ist nicht verfügbar');
      result = modernSet(key, value);
    }
    if (result && typeof result.then === 'function') await result;
  }

  async function gmGetJson(key, defaultValue) {
    var raw = await gmGetRaw(key, null);
    if (raw === null || raw === undefined || raw === '') return defaultValue;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(String(raw)); } catch (error) { return defaultValue; }
  }

  async function gmSetJson(key, value) {
    await gmSetRaw(key, JSON.stringify(value));
  }

  function gmAddListener(key, callback) {
    if (typeof GM_addValueChangeListener !== 'function') throw new Error('GM_addValueChangeListener ist nicht verfügbar');
    return GM_addValueChangeListener(key, function (_key, _oldValue, newValue, remote) {
      var parsed = newValue;
      if (typeof newValue === 'string') {
        try { parsed = JSON.parse(newValue); } catch (error) { parsed = null; }
      }
      callback(parsed, remote === true);
    });
  }

  function addStorageListener(key, callback) {
    if (storageListenerKeys[key]) return true;
    try {
      gmAddListener(key, callback);
      storageListenerKeys[key] = true;
      return true;
    } catch (error) {
      return false;
    }
  }

  // Change listeners are an optimisation. Without them the periodic poll
  // carries the same information a little later.
  function ensureStorageListeners() {
    if (storageListenersActive || typeof GM_addValueChangeListener !== 'function') return;
    var master = addStorageListener(MASTER_STATE_KEY, function (value) {
      if (!pageSuspended) acceptMasterState(value);
    });
    var media = addStorageListener(REAL_MEDIA_SIGNAL_KEY, onRemoteMedia);
    var beat = addStorageListener(OWNER_BEAT_KEY, handleOwnerBeat);
    storageListenersActive = master && media && beat;
  }

  function gmGetTabObject() {
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () { finish(null); }, 4000);
      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value && typeof value === 'object' ? value : null);
      }
      try {
        if (typeof GM_getTab !== 'function') {
          finish(null);
          return;
        }
        var result = GM_getTab(function (value) { finish(value); });
        if (result && typeof result.then === 'function') result.then(finish).catch(function () { finish(null); });
      } catch (error) {
        finish(null);
      }
    });
  }

  function gmSaveTabObject(value) {
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(finish, 2500);
      function finish() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      }
      try {
        if (typeof GM_saveTab !== 'function') {
          finish();
          return;
        }
        var result = GM_saveTab(value, finish);
        if (result && typeof result.then === 'function') result.then(finish).catch(finish);
      } catch (error) {
        finish();
      }
    });
  }


  // The timeouts above are generous because nothing waits for them any more:
  // taps made before the ID is known are applied locally right away.
  async function getPersistentTabId() {
    var tabObject = await gmGetTabObject();
    if (tabObject) {
      if (typeof tabObject[TAB_DATA_ID_KEY] === 'string' && tabObject[TAB_DATA_ID_KEY]) {
        return tabObject[TAB_DATA_ID_KEY];
      }
      var id = randomId();
      tabObject[TAB_DATA_ID_KEY] = id;
      await gmSaveTabObject(tabObject);
      var saved = await gmGetTabObject();
      if (saved && saved[TAB_DATA_ID_KEY] === id) return id;
    }
    // A copy of sessionStorage may be inherited by a new window. Prefer a
    // per-document identity over two tabs impersonating the same owner.
    temporaryTabId = true;
    return randomId();
  }

  function setStyle(element, name, value) {
    try { element.style.setProperty(name, value, 'important'); } catch (error) {}
  }

  function setStyles(element, values) {
    Object.keys(values).forEach(function (name) {
      setStyle(element, name, values[name]);
    });
  }

  function createSvgElement(name, attributes) {
    var element = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attributes || {}).forEach(function (key) {
      element.setAttribute(key, attributes[key]);
    });
    return element;
  }

  function appendLockPath(svg, tagName, attributes, isFront) {
    var element = createSvgElement(tagName, attributes);
    element.setAttribute('fill', 'none');
    element.setAttribute('stroke-linecap', 'round');
    element.setAttribute('stroke-linejoin', 'round');
    if (isFront) lockFront.push(element);
    svg.appendChild(element);
    return element;
  }

  function createBadge() {
    if (badge) return badge;

    badge = document.createElement('div');
    badge.id = BADGE_ID;
    badge.setAttribute('role', 'button');
    badge.setAttribute('tabindex', '0');
    badge.setAttribute('aria-label', 'KeepAlive aus');
    badge.setAttribute('data-ffka-version', VERSION);
    setStyles(badge, {
      all: 'initial',
      position: 'fixed',
      right: '12px',
      bottom: '12px',
      width: '46px',
      height: '46px',
      margin: '0',
      padding: '0',
      border: '1.5px solid rgba(255,255,255,0.72)',
      'border-radius': '50%',
      background: 'rgba(20,20,20,0.12)',
      'box-shadow': '0 1px 5px rgba(0,0,0,0.48), inset 0 0 0 1px rgba(0,0,0,0.22)',
      display: 'flex',
      'align-items': 'center',
      'justify-content': 'center',
      visibility: 'visible',
      opacity: '1',
      transform: 'none',
      'z-index': '2147483647',
      'pointer-events': 'auto',
      cursor: 'pointer',
      'box-sizing': 'border-box',
      'font-family': 'sans-serif',
      'font-size': '16px',
      'line-height': '1',
      'text-align': 'center',
      'user-select': 'none',
      '-webkit-user-select': 'none',
      // "none" keeps the browser from turning a slightly moving long press
      // into a scroll, which would cancel the gesture without a pointerup.
      'touch-action': 'none',
      '-webkit-tap-highlight-color': 'transparent',
      isolation: 'isolate',
      contain: 'layout style paint'
    });

    var svg = createSvgElement('svg', {
      viewBox: '0 0 24 24',
      width: '23',
      height: '23',
      'aria-hidden': 'true'
    });
    setStyles(svg, {
      display: 'block',
      width: '23px',
      height: '23px',
      overflow: 'visible',
      opacity: '0',
      'pointer-events': 'none'
    });

    appendLockPath(svg, 'path', {
      d: 'M7 11V8.5A4.5 4.5 0 0 1 16 8.5V11',
      stroke: 'rgba(0,0,0,0.58)',
      'stroke-width': '3.4'
    }, false);
    appendLockPath(svg, 'path', {
      d: 'M7 11V8.5A4.5 4.5 0 0 1 16 8.5V11',
      stroke: 'rgba(255,255,255,0.94)',
      'stroke-width': '1.75'
    }, true);
    appendLockPath(svg, 'rect', {
      x: '5', y: '10.5', width: '14', height: '10', rx: '2',
      stroke: 'rgba(0,0,0,0.58)',
      'stroke-width': '3.4'
    }, false);
    appendLockPath(svg, 'rect', {
      x: '5', y: '10.5', width: '14', height: '10', rx: '2',
      stroke: 'rgba(255,255,255,0.94)',
      'stroke-width': '1.75'
    }, true);

    statusDot = document.createElement('span');
    statusDot.setAttribute('aria-hidden', 'true');
    setStyles(statusDot, {
      position: 'absolute',
      right: '3px',
      bottom: '3px',
      width: '7px',
      height: '7px',
      'border-radius': '50%',
      background: 'transparent',
      'box-shadow': 'none',
      'pointer-events': 'none'
    });

    lockSvg = svg;
    badge.appendChild(svg);
    badge.appendChild(statusDot);
    wireBadgeEvents();
    updateUi();
    return badge;
  }

  function mountBadge() {
    createBadge();
    var root = document.documentElement || document.body;
    if (!root) {
      setTimeout(mountBadge, 50);
      return;
    }
    if (!badge.isConnected || badge.parentNode !== root) {
      try { root.appendChild(badge); } catch (error) {}
    }
  }

  // The owner's sign of life. Without it a closed owner tab would be shown
  // as "active in another tab" forever. It only drives the badge display.
  function ownerLooksAlive() {
    if (!OWNER_HEARTBEAT_MS) return true;
    var now = Date.now();
    var grace = OWNER_HEARTBEAT_MS * 3 + 15000;
    if (Math.abs(now - masterState.issuedAtUs / 1000) < grace) return true;
    return !!(ownerBeat && ownerBeat.token === masterState.ownerToken &&
      Math.abs(now - ownerBeat.at) < grace);
  }

  function isActiveElsewhere() {
    return !!(coordinationReady && !enabled && !pendingLocalIntent && masterState.enabled &&
      !isThisTabMaster(masterState) && ownerLooksAlive());
  }

  function updateUi() {
    syncGestureRetry();
    if (!badge) return;
    var config = activeProfileConfig();
    var noKeepAliveMode = enabled && !config.VideoKeepAlive && !config.AudioKeepAlive;
    var detail = [lastError, channels.audio.error, channels.video.error].filter(Boolean).join(' · ');
    var degraded = coordinationFailed || (enabled && (noKeepAliveMode || !!detail));
    var waiting = enabled && !!config.AudioKeepAlive && hasKnownRealMedia();
    var held = enabled && !!config.AudioKeepAlive && audioExternalHold && !waiting;
    var pending = enabled && (!!channels.video.pending || !!channels.audio.pending);
    var blocked = enabled && (channels.audio.blocked || channels.video.blocked);
    var master = isThisTabMaster(masterState);
    var elsewhere = isActiveElsewhere();
    var shownProfile = elsewhere ? masterState.profile : profile;
    var audioState = !enabled || !config.AudioKeepAlive ? 'off' :
      waiting ? 'yielded' : held ? 'held' : channels.audio.blocked ? 'blocked' :
      channels.audio.playing ? 'playing' : 'inactive';
    var videoState = !enabled || !config.VideoKeepAlive ? 'off' :
      channels.video.blocked ? 'blocked' : channels.video.playing ? 'playing' : 'inactive';
    var signature = JSON.stringify([enabled, profile, detail, degraded, waiting, held, pending, blocked,
      coordinationReady, coordinationFailed, coordinationError, master, temporaryTabId,
      elsewhere, shownProfile, audioState, videoState, stallRebuildCount]);
    if (signature === lastUiState) return;
    lastUiState = signature;
    var color = shownProfile === 2 ? 'rgba(255,78,78,0.98)' : 'rgba(255,255,255,0.96)';
    for (var index = 0; index < lockFront.length; index += 1) {
      lockFront[index].setAttribute('stroke', color);
    }
    if (lockSvg) setStyle(lockSvg, 'opacity', enabled ? '1' : (elsewhere ? '0.45' : '0'));
    setStyle(badge, 'border-color', degraded ? '#ffc14a' : (enabled && profile === 2 ? 'rgba(255,78,78,0.96)' : 'rgba(255,255,255,0.72)'));
    setStyle(badge, 'border-style', elsewhere ? 'dashed' : 'solid');
    setStyle(badge, 'background', enabled ? 'rgba(20,20,20,0.30)' : 'rgba(20,20,20,0.12)');
    if (statusDot) {
      setStyle(statusDot, 'background', degraded ? '#ffc14a' : 'transparent');
      setStyle(statusDot, 'box-shadow', degraded ? '0 0 0 1px rgba(0,0,0,0.65)' : 'none');
    }
    var label = 'KeepAlive aus. Kurz tippen: Profil 1. Lang drücken: Profil 2.';
    if (!coordinationReady) label = 'KeepAlive wird initialisiert. Tippen funktioniert bereits.';
    if (elsewhere) {
      label = 'KeepAlive Profil ' + masterState.profile + ' läuft in einem anderen Tab. ' +
        'Kurz tippen: hierher übernehmen (Profil 1). Lang drücken: Profil 2.';
    }
    if (enabled && !degraded) label = 'KeepAlive Profil ' + profile + ' aktiv. Kurz tippen zum Ausschalten.';
    if (enabled && degraded) label = 'KeepAlive Profil ' + profile + ' aktiv, Wiedergabe oder Koordination gestört.';
    if (enabled && !degraded && pending) label = 'KeepAlive Profil ' + profile + ' startet.';
    if (waiting) label += ' Hilfston pausiert während der Medienwiedergabe.';
    if (held) label += ' Hilfston wurde von außen pausiert und startet bei deiner Rückkehr neu.';
    if (enabled && degraded && detail) label += ' ' + detail;
    if (coordinationFailed) {
      label += ' Tab-Abstimmung gestört, KeepAlive arbeitet nur in diesem Tab' +
        (coordinationError ? ' (' + coordinationError + ')' : '') + '.';
    }
    if (blocked) label += ' Der Start wird bei der nächsten Berührung der Seite wiederholt.';
    if (temporaryTabId) label += ' Nach einem Neuladen erneut aktivieren.';
    var errorText = [detail, coordinationError].filter(Boolean).join(' · ');
    badge.setAttribute('aria-pressed', String(enabled));
    badge.setAttribute('data-ffka-audio', audioState);
    badge.setAttribute('data-ffka-video', videoState);
    badge.setAttribute('aria-label', label);
    badge.setAttribute('title', label);
    badge.setAttribute('data-ffka-enabled', enabled ? 'true' : 'false');
    badge.setAttribute('data-ffka-profile', String(profile));
    badge.setAttribute('data-ffka-health', degraded ? 'degraded' : pending ? 'starting' : 'ok');
    badge.setAttribute('data-ffka-master', master ? 'true' : 'false');
    badge.setAttribute('data-ffka-elsewhere', elsewhere ? 'true' : 'false');
    badge.setAttribute('data-ffka-coordination', !coordinationReady ? 'starting' : coordinationFailed ? 'local' : 'shared');
    badge.setAttribute('data-ffka-rebuilds', String(stallRebuildCount));
    if (errorText) badge.setAttribute('data-ffka-error', errorText);
    else badge.removeAttribute('data-ffka-error');
  }

  function appendInvisible(element, top) {
    var root = document.documentElement || document.body;
    if (!root || !element) return;
    setStyles(element, {
      position: 'fixed',
      left: '-16px',
      top: String(top) + 'px',
      width: '2px',
      height: '2px',
      display: 'block',
      visibility: 'visible',
      opacity: '0.001',
      'pointer-events': 'none',
      'z-index': '-2147483648'
    });
    if (!element.isConnected) {
      try { root.appendChild(element); } catch (error) {}
    }
  }

  function paintFrame(targetContext, targetTrack, targetStream, odd) {
    targetContext.fillStyle = odd ? 'rgb(1,0,0)' : 'rgb(0,1,0)';
    targetContext.fillRect(0, 0, 8, 8);
    // Chrome and Safari offer requestFrame() on the track, Firefox on the stream.
    if (targetTrack && typeof targetTrack.requestFrame === 'function') targetTrack.requestFrame();
    else if (targetStream && typeof targetStream.requestFrame === 'function') targetStream.requestFrame();
  }

  function drawFrame() {
    if (!context) return;
    frameCounter = (frameCounter + 1) & 255;
    try { paintFrame(context, track, stream, frameCounter & 1); } catch (error) {}
  }

  function newChannel() {
    return { pending: null, playing: false, blocked: false, unsupported: false, error: '' };
  }

  function newRetryState() {
    return { failures: 0, notBefore: 0, playingSince: 0 };
  }

  function resetRetryState() {
    retryState.audio = newRetryState();
    retryState.video = newRetryState();
  }

  function newProgress() {
    // "advanced" belongs to the current element, "trusted" to the document:
    // a position of this kind has been seen moving at least once.
    return { element: null, value: -1, at: 0, stalls: 0, stalledSince: 0, goodTicks: 0, advanced: false,
      trusted: false, rebuilds: 0, disabled: false, confirmTimer: null };
  }

  function forgetProgressElement(kind) {
    var state = progress[kind];
    if (state.confirmTimer !== null) clearTimeout(state.confirmTimer);
    state.confirmTimer = null;
    state.element = null;
    state.value = -1;
    state.at = 0;
    state.stalls = 0;
    state.stalledSince = 0;
    state.goodTicks = 0;
    state.advanced = false;
  }

  function resetProgressHistory() {
    KINDS.forEach(function (kind) {
      forgetProgressElement(kind);
      progress[kind].rebuilds = 0;
      progress[kind].disabled = false;
    });
  }

  function stopCanvasVideo() {
    cancelReplacement('video');
    channels.video = newChannel();
    forgetProgressElement('video');
    if (frameTimer !== null) clearInterval(frameTimer);
    frameTimer = null;
    var old = video;
    video = null;
    if (old) {
      try { old.pause(); } catch (error) {}
      try { old.srcObject = null; } catch (error) {}
      try { old.remove(); } catch (error) {}
    }
    if (stream) stream.getTracks().forEach(function (item) {
      try { item.stop(); } catch (error) {}
    });
    canvas = context = stream = track = null;
  }

  function liveTrack() {
    return !!(stream && stream.active !== false && track && track.readyState !== 'ended');
  }

  // Builds a complete canvas -> stream -> video chain without touching the
  // chain that is currently in use. Throws when the browser cannot do it.
  function buildCanvasVideoParts(config) {
    var parts = { canvas: null, context: null, stream: null, track: null, video: null, fps: 0.2 };
    parts.canvas = document.createElement('canvas');
    parts.canvas.width = 8;
    parts.canvas.height = 8;
    parts.context = parts.canvas.getContext('2d', { alpha: false });
    if (!parts.context) throw new Error('Kein 2D-Canvas verfügbar');
    var capture = parts.canvas.captureStream || parts.canvas.mozCaptureStream;
    if (typeof capture !== 'function') throw new DOMException('canvas.captureStream ist nicht verfügbar', 'NotSupportedError');
    parts.fps = clampNumber(config.CanvasStreamFps, 0.01, 60, 0.2);
    parts.stream = capture.call(parts.canvas, parts.fps);
    parts.track = parts.stream.getVideoTracks()[0] || null;
    if (!parts.track) throw new Error('Kein Canvas-Video-Track erzeugt');

    var element = document.createElement('video');
    element.setAttribute('data-miui-keepalive-dummy', 'video');
    element.muted = true;
    element.defaultMuted = true;
    element.volume = 0;
    element.autoplay = false;
    element.playsInline = true;
    element.setAttribute('playsinline', '');
    element.setAttribute('aria-hidden', 'true');
    element.srcObject = parts.stream;
    appendInvisible(element, -16);
    parts.video = element;
    return parts;
  }

  function adoptCanvasVideo(parts) {
    canvas = parts.canvas;
    context = parts.context;
    stream = parts.stream;
    track = parts.track;
    video = parts.video;
    video.id = VIDEO_ID;
    wireDummyEvents(video, 'video');
    // Only one source of periodic repaints. Draw after connecting the track.
    drawFrame();
    frameTimer = setInterval(drawFrame, Math.round(1000 / parts.fps));
  }

  function ensureCanvasVideo() {
    if (video && !video.error && liveTrack()) {
      if (!video.isConnected) appendInvisible(video, -16);
      return video;
    }
    stopCanvasVideo();
    adoptCanvasVideo(buildCanvasVideoParts(activeProfileConfig()));
    return video;
  }

  function createNearSilentWavUrl(config) {
    var sampleRate = clampInteger(config.AudioSampleRate, 4000, 48000, 8000);
    var durationSeconds = clampNumber(config.AudioLoopDurationSeconds, MIN_AUDIO_LOOP_SECONDS, 30, 4);
    var requestedFrequency = clampNumber(config.AudioFrequencyHz, 0.1, sampleRate / 4, 8);
    var amplitude = clampInteger(config.AudioPcmAmplitude, 1, 32767, 8192);
    var sampleCount = Math.max(1, Math.round(sampleRate * durationSeconds));
    var cycleCount = Math.max(1, Math.round(requestedFrequency * durationSeconds));
    var bytesPerSample = 2;
    var dataSize = sampleCount * bytesPerSample;
    var buffer = new ArrayBuffer(44 + dataSize);
    var view = new DataView(buffer);

    function ascii(offset, text) {
      for (var index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
    }

    ascii(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    ascii(8, 'WAVE');
    ascii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    ascii(36, 'data');
    view.setUint32(40, dataSize, true);

    // An integer number of cycles makes the loop boundary continuous and
    // avoids the periodic click that arbitrary WAV loop lengths can create.
    for (var sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
      var phase = (2 * Math.PI * cycleCount * sampleIndex) / sampleCount;
      var sample = Math.round(Math.sin(phase) * amplitude);
      view.setInt16(44 + sampleIndex * bytesPerSample, sample, true);
    }
    return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  }

  function buildAudioParts(config) {
    var parts = { audio: null, url: createNearSilentWavUrl(config) };
    var element = document.createElement('audio');
    element.setAttribute('data-miui-keepalive-dummy', 'audio');
    element.src = parts.url;
    element.loop = true;
    element.autoplay = false;
    element.muted = false;
    element.defaultMuted = false;
    element.volume = clampNumber(config.AudioVolume, 0.000001, 1, 0.00025);
    element.preload = 'auto';
    element.setAttribute('aria-hidden', 'true');
    appendInvisible(element, -12);
    parts.audio = element;
    return parts;
  }

  function adoptAudio(parts) {
    audio = parts.audio;
    audioUrl = parts.url;
    audio.id = AUDIO_ID;
    wireDummyEvents(audio, 'audio');
  }

  function ensureAudio() {
    if (audio && audioUrl && !audio.error) {
      if (!audio.isConnected) appendInvisible(audio, -12);
      return audio;
    }
    stopAudio();
    adoptAudio(buildAudioParts(activeProfileConfig()));
    return audio;
  }

  function stopAudio() {
    cancelReplacement('audio');
    channels.audio = newChannel();
    forgetProgressElement('audio');
    var old = audio;
    audio = null;
    if (old) {
      try { old.pause(); } catch (error) {}
      try { old.removeAttribute('src'); } catch (error) {}
      try { old.load(); } catch (error) {}
      try { old.remove(); } catch (error) {}
    }
    if (audioUrl) {
      try { URL.revokeObjectURL(audioUrl); } catch (error) {}
      audioUrl = null;
    }
  }

  // Storage trouble no longer stops playback: the local owner decision made
  // from the last known state and the user's own taps stays in force.
  function canPlay() {
    return enabled && !pageSuspended && isAuthoritativeLocalOwner();
  }

  function currentElement(kind) {
    return kind === 'audio' ? audio : video;
  }

  function markPlaying(kind, element) {
    if (!canPlay() || currentElement(kind) !== element || element.paused || element.ended) return;
    if (kind === 'audio' && hasKnownRealMedia()) {
      yieldDummyAudioToRealMedia();
      return;
    }
    var channel = channels[kind];
    var retry = retryState[kind];
    channel.pending = null;
    channel.playing = true;
    channel.blocked = false;
    channel.error = '';
    if (!retry.playingSince) retry.playingSince = monotonicNow();
    retry.notBefore = 0;
    if (kind === 'audio') audioExternalHold = false;
    claimMediaSession();
    updateUi();
  }

  // Each failure doubles the wait before the next automatic attempt. A
  // channel that played for a while starts again from the short first delay.
  function noteRetryFailure(kind) {
    var retry = retryState[kind];
    var config = activeProfileConfig();
    var now = monotonicNow();
    if (retry.playingSince && now - retry.playingSince >= STABLE_PLAYBACK_MS) retry.failures = 0;
    retry.playingSince = 0;
    retry.failures = Math.min(16, retry.failures + 1);
    var base = Math.max(250, finiteNumber(config.RetryDelayMs, 1200));
    var limit = Math.max(base, finiteNumber(config.RetryMaxDelayMs, 30000));
    retry.notBefore = now + Math.min(limit, base * Math.pow(2, retry.failures - 1));
  }

  function markFailure(kind, error) {
    if (!canPlay()) return;
    var channel = channels[kind];
    var name = error && typeof error === 'object' && typeof error.name === 'string' ? error.name : '';
    channel.pending = null;
    channel.playing = false;
    channel.blocked = name === 'NotAllowedError';
    channel.unsupported = name === 'NotSupportedError';
    channel.error = kind + ': ' + describeError(error);
    if (channel.blocked || channel.unsupported) {
      retryState[kind].playingSince = 0;
      retryState[kind].notBefore = 0;
    } else {
      noteRetryFailure(kind);
    }
    if (!channels.video.playing && !channels.audio.playing) releaseMediaSession();
    updateUi();
    if (!channel.blocked && !channel.unsupported) scheduleRetry(false);
  }

  // Optional courtesy towards other apps (AudioYieldToExternalPause): the
  // tone stays paused until the user comes back. The video is not affected.
  function holdAudioAfterExternalPause() {
    var channel = channels.audio;
    audioExternalHold = true;
    channel.pending = null;
    channel.playing = false;
    channel.error = '';
    retryState.audio.playingSince = 0;
    forgetProgressElement('audio');
    cancelReplacement('audio');
    if (!channels.video.playing) releaseMediaSession();
    updateUi();
  }

  function wireDummyEvents(element, kind) {
    ['pause', 'ended', 'emptied', 'stalled', 'error'].forEach(function (name) {
      element.addEventListener(name, function () {
        if (!canPlay() || currentElement(kind) !== element) return;
        // Deliberate pause/play pulses queue a pause event. It can arrive
        // after the new play() call has already unpaused this element.
        if (name === 'pause' && !element.paused) return;
        if (kind === 'audio' && hasKnownRealMedia()) return;
        if (channels[kind].blocked || channels[kind].unsupported) return;
        // "stalled" describes the download, not playback. An element that is
        // still running is left to the progress watchdog.
        if (name === 'stalled' && !element.paused && !element.error) return;
        if (kind === 'audio' && name === 'pause' && activeProfileConfig().AudioYieldToExternalPause) {
          holdAudioAfterExternalPause();
          return;
        }
        markFailure(kind, name === 'error' && element.error ? element.error : name);
      }, { passive: true });
    });
    element.addEventListener('playing', function () { markPlaying(kind, element); }, { passive: true });
  }

  function playChannel(kind, pulse, gesture) {
    if (!canPlay()) return;
    var config = activeProfileConfig();
    var isAudio = kind === 'audio';
    if (isAudio ? !config.AudioKeepAlive : !config.VideoKeepAlive) return;
    if (isAudio && hasKnownRealMedia()) {
      yieldDummyAudioToRealMedia();
      return;
    }
    if (isAudio && gesture) audioExternalHold = false;
    if (isAudio && audioExternalHold) return;
    var channel = channels[kind];
    var element = currentElement(kind);
    var broken = !element || element.error || (!isAudio && !liveTrack());
    if ((channel.blocked || channel.unsupported) && !gesture) return;
    // A user gesture overrides the backoff and an attempt that is still open:
    // play() must be called again inside the gesture to make use of it.
    if (!gesture && retryState[kind].notBefore > monotonicNow()) return;
    if (channel.pending && !broken && !gesture) {
      // Avoid both overlapping play() calls and waiting forever for an
      // unresolved start. Only rebuild the affected element on timeout.
      if (monotonicNow() - channel.pending.since < PENDING_PLAY_TIMEOUT_MS) return;
      if (isAudio) stopAudio();
      else stopCanvasVideo();
      broken = true;
    }
    if (!broken && !pulse && !channel.error && !element.paused && !element.ended && channel.playing) return;

    try {
      element = isAudio ? ensureAudio() : ensureCanvasVideo();
      channel = channels[kind];
      channel.blocked = false;
      channel.unsupported = false;
      if (pulse && !element.paused) element.pause();
      var attempt = { since: monotonicNow() };
      channel.pending = attempt;
      // Keep play() synchronous with user input, even though completion is async.
      var result = element.play();
      Promise.resolve(result).then(function () {
        if (channel.pending !== attempt || channels[kind] !== channel) return;
        markPlaying(kind, element);
        // Not confirmed (for example paused again in the meantime): release
        // the attempt so the next watchdog round may try again at once.
        if (channel.pending === attempt) channel.pending = null;
      }, function (error) {
        if (channel.pending === attempt && channels[kind] === channel) markFailure(kind, error);
      });
    } catch (error) {
      if (isAudio) stopAudio();
      else stopCanvasVideo();
      markFailure(kind, error);
    }
  }

  // Blocked playback needs a user gesture. While a channel is blocked, the
  // next genuine interaction anywhere on the page is used to start it.
  function onPageGesture(event) {
    if (!event || !event.isTrusted || !canPlay()) return;
    if (!channels.audio.blocked && !channels.video.blocked) return;
    var now = monotonicNow();
    if (now - lastGestureRetryAt < GESTURE_RETRY_MIN_GAP_MS) return;
    lastGestureRetryAt = now;
    if (channels.audio.blocked) playChannel('audio', false, true);
    if (channels.video.blocked) playChannel('video', false, true);
    updateUi();
  }

  function syncGestureRetry() {
    var wanted = !!(enabled && !pageSuspended && (channels.audio.blocked || channels.video.blocked));
    if (wanted === gestureRetryArmed) return;
    gestureRetryArmed = wanted;
    GESTURE_EVENTS.forEach(function (name) {
      try {
        if (wanted) window.addEventListener(name, onPageGesture, true);
        else window.removeEventListener(name, onPageGesture, true);
      } catch (error) {}
    });
  }

  // Called inside a badge gesture. Covers a channel whose rejection has not
  // arrived yet when the finger is lifted right after the long-press timer.
  function retryUnconfirmedChannelsInGesture() {
    KINDS.forEach(function (kind) {
      var channel = channels[kind];
      if (channel.blocked || channel.pending || !channel.playing) playChannel(kind, false, true);
    });
    updateUi();
  }

  // Only restore our own metadata. Do not overwrite a subsequent site update.
  function stillOurSession(session) {
    return sessionClaim && session.metadata === sessionClaim.ours &&
      session.metadata.title === sessionClaim.title &&
      session.metadata.artist === 'MIUI Browser Tab KeepAlive';
  }

  function claimMediaSession() {
    if (!canPlay() || !activeProfileConfig().MediaSession || hasKnownRealMedia()) return;
    if (!channels.video.playing && !channels.audio.playing) return;
    try {
      var session = navigator.mediaSession;
      if (!session || typeof MediaMetadata !== 'function' || sessionReplaced) return;
      if (sessionClaim) {
        if (!stillOurSession(session)) {
          sessionClaim = null;
          sessionReplaced = true;
          return;
        }
        if (session.playbackState !== 'playing') session.playbackState = 'playing';
        return;
      }
      var title = 'KeepAlive Profil ' + profile;
      var previous = session.metadata;
      var state = session.playbackState;
      var ours = new MediaMetadata({
        title: title, artist: 'MIUI Browser Tab KeepAlive', album: location.hostname
      });
      session.metadata = ours;
      sessionClaim = { ours: ours, title: title, previous: previous, state: state };
      session.playbackState = 'playing';
    } catch (error) {}
  }

  function releaseMediaSession() {
    try {
      var session = navigator.mediaSession;
      if (session && stillOurSession(session)) {
        if (session.playbackState === 'playing') session.playbackState = sessionClaim.state;
        session.metadata = sessionClaim.previous;
      }
    } catch (error) {}
    sessionClaim = null;
  }

  function clearReclaimTimers() {
    while (reclaimTimers.length) clearTimeout(reclaimTimers.pop());
  }

  // Deliberate pulses are reserved for reclaiming the media controller.
  // A failed play() on one channel must never pulse the other channel.
  function pulseDummyMediaAndReclaim() {
    if (!canPlay() || hasKnownRealMedia()) return;
    var pulse = activeProfileConfig().MediaSessionReclaim;
    if (pulse && liveTrack()) drawFrame();
    playChannel('audio', pulse, false);
    playChannel('video', pulse, false);
    claimMediaSession();
    updateUi();
  }

  function scheduleMediaSessionReclaim() {
    clearReclaimTimers();
    if (!canPlay() || hasKnownRealMedia()) return;
    var config = activeProfileConfig();
    if (!config.MediaSessionReclaim) return;
    var first = Math.max(0, finiteNumber(config.MediaSessionReclaimDelayMs, 250));
    var next = Math.max(first, finiteNumber(config.MediaSessionReclaimRetryMs, 1500));
    var last = Math.max(next, finiteNumber(config.MediaSessionReclaimFinalRetryMs, 5000));
    new Set([first, next, last]).forEach(function (ms) {
      reclaimTimers.push(setTimeout(pulseDummyMediaAndReclaim, ms));
    });
  }

  function yieldDummyAudioToRealMedia() {
    if (!enabled) return;
    var channel = channels.audio;
    channel.pending = null;
    channel.playing = false;
    if (!channel.blocked && !channel.unsupported) channel.error = '';
    retryState.audio.playingSince = 0;
    retryState.audio.notBefore = 0;
    forgetProgressElement('audio');
    cancelReplacement('audio');
    try { if (audio && !audio.paused) audio.pause(); } catch (error) {}
    releaseMediaSession();
    sessionReplaced = false;
    updateUi();
  }

  function startLocalPlayback(nextProfile, options) {
    var selectedProfile = nextProfile === 2 ? 2 : 1;
    if (enabled && profile !== selectedProfile) stopLocalPlayback();
    profile = selectedProfile;
    enabled = true;
    lastError = '';
    clearReclaimTimers();
    mountBadge();
    var config = activeProfileConfig();
    if (!config.VideoKeepAlive && !config.AudioKeepAlive) {
      lastError = 'Beide Hilfsmedien sind deaktiviert';
    }
    var gesture = !!(options && options.reason === 'user-activation');
    // A deliberate tap is a fresh start: forget earlier failures.
    if (gesture) resetRetryState();
    playChannel('audio', false, gesture);
    playChannel('video', false, gesture);
    updateUi();
    scheduleWatchdog();
  }

  function stopLocalPlayback() {
    enabled = false;
    if (retryTimer !== null) clearTimeout(retryTimer);
    if (watchdogTimer !== null) clearTimeout(watchdogTimer);
    retryTimer = watchdogTimer = null;
    clearReclaimTimers();
    stopCanvasVideo();
    stopAudio();
    resetRetryState();
    resetProgressHistory();
    audioExternalHold = false;
    lastError = '';
    releaseMediaSession();
    sessionReplaced = false;
    updateUi();
  }

  // One timer serves both channels. It fires when the earliest backoff of a
  // failed channel has elapsed; the watchdog remains the safety net.
  function scheduleRetry(futureOnly) {
    if (!canPlay() || retryTimer !== null || !activeProfileConfig().RetryWatchdog) return;
    var now = monotonicNow();
    var due = Infinity;
    KINDS.forEach(function (kind) {
      var channel = channels[kind];
      if (!channel.error || channel.blocked || channel.unsupported) return;
      var at = retryState[kind].notBefore;
      if (futureOnly && at <= now) return;
      due = Math.min(due, at);
    });
    if (due === Infinity) return;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (!canPlay()) return;
      recoverStoppedMedia();
      scheduleRetry(true);
    }, Math.max(50, Math.ceil(due - now) + 5));
  }

  function recoverStoppedMedia() {
    if (hasKnownRealMedia()) yieldDummyAudioToRealMedia();
    else playChannel('audio', false, false);
    playChannel('video', false, false);
    claimMediaSession();
    updateUi();
  }

  function discardParts(kind, parts) {
    var element = kind === 'audio' ? parts.audio : parts.video;
    if (element) {
      try { element.pause(); } catch (error) {}
      try {
        if (kind === 'audio') {
          element.removeAttribute('src');
          element.load();
        } else {
          element.srcObject = null;
        }
      } catch (error) {}
      try { element.remove(); } catch (error) {}
    }
    if (kind === 'audio') {
      try { URL.revokeObjectURL(parts.url); } catch (error) {}
    } else if (parts.stream) {
      parts.stream.getTracks().forEach(function (item) {
        try { item.stop(); } catch (error) {}
      });
    }
  }

  function cancelReplacement(kind) {
    var swap = replacements[kind];
    if (!swap) return;
    replacements[kind] = null;
    clearTimeout(swap.timer);
    discardParts(kind, swap.parts);
  }

  // Make before break. The stream that looks stalled may still be what keeps
  // the tab alive, and a new stream may be unable to start in the background.
  // So the replacement is started next to it and takes over only once the
  // browser reports it as playing. If it does not start, the old stream stays
  // and no further attempt is made until the user returns.
  function replaceStalledChannel(kind) {
    if (replacements[kind] || !canPlay()) return;
    var parts;
    try {
      parts = kind === 'audio' ? buildAudioParts(activeProfileConfig()) :
        buildCanvasVideoParts(activeProfileConfig());
    } catch (error) {
      progress[kind].disabled = true;
      return;
    }
    var element = kind === 'audio' ? parts.audio : parts.video;
    var swap = { parts: parts, timer: null };
    replacements[kind] = swap;

    function giveUp() {
      if (replacements[kind] !== swap) return;
      cancelReplacement(kind);
      progress[kind].disabled = true;
    }

    swap.timer = setTimeout(giveUp, REPLACEMENT_START_TIMEOUT_MS);
    element.addEventListener('playing', function () {
      if (replacements[kind] !== swap) return;
      replacements[kind] = null;
      clearTimeout(swap.timer);
      if (!canPlay() || element.paused ||
          (kind === 'audio' && (hasKnownRealMedia() || audioExternalHold))) {
        discardParts(kind, parts);
        return;
      }
      stallRebuildCount += 1;
      if (kind === 'audio') {
        stopAudio();
        adoptAudio(parts);
      } else {
        stopCanvasVideo();
        adoptCanvasVideo(parts);
      }
      channels[kind].playing = true;
      if (!retryState[kind].playingSince) retryState[kind].playingSince = monotonicNow();
      claimMediaSession();
      updateUi();
    }, { passive: true });
    try {
      if (kind === 'video') paintFrame(parts.context, parts.track, parts.stream, true);
      Promise.resolve(element.play()).catch(giveUp);
    } catch (error) {
      giveUp();
    }
  }

  function noteProgress(state, value, now) {
    state.value = value;
    state.at = now;
    state.stalls = 0;
    state.stalledSince = 0;
    state.advanced = true;
    state.trusted = true;
    state.goodTicks += 1;
    if (state.goodTicks >= PROGRESS_GOOD_TICKS) state.rebuilds = 0;
  }

  // How long a position must stand still before it counts as a dead stream.
  // Some browsers move a stream's position only when a frame arrives, so the
  // video needs clearly more than one frame interval.
  function minimumStallMs(kind, config, limit) {
    var interval = Math.max(500, finiteNumber(config.RetryIntervalMs, 5000));
    var byRounds = (limit - 1) * interval;
    if (kind !== 'video') return byRounds;
    var frameMs = 1000 / clampNumber(config.CanvasStreamFps, 0.01, 60, 0.2);
    return Math.max(byRounds, frameMs * 3.5);
  }

  // An element can report "playing" while nothing moves any more. A position
  // that advanced before and then stands still for several rounds means the
  // stream is probably dead, and a replacement for that one channel is
  // started (see replaceStalledChannel). If replacing does not bring progress
  // back, the position is not a usable signal in this situation and the check
  // stays off until the user returns to the tab.
  function checkProgress() {
    var config = activeProfileConfig();
    if (!config.ProgressWatchdog) return;
    var limit = clampInteger(config.ProgressStallTicks, 2, 20, 3);
    KINDS.forEach(function (kind) {
      var state = progress[kind];
      var channel = channels[kind];
      var element = currentElement(kind);
      if (state.disabled) return;
      if (!element || !channel.playing || channel.pending || element.paused || element.ended) {
        forgetProgressElement(kind);
        return;
      }
      var now = monotonicNow();
      var value = Number(element.currentTime);
      if (!Number.isFinite(value)) return;
      if (state.element !== element) {
        forgetProgressElement(kind);
        state.element = element;
        state.value = value;
        state.at = now;
        return;
      }
      if (now - state.at < PROGRESS_MIN_SAMPLE_GAP_MS) return;
      if (value !== state.value) {
        noteProgress(state, value, now);
        return;
      }
      if (state.confirmTimer !== null) return;
      // Unchanged since the previous sample at the latest.
      if (!state.stalledSince) state.stalledSince = state.at;
      // Same position as last round. A looping tone can land on the same
      // spot by coincidence, so look again shortly, off the watchdog beat.
      state.confirmTimer = setTimeout(function () {
        state.confirmTimer = null;
        if (!canPlay() || state.element !== element || currentElement(kind) !== element) return;
        if (element.paused || element.ended || !channels[kind].playing) return;
        var later = Number(element.currentTime);
        var at = monotonicNow();
        if (later !== value) {
          noteProgress(state, later, at);
          return;
        }
        state.at = at;
        state.goodTicks = 0;
        state.stalls += 1;
        if (state.stalls < limit) return;
        if (at - state.stalledSince < minimumStallMs(kind, config, limit)) return;
        state.stalls = 0;
        state.stalledSince = 0;
        if (!state.advanced && !state.trusted) {
          // No position of this kind has ever moved in this document, so the
          // position says nothing here. Stop looking instead of guessing.
          state.disabled = true;
          return;
        }
        if (state.rebuilds >= PROGRESS_MAX_REBUILDS) {
          state.disabled = true;
          return;
        }
        state.rebuilds += 1;
        replaceStalledChannel(kind);
      }, PROGRESS_CONFIRM_MS);
    });
  }

  function scheduleWatchdog() {
    if (watchdogTimer !== null) clearTimeout(watchdogTimer);
    watchdogTimer = null;
    var config = activeProfileConfig();
    if (!canPlay() || !config.RetryWatchdog) return;
    watchdogTimer = setTimeout(function () {
      watchdogTimer = null;
      if (!canPlay()) return;
      checkProgress();
      recoverStoppedMedia();
      scheduleWatchdog();
    }, Math.max(500, finiteNumber(config.RetryIntervalMs, 5000)));
  }

  // The user is back: lift restrictions that only make sense unattended.
  function onUserReturned() {
    audioExternalHold = false;
    KINDS.forEach(function (kind) {
      progress[kind].rebuilds = 0;
      progress[kind].disabled = false;
    });
  }

  function noteStorageFailure(error) {
    coordinationFailed = true;
    coordinationError = describeError(error);
    updateUi();
    scheduleCoordinationRetry();
  }

  function noteStorageSuccess() {
    coordinationRetryFailures = 0;
    if (!coordinationFailed) return;
    coordinationFailed = false;
    coordinationError = '';
    updateUi();
  }

  // While storage is failing, this tab keeps acting on its last known state
  // and the user's taps. Storage is retried with a growing delay, and an
  // uncommitted tap is published as soon as it works again.
  function scheduleCoordinationRetry() {
    if (coordinationRetryTimer !== null || pageSuspended || !coordinationReady) return;
    var delay = Math.min(COORDINATION_RETRY_MAX_MS, 2000 * Math.pow(2, coordinationRetryFailures));
    coordinationRetryTimer = setTimeout(function () {
      coordinationRetryTimer = null;
      if (pageSuspended || !coordinationFailed) return;
      coordinationRetryFailures = Math.min(8, coordinationRetryFailures + 1);
      enqueueAction(async function () {
        ensureStorageListeners();
        await readAndAcceptMasterState();
        var intent = pendingLocalIntent;
        if (intent) {
          await commitMasterState(intent.state);
          if (pendingLocalIntent === intent) pendingLocalIntent = null;
        }
        noteStorageSuccess();
        reconcileLocalEngine();
        maybeSendOwnerBeat(true);
        updateUi();
      });
    }, delay);
  }

  function scheduleMasterRepair() {
    if (pageSuspended || coordinationFailed || !coordinationReady) return;
    repairRequested = true;
    if (repairTimer !== null) return;
    var delay = Math.min(5000, (80 + Math.floor(Math.random() * 120)) * Math.pow(2, repairFailures));
    repairTimer = setTimeout(async function () {
      repairRequested = false;
      try {
        if (!coordinationReady || pageSuspended || coordinationFailed) return;
        var stored = normalizeMasterState(await gmGetJson(MASTER_STATE_KEY, null));
        var target = masterState;
        if (compareMasterOrder(stored, target) >= 0) {
          acceptMasterState(stored);
        } else if (!pageSuspended && !pendingLocalIntent) {
          await gmSetJson(MASTER_STATE_KEY, target);
          await readAndAcceptMasterState();
        }
      } catch (error) {
        repairRequested = true;
      } finally {
        repairTimer = null;
        repairFailures = repairRequested ? Math.min(6, repairFailures + 1) : 0;
        if (repairRequested) scheduleMasterRepair();
      }
    }, delay);
  }

  // A tap in the visible tab is the newest action by definition. If a state
  // this tab had not seen yet would outrank it (stale knowledge plus a clock
  // that was set back), the tap is re-stamped instead of being dropped.
  function restampFreshActivation(intent, newerState) {
    if (intent.kind !== 'activate' || !intent.fromGesture) return false;
    if (activationTokenOf(newerState) === intent.state.ownerToken) return false;
    if (monotonicNow() - intent.createdAt > FRESH_INTENT_MS) return false;
    try {
      if (document.visibilityState !== 'visible') return false;
    } catch (error) {
      return false;
    }
    intent.state.issuedAtUs = nextIssuedAtUs();
    return true;
  }

  function acceptMasterState(candidateValue) {
    var candidate = normalizeMasterState(candidateValue);
    if (compareMasterOrder(candidate, masterState) < 0) {
      scheduleMasterRepair();
      reconcileLocalEngine();
      return false;
    }
    var changed = !sameMasterRevision(candidate, masterState);
    masterState = candidate;
    var intent = pendingLocalIntent;
    if (intent && compareMasterOrder(candidate, intent.state) >= 0 &&
        !restampFreshActivation(intent, candidate)) {
      pendingLocalIntent = null;
    }
    if (changed && candidate.enabled) cleanLocalRealMediaElements();
    if (changed) syncRealMediaReporting();
    reconcileLocalEngine();
    updateUi();
    return true;
  }

  function reconcileLocalEngine() {
    if (!coordinationReady || !tabId || pageSuspended) return;
    // A tap made during startup stays in force until it has been committed.
    if (preReadyIntent) return;

    if (isPendingActivationNewerThanMaster()) {
      var pendingProfile = pendingLocalIntent.state.profile === 2 ? 2 : 1;
      if (!enabled || profile !== pendingProfile) startLocalPlayback(pendingProfile, { reason: 'pending-activation' });
      return;
    }

    if (isPendingDeactivationNewerThanMaster()) {
      if (enabled) stopLocalPlayback();
      return;
    }

    if (isThisTabMaster(masterState)) {
      if (!enabled || profile !== masterState.profile) {
        startLocalPlayback(masterState.profile, { reason: 'shared-master' });
      }
    } else if (enabled) {
      stopLocalPlayback();
    }
  }

  async function readAndAcceptMasterState() {
    acceptMasterState(await gmGetJson(MASTER_STATE_KEY, null));
  }

  async function commitMasterState(candidate) {
    await readAndAcceptMasterState();

    if (compareMasterOrder(candidate, masterState) < 0) {
      return false;
    }

    await gmSetJson(MASTER_STATE_KEY, candidate);
    acceptMasterState(candidate);

    // Confirm after a real pause, so that a write from another tab has had
    // time to arrive. If another tab won, its newer state is applied; if a
    // stale write overwrote ours, repair logic republishes the newest state.
    await sleep(CONFIRM_DELAY_MS);
    await readAndAcceptMasterState();
    return sameMasterRevision(masterState, candidate);
  }

  function enqueueAction(task) {
    actionQueue = actionQueue.then(task, task).catch(function (error) {
      // Not fatal: keep the local decision and try storage again later.
      noteStorageFailure(error);
      reconcileLocalEngine();
    });
    return actionQueue;
  }

  function commitLocalIntent(intent) {
    enqueueAction(async function () {
      // Superseded by a newer tap or by a newer state from another tab.
      if (pendingLocalIntent !== intent) return;
      var committed = await commitMasterState(intent.state);
      if (pendingLocalIntent === intent) pendingLocalIntent = null;
      noteStorageSuccess();
      reconcileLocalEngine();
      if (committed && intent.kind === 'activate') maybeSendOwnerBeat(true);
      updateUi();
    });
  }

  function requestActivation(selectedProfile, options) {
    if (pageSuspended) return;
    var fromGesture = !(options && options.fromGesture === false);
    var wantedProfile = selectedProfile === 2 ? 2 : 1;
    if (!coordinationReady) {
      // Start at once, inside the gesture. The shared state follows later.
      preReadyIntent = { kind: 'activate', profile: wantedProfile };
      startLocalPlayback(wantedProfile, { reason: 'user-activation' });
      return;
    }
    if (!tabId) {
      tabId = randomId();
      temporaryTabId = true;
    }

    audioExternalHold = false;
    var candidate = createActiveMasterState(wantedProfile);
    var intent = { kind: 'activate', state: candidate, fromGesture: fromGesture, createdAt: monotonicNow() };
    pendingLocalIntent = intent;

    // This synchronous call is deliberately made in the actual pointer event
    // (or the still-held long-press timer) so media playback retains the best
    // possible user-activation context before asynchronous GM storage work.
    startLocalPlayback(candidate.profile, { reason: fromGesture ? 'user-activation' : 'restore' });

    commitLocalIntent(intent);
  }

  function requestDeactivation() {
    if (pageSuspended) return;
    if (!coordinationReady) {
      preReadyIntent = { kind: 'deactivate' };
      stopLocalPlayback();
      return;
    }

    var releasedState = null;
    if (pendingLocalIntent && pendingLocalIntent.kind === 'activate' && pendingLocalIntent.state.ownerId === tabId) {
      releasedState = pendingLocalIntent.state;
    } else if (isThisTabMaster(masterState)) {
      releasedState = masterState;
    }

    if (!releasedState || !releasedState.ownerToken) {
      stopLocalPlayback();
      return;
    }

    var candidate = createDisabledMasterState(releasedState);
    var intent = { kind: 'deactivate', state: candidate, fromGesture: true, createdAt: monotonicNow() };
    pendingLocalIntent = intent;
    stopLocalPlayback();

    commitLocalIntent(intent);
  }

  function maybeSendOwnerBeat(force) {
    if (!OWNER_HEARTBEAT_MS || pageSuspended || coordinationFailed || !coordinationReady) return;
    if (!enabled || !isThisTabMaster(masterState)) return;
    var now = Date.now();
    if (!force && Math.abs(now - lastOwnerBeatSentAt) < OWNER_HEARTBEAT_MS) return;
    lastOwnerBeatSentAt = now;
    gmSetJson(OWNER_BEAT_KEY, { schema: 1, token: masterState.ownerToken, at: now }).catch(function () {});
  }

  function handleOwnerBeat(value) {
    if (!value || typeof value !== 'object' || typeof value.token !== 'string' || !value.token) return;
    var at = finiteNumber(value.at, 0);
    if (at <= 0) return;
    if (ownerBeat && ownerBeat.token === value.token && ownerBeat.at >= at) return;
    ownerBeat = { token: value.token, at: at };
    updateUi();
  }

  function normalizeRealMediaSignal(value) {
    if (!value || typeof value !== 'object') return null;
    if (value.type !== 'playing' && value.type !== 'stopped') return null;
    if (typeof value.sourceTabId !== 'string' || !value.sourceTabId) return null;
    if (typeof value.token !== 'string' || !value.token) return null;
    return {
      schema: 1,
      type: value.type,
      sourceTabId: value.sourceTabId,
      token: value.token,
      signalId: typeof value.signalId === 'string' ? value.signalId : randomId(),
      sentAt: Math.max(0, finiteNumber(value.sentAt, Date.now()))
    };
  }

  function realMediaTokenKey(sourceTabId, token) {
    return sourceTabId + '\u0000' + token;
  }

  function pruneStoppedRealMediaTokens(now) {
    stoppedRealMediaTokens.forEach(function (stoppedAt, key) {
      if (now - stoppedAt > REAL_MEDIA_STALE_MS * 2) stoppedRealMediaTokens.delete(key);
    });
  }

  function hasKnownRealMedia() {
    // Locally observed playback is evidence even while GM_getTab is pending.
    return localRealMediaElements.size > 0 || realMediaByTab.size > 0;
  }

  function afterLastRealMedia() {
    if (hasKnownRealMedia() || !canPlay()) return;
    pulseDummyMediaAndReclaim();
    scheduleMediaSessionReclaim();
  }

  function pruneStaleRealMedia() {
    var now = Date.now();
    var removed = false;
    realMediaByTab.forEach(function (entry, sourceTabId) {
      if (Math.abs(now - entry.sentAt) > REAL_MEDIA_STALE_MS) {
        // An expired heartbeat is not an explicit stop. A later fresh status
        // for the same token must be allowed to announce ongoing playback.
        realMediaByTab.delete(sourceTabId);
        removed = true;
      }
    });
    pruneStoppedRealMediaTokens(now);
    if (removed) afterLastRealMedia();
  }

  function handleRealMediaSignal(value) {
    var signal = normalizeRealMediaSignal(value);
    if (!signal) return;
    var now = Date.now();
    var key = realMediaTokenKey(signal.sourceTabId, signal.token);
    var existing = realMediaByTab.get(signal.sourceTabId);
    pruneStoppedRealMediaTokens(now);
    if (signal.type === 'playing') {
      if (stoppedRealMediaTokens.has(key)) return;
      if (Math.abs(now - signal.sentAt) > REAL_MEDIA_STALE_MS) return;
      if (existing && signal.sentAt < existing.sentAt) return;
      if (existing && existing.token !== signal.token) {
        stoppedRealMediaTokens.set(realMediaTokenKey(signal.sourceTabId, existing.token), now);
      }
      realMediaByTab.set(signal.sourceTabId, {
        token: signal.token, sentAt: signal.sentAt
      });
      clearReclaimTimers();
      yieldDummyAudioToRealMedia();
      return;
    }
    stoppedRealMediaTokens.set(key, now);
    if (existing && existing.token === signal.token) {
      realMediaByTab.delete(signal.sourceTabId);
      afterLastRealMedia();
    }
    updateUi();
  }

  function publishRealMediaSignal(type, token) {
    if (!tabId || !token) return;
    var signal = {
      schema: 1, type: type, sourceTabId: tabId, token: token,
      signalId: randomId(), sentAt: Date.now()
    };
    // The local set is authoritative here. Do not wait for a GM echo.
    gmSetJson(REAL_MEDIA_SIGNAL_KEY, signal).catch(function () {});
  }

  function isDummyMediaElement(element) {
    if (!element) return false;
    if (element === video || element === audio) return true;
    if (element.id === VIDEO_ID || element.id === AUDIO_ID) return true;
    try { return element.getAttribute('data-miui-keepalive-dummy') !== null; } catch (error) { return false; }
  }

  function isMediaElement(element) {
    if (!element || typeof element !== 'object') return false;
    var tagName = String(element.tagName || '').toUpperCase();
    return tagName === 'VIDEO' || tagName === 'AUDIO';
  }

  // Muted media (for example YouTube's silent feed previews) does not compete
  // for the media controller, so there is no reason to pause the helper tone.
  function isAudibleMedia(element) {
    if (!IGNORE_MUTED_REAL_MEDIA) return true;
    try {
      return !element.muted && Number(element.volume) > 0;
    } catch (error) {
      return true;
    }
  }

  function isActiveRealMedia(element) {
    return isMediaElement(element) && !isDummyMediaElement(element) &&
      element.paused === false && !element.ended && isAudibleMedia(element);
  }

  function startLocalRealMediaSession(element) {
    if (pageSuspended || !isActiveRealMedia(element) || localRealMediaElements.has(element)) return;
    localRealMediaElements.add(element);
    if (localRealMediaToken) return;
    localRealMediaToken = randomId();
    clearReclaimTimers();
    yieldDummyAudioToRealMedia();
    syncRealMediaReporting();
  }

  function finishLocalSession() {
    if (!localRealMediaToken || localRealMediaElements.size) return;
    var old = localRealMediaToken;
    localRealMediaToken = '';
    if (localRealMediaHeartbeatTimer !== null) clearTimeout(localRealMediaHeartbeatTimer);
    localRealMediaHeartbeatTimer = null;
    publishRealMediaSignal('stopped', old);
    afterLastRealMedia();
    updateUi();
  }

  function stopLocalRealMediaSession(element) {
    if (localRealMediaElements.delete(element)) finishLocalSession();
  }

  function cleanLocalRealMediaElements() {
    localRealMediaElements.forEach(function (element) {
      if (!element.isConnected || !isActiveRealMedia(element)) localRealMediaElements.delete(element);
    });
    finishLocalSession();
  }

  function syncRealMediaReporting() {
    if (localRealMediaHeartbeatTimer !== null) clearTimeout(localRealMediaHeartbeatTimer);
    localRealMediaHeartbeatTimer = null;
    if (!tabId || !localRealMediaToken || pageSuspended) return;
    // Send transitions even without an owner, and immediately on any handover
    // to a new owner. Repeats are only needed while another tab owns
    // KeepAlive: this tab knows about its own media without any storage.
    publishRealMediaSignal('playing', localRealMediaToken);
    if (!masterState.enabled || isAuthoritativeLocalOwner()) return;
    localRealMediaHeartbeatTimer = setTimeout(function () {
      localRealMediaHeartbeatTimer = null;
      cleanLocalRealMediaElements();
      if (localRealMediaToken) syncRealMediaReporting();
    }, REAL_MEDIA_HEARTBEAT_MS);
  }

  function scanRealMedia() {
    document.querySelectorAll('video, audio').forEach(function (element) {
      if (isActiveRealMedia(element)) startLocalRealMediaSession(element);
    });
    cleanLocalRealMediaElements();
  }

  function startRealMediaObserver() {
    document.addEventListener('playing', function (event) {
      startLocalRealMediaSession(event.target);
    }, true);
    ['pause', 'ended', 'emptied', 'abort', 'error'].forEach(function (eventName) {
      document.addEventListener(eventName, function (event) {
        if (eventName === 'pause' && event.target.paused === false) return;
        stopLocalRealMediaSession(event.target);
      }, true);
    });
    // Muting or unmuting changes whether a playing element counts.
    document.addEventListener('volumechange', function (event) {
      var element = event.target;
      if (!isMediaElement(element) || isDummyMediaElement(element)) return;
      if (isActiveRealMedia(element)) startLocalRealMediaSession(element);
      else stopLocalRealMediaSession(element);
    }, true);
    scanRealMedia();
  }

  function wireBadgeEvents() {
    var pointer = null;
    var longPressTimer = null;
    var lastPointerAt = -Infinity;

    function stopEvent(event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }

    function cancelTimer() {
      if (longPressTimer !== null) clearTimeout(longPressTimer);
      longPressTimer = null;
    }

    function endPointer() {
      if (!pointer) return;
      cancelTimer();
      lastPointerAt = performance.now();
      var id = pointer.id;
      pointer = null;
      try { badge.releasePointerCapture(id); } catch (error) {}
    }

    function shortTapAction() {
      if (enabled || isThisTabMaster(masterState) || isPendingActivationNewerThanMaster()) requestDeactivation();
      else requestActivation(1);
    }

    function moved(event) {
      return Math.abs((Number(event.clientX) || 0) - pointer.x) > MOVE_LIMIT ||
        Math.abs((Number(event.clientY) || 0) - pointer.y) > MOVE_LIMIT;
    }

    badge.addEventListener('pointerdown', function (event) {
      if (!event.isTrusted || pointer || event.button !== 0 || event.isPrimary === false) return;
      stopEvent(event);
      pointer = { id: event.pointerId, x: Number(event.clientX) || 0, y: Number(event.clientY) || 0,
        moved: false, long: false };
      try { badge.setPointerCapture(pointer.id); } catch (error) {}
      longPressTimer = setTimeout(function () {
        longPressTimer = null;
        if (!pointer || pointer.moved) return;
        pointer.long = true;
        requestActivation(2);
      }, LONG_PRESS_MS);
    }, { passive: false, capture: true });

    badge.addEventListener('pointermove', function (event) {
      if (!event.isTrusted || !pointer || pointer.id !== event.pointerId) return;
      if (moved(event)) {
        pointer.moved = true;
        cancelTimer();
      }
    }, { passive: true, capture: true });

    badge.addEventListener('pointerup', function (event) {
      if (!event.isTrusted || !pointer || pointer.id !== event.pointerId) return;
      stopEvent(event);
      var cancelled = pointer.moved || moved(event);
      var held = pointer.long;
      endPointer();
      if (cancelled) return;
      if (!held) {
        shortTapAction();
      } else if (canPlay() && profile === 2) {
        // Touch activation can start only now. Retry every channel that is
        // not confirmed yet, including one whose rejection is still on its
        // way, without changing the profile or owner.
        retryUnconfirmedChannelsInGesture();
      }
    }, { passive: false, capture: true });

    ['pointercancel', 'lostpointercapture'].forEach(function (name) {
      badge.addEventListener(name, function (event) {
        if (event.isTrusted && pointer && pointer.id === event.pointerId) endPointer();
      }, true);
    });
    window.addEventListener('blur', endPointer);
    window.addEventListener('pagehide', endPointer);
    badge.addEventListener('click', function (event) {
      stopEvent(event);
      if (!event.isTrusted || event.button > 0 || performance.now() - lastPointerAt < 1000) return;
      shortTapAction();
    }, true);
    badge.addEventListener('keydown', function (event) {
      if (!event.isTrusted || (event.key !== 'Enter' && event.key !== ' ')) return;
      stopEvent(event);
      if (!event.repeat) shortTapAction();
    }, true);
    badge.addEventListener('contextmenu', stopEvent, { passive: false, capture: true });
  }

  var observedRoot = null;
  function maintainMounts() {
    if (pageSuspended) return;
    var root = document.documentElement || document.body;
    if (!root) return;
    if (!badge || badge.parentNode !== root || !badge.isConnected) mountBadge();
    if (video && !video.isConnected) appendInvisible(video, -16);
    if (audio && !audio.isConnected) appendInvisible(audio, -12);
    if (observedRoot === root) return;
    if (!mountObserver) mountObserver = new MutationObserver(maintainMounts);
    mountObserver.disconnect();
    // All of our elements are direct children of the document root.
    mountObserver.observe(document, { childList: true });
    mountObserver.observe(root, { childList: true });
    observedRoot = root;
  }

  function onRemoteMedia(value) {
    if (!pageSuspended && value && value.sourceTabId !== tabId) handleRealMediaSignal(value);
  }

  async function pollSharedState() {
    await readAndAcceptMasterState();
    if (!storageListenersActive) onRemoteMedia(await gmGetJson(REAL_MEDIA_SIGNAL_KEY, null));
    if (OWNER_HEARTBEAT_MS && masterState.enabled && !isThisTabMaster(masterState)) {
      handleOwnerBeat(await gmGetJson(OWNER_BEAT_KEY, null));
    }
  }

  async function initializeCoordination() {
    try {
      tabId = await getPersistentTabId();
    } catch (error) {
      tabId = '';
    }
    if (!tabId) {
      tabId = randomId();
      temporaryTabId = true;
    }
    ensureStorageListeners();
    var stored = null;
    var failure = null;
    try {
      // Cover a fresh status already published by another tab before we subscribed.
      onRemoteMedia(await gmGetJson(REAL_MEDIA_SIGNAL_KEY, null));
      if (OWNER_HEARTBEAT_MS) handleOwnerBeat(await gmGetJson(OWNER_BEAT_KEY, null));
      stored = await gmGetJson(MASTER_STATE_KEY, null);
    } catch (error) {
      failure = error;
    }
    coordinationReady = true;
    // Cover a local playing event that arrived before the tab ID was known.
    cleanLocalRealMediaElements();
    syncRealMediaReporting();
    if (failure) noteStorageFailure(failure);
    else acceptMasterState(stored);

    // Commit the last tap made during startup. Playback already runs.
    var intent = preReadyIntent;
    preReadyIntent = null;
    if (intent && intent.kind === 'activate') requestActivation(intent.profile, { fromGesture: false });
    else if (intent) requestDeactivation();
    else reconcileLocalEngine();
    updateUi();
  }

  // With a temporary tab ID this document cannot recognise itself after a
  // reload, so its ownership would stay behind as an orphan. Release it when
  // the page really goes away (not when it only enters the back/forward cache).
  function releaseOwnershipOnExit(event) {
    if (!temporaryTabId || !coordinationReady || (event && event.persisted)) return;
    var released = null;
    if (pendingLocalIntent && pendingLocalIntent.kind === 'activate') released = pendingLocalIntent.state;
    else if (isThisTabMaster(masterState) && !isPendingDeactivationNewerThanMaster()) released = masterState;
    if (!released || !released.ownerToken) return;
    var state = createDisabledMasterState(released);
    pendingLocalIntent = null;
    gmSetJson(MASTER_STATE_KEY, state).catch(function () {});
  }

  createBadge();
  maintainMounts();
  startRealMediaObserver();
  initializeCoordination().catch(function (error) {
    coordinationReady = true;
    noteStorageFailure(error);
  });

  window.addEventListener('pagehide', function (event) {
    // Navigation / back-forward cache only. Keep running when merely hidden.
    releaseOwnershipOnExit(event);
    pageSuspended = true;
    stopLocalPlayback();
    localRealMediaElements.clear();
    finishLocalSession();
    realMediaByTab.clear();
    if (coordinationRetryTimer !== null) clearTimeout(coordinationRetryTimer);
    coordinationRetryTimer = null;
  }, { passive: true });

  window.addEventListener('pageshow', async function () {
    var restored = pageSuspended;
    pageSuspended = false;
    maintainMounts();
    scanRealMedia();
    if (!coordinationReady) return;
    onUserReturned();
    try {
      onRemoteMedia(await gmGetJson(REAL_MEDIA_SIGNAL_KEY, null));
      await readAndAcceptMasterState();
      if (restored) syncRealMediaReporting();
      scheduleMediaSessionReclaim();
    } catch (error) {
      noteStorageFailure(error);
      reconcileLocalEngine();
    }
  }, { passive: true });

  document.addEventListener('visibilitychange', function () {
    if (pageSuspended) return;
    if (document.visibilityState !== 'visible') {
      // Last look before the tab goes to the background.
      if (canPlay()) recoverStoppedMedia();
      return;
    }
    maintainMounts();
    scanRealMedia();
    onUserReturned();
    // Fresh knowledge before the user can tap anything.
    if (coordinationReady && !coordinationFailed) pollSharedState().catch(noteStorageFailure);
    scheduleMediaSessionReclaim();
  }, { passive: true });

  window.addEventListener('focus', function () {
    if (pageSuspended) return;
    onUserReturned();
    scheduleMediaSessionReclaim();
  }, { passive: true });

  setInterval(function () {
    if (pageSuspended) return;
    maintainMounts();
    cleanLocalRealMediaElements();
    pruneStaleRealMedia();
    // While storage fails, the retry timer with its backoff takes over.
    if (coordinationReady && !coordinationFailed) pollSharedState().catch(noteStorageFailure);
    maybeSendOwnerBeat(false);
    updateUi();
  }, COORDINATION_POLL_MS);
})();
