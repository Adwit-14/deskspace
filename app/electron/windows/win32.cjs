// Windows backend: list / minimize / restore other apps' top-level windows through Win32 (koffi FFI).
// Only ever calls ShowWindowAsync with minimize or restore. Never closes a window or ends a process.
'use strict';
const koffi = require('koffi');
const path = require('path');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const dwmapi = koffi.load('dwmapi.dll');
const advapi32 = koffi.load('advapi32.dll');
const version = koffi.load('version.dll');

koffi.alias('HWND', 'intptr_t'); // window handles kept as plain integers so they can be stored and revalidated
const EnumWindowsProc = koffi.proto('bool __stdcall DsEnumWindowsProc(HWND hwnd, intptr_t lParam)');

const EnumWindows = user32.func('bool __stdcall EnumWindows(DsEnumWindowsProc *cb, intptr_t lParam)');
const IsWindow = user32.func('bool __stdcall IsWindow(HWND hwnd)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(HWND hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(HWND hwnd)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(HWND hwnd)');
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(HWND hwnd, _Out_ uint16_t *buf, int max)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(HWND hwnd, _Out_ uint16_t *buf, int max)');
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(HWND hwnd, _Out_ uint32_t *pid)');
const GetWindow = user32.func('HWND __stdcall GetWindow(HWND hwnd, uint32_t cmd)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(HWND hwnd, int index)');
const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(HWND hwnd, int cmd)');
const DwmGetWindowAttribute = dwmapi.func('long __stdcall DwmGetWindowAttribute(HWND hwnd, uint32_t attr, _Out_ int *val, uint32_t size)');

const OpenProcess = kernel32.func('void * __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *h)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(void *h, uint32_t flags, _Out_ uint16_t *buf, _Inout_ uint32_t *size)');
const GetProcessTimes = kernel32.func('bool __stdcall GetProcessTimes(void *h, _Out_ uint64_t *c, _Out_ uint64_t *e, _Out_ uint64_t *k, _Out_ uint64_t *u)');
const GetCurrentProcess = kernel32.func('void * __stdcall GetCurrentProcess()');
const OpenProcessToken = advapi32.func('bool __stdcall OpenProcessToken(void *h, uint32_t access, _Out_ void **tok)');
const GetTokenInformation = advapi32.func('bool __stdcall GetTokenInformation(void *tok, int cls, _Out_ uint32_t *info, uint32_t len, _Out_ uint32_t *ret)');

const GetFileVersionInfoSizeW = version.func('uint32_t __stdcall GetFileVersionInfoSizeW(const char16_t *file, _Out_ uint32_t *h)');
const GetFileVersionInfoW = version.func('bool __stdcall GetFileVersionInfoW(const char16_t *file, uint32_t h, uint32_t len, _Out_ uint8_t *data)');
const VerQueryValueW = version.func('bool __stdcall VerQueryValueW(const uint8_t *block, const char16_t *sub, _Out_ void **buf, _Out_ uint32_t *len)');

const GW_OWNER = 4, GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, WS_EX_NOACTIVATE = 0x08000000;
const DWMWA_CLOAKED = 14, PROCESS_QUERY_LIMITED_INFORMATION = 0x1000, TOKEN_QUERY = 0x8, TokenElevation = 20;
const SW_MINIMIZE = 6, SW_RESTORE = 9;

const wstr = (fn, hwnd, max) => {
  const buf = new Uint16Array(max);
  const n = fn(hwnd, buf, max);
  return n > 0 ? Buffer.from(buf.buffer, 0, n * 2).toString('utf16le') : '';
};

function tokenElevated(hProc) {
  const tok = [null];
  if (!OpenProcessToken(hProc, TOKEN_QUERY, tok)) return null; // cannot read: usually elevated or protected
  const info = [0], ret = [0];
  const ok = GetTokenInformation(tok[0], TokenElevation, info, 4, ret);
  CloseHandle(tok[0]);
  return ok ? info[0] !== 0 : null;
}

let selfElevated;
const isSelfElevated = () => (selfElevated ??= tokenElevated(GetCurrentProcess()));

const nameCache = new Map();
function appDisplayName(exePath) {
  if (nameCache.has(exePath)) return nameCache.get(exePath);
  let name = path.basename(exePath).replace(/\.exe$/i, '');
  try {
    const size = GetFileVersionInfoSizeW(exePath, [0]);
    if (size) {
      const data = Buffer.alloc(size);
      if (GetFileVersionInfoW(exePath, 0, size, data)) {
        const p = [null], len = [0];
        const langs = [];
        if (VerQueryValueW(data, '\\VarFileInfo\\Translation', p, len) && len[0] >= 4) {
          const t = koffi.decode(p[0], 'uint16_t', 2);
          langs.push(t[0].toString(16).padStart(4, '0') + t[1].toString(16).padStart(4, '0'));
        }
        langs.push('040904b0', '040904e4');
        for (const l of langs) {
          if (VerQueryValueW(data, `\\StringFileInfo\\${l}\\FileDescription`, p, len) && len[0] > 1) {
            const d = koffi.decode(p[0], 'char16_t', len[0] - 1).replace(/\0+$/, '').trim();
            if (d) { name = d.replace(/\.exe$/i, ''); break; }
          }
        }
      }
    }
  } catch { /* keep file name */ }
  nameCache.set(exePath, name);
  return name;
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

function isCloaked(hwnd) {
  const v = [0];
  return DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, v, 4) === 0 && v[0] !== 0;
}

// Same idea as the Alt+Tab list: visible, not cloaked, unowned, not a tool window, has a title.
function isUserWindow(hwnd) {
  if (!IsWindowVisible(hwnd) || isCloaked(hwnd) || GetWindow(hwnd, GW_OWNER)) return false;
  const ex = Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
  if (ex & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)) return false;
  return GetWindowTextLengthW(hwnd) > 0;
}

// Apps whose single window can hold several documents or pages as tabs.
const TABBED = /^(chrome|msedge|firefox|brave|opera|vivaldi|arc|dia|notepad|explorer|code|windowsterminal)$/i;

function describe(hwnd) {
  const pidOut = [0];
  GetWindowThreadProcessId(hwnd, pidOut);
  const pid = pidOut[0];
  const p = processInfo(pid);
  const base = p.exePath ? path.basename(p.exePath).replace(/\.exe$/i, '') : null;
  return {
    id: String(hwnd),
    pid,
    title: wstr(GetWindowTextW, hwnd, 512),
    appName: p.exePath ? appDisplayName(p.exePath) : 'Unknown app',
    appKey: base ? base.toLowerCase() : 'unknown',
    exePath: p.exePath,
    startTime: p.startTime,
    // true: elevated; false: normal; null: Deskspace cannot read it (usually an admin or system app)
    elevated: p.elevated,
    minimized: IsIconic(hwnd),
    tabbed: base ? TABBED.test(base) || wstr(GetClassNameW, hwnd, 64) === 'CabinetWClass' : false,
  };
}

function list(excludePids = []) {
  const out = [];
  const exclude = new Set(excludePids);
  const cb = koffi.register((hwnd) => {
    try {
      if (isUserWindow(hwnd)) {
        const d = describe(hwnd);
        if (!exclude.has(d.pid)) out.push(d);
      }
    } catch { /* skip a window we cannot read */ }
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
  return out;
}

/** Identity = handle + process id + process start time (Windows can reuse a handle after a window closes). */
function revalidate(snap) {
  const hwnd = Number(snap.id);
  if (!Number.isSafeInteger(hwnd) || hwnd === 0 || !IsWindow(hwnd)) return { ok: false, reason: 'gone' };
  const now = describe(hwnd);
  if (now.pid !== snap.pid || !snap.startTime || now.startTime !== snap.startTime) {
    return { ok: false, reason: now.startTime ? 'changed' : 'unconfirmed' };
  }
  return { ok: true, now, hwnd };
}

function waitIconic(hwnd, want, ms = 700) {
  const end = Date.now() + ms;
  return new Promise((resolve) => {
    (function poll() {
      if (!IsWindow(hwnd)) return resolve(false);
      if (IsIconic(hwnd) === want) return resolve(true);
      if (Date.now() > end) return resolve(false);
      setTimeout(poll, 30);
    })();
  });
}

async function act(snap, cmd, want) {
  const v = revalidate(snap);
  if (!v.ok) return { id: snap.id, ok: false, reason: v.reason };
  if (v.now.minimized === want) return { id: snap.id, ok: true, already: true };
  ShowWindowAsync(v.hwnd, cmd);
  if (await waitIconic(v.hwnd, want)) return { id: snap.id, ok: true };
  if (!IsWindow(v.hwnd)) return { id: snap.id, ok: false, reason: 'gone' };
  const adminTarget = v.now.elevated !== false && isSelfElevated() === false;
  return { id: snap.id, ok: false, reason: adminTarget ? 'elevated' : 'no-response' };
}

module.exports = {
  platform: 'win32',
  status: async () => ({ supported: true, permission: 'granted' }),
  list: async (exclude) => list(exclude),
  minimize: (snap) => act(snap, SW_MINIMIZE, true),
  restore: (snap) => act(snap, SW_RESTORE, false),
  revalidate: async (snap) => revalidate(snap),
  thumbnailSourceId: (id) => `window:${id}:0`,
};
