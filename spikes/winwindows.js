// Phase 0 spike: list / minimize / restore other apps' top-level windows on Windows via koffi (FFI to user32/kernel32/dwmapi).
// Never closes windows, never ends processes. Only ShowWindowAsync with minimize/restore commands.
'use strict';
const koffi = require('koffi');
const path = require('path');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const dwmapi = koffi.load('dwmapi.dll');
const advapi32 = koffi.load('advapi32.dll');

koffi.alias('HWND', 'intptr_t'); // handles treated as plain integers so they can be stored and revalidated
const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(HWND hwnd, intptr_t lParam)');

const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)');
const IsWindow = user32.func('bool __stdcall IsWindow(HWND hwnd)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(HWND hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(HWND hwnd)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(HWND hwnd)');
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(HWND hwnd, _Out_ uint16_t *buf, int max)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(HWND hwnd, _Out_ uint32_t *pid)');
const GetWindow = user32.func('HWND __stdcall GetWindow(HWND hwnd, uint32_t cmd)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(HWND hwnd, int index)');
const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(HWND hwnd, int cmd)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(HWND hwnd, _Out_ uint16_t *buf, int max)');

const DwmGetWindowAttribute = dwmapi.func('long __stdcall DwmGetWindowAttribute(HWND hwnd, uint32_t attr, _Out_ int *val, uint32_t size)');

const OpenProcess = kernel32.func('void * __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *h)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(void *h, uint32_t flags, _Out_ uint16_t *buf, _Inout_ uint32_t *size)');
const GetProcessTimes = kernel32.func('bool __stdcall GetProcessTimes(void *h, _Out_ uint64_t *c, _Out_ uint64_t *e, _Out_ uint64_t *k, _Out_ uint64_t *u)');
const GetCurrentProcess = kernel32.func('void * __stdcall GetCurrentProcess()');
const OpenProcessToken = advapi32.func('bool __stdcall OpenProcessToken(void *h, uint32_t access, _Out_ void **tok)');
const GetTokenInformation = advapi32.func('bool __stdcall GetTokenInformation(void *tok, int cls, _Out_ uint32_t *info, uint32_t len, _Out_ uint32_t *ret)');

const GW_OWNER = 4;
const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x80;
const WS_EX_NOACTIVATE = 0x08000000;
const DWMWA_CLOAKED = 14;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const TOKEN_QUERY = 0x8;
const TokenElevation = 20;
const SW_MINIMIZE = 6; // minimizes and activates next top-level window
const SW_RESTORE = 9;

function wstr(fn, hwnd, max) {
  const buf = new Uint16Array(max);
  const n = fn(hwnd, buf, max);
  return n > 0 ? Buffer.from(buf.buffer, 0, n * 2).toString('utf16le') : '';
}

function hwndToId(hwnd) { return String(hwnd); }
function idToHwnd(id) { return Number(id); }

function tokenElevated(hProc) {
  const tok = [null];
  if (!OpenProcessToken(hProc, TOKEN_QUERY, tok)) return null; // unknown (access denied => likely elevated or protected)
  const info = [0], ret = [0];
  const ok = GetTokenInformation(tok[0], TokenElevation, info, 4, ret);
  CloseHandle(tok[0]);
  return ok ? info[0] !== 0 : null;
}

function processInfo(pid) {
  const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
  if (!h) return { exePath: null, startTime: null, elevated: null };
  try {
    const buf = new Uint16Array(1024), size = [1024];
    const exePath = QueryFullProcessImageNameW(h, 0, buf, size) ? Buffer.from(buf.buffer, 0, size[0] * 2).toString('utf16le') : null;
    const c = [0n], e = [0n], k = [0n], u = [0n];
    const startTime = GetProcessTimes(h, c, e, k, u) ? String(c[0]) : null;
    return { exePath, startTime, elevated: tokenElevated(h) };
  } finally { CloseHandle(h); }
}

let selfElevatedCache;
function selfElevated() {
  if (selfElevatedCache === undefined) selfElevatedCache = tokenElevated(GetCurrentProcess());
  return selfElevatedCache;
}

function isCloaked(hwnd) {
  const v = [0];
  return DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, v, 4) === 0 && v[0] !== 0;
}

// "Alt-Tab-like" filter: visible, not cloaked, unowned, not a tool window, has a title.
function isUserWindow(hwnd) {
  if (!IsWindowVisible(hwnd)) return false;
  if (isCloaked(hwnd)) return false;
  if (GetWindow(hwnd, GW_OWNER)) return false;
  const ex = Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
  if (ex & WS_EX_TOOLWINDOW) return false;
  if (ex & WS_EX_NOACTIVATE) return false;
  return GetWindowTextLengthW(hwnd) > 0;
}

function describe(hwnd) {
  const pidOut = [0];
  GetWindowThreadProcessId(hwnd, pidOut);
  const pid = pidOut[0];
  const p = processInfo(pid);
  return {
    id: hwndToId(hwnd),
    pid,
    title: wstr(GetWindowTextW, hwnd, 512),
    className: wstr(GetClassNameW, hwnd, 256),
    exePath: p.exePath,
    appName: p.exePath ? path.basename(p.exePath, '.exe') : '(unknown app)',
    startTime: p.startTime,
    elevated: p.elevated,
    minimized: IsIconic(hwnd),
  };
}

/** List user-facing top-level windows, excluding the given pids (Deskspace's own). */
function listWindows(excludePids = []) {
  const out = [];
  const exclude = new Set(excludePids);
  const cb = koffi.register((hwnd) => {
    try {
      if (isUserWindow(hwnd)) {
        const d = describe(hwnd);
        if (!exclude.has(d.pid)) out.push(d);
      }
    } catch (_) { /* skip window we cannot read */ }
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
  return out;
}

/** Revalidate identity: same hwnd still exists, same pid, same process start time (guards against handle reuse). */
function revalidate(snap) {
  const hwnd = idToHwnd(snap.id);
  if (!IsWindow(hwnd)) return { ok: false, reason: 'gone' };
  const now = describe(hwnd);
  if (now.pid !== snap.pid) return { ok: false, reason: 'changed-app' };
  if (snap.startTime && now.startTime !== snap.startTime) return { ok: false, reason: 'changed-app' };
  if (!now.startTime) return { ok: false, reason: 'unconfirmed', now };
  return { ok: true, now, hwnd };
}

function waitIconic(hwnd, want, ms = 600) {
  const end = Date.now() + ms;
  return new Promise((resolve) => {
    (function poll() {
      if (IsIconic(hwnd) === want) return resolve(true);
      if (Date.now() > end) return resolve(false);
      setTimeout(poll, 30);
    })();
  });
}

async function act(snap, cmd, want) {
  const v = revalidate(snap);
  if (!v.ok) return { id: snap.id, ok: false, reason: v.reason };
  if (v.now.minimized === want) return { id: snap.id, ok: true, reason: 'already' };
  if (v.now.elevated === null && selfElevated() === false) {
    // We cannot open its token: usually an elevated or protected process. Try anyway, then verify.
  }
  ShowWindowAsync(v.hwnd, cmd);
  const done = await waitIconic(v.hwnd, want);
  if (done) return { id: snap.id, ok: true };
  const elevatedTarget = v.now.elevated === true || (v.now.elevated === null);
  return { id: snap.id, ok: false, reason: elevatedTarget && !selfElevated() ? 'elevated' : 'no-effect' };
}

const minimize = (snap) => act(snap, SW_MINIMIZE, true);
const restore = (snap) => act(snap, SW_RESTORE, false);

module.exports = { listWindows, revalidate, minimize, restore, selfElevated };
