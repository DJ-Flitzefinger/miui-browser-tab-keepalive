# MIUI Browser Tab KeepAlive — Architecture

**Version 3.2.0** · Implementation guide for `miui-browser-tab-keepalive.user.js`

The [README](README.md) covers installation, controls and [configuration defaults](README.md#parameter-reference). This document follows the code paths that select a master tab, start its streams, keep them running and coordinate with page players.

## 1. System Goal

KeepAlive generates media activity in one selected browser tab. The browser may expose that activity to Android and keep its processes active for longer. Neither the lock icon nor the media session reserves memory or prevents an individual tab from being discarded.

A **master tab** owns the selected profile. **Page media** means audio and video elements supplied by a supported page. By default only audible page media counts, meaning an element that is not muted and has a volume above zero. The script creates separate **KeepAlive streams** and excludes them from page media detection.

## 2. Runtime Environment

| Boundary | Behavior |
| --- | --- |
| Injection | Tampermonkey at `document-idle`, once per top-level document. The header uses `@noframes`. The script also checks the window, a global guard and whether another installed copy has already placed its button in the document. |
| HTTPS hosts | `youtube.com`, `*.youtube.com`, `youtu.be`, `vimeo.com` and `*.vimeo.com`. |
| Shared coordination | `GM_getValue` and `GM_setValue`, or the promise-based `GM.getValue` and `GM.setValue`, share state between instances of the userscript. `GM_addValueChangeListener` delivers changes at once. Polling delivers them where it is missing. |
| Tab identity | `GM_getTab` and `GM_saveTab` provide tab-scoped storage. Section 4 describes the fallback. |
| Browser APIs | Video uses canvas capture. Audio uses a WAV blob and an audio element. Publishing metadata depends on `navigator.mediaSession`. |

### Startup

1. `createBadge()` builds the control and binds its handlers. `maintainMounts()` attaches it to the document root and starts a mutation observer.
2. `startRealMediaObserver()` attaches capture-phase listeners and scans existing audio and video elements.
3. `initializeCoordination()` obtains the tab ID and subscribes to the shared keys where change listeners exist. It then reads the latest playback report, the owner heartbeat and the master record.
4. A tap that arrives before step 3 has finished takes effect at once. `requestActivation()` starts local playback inside the gesture and stores a pre-ready intent. Initialization commits that intent afterwards.
5. One interval timer maintains the mounts, prunes activity reports, polls shared state, sends the owner heartbeat and refreshes the button. It runs every 5 seconds by default (`CoordinationPollIntervalMs`). The canvas has its own frame timer. Stream recovery runs on separate timers in the active tab.

## 3. Component Model

```mermaid
flowchart TD
  Button[Lock button] --> Intent[Local activation or release]
  Intent --> Engine[Local playback engine]
  Intent --> Commit[Queued ownership update]
  Commit --> State[(Shared master record)]
  State --> Reconcile[Reconcile local ownership]
  Reconcile --> Engine
  Players[Page players in supported tabs] --> Reports[Playback signals]
  Reports --> Activity[Local map of active players by tab]
  Activity --> Engine
  Engine --> Video[Canvas video]
  Engine --> Audio[WAV audio loop]
  Engine --> Session[Browser media session]
  Engine --> Recovery[Retries and progress watchdog]
  Recovery --> Engine
  Touch[Touch on the page] --> Recovery
  Engine --> Beat[(Owner heartbeat)]
  Beat --> Elsewhere[Dashed button in other tabs]
```

The direct path from a gesture to the engine preserves the opportunity to start playback before asynchronous storage calls. The shared record determines which tab continues running after updates settle. Concurrent activations can briefly overlap. If storage is unavailable, the local decision stays in force until storage responds again.

## 4. Tab Identity and Shared State

### Tab identity

`getPersistentTabId()` looks for `miuiBrowserTabKeepAliveV31TabId` in the tab object. If absent, it generates a new ID, asks the manager to save it and reads the tab object again. The ID counts as persistent only if that second read returns it. The wrappers allow 4,000 ms for a read and 2,500 ms for the save. Nothing waits for these calls, because early taps are applied locally.

If there is no usable tab object, or the save cannot be confirmed, the script uses a random in-memory ID and marks it as temporary. It does not fall back to `sessionStorage`. A new window can inherit a copy of that storage, and two tabs would then claim the same identity.

A tab with a temporary ID cannot recognize itself after a reload. `releaseOwnershipOnExit()` therefore publishes a release for its own activation on `pagehide`, unless the page only enters the back/forward cache. The button label asks the user to activate again after a reload.

### Shared records

`gmSetJson()` stores each record as a JSON string. The read and listener helpers also accept decoded objects. Each key holds the most recent write.

| Storage key | Contents | How it is consumed |
| --- | --- | --- |
| `miui-browser-tab-keepalive-v31-master-state` | Owner, profile and revision | Read on startup, on change, on `pageshow`, when the document becomes visible, during commits and repairs, and through periodic polling. |
| `miui-browser-tab-keepalive-v31-real-media-signal` | One activity report from one tab | Delivered through change listeners, or read during polling where listeners are unavailable. Ongoing playback generates fresh reports. Each receiver maintains its own activity map. |
| `miui-browser-tab-keepalive-v31-owner-beat` | Activation token and time of the owner’s latest sign of life | Read on startup, on change and during polling in tabs that do not own KeepAlive. It only drives the button display. |

The schema is unchanged since 3.1. A tab that still runs 3.1.0 coordinates with 3.2.0 tabs until it is reloaded. It sends no heartbeat, so 3.2.0 tabs show its ownership as a dashed button only for the first 105 seconds after its activation.

### Master record

| Fields | Meaning |
| --- | --- |
| `schema`, `enabled`, `profile` | Schema 1. An active record selects profile 1 or 2. A disabled record uses profile 1. |
| `ownerId`, `ownerToken` | The owning tab and a unique token for this activation. Both are null when disabled. |
| `issuedAtUs`, `revision` | Wall-clock time in microseconds and a string tie-breaker. An activation uses its token as the revision. |
| `activationAtUs` | Present on a disabled record only. It repeats the `issuedAtUs` of the activation being released. |
| `releasedOwnerId`, `releasedOwnerToken` | A deactivation names the exact activation it releases. Active records leave both fields null. |

`nextIssuedAtUs()` reads the wall clock, which is the same in every tab. A clock built on `performance.now()` stops during device sleep on Android, so tabs of different ages would disagree. The function still advances past the highest known local, accepted or pending value. An action therefore stays newer even if the clock moves backwards.

`compareMasterOrder()` orders whole activations. It compares the activation time first and the activation token second. For an active record the activation time is `issuedAtUs`. For a release it is `activationAtUs`. A release ranks directly above the activation it names. A tab that missed a handover from A to B and only receives “B off” therefore still treats A as superseded. A late “A off” never overrides B. `normalizeMasterState()` rejects a disabled record without consistent release fields.

`restampFreshActivation()` covers one remaining case. A tap in the visible tab that is less than 1.5 seconds old receives a new timestamp if a state the tab had not yet seen would outrank it.

## 5. Ownership and Reconciliation

| User action | Immediate local effect | Shared operation |
| --- | --- | --- |
| Tap an empty or dashed button | Start Profile 1 | Publish a new activation for this tab. |
| Hold the button for 550 ms | Start or select Profile 2 | Publish a new activation with a fresh token. |
| Release after a long press | Retry streams that have not started | None. |
| Tap the current lock | Stop local streams | Release the matching pending or accepted activation. |
| Activate another tab | The new tab starts locally | The old owner stops when it accepts the newer state. |

`requestActivation()` and `requestDeactivation()` record a pending intent and act locally at once. `commitLocalIntent()` hands the intent to `enqueueAction()`, which serializes local commits. The storage protocol has three stages.

1. **Check.** `commitMasterState()` reads the latest record and checks the proposed order.
2. **Publish.** It writes the candidate, applies it locally, waits 150 ms and reads the shared record back. A newer valid update can win.
3. **Reconcile.** `acceptMasterState()` updates accepted state and resolves superseded intents. `reconcileLocalEngine()` honors a tap made during startup first and a newer pending local action second. It then starts or stops playback according to the accepted owner and profile.

If a delayed write replaces a newer record, `scheduleMasterRepair()` waits 80–199 ms and checks storage again. The wait grows up to 5 seconds after repeated failures. The repair accepts a newer valid record or republishes the latest accepted state, then checks the result. Change listeners handle normal transfers. Polling catches missed updates.

### Storage failures

A failed storage call does not stop playback. `noteStorageFailure()` marks coordination as failed and the button turns amber. The tab keeps acting on its last known state and the user’s taps. `scheduleCoordinationRetry()` tries again after 2 seconds and doubles the wait up to `CoordinationRetryMaxMs`, 60 seconds by default. A successful attempt subscribes missing listeners, reads the record, publishes an uncommitted intent and clears the warning. Polling, repairs and the owner heartbeat pause while coordination is failed.

### Closed tabs and the owner heartbeat

**Closing a tab** ends its local execution. The ownership record has no automatic expiry or successor election. Another tab can take over through a new activation. The activity timeout in section 8 applies only to page media reports.

The owner writes its activation token and the current time to the heartbeat key after a committed activation and then every `OwnerHeartbeatIntervalMs`, 30 seconds by default. In other tabs, `ownerLooksAlive()` accepts an activation or a heartbeat that is younger than three intervals plus 15 seconds. `isActiveElsewhere()` uses the result for the dashed button state. The heartbeat never changes ownership. With an interval of `0` the heartbeat is off, and other tabs show the dashed state for as long as the record names an owner.

## 6. Button and Diagnostics

The fixed 46 px button sits 12 px from the right and bottom edges. A mutation observer watches the document and its root element. It reattaches the button and hidden media if the site removes them. The maintenance timer repeats that check.

- A short press toggles the local role. A long press fires while held. Moving more than 14 px on either axis before activation or receiving `pointercancel` cancels the pending gesture.
- Releasing a long press calls `retryUnconfirmedChannelsInGesture()`. Touch activation may only be granted on release, so streams that have not started get another `play()` call at that moment.
- The button captures the pointer and sets `touch-action: none`, so a slightly moving press does not become a scroll. It suppresses its context menu and ignores follow-up clicks for 1 second after a pointer sequence. Enter and Space invoke the short-tap action.
- The empty circle indicates local inactivity with no live owner elsewhere. A dashed border with a dimmed lock indicates a live owner in another tab, in that owner’s profile color. White and red locks indicate the active local profile.
- An amber dot and border indicate degraded operation: a stream error, a profile with both streams disabled or failed coordination. Deliberately yielding audio to a page player is a normal state.
- The `aria-label` and `title` describe the current state in German.

Inspect `#miui-browser-tab-keepalive-circle` in the page inspector.

| Attribute | Meaning |
| --- | --- |
| `data-ffka-version` | Script version, `3.2.0` in this release. |
| `data-ffka-enabled`, `data-ffka-profile` | Local engine state and selected profile. |
| `data-ffka-master` | Ownership according to the accepted record. |
| `data-ffka-elsewhere` | `true` while another tab is the live owner. |
| `data-ffka-video`, `data-ffka-audio` | State of each stream: `off`, `playing`, `blocked` or `inactive`. Audio can also be `yielded` while page media plays, or `held` after a pause from outside with `AudioYieldToExternalPause`. |
| `data-ffka-health`, `data-ffka-error` | `ok`, `starting` or `degraded`, plus the last error when available. |
| `data-ffka-coordination` | `starting`, `shared`, or `local` while storage fails and the tab works alone. |
| `data-ffka-rebuilds` | Number of streams that the progress watchdog has replaced since the script started. |

The lock can appear before the shared record confirms a transfer. Compare `data-ffka-enabled` with `data-ffka-master` when diagnosing timing issues.

## 7. Profiles and Playback Engine

`activeProfileConfig()` selects `PROFILE_1` or `PROFILE_2` directly. `GENERAL_SETTINGS` supplies gesture, coordination and activity timing. The stock profiles differ only in `AudioKeepAlive`.

### Start and stop

`startLocalPlayback()` clears reclaim timers. A profile change discards the old media so the new settings take effect. A start from a user gesture also resets the retry delays. The engine starts audio first and then video. Each stream has its own channel state, retry delay and progress history. A profile with both streams disabled raises a warning.

`canPlay()` gates every playback step. It requires an enabled engine, a page that is not suspended and local ownership. Ownership can come from the accepted record, from a newer pending activation or from a tap made during startup. Storage problems do not affect it.

`stopLocalPlayback()` cancels retry, watchdog and reclaim timers. It stops capture tracks, removes media elements, revokes the audio blob URL, clears the retry and progress history and releases the script’s own media session metadata. The tab keeps listening for ownership changes and page playback.

`pagehide` suspends the instance and stops its streams. `pageshow` resumes it and reads the shared state again.

### Canvas video

`buildCanvasVideoParts()` creates an 8 × 8 canvas and captures it with `captureStream` or `mozCaptureStream` at the requested rate, 0.2 fps by default. The stream feeds the inline video’s `srcObject`. `ensureCanvasVideo()` reuses a live chain or adopts a new one.

`drawFrame()` runs on its own timer at the capture rate. It alternates two nearly black colors and calls `requestFrame()` when available. Chrome and Safari offer that method on the track. Firefox offers it on the stream.

The off-screen video is always muted. The canvas supplies a video track only. Both KeepAlive elements carry `data-miui-keepalive-dummy` so the page media observer can exclude them.

### Audio loop

`createNearSilentWavUrl()` builds a mono, 16-bit PCM WAV in memory. Defaults are 8,000 samples per second, 4 seconds, 8 Hz and a peak amplitude of 8,192. The loop cannot be shorter than 4 seconds, because Firefox [ignores media shorter than 3 seconds](https://bugzilla.mozilla.org/show_bug.cgi?id=1617033) for its media controls. Rounding to a whole number of cycles reduces discontinuities at the loop boundary. `ensureAudio()` plays the blob URL through a looping, unmuted audio element with a default volume of 0.00025.

## 8. Page Playback Across Tabs

Each tab tracks its own active page elements in a set. An element is active while it plays, has not ended and is audible. Setting `IgnoreMutedRealMedia` to `false` also counts muted elements.

| Event | Response |
| --- | --- |
| First non-script element starts playing | Allocate a session token and publish `playing`. |
| More elements start | Add them to the same set. Keep the existing session token. |
| `volumechange` | Evaluate the element again. Unmuting a playing element adds it. Muting removes it. |
| Heartbeat, every 4 seconds by default | Runs only while another tab owns KeepAlive. Remove disconnected, paused, ended or muted elements. Report `playing` again if any remain. |
| `pause`, `ended`, `emptied`, `abort` or `error` | Remove the element. Publish `stopped` when the last element leaves the set. |

The owner knows about its own players without storage. It publishes transitions and sends no repeats. The same applies while no tab owns KeepAlive.

Each signal contains `schema`, `type`, `sourceTabId`, `token`, `signalId` and `sentAt`. The sender updates its local set before writing the shared signal key. Receivers compare `sentAt` with their own wall clock for freshness.

`handleRealMediaSignal()` tracks the latest session per source tab. A stop clears only the matching session. A report becomes stale after 12 seconds by default, with a minimum of two heartbeat intervals. Cleanup happens on the maintenance timer. Stopped tokens are retained for twice the stale interval to reject late heartbeats. An expired report is not a stop, so a later fresh report for the same session counts again.

While any supported tab reports playback, the owner cancels pending reclaim attempts and pauses its own audio. The muted canvas stream can continue. This observation covers page elements visible to the script. External Android apps and players inside excluded frames do not send these signals.

## 9. Media Session and Recovery

`claimMediaSession()` checks local ownership and the profile’s `MediaSession` flag. It also requires that no page media is known to be active and that at least one KeepAlive stream plays. Where supported, it sets the playback state to `playing` and supplies the following metadata.

| Field | Value |
| --- | --- |
| Title | `KeepAlive Profil 1` or `KeepAlive Profil 2` |
| Artist | `MIUI Browser Tab KeepAlive` |
| Album | Current hostname |

The script remembers the page’s previous metadata and playback state. `releaseMediaSession()` restores them if the session still carries the script’s metadata. If the page has replaced the metadata in the meantime, the script leaves the session alone until KeepAlive next yields to page media or stops.

The script does not register play, pause or stop action handlers. The browser decides how Android’s media controls behave. Use the lock button to stop KeepAlive deliberately.

### Android media card

Declaring a media session does not make Android’s media card appear. Firefox activates its media controls only after media with sound has started in the tab. It [does not count a video without an audio track](https://support.mozilla.org/en-US/kb/firefox-media-controls), and the Profile 1 stream is a captured canvas without one. The page video qualifies. Once it has played, the controls exist, and the script’s metadata and `playing` state take over the card after the page video pauses.

Profile 2’s audio loop is unmuted and 4 seconds long, which meets Firefox’s conditions. On the test device Profile 2 brought up the card by itself, and Profile 1 could take that card over afterwards.

The script cannot query the card. A healthy lock therefore says nothing about it. Version 3.2.0 leaves this gap in place. The README tells users to play and pause the page video before activating either profile, because the handover between the page’s own session and the profiles is more reliable that way.

In Profile 2 the card can show a 4-second progress bar that runs once and stops. The script sets no position state. The bar reflects the duration of the audio loop, and the loop itself keeps repeating.

### Reclaim sequence

When the final known player stops, the owner calls `pulseDummyMediaAndReclaim()` immediately and schedules further attempts at 250, 1,500 and 5,000 ms from that event. A visible document, `pageshow` or window focus can also schedule attempts when no page media is known to be active.

Each attempt rechecks ownership and page activity, draws a frame and cycles the enabled streams through pause and play. A pause event that arrives after the element is already playing again is ignored. The attempt then refreshes the media session. New page playback cancels outstanding attempts.

### Watchdog and retries

| Trigger | Default behavior |
| --- | --- |
| Unexpected pause, end, empty stream, error or rejected play request | Flag the affected stream and retry after 1,200 ms. Each further failure doubles the delay up to 30 seconds. Thirty seconds of stable playback reset it. |
| `stalled` event | Ignored while the element keeps running. The event describes the download. The progress check covers playback. |
| Browser blocks playback (`NotAllowedError`) | No timed retry. Capture-phase listeners for `pointerup`, `touchend`, `keydown` and `click` retry on the next trusted interaction with the page, at most every 300 ms. |
| Stream type not supported (`NotSupportedError`) | No timed retry. A new activation tries again. |
| A start that stays unanswered for 15 seconds | Rebuild that element on the next attempt. |
| Watchdog, every 5 seconds | Run the progress check. Then recheck ownership, streams and activity. Restart interrupted streams or refresh the session if healthy. |
| Position no longer advances | Start a replacement stream next to the old one. See below. |
| Page media active | Leave KeepAlive audio paused. The watchdog may restart the canvas video independently. |
| Audio paused from outside with `AudioYieldToExternalPause` | Leave the audio paused until the user returns or touches the lock. The video keeps running. |
| Document becomes hidden | Run one more recovery pass before the tab goes to the background. |
| User returns (`pageshow`, visible document or window focus) | Lift the audio hold. Re-enable a progress check that had given up. |
| Profile change or shutdown | Cancel obsolete work. Late results from replaced elements are ignored. |

`checkProgress()` samples `currentTime` of each playing stream once per watchdog round. A looping tone can land on the same position by coincidence, so an unchanged position is confirmed by a second look 700 ms later. A stream counts as stalled after `ProgressStallTicks` confirmed rounds. For video, at least 3.5 frame intervals must also have passed, because some browsers advance a stream’s position only when a frame arrives.

`replaceStalledChannel()` then builds a complete replacement next to the old stream and starts it. The stalled stream may still be what keeps the tab alive, and a new stream may be unable to start in the background. The replacement therefore takes over only when the browser reports it as playing. If it does not start within 8 seconds, the old stream stays. The check turns itself off until the user returns after two replacements without lasting progress, or when no position of that kind has ever moved in this document.

`MediaSession` controls publishing metadata and playback state. `MediaSessionReclaim` controls the pause-and-play pulse and the scheduled reclaim attempts. `RetryWatchdog` controls scheduled health checks, error retries and the progress check, which runs inside the watchdog. Event-driven reclaim can still run when the watchdog is off.

## 10. Failure Modes and Contributor Checks

| Scenario | Expected behavior |
| --- | --- |
| Shared storage fails during initialization or later | KeepAlive stays usable in this tab and shows a coordination warning. Storage is retried with a growing delay. An uncommitted tap is published once storage works again. |
| Change listeners are unavailable | Polling carries ownership changes, playback reports and the owner heartbeat. |
| Browser blocks an enabled stream | Flag the failure. The other enabled stream can still run. Retry on the next interaction with the page. |
| The owner tab is reloaded | The tab finds its ID again and restarts its streams. A blocked restart waits for the first touch. |
| A tab with a temporary ID is reloaded or closed | The tab releases its ownership on `pagehide`. The user activates again. |
| Two tabs activate in quick succession | The newer valid record wins after reconciliation. A delayed release for the former owner must leave the new owner active. |
| The owner tab is closed | The record stays. Other tabs drop the dashed state once the heartbeat is older than three intervals plus 15 seconds. No tab takes over. |
| A stream reports playback but stands still | The progress watchdog starts a replacement and switches only after it plays. |
| A page removes the button or hidden elements | The mount observer reattaches the same elements without creating duplicates. |
| Two copies of the script are installed | The later copy finds the button of the first one and exits. |
| Another Android app takes audio focus | The script has no direct app-level signal. Recovery depends on browser events, timer execution and playback policy. |
| Android shows no media card | The script cannot detect this. See section 9. |

### Before changing the engine

1. Keep activation within the gesture path, also before coordination is ready. Preserve the `canPlay()` check on delayed work.
2. Mark new media elements as script-owned and exclude them from page activity reporting.
3. Make repeated starts and stops safe. Clean up tracks, object URLs, timers and listeners belonging to the stream.
4. Test rapid transfers, a stale release, a reload of the master tab, a closed master tab with no successor and a storage failure during activation.
5. Test two simultaneous page players. KeepAlive audio should yield until both stop. A muted player should not make it yield. Check the interrupted-stream and permission-denied cases separately.
6. Keep the script small. Section 11 describes builds that no longer started on the test setup.
7. Keep `@name`, `@namespace` and the storage keys, so an update replaces the installed script and tabs on the previous version keep coordinating.

## 11. Observations on the Test Device

These notes come from version 3.2.0 and from temporary test builds on one Xiaomi phone running HyperOS with Firefox for Android and Tampermonkey 5.5.1. They describe a single device and are no guarantee for others. The test builds are not part of the release.

- **Script size.** Builds of 105,339 and 110,641 bytes (2,776 and 2,900 lines) showed no button at all. Builds between 87,926 and 89,025 bytes (2,329 to 2,415 lines) ran. The longest line was under 150 characters in every build. The cause is unknown.
- **Visibility events.** The page received no `visibilitychange` when Firefox went to the background while KeepAlive was active. Window `blur` and `focus` arrived, also for short interruptions during normal use. The recovery pass for a hidden document in section 9 may therefore not run on such a device.
- **Graphics context.** With Profile 1, a 2D test canvas received `contextlost` about 30 seconds after Firefox went to the background in each of three runs. The handler ran while the app was in the background. With Profile 2 the context loss was reported not to occur.
- **Background execution.** During a five-minute absence with Profile 1, the script’s timers showed no gap above 60 seconds. An audio element that was started in the background played to its end.
- **Android media card.** Tabs stayed alive reliably only while Android showed the card. Profile 2 produced the card without any page playback. Section 9 describes when it appears.
