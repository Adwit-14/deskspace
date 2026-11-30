#!/usr/bin/env bash
# Compiles the Swift window helper (native/mac/DeskspaceWindows.swift).
#
# Command Line Tools can hold several macOS SDKs, and the default one may be newer than the installed Swift
# compiler ("this SDK is not supported by the compiler"). So: try the default SDK first, then every installed
# SDK from newest to oldest, and use the first one that compiles. DESKSPACE_SDK=/path/to/MacOSX.sdk forces one.
set -uo pipefail
cd "$(dirname "$0")/.."

SRC=native/mac/DeskspaceWindows.swift
OUT=native/mac/deskspace-windows
TARGET="$(uname -m)-apple-macos12.0"   # same minimum macOS as the app (package.json: minimumSystemVersion)
FLAGS=(-O -target "$TARGET" -o "$OUT" "$SRC" -framework AppKit -framework ApplicationServices)
LOG="$(mktemp)"

try_sdk() {
  local sdk="$1"
  if [ -n "$sdk" ]; then
    echo "  trying SDK: $sdk"
    swiftc -sdk "$sdk" "${FLAGS[@]}" >"$LOG" 2>&1
  else
    echo "  trying the default SDK: $(xcrun --show-sdk-path 2>/dev/null || echo unknown)"
    swiftc "${FLAGS[@]}" >"$LOG" 2>&1
  fi
}

echo "Swift: $(swiftc --version 2>&1 | head -n 1)"

if [ -n "${DESKSPACE_SDK:-}" ]; then
  if try_sdk "$DESKSPACE_SDK"; then echo "Built $OUT with $DESKSPACE_SDK"; exit 0; fi
  cat "$LOG"; echo "Could not build with DESKSPACE_SDK=$DESKSPACE_SDK"; exit 1
fi

if try_sdk ""; then echo "Built $OUT"; exit 0; fi
FIRST_ERROR="$(grep -m1 'error:' "$LOG" || true)"
echo "    default SDK failed: ${FIRST_ERROR:-see log}"

# Real SDK folders (not the MacOSX.sdk / MacOSX26.sdk shortcuts), newest first.
DEV="$(xcode-select -p 2>/dev/null)"
for dir in "$DEV/SDKs" "$DEV/Platforms/MacOSX.platform/Developer/SDKs"; do
  [ -d "$dir" ] || continue
  for sdk in $(ls -d "$dir"/MacOSX[0-9]*.sdk 2>/dev/null | sort -r); do
    [ -L "$sdk" ] && continue
    if try_sdk "$sdk"; then
      echo "Built $OUT with $(basename "$sdk") (the default SDK does not match this Swift compiler)"
      exit 0
    fi
    echo "    $(basename "$sdk") failed: $(grep -m1 'error:' "$LOG" || echo 'see log')"
  done
done

echo
echo "None of the installed macOS SDKs work with this Swift compiler. Full output of the last attempt:"
cat "$LOG"
echo
echo "Fix: reinstall the Command Line Tools so the compiler and SDKs match:"
echo "  sudo rm -rf /Library/Developer/CommandLineTools && xcode-select --install"
exit 1
