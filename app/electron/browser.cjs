// Opens a workspace's links together in ONE new window of the default browser, so they don't mix with
// tabs from other work (and Minimize can act on that one window). Falls back to normal opening when the
// browser isn't known. Arguments go straight to the browser (no shell), and only http(s) links are allowed.
'use strict';
const { execFile, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { isAllowedLink } = require('./store.cjs');

const CHROMIUM = /^(chrome|msedge|brave|vivaldi|opera|launcher|arc|dia|thorium|chromium|yandex)$/i;
const FIREFOX = /^(firefox|librewolf|waterfox|zen|floorp)$/i;

const reg = (args) => new Promise((resolve) => {
  execFile('reg.exe', args, { windowsHide: true, timeout: 4000 }, (err, stdout) => resolve(err ? '' : String(stdout)));
});

let cached;
/** Windows: the default https handler's .exe, from the user's choice in the registry. */
async function defaultBrowser() {
  if (cached !== undefined) return cached;
  cached = null;
  if (process.platform === 'darwin') { cached = await defaultBrowserMac(); return cached; }
  if (process.platform !== 'win32') return cached;
  const choice = await reg(['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', '/v', 'ProgId']);
  const progId = /ProgId\s+REG_SZ\s+(\S+)/i.exec(choice)?.[1];
  if (!progId || !/^[\w.\-]+$/.test(progId)) return cached;
  const cmd = await reg(['query', `HKCR\\${progId}\\shell\\open\\command`, '/ve']);
  const line = /REG_(?:EXPAND_)?SZ\s+(.+)/i.exec(cmd)?.[1]?.trim();
  if (!line) return cached;
  const exe = line.startsWith('"') ? line.slice(1, line.indexOf('"', 1)) : line.split(/\s+/)[0];
  if (!exe || !/\.exe$/i.test(exe) || !fs.existsSync(exe)) return cached;
  const base = path.basename(exe, '.exe');
  const kind = CHROMIUM.test(base) ? 'chromium' : FIREFOX.test(base) ? 'firefox' : null;
  cached = kind ? { exe, kind, name: base } : null;
  return cached;
}

// macOS: the default https handler's bundle id, from LaunchServices. Safari has no "new window with these links"
// option, so it (and unknown browsers) fall back to normal opening.
const MAC_BROWSERS = {
  'com.google.chrome': 'chromium', 'com.google.chrome.beta': 'chromium', 'com.microsoft.edgemac': 'chromium',
  'com.brave.browser': 'chromium', 'company.thebrowser.browser': 'chromium', 'com.vivaldi.vivaldi': 'chromium',
  'com.operasoftware.opera': 'chromium', 'org.chromium.chromium': 'chromium', 'org.mozilla.firefox': 'firefox',
};
function defaultBrowserMac() {
  const plist = path.join(require('os').homedir(), 'Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist');
  return new Promise((resolve) => {
    execFile('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plist], { timeout: 4000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve(null);
      try {
        const handlers = JSON.parse(String(stdout)).LSHandlers || [];
        const h = handlers.find((x) => x.LSHandlerURLScheme === 'https') || handlers.find((x) => x.LSHandlerURLScheme === 'http');
        const id = String(h?.LSHandlerRoleAll || '').toLowerCase();
        const kind = MAC_BROWSERS[id];
        resolve(kind ? { bundleId: id, kind, name: id.split('.').pop() } : null);
      } catch { resolve(null); }
    });
  });
}

/** Returns { ok, browser } when one new window was requested, or { ok: false, reason } to fall back. */
async function openTogether(urls) {
  const safe = urls.filter(isAllowedLink);
  if (!safe.length) return { ok: false, reason: 'no-links' };
  const b = await defaultBrowser();
  if (!b) return { ok: false, reason: process.platform === 'win32' ? 'unknown-browser' : 'unsupported-os' };
  try {
    if (b.bundleId) {
      // macOS: `open -b <browser> -n --args ...` hands the links to the (running) browser as one new window.
      const args = b.kind === 'chromium' ? ['--new-window', ...safe] : ['-new-window', safe[0]];
      spawn('/usr/bin/open', ['-b', b.bundleId, '-n', '--args', ...args], { detached: true, stdio: 'ignore' }).unref();
      if (b.kind === 'firefox') safe.slice(1).forEach((u, i) => setTimeout(() => spawn('/usr/bin/open', ['-b', b.bundleId, '--args', '-new-tab', u], { detached: true, stdio: 'ignore' }).unref(), 900 + i * 150));
    } else if (b.kind === 'chromium') {
      spawn(b.exe, ['--new-window', ...safe], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    } else {
      spawn(b.exe, ['-new-window', safe[0]], { detached: true, stdio: 'ignore' }).unref();
      // Firefox adds later links as tabs to the window it just opened.
      safe.slice(1).forEach((u, i) => setTimeout(() => spawn(b.exe, ['-new-tab', u], { detached: true, stdio: 'ignore' }).unref(), 700 + i * 150));
    }
    return { ok: true, browser: b.name };
  } catch (e) {
    return { ok: false, reason: 'spawn-failed' };
  }
}

module.exports = { openTogether, defaultBrowser };
