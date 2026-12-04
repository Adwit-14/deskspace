# Deskspace

A visual home for your projects. Each project is a workspace card that holds its links, files and folders.

- **Open workspace** opens them all in their normal apps.
- **Minimize workspace** minimizes only the windows you tick, so you can switch projects with a clear screen. Nothing is ever closed.

Everything stays on your computer: no account, no cloud, no tracking.

## Install on Windows

The installers are in `app/release/`:

| File | What it is |
|---|---|
| `Deskspace Setup 0.4.0.exe` | Installer. You can choose the folder, and it adds Start menu and desktop shortcuts. |
| `Deskspace-0.4.0-portable.exe` | A single file that runs without installing. |

**The warning you'll see:** the app isn't code-signed yet, so Windows SmartScreen will say "Windows protected your PC". Click **More info**, then **Run anyway**. This appears once per file.

**To uninstall:** Settings > Apps > Installed apps > Deskspace > Uninstall. Uninstalling keeps your workspaces. To remove those as well, see [Your data](#your-data).

## Install on macOS

The Mac version is built on your Mac with one script. It works on Apple Silicon and Intel Macs, macOS 12 or newer, and the app is built for the Mac you run it on.

**Before the first build (once):**
1. Install **Node.js 22 or newer** (the LTS installer from [nodejs.org](https://nodejs.org)).
2. Install the **Xcode Command Line Tools**. In Terminal, run `xcode-select --install`. If you skip this, the script starts the install for you.

**Build:**
1. Copy `deskspace-mac-source.zip` to the Mac and double-click it to unzip.
2. In Terminal, run the two commands below. To get the right path, type `cd ` (with a space) and drag the `app` folder into the Terminal window.

```sh
cd ~/Downloads/deskspace/app
bash scripts/build-mac.sh
```

**What the script does**, stopping with a plain message if anything is missing:
1. Checks the tools.
2. Installs the packages for macOS.
3. Builds the window helper, then tests it. The test opens one Finder window of your home folder, minimizes it and restores it. Nothing is closed.
4. Runs the data tests.
5. Builds `Deskspace.app` and `Deskspace-0.4.0-arm64.dmg` (or `-x64` on Intel) into `app/release/`, and shows them in Finder.

**For the helper test,** macOS needs Accessibility permission for Terminal. If it isn't on yet, the test stops and says so: turn it on in System Settings > Privacy & Security > Accessibility, then run the script again. To build without the test, use `bash scripts/build-mac.sh --skip-check`. You can rerun just the test any time with `npm run check:mac`.

**Install:** open the .dmg and drag Deskspace into Applications.

**About signing:**
- The app is ad-hoc signed, not signed with an Apple Developer ID. A copy you build on your own Mac opens normally.
- If you copy the .dmg to *another* Mac, macOS will block the first open there. Go to System Settings > Privacy & Security and choose **Open Anyway**.
- Each rebuild gets a new ad-hoc signature, so macOS may ask for Accessibility permission again after you install a new build. If Minimize says permission is missing even though it's on, remove Deskspace from the Accessibility list and add it again.

## Permissions Deskspace asks for

| Permission | When | Why | If you say no |
|---|---|---|---|
| **Accessibility** (macOS only) | The first time you press Minimize workspace | macOS needs it before one app can minimize another app's windows | Minimize explains what's missing. Everything else works. |
| **Camera** | Only when you choose **Take a photo** for the desk frame | To take the photo | You get a short message and **Upload from device** instead. On Windows, camera access for desktop apps is under Settings > Privacy & security > Camera. |
| **Screen Recording** (macOS only) | Only if you turn on **Window thumbnails** in Settings (off by default) | To show small window previews in the Minimize list | Thumbnails stay off; the list still works. |

Windows needs no permission to list or minimize windows. The one exception: a window from an app running **as administrator** can't be minimized unless Deskspace also runs as administrator. Deskspace tells you when that happens.

## Opening a workspace

- **Open all** opens every item one at a time, about 0.4 seconds apart, so 10 to 20 items never launch at once. The button shows "Opening 4 of 12" as it goes, and **Stop** halts it. If an item fails, Deskspace skips it, carries on, and lists what failed at the end.
- **Select items to open** (the checklist button) shows every item with its type. Tick what you need (there's **Select all** and **Clear**), then press **Open**. Nothing opens before that.
- **One item:** open a workspace's panel, then double-click an item or press its **Open** button. A single click only selects it.

## Sharing a workspace

- **Share as zip** (the share button in a workspace's panel or on the large card, or right-click a workspace) makes one ordinary .zip:
  - copies of the workspace's files and folders, with everything inside them
  - `Links.html`, a clickable page with its links
  - a short README
- **Choosing what goes in:** the dialog shows each item's size; untick anything you don't want to send. Then choose where to save. It packs with a progress ring, and **Stop** leaves no half-made file. Your own files are only read, never changed.
- **The person you send it to** can just unzip it on Windows or macOS. If they use Deskspace, **Settings > Import shared workspace (.zip)** (or the link on an empty desk) unzips it into a folder they choose and adds it as a ready workspace, with favorites, names, icon and colour kept.
- **Safety:** import only accepts a zip made by Deskspace's Share. It never overwrites an existing folder, and it refuses a zip that tries to place files outside the chosen folder.

## How Minimize works

- **Minimize asks nothing.** It minimizes this workspace's windows straight away. A window counts as the workspace's when:
  - it appeared after Deskspace opened this workspace's items (this session), or
  - it's a window you picked for this workspace before with **Remember** on, or
  - its title contains one of the workspace's file or folder names, such as "notes.md - Notepad" or "Footage - File Explorer".
- **The picker is only a last resort.** If Deskspace can't find any such window, for example when you haven't opened the workspace yet today, the picker opens and says so. Tick the windows once with **Remember** on (it is by default here), and Minimize finds them on its own after that. After every Minimize, the message offers **Choose windows…** if you want to adjust.
- **Good to know:**
  - A window that opened at the same moment as the workspace's items can be counted as the workspace's.
  - A browser or File Explorer window minimizes with all of its tabs.
  - For links, turn on **Open links together in a new window**, so they get a browser window of their own.
- **Restore** brings back only the windows Deskspace minimized that are still there. For anything that's gone, it offers **Open missing items**.
- **It never closes anything.** Deskspace only minimizes and restores. It has no feature that closes a window or ends a program.

## Everyday features

- **Favorites:** in a workspace's panel, the star on an item pins it to **Favorites** at the top. It also stays in the full list below. Click the star again to unpin it.
- **Rename:** the pencil on an item renames it inside Deskspace only. The real file, folder or link is never renamed, moved or changed, so the item still opens. Files and folders show their original name under the new one. Enter saves, Esc cancels, clicking away saves, and an empty name isn't accepted.

- **Search:** the box at the top of the sidebar finds workspaces by name, item names or links (Ctrl F / ⌘F). Esc clears it.
- **Cards or list:** switch with the two buttons next to "All workspaces".
- **Reorder:** drag workspaces in the sidebar, the cards or the list. Or right-click a workspace and choose Move up or Move down.
- **Right-click menus:**
  - On a workspace: Open, Minimize or Restore, Edit, Duplicate, Move, Delete.
  - On an item in the editor: Open, Show in folder, Copy link or path, Rename, Move, Remove.
  - The keyboard menu key or Shift+F10 opens them too.
- **Undo:** after deleting a workspace or removing an item, press **Undo** in the message at the bottom (about 8 seconds).
- **Missing files:** if a file or folder in a workspace was moved or deleted, its card shows "1 item missing". In the editor, **Find it** lets you point the item at its new place. Deskspace checks again whenever you switch back to it.
- **Links in their own window:** in a workspace's editor, turn on **Open links together in a new window**. Its links then open together in one fresh browser window, away from your other tabs, so Minimize can tuck them away in one go.
  - Works with Chrome, Edge, Brave, Vivaldi, Opera, Arc and Firefox when one of them is your default browser, on Windows and macOS. The macOS version hasn't been tested on a Mac yet.
  - Safari and other browsers can't open a set of links in a new window, so their links open as normal tabs, and Deskspace says so.
- **Recent workspaces:** the large card at the top cycles through the three you used most recently. Use the arrows or the dots.
- **Workspace icons:** choose an icon in the editor, or keep the first letter.
- **Appearance:** Settings > Theme (System, Light or Dark) and Background (Lively, Calm or Off). Sounds (soft chimes) are off by default.

## Your data

Workspaces, settings, remembered windows (app name and window title only) and your desk photo are stored only on this computer:

- Windows: `%APPDATA%\Deskspace\data`
- macOS: `~/Library/Application Support/Deskspace/data`

The window list and thumbnails are never saved to disk. Nothing is uploaded.

To find or delete it, open **Settings**:
- **Show folder** opens the data folder.
- **Delete all data** removes every workspace, setting and the desk photo. It can't be undone. Your own files, folders and links are never touched.

You can also quit Deskspace and delete the folder above.

**Backups and moving computers**
- Every save keeps the previous version as `deskspace.backup.json`. If the main file is ever damaged, Deskspace loads the backup, tells you, and keeps the damaged file aside.
- **Settings > Export workspaces…** saves your workspaces and their items to a file. **Import…** adds them on another computer.
  - Remembered windows and your photo are not exported.
  - File and folder paths only work if they exist on the new computer; any that don't will show as missing, with **Find it**.

**Error log:** if something goes wrong, details are written to `%APPDATA%\Deskspace\logs\deskspace.log` (macOS: `~/Library/Application Support/Deskspace/logs`). It stays on your computer.

## Motion and the background

Startup plays once per launch (about 1.6 s); any click or key skips it. Behind everything there's a field of tiny dashes that gathers into a soft ring around your cursor.

Turn on **Settings > Reduce motion**, or the system's reduced-motion setting, and animations become short fades. The background then shows only still, faint dots.

To tune the background, change the constants at the top of `app/src/particles.js`: particle count, ring radius, follow speed, colours and dash size.

## What has and hasn't been tested

Tested on Windows 11 with a normal (not administrator) account:
- Opening items and reporting failures.
- Listing, minimizing and restoring windows (Edge, Chrome, File Explorer, Notepad, Character Map). Unrelated windows were left alone.
- The desk photo and camera.
- The installer build, and launching the built app.

Not tested yet:
- **Everything on macOS.** The window helper has never been compiled.
- Minimizing a real administrator window on Windows.
- The camera-denied and no-camera messages.
- Microsoft Office windows.
- Installing on a fresh Windows PC or a fresh Mac without developer tools.

Full results are in [PHASE0-RESULTS.md](PHASE0-RESULTS.md). Licences are in [LICENSES.md](LICENSES.md).

## For development

```sh
cd app
npm install
npm run dev             # app with live reload
npm test                # data store tests
npm run smoke           # real-app checks; also smoke:windows, smoke:photo, smoke:particles, smoke:dialogs, smoke:ui
npm run dist            # Windows installer and portable exe into app/release/
npm run make-icons      # re-render icons after editing build/logo.svg
```
