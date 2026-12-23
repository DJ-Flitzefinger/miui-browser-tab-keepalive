# Changelog

All notable changes to **MIUI Browser Tab KeepAlive** will be documented in this file.

The format is based on **Keep a Changelog** and this project adheres to **Semantic Versioning**.

## [Unreleased]
### Added
### Changed
### Fixed

## [3.2.0] - 2026-12-22

### Added

- Added a dashed circle with a dimmed lock for tabs where KeepAlive runs in another tab. The master tab confirms that it is alive every 30 seconds (`OwnerHeartbeatIntervalMs`). After the master tab is closed, the dashed circle clears within about two minutes.
- Added an automatic restart of blocked playback. While the browser blocks a stream, the next touch, click or key press anywhere on the page starts it.
- Added a growing retry delay. It starts at `RetryDelayMs`, doubles after each failure up to `RetryMaxDelayMs` and resets after 30 seconds of stable playback.
- Added a progress watchdog (`ProgressWatchdog`, `ProgressStallTicks`). If a stream reports playback while its position no longer advances, KeepAlive starts a replacement next to it and switches only after the replacement plays.
- Added `AudioYieldToExternalPause`. When enabled, Profile 2 leaves its audio paused after the system or another app pauses it, until you return to the tab or touch the lock.
- Added `IgnoreMutedRealMedia` and `CoordinationRetryMaxMs` to `GENERAL_SETTINGS`.
- Added support for the promise-based `GM.getValue` and `GM.setValue`.
- Added the diagnostic attributes `data-ffka-video`, `data-ffka-audio`, `data-ffka-elsewhere`, `data-ffka-coordination` and `data-ffka-rebuilds`. `data-ffka-health` can also report `starting`.

### Changed

- KeepAlive keeps running in the current tab when shared storage fails. The button shows an amber warning and storage is retried with a growing delay. A tap made in the meantime is published once storage works again. Previously the tab stopped its streams.
- A tap during startup takes effect at once. Playback starts within the gesture and the ownership record follows when coordination is ready.
- Only audible page media makes Profile 2 pause its audio. Muted players, such as silent previews, are ignored by default. Muting or unmuting a playing element is detected.
- A tab with page playback repeats its report only while another tab owns KeepAlive. This reduces storage writes.
- Change notifications are optional. Without `GM_addValueChangeListener`, polling carries the same updates.
- Releasing a long press retries any stream the browser has not started yet. The profile and the master tab stay unchanged.
- The button uses `touch-action: none`, so a slightly moving long press no longer turns into a scroll.
- `AudioLoopDurationSeconds` has a minimum of 4. Firefox ignores media shorter than 3 seconds for its media controls.
- Reading and saving the tab identity may take up to 4 and 2.5 seconds. Nothing waits for it, because early taps are applied locally.
- A tab without a persistent identity releases its master role when the page is left. The button label asks you to activate again after a reload.
- A commit waits 150 ms before it confirms the shared record, so a write from another tab has time to arrive.
- Error texts on the button are shorter. Long browser messages are cut off.
- README and architecture guide describe the current storage keys (`…-v31-…`), timers and diagnostics.

### Fixed

- Fixed frame requests on Firefox, where `requestFrame()` belongs to the capture stream and not to the track.
- Fixed the ordering of activations after device sleep. Timestamps now come from the wall clock, which is the same in every tab.
- Fixed a tap in the visible tab being dropped when a state that the tab had not seen yet carried a later timestamp.
- Fixed an orphaned ownership record after a tab without a persistent identity was reloaded or closed.
- Fixed `stalled` events from a stream that keeps running being treated as failures.
- Fixed a second installed copy of the script running next to the first one. The later copy now stays inactive.
- Fixed retries firing at a fixed short interval while a stream kept failing.

### Removed

- Removed `VideoMuted` and `VideoVolume`. The canvas stream has no audio track, so both settings had no effect.
- Removed `UiRefreshIntervalMs`. The coordination timer maintains the button, and the canvas has its own frame timer.
- Removed the `sessionStorage` fallback for the tab identity. A new window can inherit a copy, which would let two tabs claim the same identity.
- Removed the `data-ffka-tab-id` attribute.

## [3.1.0]

### Fixed

- Corrected the lock button’s `data-ffka-version` attribute to match the userscript’s `@version`.

## [3.0.0]

### Added

- Extended support to `youtube.com`, `youtu.be` and all YouTube and Vimeo subdomains. KeepAlive runs only in top-level tabs.
- Added an amber border and status dot for playback or tab coordination problems. The tooltip and screen reader label describe the current state.
- Added keyboard controls. Focus the lock button and press Enter or Space to toggle KeepAlive.
- Added `GENERAL_SETTINGS` for gesture thresholds, interface updates, tab synchronization and media activity checks.

### Changed

- Increased the lock button’s contrast and enlarged the touch target to 46 px.
- A short tap activates Profile 1 (white lock) or turns off the active profile. Holding the button for 550 ms activates Profile 2 (red lock) before you lift your finger.
- Profile 1 uses a muted canvas video. Profile 2 now runs that video and a near-silent audio loop together. Switching profiles applies the new settings immediately.
- Both profiles now update an 8 × 8 canvas at 0.2 fps by default and request fresh frames where supported.
- Replaced the Web Audio oscillator with a locally generated 8 Hz WAV loop. Complete wave cycles reduce clicks. Frequency, amplitude, volume, sample rate and loop length are configurable.
- Profile 2 pauses its audio when a player starts in any supported tab. The muted video continues running.
- After the last player pauses or stops, KeepAlive tries to reclaim the media session immediately and again after 250 ms, 1.5 s and 5 s. Android media controls show the active profile and site.
- Enabled the watchdog in both profiles. It checks streams every 5 seconds and schedules a retry after 1.2 seconds if playback fails or stops unexpectedly.

### Fixed

- Preserved master tab identity across reloads using `GM_getTab` and `GM_saveTab`, with a `sessionStorage` fallback.
- Prevented delayed commands from a previous master tab from disabling a newer activation. Tabs check for missed updates and repair stale shared state.
- KeepAlive ignores delayed signals from stopped players. Reports from closed tabs expire after 12 seconds by default.
- Improved gesture handling to filter out drags and duplicate clicks after a long press. KeepAlive starts playback directly from the gesture to reduce autoplay failures.
- Fixed disappearing controls by reattaching the lock button and hidden media elements when a site rebuilds the page.
- Turning off KeepAlive now stops media tracks, releases audio resources and cancels pending retries.

### Removed

- Removed the Web Locks option and `KeepAlivePriority`. Profiles can enable audio and video independently.
- Removed `VideoKeepAliveAllowInput` and `AudioKeepAliveAllowInput`. Use the lock button to turn off KeepAlive.

## [2.1.0] - 2026-01-24
### Added
- `VideoKeepAliveAllowInput` option to control whether Video KeepAlive can be paused/resumed via Android notification controls.
- `AudioKeepAliveAllowInput` option to control whether Audio KeepAlive can be paused/resumed via Android notification controls.

## [2.0.0] - 2026-01-24
### Changed
- Renamed keepalive script identifiers:
  - `phantomKeepAlive` → `VideoKeepAlive`
  - `webAudioKeepAlive` → `AudioKeepAlive`
- Reworked MediaSession handling to present **“Video KeepAlive”** / **“Audio KeepAlive”** in Android media controls.
- Removed multiple experimental keepalive mechanisms after testing showed they had no meaningful impact on MIUI/HyperOS tab-killing.

### Fixed
- Fixed activation/visibility issues where the lock badge state could get out of sync.
- Improved AudioKeepAlive stability by actively resuming audio playback when suspended.
- General cleanup and reliability improvements across the keepalive lifecycle (start/stop/master tab switch).

## [1.0.0] - 2026-01-18
### Added
- Initial release.
