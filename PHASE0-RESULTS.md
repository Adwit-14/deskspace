# Deskspace Phase 0 results

Tested on: Windows 11 Home (build 26300), x64, Electron 45.5.0, as a normal (not elevated) user. 30 Nov 2026.
macOS: nothing run yet. Every macOS cell is **untested** until it's run on the Mac.

Spike code: `spikes/`. To re-run the Windows automated part: `npx electron . --auto --link` (writes `spikes/results-win32.json`).

## Results

| # | Spike | Windows | macOS |
|---|---|---|---|
| 1a | Open a file (`shell.openPath`) | Works. `.txt` opened in Notepad. | untested |
| 1b | Open a folder | Works. Opened a File Explorer window. | untested |
| 1c | Open a link (`shell.openExternal`) | Works. Opened as a **tab in the existing default browser (Edge)**, no new window. | untested |
| 1d | Open a missing file | Fails cleanly with the message "Failed to open path". Usable for "item failed" reporting. | untested |
| 2 | List other apps' windows (title, app, icon) | Works. Uses Win32 calls through koffi (no compiler needed). Takes about 5 ms. App icon comes from `app.getFileIcon(exe)`. **No permission needed.** Background, cloaked and tool windows are filtered out. | untested. Plan: small Swift helper using the Accessibility API. Needs **Accessibility** permission. Thumbnails would also need Screen Recording permission. |
| 3a | Minimize + restore: File Explorer | Works | untested (Finder) |
| 3b | Minimize + restore: Edge (separate window) | Works | untested (Safari) |
| 3c | Minimize + restore: Chrome (separate window) | Works | untested |
| 3d | Document app (Notepad) | Works, but see the tabs finding below. No Word installed, so **Office is untested**. | untested |
| 4a | Isolation: tick only project A's browser windows while the user's other Edge window (same process) is open | Works. 0 of 5 other windows changed state. | untested |
| 4b | Isolation: an unrelated window opens while Open workspace runs | Works. It was labelled "Opened recently" only, never ticked and never minimized. | untested |
| 4c | Elevated app (window of an app run as admin) | **needs your run** (UAC prompt). Code detects a failed minimize and reports it as "elevated". | n/a |
| 4d | Window gone: revalidate before acting | Works. A handle that no longer exists is reported as "gone" and skipped. Identity = window handle + process id + process start time (guards against Windows reusing a handle). | untested |
| 5 | Camera: upload, capture, denied, no camera | **Partly checked in the real app (Phase 3, `npm run smoke:photo`).** The OS reports camera access "granted" and 5 video inputs were found. A live camera stream started and was released afterwards (track "ended"). The microphone is refused, as intended. Save, read back, remove and HEIC detection all work, and bad image data is rejected. **The denied and no-camera states need your run**, because they mean turning the camera off in Windows Settings. | untested. Packaging includes `NSCameraUsageDescription`. The app asks through `askForMediaAccess('camera')`. |
| 6 | Packaging | Works. electron-builder 26.18 produced a one-click installer (`Deskspace Spike Setup 0.0.1.exe`, 116 MB) and a portable exe (106 MB) in `spikes/dist`. The packaged app loads the koffi window module (checked). **Not signed**, so Windows SmartScreen will show "Windows protected your PC" (More info, then Run anyway). **Not yet run on a fresh PC.** Placeholder Electron icon. | untested. Must be built on the Mac. Unsigned and not notarized, so macOS will block the first open (System Settings > Privacy & Security > Open Anyway). |

## Still to run by hand (Windows)

**Camera and upload (spike 5).** In `deskspace\spikes` run `npm start`, then in the Photo section:
1. Upload from device: pick a jpg or png. It should show the image.
2. Take a photo: allow, capture, then Stop camera. The camera light should turn off.
3. Denied: in Windows Settings > Privacy & security > Camera, turn off "Let desktop apps access your camera". Press Take a photo again and note the STATE line. Turn the setting back on afterwards.
4. No camera: if the PC has a built-in camera, disable it in Device Manager, or skip this and say it was skipped.

**Elevated app (spike 4c).** Open Notepad as administrator (right-click Notepad > Run as administrator, then accept the prompt). In the spike window, press List windows, tick that Notepad window and press Minimize ticked. Expected result: `ok: false, reason: "elevated"`, with the window left as it is.

## Phase 2 check in the real app (Windows, `npm run smoke:windows`)

Run through the app's own messaging between its window and its background process, with real windows:
- Nothing is ticked at the start. Deskspace's own window is never listed.
- An Edge window and an unrelated Character Map window both appeared right after Open workspace. Both got the "Opened recently" hint, which confirms it's only a hint.
- Only the ticked Edge window was minimized. Character Map stayed as it was, and 0 of 8 other windows changed.
- "Remember" showed Edge under "Picked last time", unticked.
- Restore brought Edge back.
- After Character Map was closed by the test harness, Restore reported it as "gone".
- A made-up window id was skipped as "unconfirmed".
- Thumbnails matched the right windows.
- Still **untested**: the elevated-app case on a real admin window, and everything on macOS (`native/mac/DeskspaceWindows.swift` has never been compiled).

## macOS results (first real run)

Tested on a MacBook Air (Apple Silicon, arm64), macOS 26, Command Line Tools with Swift 6.3.3, Node 26.3, using `bash scripts/build-mac.sh`.

| Check | Result |
|---|---|
| Swift window helper compiles | **Works**, after one fix. The default SDK (MacOSX27.0) was newer than the Swift 6.3.3 compiler. The build now picks a matching SDK by itself, and used MacOSX26.5. |
| Accessibility permission for Terminal | Granted; the helper reports it as trusted |
| List windows (title, app) | Works |
| Minimize one chosen Finder window | **Works**, confirmed within 5 ms |
| Other windows untouched | Works (0 changed) |
| Restore it | **Works**, confirmed within 5 ms |
| Window that no longer exists is skipped | Works ("gone") |
| Reused window from a different app instance is refused | Works ("changed") |
| Default browser for "links together" | Detected Chrome (Chromium-based, so supported) |
| Data store tests | 12 of 12 pass, after making item names split on both `/` and `\` |

Still to check on the Mac:
- The built .dmg and running the app itself: Deskspace's own Accessibility prompt, the camera, and Minimize from inside the app.
- Thumbnails (they need Screen Recording permission).
- Safari, plus other apps' windows (Office, editors).

## Findings that change the product

1. **Tabbed apps share one window.** Windows 11 Notepad opened `ProjectA-notes.txt`, an unrelated file and `ProjectB-notes.txt` as **tabs in one window**. Its title shows only the active tab. File Explorer can also use tabs, and browsers always do. So:
   - In the picker, a window can only be shown as the whole window ("Notepad: ProjectB-notes.txt"). Ticking it minimizes every tab in it. The picker copy must say this plainly.
   - "Picked last time" can't rely on the window title alone, because the title changes with the active tab. It should match on app plus title and always stay a suggestion, which is what the brief already says.
2. **A link doesn't give a new window.** It becomes a tab in whatever browser window is in front. Opening a workspace's links in their own browser window would make Minimize cleaner. Electron can't ask the default browser for that, but Deskspace could launch a known browser with `--new-window` (shown working above for Edge and Chrome). Suggested as an optional per-workspace setting in Phase 2. It has not been decided yet.
3. **"Appeared at the same time" isn't ownership.** During the first run, an unrelated Dia browser window showed up in the "new windows" list just because it became visible then. This confirms the brief's rule: nothing is pre-ticked.
4. **No permission is needed on Windows** to list or minimize windows from normal apps. The elevated-app case is the only known gap.
