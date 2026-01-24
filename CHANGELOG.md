# Changelog

All notable changes to **MIUI Browser Tab KeepAlive** will be documented in this file.

The format is based on **Keep a Changelog** and this project adheres to **Semantic Versioning**.

## [Unreleased]
### Added
### Changed
### Fixed

## [2.0.0] - 2026-01-24
### Added
- Added **AudioKeepAlive** (hidden audio playback + MediaSession) as an alternative to VideoKeepAlive.
- Added **KeepAlivePriority** to control the primary keepalive mode (audio/video) when both are enabled.

### Changed
- Renamed keepalive modes to consistent names:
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
