# Deskspace decision log

Newest first. Each entry gives the decision, why it was made, and what was considered instead. When a later decision
replaces an earlier one, the earlier entry says "Replaced by …".

---

## 2026-12-04 · Share a workspace as an ordinary .zip (v0.4.0)
- **Decision:** Share packs the chosen items into one standard .zip (`electron/share.cjs`). Inside one top folder named after the workspace, it holds:
  - copies of the files and folders
  - `Links.html`, a clickable list of the workspace's links
  - `README.txt`
  - `deskspace-workspace.json`, the manifest
- **Importing it:** Deskspace imports the zip by unzipping it into a **new** folder the user chooses, then creating the workspace with items pointing at the unzipped files.
- **Why:** the person receiving it must be able to just unzip it on any desktop, with or without Deskspace. The manifest is what makes "import as a workspace" possible.
- **Libraries:** `yazl` (write) and `yauzl` (read), both MIT, small, streaming and ZIP64-capable. Writing ZIP64 and streaming by hand is not worth the risk.
- **Safety:**
  - Originals are only read.
  - Packing writes a `.part` file and renames it at the end, so a stopped or failed pack leaves nothing behind.
  - Import refuses entries that escape the folder (zip-slip), never recreates symlinks, never overwrites (it adds ` (2)` instead), and has a 50 GB / 200,000-entry cap.
  - Junk files (`.DS_Store`, `Thumbs.db`, `desktop.ini`) are skipped, and duplicate names become `name (2).ext`.
- **Considered:** sharing links only, which is useless for local files; a custom `.deskspace` file format, which recipients without the app can't open.

## 2026-12-04 · Card grows into the panel; tilt and light; packing animation
- **Decision:**
  - **Morph:** opening a workspace from a card or list row morphs that element into the side panel and back, with the View Transitions API (one shared name, `ws-panel`, 380 ms). Without View Transitions support, or with reduced motion, it falls back to the slide-in.
  - **Tilt and light:** cards (3°) and the hero (1.2°) tilt toward the cursor with a soft light under the content. CSS variables are written straight onto the element, so there's no React re-render per mouse move.
  - **Sharing:** shows the item icons flying into a box, with a progress ring and a check mark. "Open all" shows the same ring in its button.
- **Why:** the user picked these three of four offered options; "smoother lists" was not picked.
- **Note:** clicks during a page transition are ignored by the browser, which is why the morph is kept short at 380 ms.

## 2026-12-02 · Minimize finds the workspace's windows by itself (v0.3.0)
- **Decision:** Minimize acts with no question. A window counts as the workspace's when:
  - it appeared after Deskspace opened this workspace's items (this session), or
  - it matches a window remembered for the workspace, or
  - its title contains one of the workspace's file or folder names.

  The manual picker is only a fallback when nothing matches. It then opens with Remember switched on by default, so the next Minimize works on its own.
- **Why:** the user asked for it. **This replaces the original brief's rule** that Deskspace "never decides by itself which window belongs to a workspace".
- **Known risk:** a window that opens at the very same moment as the workspace's items can be counted too. Deskspace still only ever minimizes or restores; it never closes anything.

## 2026-12-02 · Open items one at a time
- **Decision:** "Open all" opens items one by one, `OPEN_STAGGER_MS = 400` apart (`electron/opener.cjs`). It shows progress ("Opening 4 of 12") and has a Stop button. A failed item is skipped and listed at the end. "Select items to open" uses the same path with only the ticked items.
- **Why:** opening 10 to 20 items in the same instant could hang the computer.

## 2026-12-02 · Favorites and rename are Deskspace-only
- **Decision:**
  - **Data:** items gain `favorite`. `name` is the display name; `target` (the real path or URL) is never changed by renaming.
  - **Migration:** older saves load with `favorite: false` and their names unchanged.
  - **Row behaviour:** a single click selects, a double-click or Enter opens one item, the star pins it, and the pencil renames it.
- **Why:** the user wanted to open just the one file they need, and to rename items freely without touching files on disk.

## 2026-11-30 · Mac build: one script, ad-hoc signed, SDK fallback
- **Decision:** `bash scripts/build-mac.sh` on the Mac does everything: tool checks, `npm ci`, building and self-testing the Swift helper, tests, and the .dmg.
- **Signing:** `mac.identity: "-"` (ad-hoc) with `hardenedRuntime: false`. Without a signature, an Apple Silicon Mac refuses to open an unsigned Electron app ("damaged").
- **SDK fallback:** `scripts/build-mac-helper.sh` tries the default SDK, then each installed SDK newest-first, because the user's Command Line Tools had a MacOSX27.0 SDK newer than their Swift 6.3.3 compiler.
- **Considered:** Docker, which can't build or run a macOS app, or control Mac windows. A GitHub Actions cloud build was offered; the user chose the script.

## 2026-11-30 · Reliability set (v0.2.0)
- **Decision:**
  - every save keeps a backup (`deskspace.backup.json`), used automatically if the main file is damaged
  - typed settings
  - undo for deleting a workspace or removing an item
  - missing-file detection with "Find it"
  - export and import as JSON
  - error boundary and a local log file (`<userData>/logs/deskspace.log`)
  - optional "open links together in a new window", by detecting the default browser (Windows registry / macOS LaunchServices) and passing `--new-window`. Safari has no such option, so it falls back to normal tabs.
- **Why:** these fix real failure modes: lost data, moved files, and links mixing with unrelated browser tabs.

## 2026-11-30 · Apple-style redesign and typography
- **Decision:**
  - floating glass sidebar, greeting, hero carousel, refined cards, dark theme
  - fonts: the system font on macOS (SF Pro via `-apple-system`), and bundled **Inter** elsewhere
  - Sora is kept for the wordmark only; Manrope was removed
- **Why:** the user wanted an Apple-like feel. SF Pro's licence allows Apple platforms only, so it can't be bundled in the Windows app.

## 2026-11-30 · Cursor-following particle field
- **Decision:** one full-window canvas behind the UI (`src/particles.js`, all tuning constants at the top). About 1,500 to 2,500 dashes gather into a ring around the cursor that trails it slightly. It pauses when the window is hidden, and shows still dots only with reduced motion.
- **Why:** this was the user's own spec. Measured cost: about 110 fps at about 3% CPU.

## 2026-11-30 · How windows are listed and minimized
- **Windows:** Win32 calls through `koffi` (`electron/windows/win32.cjs`). No C++ compiler is needed, and the list filter works like the Alt+Tab list.
- **macOS:** a small Swift helper (`native/mac/DeskspaceWindows.swift`) that Electron talks to by sending JSON lines over stdin/stdout. It uses the Accessibility API, plus the private `_AXUIElementGetWindow` (also used by AltTab and Rectangle) for a stable window id.
- **Identity:** window handle + process id + process start time, checked again right before every action, because Windows can reuse a handle after a window closes.
- **Hard rule (still in force):** Deskspace only minimizes and restores. It has no code path that closes a window or ends a process.

## 2026-11-30 · Stack: Electron + React + Vite
- **Why:**
  - the interface is animation-heavy
  - the camera uses the standard web API
  - one codebase for Windows and macOS
- **Considered:** Tauri. Its webview camera permissions behave differently per platform, as the original brief warned.
- **Data:** a local JSON file in the app data folder, written atomically (a temp file, then a rename). No account, no cloud.
