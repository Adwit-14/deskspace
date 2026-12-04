# Deskspace: handoff

Start here in a new chat. Read this file, then `docs/DECISIONS.md` (why things are the way they are), then the
code it points to. Last updated: 2026-12-04, version **0.4.0**.

## What it is
A desktop app for Windows and macOS (Electron + React + Vite). Each project is a **workspace**: a card holding links,
files and folders.
- **Open all** opens them one at a time; **Select items to open** opens only the ticked ones.
- **Minimize** finds and minimizes the workspace's windows; **Restore** brings them back.
- **Share** packs the workspace into an ordinary .zip, which Deskspace can import back as a workspace.

Everything stays local: no account, no cloud. The original product brief is in the user's Downloads
(`Deskspace-ClaudeCode-Brief-*.md`); later changes the user asked for are logged in `docs/DECISIONS.md`.

## Where things are
| Path | What |
|---|---|
| `app/electron/main.cjs` | Main process: window, IPC handlers, theme, error log, test hooks |
| `app/electron/store.cjs` | Data file (`deskspace.json` + backup), validation, migration, export and import |
| `app/electron/opener.cjs` | Opening items one by one (`OPEN_STAGGER_MS`), progress, Stop |
| `app/electron/minimizer.cjs` | Auto-minimize, the picker's data, restore, "opened recently" tracking |
| `app/electron/windows/win32.cjs`, `darwin.cjs` | Window listing and minimizing per OS (Windows: koffi; Mac: Swift helper) |
| `app/native/mac/DeskspaceWindows.swift` | The Mac window helper (built on the Mac) |
| `app/electron/share.cjs` | Share as zip and import (yazl / yauzl) |
| `app/electron/browser.cjs` | Default-browser detection for "links together in one window" |
| `app/electron/photo.cjs` | Desk photo and camera permission |
| `app/src/App.jsx` | Screen state, every flow (open, minimize, share, undo, morph) |
| `app/src/Desk.jsx` | Sidebar, hero carousel, cards, list rows, open buttons |
| `app/src/Drawer.jsx` | Workspace panel: Favorites, items (select, open, star, rename), add items |
| `app/src/Share.jsx`, `SelectItems.jsx`, `Picker.jsx`, `Photo.jsx`, `Settings.jsx` | Dialogs |
| `app/src/particles.js` | Cursor particle field (tuning constants at the top) |
| `app/src/styles.css` | All styles; tokens at the top; later sections are marked "v2" and "v3" |
| `app/test/*.test.cjs` | Unit tests (store, share), run with `npm test` |
| `app/scripts/smoke-*.cjs` | Real-app checks with real mouse input (see below) |
| `PHASE0-RESULTS.md` | Per-OS test results, including the macOS run |

## Run, test, build (Windows, in `app/`)
```
npm install
npm run dev            # app with live reload
npm test               # unit tests (19)
npm run smoke          # real-app checks; also smoke:windows, :photo, :particles, :dialogs, :ui, :v2, :minimize, :v3
npm run dist           # installer + portable exe -> app/release/
```
- The smoke tests use a throwaway data folder.
- `smoke:v2` records opens instead of launching apps.
- `smoke:minimize` and `smoke:windows` open real windows (File Explorer, Edge, Character Map).
- `smoke:v3` writes a test zip in a temp folder.
- Results go to `app/smoke-result.json`, screenshots to `app/test-output/`.

**Mac:** on the Mac, in `app/`: `git pull`, then `bash scripts/build-mac.sh`. It builds and self-tests the Swift helper, runs the tests and makes `release/Deskspace-<version>-arm64.dmg`.

## Status
- **Windows:** everything built and tested with real input. The last build is `app/release/Deskspace Setup 0.4.0.exe`.
- **macOS:** the window helper compiles (with the SDK fallback) and passed all 12 self-checks on the user's MacBook Air (Apple Silicon). **The app itself has not been run on the Mac yet.**
- **GitHub:** `Adwit-14/deskspace` (private), branch `main`. Pushes work from this PC: Git Credential Manager is signed in.

## Untested / known gaps
- Inside the Mac app: Minimize, the camera, the morph, sharing, Safari, Finder tabs.
- Minimizing a real administrator window on Windows (the code reports it; it hasn't been tried on one).
- The camera-denied and no-camera messages (they need the user to switch the camera off).
- Office and Figma desktop apps as items.
- Installing on a fresh Windows PC or a fresh Mac.
- Very large shares (many GB); the code streams and supports ZIP64, but it has only been tested at 36 MB.

## Gotchas (learned the hard way)
- **PowerShell 5.1** mangles UTF-8 when you edit with `Get-Content`/`Set-Content`. Use the Edit tool, or Node with
  `fs.readFileSync(f, 'utf8')`. Inline `node -e` with backticks or `${}` gets eaten by PowerShell and bash, so write a
  script file to the scratchpad and run that instead.
- **Git commits from PowerShell:** use `git commit -F <file>`. Quotes inside `-m` split the message.
- **`electron-builder` on Windows** sometimes logs `rename failed … EPERM` and can leave `electron.exe` instead of
  `Deskspace.exe` in `release/win-unpacked`. Check for `Deskspace.exe`; if it's missing, delete `release/` and rebuild
  from a shell whose working directory is **not** inside `release/`.
- **Clicks during a View Transition** (the card-to-panel morph) are ignored, so tests wait ~0.4 s after opening or closing the panel.
- **The browser pane** in the Claude app pauses the page while it's hidden, so animation tests run in Electron instead (`smoke:particles`, `smoke:v3`).
- **Only one copy of the app can run at a time:** if the user's installed copy is running, a packaged test build exits at once.
- **npm 11** blocks install scripts unless allowed (`allowScripts` in `package.json`: electron and koffi).

## Next steps (ideas the user hasn't chosen yet)
From the list offered on 2026-12-01, these were not built:
- Ctrl/⌘K command bar, global shortcut and tray icon, a "Switch to…" action
- auto-update, code signing (it costs money)
- browser extension (for tab-level Minimize), sync between computers
- "Smoother lists" animation (offered 2026-12-04, not picked)
- archiving workspaces, templates, link previews

Ask the user before starting any of them.

## Conventions
- **Ponytail** (the smallest complete change) is the user's global rule. Run `graphify update .` from `deskspace/` after code changes; the code graph is in `graphify-out/` (not committed).
- **Never add** anything that closes windows or ends processes.
- **Test before handing back:** keep the real-input smoke tests passing, and add one for new flows.
- **End of a feature:** bump the version in `app/package.json` and the README, rebuild with `npm run dist`, commit, push, and update this file and `docs/DECISIONS.md`.
