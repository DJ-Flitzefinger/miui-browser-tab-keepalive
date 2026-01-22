# Project Context

## Purpose

This project provides a Tampermonkey userscript that prevents mobile browser tabs from being killed by aggressive Android memory management systems found in MIUI, HyperOS, ColorOS, FunTouchOS, and similar ROMs. The script works by creating a phantom media session that tricks the Android system into treating the browser as an active media application, which prevents it from being terminated.

## Tech Stack

- JavaScript (userscript format)
- Tampermonkey/Greasemonkey API
- Web APIs: MediaSession, IndexedDB, WakeLock, Service Workers, Web Locks
- Canvas API for generating phantom video streams
- DOM manipulation for UI elements

## Project Conventions

### Code Style

- Self-contained IIFE (Immediately Invoked Function Expression) userscript format
- Vanilla JavaScript with no external dependencies
- Strict mode enforcement
- Descriptive variable and function names
- Consistent indentation (2 spaces)
- Comments for complex logic and configuration options
- Constants in UPPER_CASE, variables in camelCase

### Code Quality Tools

- ESLint for JavaScript linting with recommended rules
- Prettier for automatic code formatting
- Pre-commit hooks to ensure all code changes are linted and formatted
- lint-staged to only check staged files

### Architecture Patterns

- Master tab concept: Only one tab runs the keepalive mechanism at a time
- Two configurable profiles for different usage scenarios
- Modular design with separate functions for each browser API integration
- Event-driven architecture using browser events and Tampermonkey storage
- Defensive programming with try/catch blocks around critical operations

### Testing Strategy

- Manual testing on target devices with various Android ROMs
- Testing across supported browsers (Firefox Mobile, Edge, Yandex, Kiwi, Lemur)
- Profile configuration testing with different parameter combinations
- Cross-tab coordination verification
- Battery consumption monitoring
- Code quality checks with ESLint
- Code formatting validation with Prettier

### Git Workflow

- Main branch for stable releases
- Feature branches for new capabilities
- Semantic versioning
- Descriptive commit messages
- Pull requests for code review

## Domain Context

The project addresses a specific problem with Android ROMs that implement overly aggressive memory management, terminating browser tabs even when they should remain active. This is particularly problematic for users who need to keep web applications running in the background while using their device for other tasks.

Key concepts:

- Master tab: The single tab responsible for maintaining the keepalive
- Phantom media session: A fake media playback session that prevents termination
- Profile system: Two configurations for different aggressiveness levels
- Cross-tab communication: Coordinating between multiple browser tabs

## Important Constraints

- Must work as a userscript with no server-side components
- Cannot require root access or system modifications
- Must be compatible with Tampermonkey extension
- Should minimize battery consumption
- Must not interfere with legitimate media playback
- Needs to work across different Android ROMs and browser implementations
- Should gracefully handle browser limitations and permission restrictions

## External Dependencies

- Tampermonkey or compatible userscript manager extension
- Browser support for modern Web APIs (MediaSession, WakeLock, Service Workers, etc.)
- Access to YouTube or Vimeo pages (primary trigger sites)
