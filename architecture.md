# MIUI Browser Tab KeepAlive — Architecture

This document describes the runtime architecture of the **MIUI Browser Tab KeepAlive** userscript.
It is written to give both programmers and automated tools (AI) a complete mental model of the system.

---

## 1. System Goal

Aggressive Android ROMs (MIUI / HyperOS and similar) often kill mobile browser processes or discard background tabs.
This script increases browser survival by **making the OS believe the browser is actively playing media**, which typically receives higher priority in Android's process management.

The script achieves this by:

- Running **one dedicated "Master Tab"** that produces **continuous media activity**
- Exposing an **Android media notification** via **MediaSession**
- Optionally adding low-cost "still active" signals (Web Locks API)
- Providing **two user-tunable profiles** for community experimentation

---

## 2. Runtime Environment

### 2.1 Execution context

- **Userscript platform:** Tampermonkey (or compatible)
- **Pages:** any page matching the userscript header (typically YouTube / Vimeo)
- **Frame policy:** top-level only (exits early in iframes)
- **Startup timing:** after DOM is ready (`@run-at document-idle`)

### 2.2 Hard constraints (important)

Mobile browsers apply multiple restrictions that influence design:

- **Media playback often requires a prior user gesture** (play/pause once) before background playback is allowed.
- **MediaSession notifications** may be hidden by some ROM configurations unless notifications are allowed for the browser.
- Background media may be paused by browser policies; recovery mechanisms must exist.

---

## 3. High-Level Component Model

The code is a single file, but conceptually it contains the following modules:

```mermaid
flowchart TB
  UI[UI Badge + Gestures] -->|writes| GM[(Tampermonkey GM Storage)]
  GM -->|events| UI
  GM -->|events| CORE[Master State Controller]

  CORE -->|start/stop| ENGINE[KeepAlive Engine]
  ENGINE --> VIDEO[Video KeepAlive]
  ENGINE --> AUDIO[Audio KeepAlive]
  ENGINE --> MS[MediaSession Layer]
  ENGINE --> WL[WebLock Signal]

  MS --> ANDR[Android Media Notification]
```

### Responsibilities

- **GM Storage Bus:** cross-tab synchronization (master tab + profile selection)
- **Master State Controller:** ensures only the master tab runs the engine
- **KeepAlive Engine:** starts/stops mechanisms and runs recovery loops
- **UI Badge:** user control + visibility of state (master/profile)

---

## 4. Data Model (Cross-Tab State)

The system uses Tampermonkey storage as a lightweight cross-tab message bus.

| Key | Type | Meaning |
|---|---|---|
| `ffka_master_tabid` | `string \| null` | Unique ID of the current master tab |
| `ffka_master_enabled` | `boolean` | Global on/off flag for keepalive |
| `ffka_active_profile` | `1 \| 2` | Which profile is active |

Each tab registers `GM_addValueChangeListener()` for these keys.
Any change triggers local reconciliation (`applyMasterState()`).

### Tab identity

Each tab generates a random `tabId` on load (via `crypto.getRandomValues()`).
A tab becomes master if:

- `ffka_master_enabled === true`
- `ffka_master_tabid === tabId`

---

## 5. Configuration Layer (Profiles → Settings)

There are **two static profile objects** at the top of the script:

- `PROFILE_1` (conservative)
- `PROFILE_2` (aggressive)

Profiles are mapped into a normalized `SETTINGS` object by:

- `buildSettingsFromProfile(profile)`

### Profile configuration surface

Core toggles / parameters:

- `VideoKeepAlive` (boolean)
- `VideoKeepAliveAllowInput` (boolean) — controls notification input behavior
- `AudioKeepAlive` (boolean)
- `AudioKeepAliveAllowInput` (boolean) — controls notification input behavior
- `KeepAlivePriority` (`'video'` or `'audio'`)  
  Determines which mechanism becomes the **primary** mode when both are enabled.

Recovery & MediaSession:

- `retryWatchdog`, `retryDelayMinMs`, `retryDelayMaxMs`
- `mediaSessionRefresh`, `mediaSessionRefreshIntervalMs`

Audio parameters:

- `AudioFrequencyHz`
- `AudioGain`
- `AudioResumeIntervalMs`

Optional extra signal:

- `webLock` (boolean)

---

## 6. Master Tab Pattern (Single Active Engine)

### Invariant

> Exactly one tab should run the KeepAlive Engine at any time.

This saves battery and avoids fighting over MediaSession ownership.

### State transitions

```mermaid
stateDiagram-v2
  [*] --> NonMaster
  NonMaster --> Master : click badge on this tab
(set master keys)
  Master --> NonMaster : click badge on master
(clear master keys)
  Master --> NonMaster : tab closed / unload
(best-effort clear)
  NonMaster --> Master : long-press badge
(force master + Profile 2)
```

### Reconciliation logic

All tabs continuously reconcile via GM change events:

- `applyMasterState()` reads storage and decides if the tab is master.
- `setLocalMasterMode(isMaster)` starts/stops the KeepAlive Engine.

To avoid missing updates during rapid state changes, reconciliation is queued:

- `applying` + `applyQueued`

---

## 7. UI Layer

### Badge

A small fixed-position circle in the bottom-right corner:

- Empty circle → script ready, tab is not master
- Lock visible → this tab is master
- Lock color reflects profile (1 = white, 2 = red)

The badge is injected only once per document (checked by DOM id).

### Gestures

| Action | Behavior |
|---|---|
| **Tap** | Toggle keepalive (become master / release master) |
| **Long press (~500ms)** | Switch to Profile 2 and become master (if not already) |

Long press handling is robust on mobile:

- cancels on finger movement beyond a threshold
- prevents context menu interference
- blocks the subsequent click event when a long press triggered

---

## 8. KeepAlive Engine

The engine runs only when the tab is master (`localMasterActive === true`).

### 8.1 Primary-mode selection

The engine selects exactly one primary mode using:

- `KeepAlivePriority` and enabled flags

Pseudo logic:

- If priority == `audio`: audio → fallback to video (only if audio disabled)
- Otherwise: video → fallback to audio (only if video disabled)

> Note: "fallback" here means *selection*, not automatic runtime switching.

### 8.2 Start sequence

`startKeepAlive()`:

1. Marks engine running (`runningKeepAlive = true`)
2. Resets manual pause state (`keepAliveManuallyPaused = false`)
3. Acquires WebLock (optional)
4. Starts **primary mode**:
   - `AudioKeepAlive` → `startAudioKeepAlive()`
   - `VideoKeepAlive` → `ensureVideoElement()` + `.play()`
5. Asserts MediaSession "playing"
6. Starts optional loops:
   - **Video retry watchdog** (only in video mode if enabled)
   - **MediaSession refresh loop** (if enabled)

### 8.3 Stop sequence

`stopKeepAlive()`:

- Resets manual pause state
- Stops MediaSession refresh
- Clears MediaSession metadata / playback state
- Stops watchdog loop
- Stops audio keepalive (if active)
- Releases WebLock (if active)
- Stops and removes phantom video element + tracks

---

## 9. Video KeepAlive (Hidden Phantom Video)

### Purpose

Create *continuous* media playback without relying on a real video source.

### Implementation

1. A **2×2 canvas** is created and filled black.
2. `canvas.captureStream(fps)` creates a MediaStream.
3. A hidden `<video>` element is created:
   - off-screen (`left:-9999px`)
   - `autoplay`, `loop`, `playsInline`
   - `muted`/`volume` controlled by profile
4. The canvas stream is set as `video.srcObject`.
5. The element is appended to the document and played.

This yields a "real" active video playback pipeline from the browser's perspective.

### Recovery

- `tryResumeVideoKeepAlive()` attempts to call `video.play()` if paused.
- If `retryWatchdog` is enabled, a backoff loop retries `play()` periodically.
- Recovery is skipped if `keepAliveManuallyPaused` is true and `allowInput` is enabled.

---

## 10. Audio KeepAlive (WebAudio + Hidden Audio Element)

### Purpose

Provide a "media playing" signal using audio output + MediaSession.

### Implementation

`startAudioKeepAlive()`:

1. Creates `AudioContext`
2. Creates an **OscillatorNode** + **GainNode**
3. Creates a **MediaStreamDestination**
4. Connects graph:

```
Oscillator -> Gain -> MediaStreamDestination -> audio.srcObject
                 \-> AudioContext.destination (speakers)
```

5. Creates a hidden `<audio>` element with `autoplay` + `loop`
6. Calls `audio.play()` (subject to browser autoplay policies)

### Resilience (audio-only)

If `AudioResumeIntervalMs > 0`, a periodic loop attempts to:

- resume `AudioContext` if suspended
- replay the `<audio>` element if paused
- skip resume if `keepAliveManuallyPaused` is true and `allowInput` is enabled

---

## 11. MediaSession Layer (Android Media Notification)

The MediaSession layer is what makes the keepalive visible to Android as a real media player.

### When active

- Sets `navigator.mediaSession.metadata` with title:
  - `"Video KeepAlive"` or `"Audio KeepAlive"`
- Sets `navigator.mediaSession.playbackState = 'playing'`
- Registers action handlers:
  - `play` → resumes current primary mode, clears manual pause state
  - `pause` → pauses current primary mode (behavior depends on `allowInput`)
  - `stop` → clears master state (disables keepalive)

### Notification Input Control (AllowInput)

The `allowInput` setting controls how pause commands from Android notification controls are handled:

| `allowInput` | Pause behavior |
|---|---|
| `false` (default) | Pause is immediately followed by automatic resume. KeepAlive cannot be paused via notifications. |
| `true` | Pause sets `keepAliveManuallyPaused = true`. KeepAlive stays paused until user resumes via notification or reactivates via badge. |

When manually paused:

- `navigator.mediaSession.playbackState` is set to `'paused'`
- Recovery loops (watchdog, audio resume timer) skip automatic resume
- MediaSession refresh does not force playback restart

When play is triggered (manually or via notification):

- `keepAliveManuallyPaused` is cleared
- Playback resumes normally

### Refresh loop (optional)

If `mediaSessionRefresh` is enabled and interval > 0:

- periodically reasserts metadata + playbackState  
  This can prevent ROMs from dismissing the media notification.
- respects manual pause state (does not force resume if paused)

### Safety: avoid interfering with real media

If `skipIfRealMediaOnPage` is true (always enabled internally):

- MediaSession assertion is skipped while **other** `<audio>`/`<video>` elements are actively playing on the page.

This reduces the chance of breaking normal video playback on YouTube/Vimeo.

---

## 12. Web Locks Signal (Optional)

When enabled, the script holds an exclusive Web Lock:

- lock name: `"ffka-keepalive"`
- lock promise never resolves

This provides a small "tab is busy" signal.
It is released via `AbortController.abort()` when keepalive stops.

---

## 13. Failure Modes and Design Responses

| Failure mode | Symptom | Response |
|---|---|---|
| Browser pauses background media | Media notification disappears / playback pauses | Watchdog (video), resume loop (audio), MediaSession refresh |
| Autoplay restrictions | audio/video `.play()` rejects | User must initialize media playback once (gesture requirement) |
| Master tab closed | keepalive stops unexpectedly | Any other tab can claim master by tapping badge |
| ROM takes over MediaSession with another app | KeepAlive notification replaced | Script reasserts when it becomes primary again (refresh) |
| User pauses via notification (allowInput=true) | KeepAlive paused | Stays paused until user resumes or reactivates |

---

## 14. Extension Points

### Adding a new keepalive mechanism

1. Add profile parameters in both profiles
2. Map them in `buildSettingsFromProfile()`
3. Implement `startX()` / `stopX()` with idempotency guarantees
4. Hook into `startKeepAlive()` / `stopKeepAlive()`
5. Decide if it becomes a selectable primary mode or a parallel "extra" signal
6. Consider whether it should respect `keepAliveManuallyPaused`

### Adding new cross-tab state

1. Add a GM storage key constant
2. Implement `gmGet/gmSet` accessors
3. Wire `gmOnChange()` to call `applyMasterState()` or a targeted handler

---

## 15. Implementation Invariants (for contributors)

These invariants keep the script stable across mobile browsers:

1. **Idempotent start/stop**  
   Starting twice must not leak elements, timers, or tracks.
2. **Single master engine**  
   Never intentionally run keepalive on multiple tabs simultaneously.
3. **Best-effort cleanup**  
   Always stop streams and remove elements on shutdown.
4. **No reliance on site APIs**  
   The keepalive must work on YouTube/Vimeo without depending on their JS.
5. **Graceful failure**  
   Any API call may throw or be unsupported; exceptions must not break the script.
6. **Respect manual pause state**  
   Recovery loops must check `keepAliveManuallyPaused` when `allowInput` is enabled.

---
