# Changelog

All notable changes to **MIUI Browser Tab KeepAlive** will be documented in this file.

The format is based on **Keep a Changelog** and this project adheres to **Semantic Versioning**.

## [Unreleased]
### Added
### Changed
### Fixed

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
