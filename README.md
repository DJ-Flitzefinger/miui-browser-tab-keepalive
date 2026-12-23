# MIUI Browser Tab KeepAlive

> [!WARNING]
> **MIUI Browser Tab KeepAlive 3.2.0 is the final release under this name.** Development continues at [Mobile Browser Tab KeepAlive][new-repo].
>
> Disable MIUI Browser Tab KeepAlive in Tampermonkey before you [install the successor from Greasy Fork][new-install]. Both scripts can run on the same page. Save any custom settings and reload all open YouTube and Vimeo tabs after switching.
>
> [Quick start and documentation][new-repo] · [Report an issue](https://github.com/DJ-Flitzefinger/mobile-browser-tab-keepalive/issues)

**Version 3.2.0** · Tampermonkey userscript for YouTube and Vimeo on Android · No root required

KeepAlive uses a small, hidden media stream to help a mobile browser stay active when you switch apps or turn off the screen. It was developed for Firefox Mobile on Xiaomi devices running MIUI or HyperOS. Results depend on the browser, available memory and the device’s power settings.

**Quick start** — Open YouTube or Vimeo in its own tab. Play the page video for a moment and pause it. Then tap the circle in the bottom-right corner. A white lock indicates Profile 1. Hold the circle for about half a second to try Profile 2. Tap the lock once to stop.

---

## Table of Contents

- [The Problem](#the-problem)
- [How This Script Helps](#how-this-script-helps)
- [Features](#features)
- [Requirements](#requirements)
- [Supported Browsers](#supported-browsers)
- [Installation](#installation)
- [Usage Guide](#usage-guide)
  - [Understanding the Master Tab Concept](#understanding-the-master-tab-concept)
  - [Usage](#usage)
  - [Deactivating KeepAlive](#deactivating-keepalive)
  - [Using Profile 2](#using-profile-2)
  - [Switching the Master Tab](#switching-the-master-tab)
  - [Reloading the Master Tab](#reloading-the-master-tab)
  - [Visual Indicator Reference](#visual-indicator-reference)
- [Profile Configuration](#profile-configuration)
  - [Where to Find the Configuration](#where-to-find-the-configuration)
  - [Parameter Reference](#parameter-reference)
  - [Tuning Strategy](#tuning-strategy)
- [Limitations and Known Issues](#limitations-and-known-issues)
- [Troubleshooting](#troubleshooting)
- [Tested Devices](#tested-devices)
- [Community and Configuration Sharing](#community-and-configuration-sharing)
- [License](#license)
- [Support](#support)

For implementation details, see [Architecture](architecture.md).

---

## The Problem

When Android stops a background browser process or the browser discards an individual tab, returning to the tab can trigger a full reload. Unsaved forms and other page state may be lost. This can happen even when the browser itself is still open.

## How This Script Helps

Keep one supported tab open as the **master tab**. It runs the selected streams and can register a media session with the browser. This activity may help the browser stay alive. Android and the browser still decide which processes and tabs to keep.

| Default profile | How to activate | What runs |
| --- | --- | --- |
| **1 · White lock** | Tap an empty circle | A muted video generated from a small canvas |
| **2 · Red lock** | Hold the circle for 550 ms | The same muted video plus a very quiet, looping audio track |

Profile 2 pauses its own audio while an audible player is active in a supported tab. Muted players, such as silent previews, do not count by default. The muted video can keep running. When the last player stops, KeepAlive tries to reclaim the media session. A separate music app falls outside this detection mechanism.

## Features

- Switch the master tab between YouTube and Vimeo without changing settings.
- See in every supported tab whether KeepAlive is active there, active in another tab or off.
- Configure video, audio, media session recovery and retry timing separately for each profile.
- Recover interrupted streams automatically. Retries use growing delays, a progress watchdog replaces a stream that no longer advances, and blocked playback restarts on your next touch.
- Keep running in the current tab when shared storage fails.
- See playback or coordination problems on the button through an amber border and dot.
- Use the keyboard to toggle KeepAlive with Enter or Space when the button has focus.

## Requirements

- An Android browser that can run Tampermonkey on the selected site.
- Shared userscript storage across tabs. Change notifications speed up coordination, and polling replaces them where they are missing. Tampermonkey’s tab APIs help the master tab retain its identity across page reloads.
- Canvas stream capture for the default video stream. Profile 2 also needs permission to play audio. Media controls depend on browser support for the Media Session API.

If shared storage fails, KeepAlive still works in the tab where you activate it. The button shows an amber warning until storage responds again.

## Supported Browsers

Firefox Mobile on Android is the primary test browser. Other browsers, including Firefox derivatives, Edge, Yandex Browser, Kiwi Browser and Lemur Browser, depend on their extension and media support. Verify the behavior on your own browser build before relying on it.

KeepAlive runs on HTTPS pages at `youtube.com`, its subdomains (including `m.youtube.com`), `youtu.be`, `vimeo.com` and its subdomains. Open the site directly in a tab. An embedded player on a different site will not display the button.

## Installation

For new installations, use [Mobile Browser Tab KeepAlive][new-install]. The instructions below apply to the final MIUI version only.

1. Install Tampermonkey from your browser’s extension store. [Tampermonkey for Firefox](https://addons.mozilla.org/firefox/addon/tampermonkey/)
2. Open the [Greasy Fork listing](https://greasyfork.org/en/scripts/563527-miui-browser-tab-keepalive) or open the project’s `miui-browser-tab-keepalive.user.js` file in Tampermonkey. Check that the script header says `@version 3.2.0` to follow this guide.
3. Confirm installation and allow the extension to run on the sites you use.
4. Reload open YouTube and Vimeo tabs. Look for the circle in the bottom-right corner.

Keep only one KeepAlive script enabled. The duplicate check only applies to copies of MIUI Browser Tab KeepAlive.

**Upgrading from 3.0.0** — After the update, reload all open YouTube and Vimeo tabs and select your master tab again. Version 3.2.0 uses different storage keys, so a tab still running 3.0.0 cannot see the new master tab.

**Upgrading from 3.1.0** — Version 3.2.0 replaces the installed script. `VideoMuted` and `VideoVolume` no longer exist, and `AudioLoopDurationSeconds` has a minimum of 4. Reapply other changes using the [parameter reference](#parameter-reference). The shared storage format is unchanged, so tabs that still run 3.1.0 keep coordinating until you reload them.

**Upgrading from 2.x** — Start with the new profile defaults. The priority selector, Web Locks option and per-stream notification controls have been removed. Several setting names have changed and are case-sensitive. Reapply your changes using the [parameter reference](#parameter-reference).

If you also want the website’s own video to continue playing in the background, see the separate [Mobile Browser Background Video](https://greasyfork.org/en/scripts/563528-mobile-browser-background-video) project.

---

## Usage Guide

### Understanding the Master Tab Concept

The master tab runs KeepAlive for the browser. Other supported tabs monitor their own players and share activity with the master. While the master is alive, they show a dashed circle with a dimmed lock. You can dedicate a tab to this role and leave its page video paused. Individual tabs can still be discarded.

### Usage

1. Open a supported page and wait for the circle to appear.
2. Play the page video for a moment, then pause it. Do this before activating either profile. It makes the browser show its Android media card and gives the profiles a clean handover.
3. Tap the circle once. A white lock indicates that Profile 1 is active locally. You can tap as soon as the circle is visible.
4. Check for an amber warning. If the browser blocked playback, touch the page anywhere outside the lock. KeepAlive retries on that touch.
5. Check Android’s media card. It should switch from the video title to **KeepAlive Profil 1** or **KeepAlive Profil 2**. The spelling follows the script. A page player or another app may take over the controls.

Step 2 matters because of how Firefox decides when to offer media controls. It needs media with sound to start in the tab first, and it [does not count a video without an audio track](https://support.mozilla.org/en-US/kb/firefox-media-controls). The Profile 1 stream is such a video, so it can take over an existing media card but cannot make one appear. On the test device, tabs stayed alive reliably only while the card was shown.

Profile 2’s audio loop has sound, so Profile 2 brings up the card by itself. Profile 1 can then take over that card as well. Play and pause the page video first in either case. The handover between the page’s own media session and the profiles works more reliably that way.

### Deactivating KeepAlive

Tap the lock in the master tab. The empty circle means KeepAlive is off in that tab. Use the button for a deliberate stop. A pause from Android’s media controls may trigger a retry. Set `AudioYieldToExternalPause` to `true` if Profile 2’s audio should stay paused after such a pause until you return to the tab.

Closing the master tab stops its streams. Another tab does not automatically take over. The dashed circle in other tabs clears within about two minutes. To restart, activate KeepAlive in a supported tab.

### Using Profile 2

Hold the circle or the white lock still until the lock turns red. Profile 2 activates while your finger is down. Releasing it only retries a stream that the browser has not started yet. Moving more than 14 pixels horizontally or vertically before activation cancels the gesture by default.

To return to Profile 1 in the same tab, tap the red lock to stop, then tap the empty circle.

In Profile 2, Android’s media card can show a progress bar that runs for 4 seconds and then stays at the end. The bar reflects the length of the audio loop. The loop itself keeps repeating.

### Switching the Master Tab

Open another supported tab. It shows a dashed circle while the current master is alive. Tap the circle for Profile 1 or hold it for Profile 2. The previous master stops its streams when it receives the update. A suspended tab may need time to catch up.

### Reloading the Master Tab

After a reload the master tab recognizes itself and restarts its streams. The browser may block that restart until you touch the page. The lock then appears with an amber border and dot. Touch the page anywhere outside the lock to start the streams. A tap on the lock itself switches KeepAlive off.

A reload starts a new page. Android’s media card may disappear until the page video has played again.

If the browser cannot store a tab identity, the tab gives up its master role when the page is left. Activate KeepAlive again after the reload.

### Visual Indicator Reference

| Appearance | Meaning |
| --- | --- |
| Empty circle | KeepAlive is inactive in this tab and no live master tab is known. |
| Dashed circle with a dimmed lock | KeepAlive runs in another tab. The lock color shows that tab’s profile. Tap or hold to move it to this tab. |
| White lock | Profile 1 is active in this tab. |
| Red lock | Profile 2 is active in this tab. Its audio may be temporarily paused for a page player. |
| Amber border and dot | Something is missing. A stream is blocked or has failed, both streams are disabled, or tab coordination is disturbed. A lock may still be visible. |

The indicators describe KeepAlive’s own streams and its coordination between tabs. They do not show whether Android displays the media card. The button’s tooltip and screen reader label describe the current state in German.

---

## Profile Configuration

### Where to Find the Configuration

Open **MIUI Browser Tab KeepAlive** in Tampermonkey’s editor. The `PROFILE_1`, `PROFILE_2` and `GENERAL_SETTINGS` objects are near the top. Edit the values, save the script and reload the affected tabs. Keep at least one stream enabled in each profile.

Tampermonkey’s editor may show warning triangles next to some settings. They are style hints about the spaces before the aligned comments and do not affect the script.

### Parameter Reference

The tables show the shipped defaults. Times ending in `Ms` are in milliseconds. The two profiles share the same defaults except for `AudioKeepAlive`.

#### Video KeepAlive

| Setting | Profile 1 | Profile 2 | Purpose |
| --- | --- | --- | --- |
| `VideoKeepAlive` | `true` | `true` | Play the hidden canvas stream. |
| `CanvasStreamFps` | `0.2` | `0.2` | Requested capture rate in frames per second, limited to 0.01–60. |

The helper video is always muted. The canvas stream has no audio track.

#### Audio KeepAlive

| Setting | Profile 1 | Profile 2 | Purpose |
| --- | --- | --- | --- |
| `AudioKeepAlive` | `false` | `true` | Play the generated WAV loop alongside any enabled video. |
| `AudioFrequencyHz` | `8` | `8` | Requested tone frequency. The loop uses whole cycles to reduce clicks. |
| `AudioPcmAmplitude` | `8192` | `8192` | Peak sample amplitude from 1 to 32767. |
| `AudioVolume` | `0.00025` | `0.00025` | Output volume, limited to 0.000001–1. Disable audio using `AudioKeepAlive`. |
| `AudioSampleRate` | `8000` | `8000` | Samples per second, limited to 4000–48000. |
| `AudioLoopDurationSeconds` | `4` | `4` | Loop length in seconds, limited to 4–30. Firefox ignores media shorter than 3 seconds for its media controls. |
| `AudioYieldToExternalPause` | `false` | `false` | With `false`, restart the audio after the system or another app pauses it. With `true`, leave it paused until you return to the tab or touch the lock. The video keeps running. |

#### Media session and recovery

| Setting | Profile 1 | Profile 2 | Purpose |
| --- | --- | --- | --- |
| `MediaSession` | `true` | `true` | Publish the profile and site to the browser’s media controls where supported. |
| `MediaSessionReclaim` | `true` | `true` | Restart the streams with a short pause and play when reclaiming the session, and run the scheduled attempts below. With `false`, KeepAlive makes a single attempt without that pulse when the last player stops. |
| `MediaSessionReclaimDelayMs` | `250` | `250` | First scheduled attempt after the immediate attempt when the last player stops. |
| `MediaSessionReclaimRetryMs` | `1500` | `1500` | Second scheduled attempt, measured from the same event. |
| `MediaSessionReclaimFinalRetryMs` | `5000` | `5000` | Last scheduled attempt, measured from the same event. |
| `RetryWatchdog` | `true` | `true` | Check the streams at regular intervals and retry unexpected stops or playback errors. The progress watchdog needs this setting too. |
| `RetryDelayMs` | `1200` | `1200` | Delay before the first retry after an unexpected interruption. It doubles with each further failure. |
| `RetryMaxDelayMs` | `30000` | `30000` | Upper limit for the retry delay. |
| `RetryIntervalMs` | `5000` | `5000` | Interval between watchdog checks. |
| `ProgressWatchdog` | `true` | `true` | Replace a stream whose playback position no longer advances. |
| `ProgressStallTicks` | `3` | `3` | Watchdog checks without progress before a replacement, limited to 2–20. |

#### General settings

| Setting | Default | Purpose |
| --- | --- | --- |
| `LongPressMs` | `550` | Time to hold the button for Profile 2. |
| `MoveLimitPx` | `14` | Allowed movement along either axis during a press. |
| `CoordinationPollIntervalMs` | `5000` | Recheck shared ownership in case a change notification was missed. The same timer maintains the button and removes stale activity reports. |
| `CoordinationRetryMaxMs` | `60000` | Longest wait between attempts to reach shared storage while it fails. |
| `RealMediaHeartbeatIntervalMs` | `4000` | How often a tab repeats its report of ongoing page playback while another tab is the master. |
| `RealMediaStaleAfterMs` | `12000` | Expire old reports after at least twice the heartbeat interval. |
| `IgnoreMutedRealMedia` | `true` | Muted page players do not pause Profile 2’s audio. |
| `OwnerHeartbeatIntervalMs` | `30000` | How often the master tab confirms that it is alive. Other tabs use it for the dashed circle. With `0`, they show the dashed circle for as long as the shared record names a master. |

### Tuning Strategy

1. Start with Profile 1. Try switching apps with the screen on, then repeat with the screen off.
2. Repeat the same test with Profile 2. Test a second YouTube tab and a separate music app independently.
3. Change one setting at a time. If audio interferes with another app, switch back to Profile 1. If the button turns amber, resolve the warning before tuning the timers.
4. If tabs survive but flash black for a moment when you return, compare Profile 2. See [Tested Devices](#tested-devices).

---

## Limitations and Known Issues

KeepAlive is experimental. Results vary by device, firmware and browser. iOS is untested. No script in this project can save or recover form entries.

- Android can stop the browser, and the browser can discard individual tabs. A visible lock or notification cannot guarantee that a tab will survive.
- The lock shows the state of KeepAlive’s own streams. It cannot detect whether Android displays the media card. Follow the sequence in [Usage](#usage) and check the card yourself.
- KeepAlive can observe page players in participating tabs. It cannot detect playback inside a separate Android app or take control of system audio focus.
- A browser may delay background timers, block playback or hide media controls. The configured intervals are targets.
- After a page reload the browser may block the automatic restart until your first touch.
- Closing the master tab leaves KeepAlive off. No other tab takes over.
- Profile 2 uses an unmuted audio element at very low volume. It can affect other media apps, and the loop may be audible on some devices.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| No circle | Check extension permissions, open the site directly and reload. Try Vimeo if YouTube blocks injection. If you edited the script, check it for a syntax error and for added length. On the test setup, builds of about 105 KB and more did not start at all. |
| Amber border or dot | Touch the page anywhere outside the lock. After a reload the browser may block playback until then. If the warning stays, check that a stream is enabled and that Tampermonkey can use shared storage. KeepAlive keeps working in this tab in the meantime. |
| No Android media card | Play the page video for a moment and pause it, then activate the profile. Profile 1 cannot make the card appear by itself. Profile 2 can. Also check the browser’s media and notification settings. |
| The media card shows a 4-second progress bar that stops | This is the length of Profile 2’s audio loop. The loop keeps repeating. |
| Dashed circle remains after the master tab was closed | Wait about two minutes. No tab takes over automatically, so activate KeepAlive again where you want it. |
| Profile 2 audio goes quiet | Check the other supported tabs. The script yields its audio until their last audible player stops. |
| Switching master tabs appears delayed | Bring both tabs to the foreground in turn. Allow a polling cycle, then check which tab shows the lock. |
| Tabs flash black for a moment when you return | The browser probably rebuilt its graphics after time in the background. The tab was kept. Compare Profile 2. |
| Tabs still reload | Compare both profiles under the same conditions. Review your browser’s battery settings and the [device-specific guidance](https://dontkillmyapp.com/). |
| Warning triangles in Tampermonkey’s editor | They are style hints about aligned comments. The script runs unchanged. |

## Tested Devices

The original project reported the following setup. Results can vary between firmware and browser releases.

| Device | ROM | Browser | Reported result |
| --- | --- | --- | --- |
| Xiaomi Mi 11 Ultra | HyperOS | Firefox Mobile | KeepAlive worked in testing. Other apps taking audio focus can still lead to reloads. |

Version 3.2.0 was tried on one Xiaomi phone running HyperOS with Firefox for Android and Tampermonkey 5.5.1. These are reports from that single device.

- Profile 1 kept paused YouTube tabs at their positions for hours while Android showed the KeepAlive media card and no other app played audio.
- With Profile 1, Firefox released the graphics context of a test canvas about 30 seconds after it went to the background in each of three runs. The tab itself was kept. With Profile 2 this was reported not to happen.

The [architecture guide](architecture.md#11-observations-on-the-test-device) has more detail.

## Community and Configuration Sharing

When reporting a result, include your device, ROM, browser and userscript versions, profile settings and steps to reproduce the behavior. Mention whether a page player or a separate app was playing audio.

- [Reddit discussion](https://www.reddit.com/r/Xiaomi/comments/1qlm81b/fixno_rootadb_miuihyperos_keeps_killing_your/)
- [Current GitHub repository][new-repo]

## License

GNU General Public License v3 or later (`GPL-3.0-or-later`).

## Support

[Buy me a coffee](https://paypal.me/DJFlitzefinger) if you found this script helpful!

[new-repo]: https://github.com/DJ-Flitzefinger/mobile-browser-tab-keepalive
[new-install]: https://greasyfork.org/en/scripts/612627-mobile-browser-tab-keepalive
