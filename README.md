# MIUI Browser Tab KeepAlive

A Tampermonkey userscript that prevents mobile browser tabs from being killed by aggressive Android memory management (MIUI, HyperOS, ColorOS, FunTouchOS, and similar).

Works with Firefox Mobile, Microsoft Edge, Yandex Browser, Kiwi Browser, Lemur Browser, and other Tampermonkey-compatible mobile browsers.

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
  - [Initial Setup](#initial-setup)
  - [Activating the KeepAlive](#activating-the-keepalive)
  - [Deactivating the KeepAlive](#deactivating-the-keepalive)
  - [Using Profile 2 (Aggressive Mode)](#using-profile-2-aggressive-mode)
  - [Switching the Master Tab](#switching-the-master-tab)
  - [Visual Indicator Reference](#visual-indicator-reference)
- [Profile Configuration](#profile-configuration)
  - [Understanding the Two Profiles](#understanding-the-two-profiles)
  - [Where to Find the Configuration](#where-to-find-the-configuration)
  - [Parameter Reference](#parameter-reference)
  - [Tuning Strategy](#tuning-strategy)
- [Limitations and Known Issues](#limitations-and-known-issues)
- [Troubleshooting](#troubleshooting)
- [Tested Devices](#tested-devices)
- [Community and Configuration Sharing](#community-and-configuration-sharing)
- [License](#license)
- [Support](#support)

---

## The Problem

Xiaomi's MIUI, HyperOS, and similar aggressive Android skins implement extremely aggressive memory management that kills background applications and browser tabs without warning. This affects mobile browser users in several ways:

- Switching away from your browser for even a few minutes causes tabs to be killed
- Turning off the screen terminates the browser entirely
- Watching a video and briefly switching to another app results in the tab being discarded
- Form data and session state is lost
- The browser must reload tabs from scratch, losing your place

Android's standard application lifecycle is ignored by these ROMs, and there is no reliable way to prevent this behavior through system settings alone.

---

## How This Script Helps

This userscript tricks the Android system into believing your browser is actively playing media. Android ROMs, including aggressive ones like MIUI, respect applications with active media playback and avoid killing them.

The script accomplishes this by:

1. Creating an invisible, silent video element using a canvas-based stream
2. Registering a MediaSession that appears in Android's notification area as "Phantom KeepAlive"
3. Maintaining various activity signals to appear busy to the system

When activated, a media player notification appears on your device showing "Phantom KeepAlive". As long as this notification is present, the system treats your browser as an active media application and leaves it alone.

---

## Features

- **Multi-Browser Support**: Works on any mobile browser with Tampermonkey extension
- **No Root Required**: Works entirely through a userscript, no system modifications needed
- **Master Tab System**: Only one tab runs the keepalive mechanism at a time, conserving battery
- **Two Configurable Profiles**: A normal profile for everyday use and an aggressive profile for difficult situations
- **Quick Profile Switching**: Short tap for normal activation, long press for aggressive mode
- **Visual Feedback**: A badge in the corner shows the current state with distinct colors for each profile
- **Multi-Tab Awareness**: Seamlessly transfer the keepalive to another tab by tapping its badge
- **Battery Conscious**: Configurable parameters allow you to balance stability against battery consumption
- **Non-Intrusive**: Does not interfere with actual video playback on the page

---

## Requirements

- A mobile browser with Tampermonkey extension support (see Supported Browsers below)
- Tampermonkey extension installed
- A device with aggressive memory management (Xiaomi, Redmi, POCO, Realme, Oppo, Vivo, or similar)

---

## Supported Browsers

This script works with any mobile browser that supports the Tampermonkey extension:

| Browser                                | Status      | Notes                                     |
| -------------------------------------- | ----------- | ----------------------------------------- |
| Firefox Mobile                         | Recommended | Primary development and testing browser   |
| Firefox Forks (Fennec, Mull, Iceraven) | Supported   | Should work identically to Firefox Mobile |
| Microsoft Edge                         | Supported   |                                           |
| Yandex Browser                         | Supported   |                                           |
| Kiwi Browser                           | Supported   |                                           |
| Lemur Browser                          | Supported   |                                           |

**Note for browsers that block YouTube userscripts:** Some browsers may prevent userscripts from running on YouTube. If you encounter this issue, you can use Vimeo as an alternative. The script already includes support for `vimeo.com` - simply open any Vimeo page instead of YouTube to activate the keepalive.

---

## Installation

1. Install Tampermonkey from your browser's add-on/extension store:
   - Firefox: https://addons.mozilla.org/firefox/addon/tampermonkey/
   - Other browsers: Search for "Tampermonkey" in your browser's extension store

2. Visit the Greasy Fork page and tap "Install":
   https://greasyfork.org/en/scripts/563527-miui-browser-tab-keepalive

3. Confirm the installation when Tampermonkey prompts you

4. Open any YouTube or Vimeo page to verify the installation - you should see a small circle badge in the bottom-right corner

5. (Optional) If videos stop playing when the browser is in the background or when the screen is switched off, additionally install this companion script:

   **[Install Mobile Browser Background Video](https://greasyfork.org/en/scripts/563528-mobile-browser-background-video)**

   This script is independent and optional but works well together with MIUI Browser Tab KeepAlive.

---

## Usage Guide

### Understanding the Master Tab Concept

The script uses a "Master Tab" system. When you activate the keepalive on any YouTube or Vimeo tab, that tab becomes the master. The important thing to understand is that the master tab protects **all browser tabs**, not just itself. The master tab acts as a guardian that keeps your browser alive in the background, which benefits every tab you have open.

The recommended approach is to dedicate one YouTube or Vimeo tab as your permanent master tab. This tab does not need to play any video - it simply needs to exist and have the keepalive activated. You can then browse normally in all your other tabs, knowing they are protected.

### Initial Setup

Before the keepalive can work, Android's media notification system must be initialized. This requires playing media once:

1. Open YouTube or Vimeo in your mobile browser
2. Navigate to any video
3. Tap the video to start playback
4. Tap again to pause the video
5. You should now see a media player in your Android notifications showing the video title

This initialization step is required once per browser session. After completing it, the keepalive can take over the media notification.

### Activating the KeepAlive

1. Open a YouTube or Vimeo tab that you want to use as your master tab (ideally a tab you do not actively use)
2. Look for the circle badge in the bottom-right corner
3. Tap the badge once
4. A white lock icon will appear inside the circle
5. Check your Android notifications - "Phantom KeepAlive" should now appear in the media player notification

The keepalive is now active. All your browser tabs are now protected from aggressive memory management as long as the lock icon is visible on the master tab.

### Deactivating the KeepAlive

To stop the keepalive:

1. Navigate to the master tab (the one showing the lock icon)
2. Tap the badge showing the lock icon
3. The lock will disappear, leaving only the empty circle
4. The "Phantom KeepAlive" notification will be removed

Alternatively, simply close the master tab.

### Using Profile 2 (Aggressive Mode)

Profile 2 provides more aggressive keepalive mechanisms for situations where Profile 1 is not sufficient. To activate Profile 2:

1. Long press the badge (hold for approximately half a second)
2. A red lock icon will appear, indicating Profile 2 is active
3. The keepalive will restart with the more aggressive settings

Profile 2 consumes more battery but provides stronger protection against tab killing. Use it when:

- Your device has very aggressive memory management
- You have many apps open simultaneously
- Profile 1 is not keeping your browser alive reliably

To return to Profile 1, tap the badge to deactivate the keepalive. The next short tap activation will use Profile 1 again.

### Switching the Master Tab

The master tab can be transferred to any other YouTube or Vimeo tab. This is useful when you have many tabs open and do not want to search for the current master tab to deactivate the keepalive. To switch the master:

1. Navigate to any YouTube or Vimeo tab
2. Tap the badge on that tab
3. The previous master tab automatically releases, and the new tab becomes the master

Only one tab can be the master at any time. The system handles the handoff automatically. All your tabs remain protected regardless of which tab is the master.

### Visual Indicator Reference

| Badge Appearance       | Meaning                                                  |
| ---------------------- | -------------------------------------------------------- |
| Empty circle           | KeepAlive is available but not active on this tab        |
| Circle with white lock | This tab is the master, Profile 1 is active              |
| Circle with red lock   | This tab is the master, Profile 2 (aggressive) is active |

---

## Profile Configuration

### Understanding the Two Profiles

The script includes two configurable profiles that control how aggressively it works to keep Firefox alive:

**Profile 1** is designed for normal use. It uses minimal resources and is suitable for most situations where you simply need basic protection against tab killing.

**Profile 2** is designed for aggressive protection. It enables additional mechanisms and uses more frequent intervals. This profile consumes more battery but provides stronger protection.

You are encouraged to experiment with both profiles and adjust their parameters to find the optimal balance for your specific device and usage patterns.

### Where to Find the Configuration

The profile configuration is located at the very beginning of the script, immediately after the userscript header. To modify the profiles:

1. Open Tampermonkey's dashboard
2. Find "Firefox MIUI Tab KeepAlive" and click to edit
3. Locate the `PROFILE_1` and `PROFILE_2` objects near the top of the code
4. Modify the values as needed
5. Save the script

### Parameter Reference

Each profile contains the following configurable parameters:

#### Phantom Video Settings

| Parameter         | Type    | Description                                                                                                                                                             |
| ----------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canvasStreamFps` | Number  | Frames per second for the invisible video stream. Higher values create more realistic video activity but consume more battery. Range: 0.1 to 30. Recommended: 0.1 to 2. |
| `muted`           | Boolean | Whether the phantom video is muted. Set to `true` for silent operation, `false` if you want the video to potentially produce sound.                                     |
| `volume`          | Number  | Volume level of the phantom video. Range: 0 (silent) to 1 (full volume). Use very small values like 0.001 if you want barely audible output.                            |

#### Retry Watchdog Settings

The retry watchdog monitors the phantom video and attempts to restart it if the browser stops playback.

| Parameter         | Type    | Description                                                                                                                                         |
| ----------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `retryWatchdog`   | Boolean | Enable or disable the watchdog. When enabled, the script will periodically check if the phantom video is still playing and restart it if necessary. |
| `retryDelayMinMs` | Number  | Minimum delay between retry attempts in milliseconds. After a successful restart, the delay resets to this value.                                   |
| `retryDelayMaxMs` | Number  | Maximum delay between retry attempts. The watchdog uses exponential backoff, increasing the delay after each failed attempt up to this maximum.     |

#### IndexedDB Heartbeat Settings

The IndexedDB heartbeat creates periodic database write activity to make the tab appear busy to the system.

| Parameter             | Type    | Description                                                                                                           |
| --------------------- | ------- | --------------------------------------------------------------------------------------------------------------------- |
| `indexedDBHeartbeat`  | Boolean | Enable or disable the heartbeat.                                                                                      |
| `heartbeatIntervalMs` | Number  | How often to write a heartbeat entry in milliseconds. Smaller values create more activity but consume more resources. |

#### MediaSession Refresh Settings

The MediaSession refresh periodically re-asserts the media notification to prevent it from being dismissed.

| Parameter                       | Type    | Description                                                                                                                    |
| ------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `mediaSessionRefresh`           | Boolean | Enable or disable periodic refresh. Note: Enabling this may interfere with other media applications (music players, podcasts). |
| `mediaSessionRefreshIntervalMs` | Number  | How often to refresh the MediaSession in milliseconds. Set to 0 with the toggle enabled to assert only once at activation.     |

#### Wake Lock Settings

The Wake Lock API prevents the device from entering deep sleep (Doze mode).

| Parameter                   | Type    | Description                                                                                                                                                                                               |
| --------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wakeLock`                  | Boolean | Enable or disable the screen wake lock. This consumes additional battery.                                                                                                                                 |
| `wakeLockRefreshIntervalMs` | Number  | How often to refresh the wake lock in milliseconds. Set to 0 to hold the lock continuously without refreshing. Some devices may automatically release the lock, so periodic refresh can help maintain it. |

#### Service Worker Settings

The Service Worker creates background activity to simulate ongoing work.

| Parameter            | Type    | Description                                                           |
| -------------------- | ------- | --------------------------------------------------------------------- |
| `serviceWorker`      | Boolean | Enable or disable the service worker.                                 |
| `activityIntervalMs` | Number  | How often the service worker performs dummy activity in milliseconds. |

#### Web Lock Settings

The Web Lock API holds an exclusive lock to make the tab appear less idle to the browser.

| Parameter | Type    | Description                                                                                                     |
| --------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `webLock` | Boolean | Enable or disable the web lock. This is a low-cost mechanism whose effectiveness depends on the device and ROM. |

### Tuning Strategy

Finding the right configuration requires experimentation. Here is a recommended approach:

1. **Start with the defaults**: Use the script as-is and observe whether Profile 1 keeps Firefox alive under your normal usage.

2. **If Profile 1 fails**: Try Profile 2 (long press) to see if the more aggressive settings help.

3. **Identify the minimum effective configuration**: If Profile 2 works, gradually disable features in Profile 2 to find the minimum set of mechanisms required for your device.

4. **Balance battery and stability**: Once you know what works, adjust intervals to reduce battery consumption while maintaining stability.

**General guidelines:**

- Smaller interval values (faster/more frequent) = more stable but higher battery usage
- Larger interval values (slower/less frequent) = less battery usage but may be less stable
- Enable only the mechanisms you need - each additional feature consumes resources

---

## Limitations and Known Issues

**Runs only on YouTube and Vimeo**: The script needs a video hosting page to run on. YouTube and Vimeo are supported by default. If you need support for additional sites, you can add more `@match` patterns to the script header.

**Requires one YouTube or Vimeo tab open**: You need at least one tab on a supported site open for the keepalive to function. The tab does not need to be playing actual video content.

**Not a complete guarantee**: Extremely aggressive battery saver modes or critically low memory situations may still cause your browser to be killed. This script significantly improves survival rates but cannot override all system-level decisions.

**Visible media notification**: The "Phantom KeepAlive" notification in your media controls is intentional and necessary. It is what signals to Android that your browser should be kept alive.

**Interference with other media apps**: If another application plays audio and takes over the media notification, the keepalive notification may be displaced. Depending on how long this lasts, MIUI may begin killing tabs again. The script will reassert itself when possible, but extended interruptions may cause problems.

**Some browsers may block YouTube userscripts**: If your browser prevents userscripts from running on YouTube, use Vimeo as an alternative (the script already includes Vimeo support).

---

## Troubleshooting

### The badge does not appear on YouTube or Vimeo pages

- Verify that Tampermonkey is installed and enabled
- Check that the script is enabled in Tampermonkey's dashboard
- Refresh the page
- Ensure you are on youtube.com, m.youtube.com, or vimeo.com (not embedded videos)
- Some browsers may block userscripts on certain sites - try Vimeo if YouTube does not work

### The lock icon disappears unexpectedly

This typically indicates the system is under memory pressure:

- Close unnecessary applications to free RAM
- Try switching to Profile 2 for more aggressive protection
- Check if another app has taken over the media notification

### KeepAlive activates but browser tabs still get killed

- Lower the interval values in your active profile (more frequent activity)
- Enable additional mechanisms (wakeLock, serviceWorker)
- Switch to Profile 2
- Verify that MIUI battery saver is not set to "Ultra" mode
- Add your browser to MIUI's battery saver exclusions
- Apply the optimizations recommended at https://dontkillmyapp.com/xiaomi

### The script interferes with music or podcast playback

- Disable `mediaSessionRefresh` in your active profile
- The script is designed to avoid stealing audio focus, but some media apps may still conflict

### "Phantom KeepAlive" does not appear in notifications

- Some MIUI versions hide media notifications by default
- Check your browser's notification permissions
- Ensure you completed the initial setup (play and pause a video first)

---

## Tested Devices

| Device             | ROM                      | Browser        | Status  |
| ------------------ | ------------------------ | -------------- | ------- |
| Xiaomi MI 11 Ultra | HyperOS 1.0.11.0.UKAEUVF | Firefox Mobile | Working |

If you have tested on other devices or browsers, please open an issue or pull request to add your configuration to this list.

---

## Community and Configuration Sharing

Finding the optimal profile settings for your device requires experimentation. Since every device, ROM version, and browser behaves differently, sharing your experiences can help other users.

Visit the Reddit discussion thread to:

- Share your working profile configurations for both Profile 1 and Profile 2
- Report which devices, ROM versions, and browsers you have tested
- Ask questions and get help from other users
- Discuss what settings work best for specific scenarios

**Reddit Discussion Thread:**
https://www.reddit.com/r/firefox/comments/1qijy56/workaround_firefox_mobile_vs_miui_the_tab/

When sharing your configuration, please include your device model, ROM version, browser, and the exact parameter values you are using.

**GitHub Repository Site:**
https://github.com/DJ-Flitzefinger/miui-browser-tab-keepalive

---

## License

GNU General Public License v3 (GPL-3.0-or-later)

This script is free software. You may redistribute and modify it under the terms of the GPL. If you distribute a modified version, it must also be licensed under the GPL.

---

## Support

Buy me a coffee if you found this script helpful!

https://paypal.me/DJFlitzefinger
