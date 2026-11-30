#!/usr/bin/env bash
# Builds Deskspace for this Mac in one go:
#   1. checks the tools (Xcode Command Line Tools for swiftc, Node.js 22+)
#   2. installs the project's packages
#   3. builds the Swift window helper and self-tests it
#   4. runs the data tests
#   5. builds Deskspace.app and a .dmg into app/release/
#
# Run from the app folder:   bash scripts/build-mac.sh
# Options:  --skip-check   skip the window-helper self-test (step 3b)
set -euo pipefail

cd "$(dirname "$0")/.."
SKIP_CHECK=0
for a in "$@"; do [ "$a" = "--skip-check" ] && SKIP_CHECK=1; done

bold() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31mStopped: %s\033[0m\n' "$1"; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "this script is for macOS. On Windows use: npm run dist"

bold "1/5  Checking tools"
if ! xcode-select -p >/dev/null 2>&1 || ! command -v swiftc >/dev/null 2>&1; then
  echo "Xcode Command Line Tools are missing. A macOS dialog will open to install them."
  xcode-select --install || true
  fail "finish that install, then run this script again."
fi
echo "swiftc:  $(swiftc --version 2>&1 | head -n 1)"
command -v node >/dev/null 2>&1 || fail "Node.js is missing. Install the LTS version from https://nodejs.org, then run this script again."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || fail "Node.js 22 or newer is needed (found $(node -v)). Install the LTS version from https://nodejs.org."
echo "node:    $(node -v)   npm: $(npm -v)"
echo "arch:    $(uname -m)  (the app is built for this Mac's chip)"

bold "2/5  Installing packages"
# A fresh install for this Mac (packages copied from Windows would be the wrong platform).
if [ -d node_modules ] && [ ! -f node_modules/.deskspace-mac ]; then rm -rf node_modules; fi
npm ci --no-audit --no-fund
# npm 11 only runs install scripts that the project allows; these two download Electron and pick koffi's binary.
npm approve-scripts electron koffi >/dev/null 2>&1 || true
[ -x node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ] || node node_modules/electron/install.js
[ -x node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ] || fail "Electron did not download. Check your internet connection and run again."
touch node_modules/.deskspace-mac

bold "3/5  Building the window helper"
npm run build:mac-helper
file native/mac/deskspace-windows | sed 's/^/  /'
if [ "$SKIP_CHECK" = "0" ]; then
  bold "3b   Self-testing the window helper"
  echo "This opens one Finder window of your home folder, minimizes it and restores it. Nothing is closed."
  echo "If macOS asks, allow Accessibility for your terminal app, then run this script again."
  node scripts/mac-check.cjs || fail "the window helper check failed (see the table above). Use --skip-check to build anyway."
fi

bold "4/5  Running data tests"
npm test

bold "5/5  Building Deskspace.app and the .dmg"
npx vite build
npx electron-builder --mac

DMG="$(ls -t release/*.dmg 2>/dev/null | head -n 1 || true)"
APP="$(ls -d release/mac*/Deskspace.app 2>/dev/null | head -n 1 || true)"
[ -n "$DMG" ] || fail "no .dmg was produced; see the electron-builder output above."

bold "Done"
echo "Installer: $(pwd)/$DMG"
[ -n "$APP" ] && echo "App:       $(pwd)/$APP"
echo
echo "To install: open the .dmg and drag Deskspace into Applications."
echo "First open: Deskspace asks for Accessibility the first time you press Minimize,"
echo "            and for the camera only if you choose Take a photo."
open -R "$DMG" 2>/dev/null || true
