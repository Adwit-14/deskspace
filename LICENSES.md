# Third-party licenses

Checked by reading each package's own LICENSE file (not assumed).

| Component | Used for | License | Bundled in app | Redistribution in a desktop app |
|---|---|---|---|---|
| Inter (via @fontsource-variable/inter 5.3.0) | All interface text on Windows (and on macOS if the system font is missing) | SIL Open Font License 1.1. Copyright 2016 The Inter Project Authors | Yes (woff2 files) | Allowed. The font can't be sold on its own, and the OFL text must ship with it. |
| SF Pro (Apple system font) | All interface text on macOS | Apple licence: Apple platforms only | **No.** On a Mac the app asks for the system font (`-apple-system`); nothing is copied into the app. It is never used on Windows, because Apple's licence doesn't allow that. | Not redistributed |
| Sora (via @fontsource/sora 5.3.0) | Wordmark only | SIL Open Font License 1.1. Copyright 2019 The Sora Project Authors | Yes | Allowed (same terms as Inter) |
| Electron 45.5.0 | App shell | MIT. Chromium and Node components carry their own licences, which ship as `LICENSES.chromium.html` in the build. | Yes | Allowed |
| React / React DOM 19 | UI | MIT | Yes (bundled into the app's JavaScript) | Allowed |
| yazl 3.3.1, yauzl 3.4.0 | Writing and reading the .zip for Share and Import | MIT | Yes | Allowed |
| koffi 3.3.8 | Windows window listing and minimizing (Win32 calls) | MIT | Yes | Allowed |
| Vite, @vitejs/plugin-react, electron-builder | Build tools only | MIT | No | n/a |
| axe-core 4.14.1 | Accessibility scan during development (`?axe` in the dev server) | MPL-2.0 | No (checked: not in the production build) | n/a |
| Deskspace logo and app icons (`app/build/logo.svg`, `icon.ico`, `icon.png`) | App icon, wordmark | Original artwork made for this project | Yes | Yours |

Manrope was used until the redesign and has been removed.

The installed app carries these notices in `resources/licenses/`: this file, `Inter-OFL.txt`, `Sora-OFL.txt`, `koffi-MIT.txt` and `React-MIT.txt`. Electron's own notices are in `LICENSES.chromium.html` and `LICENSE.electron.txt` next to the app's .exe.
