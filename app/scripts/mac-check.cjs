#!/usr/bin/env node
// Mac self-test for the window helper (native/mac/deskspace-windows). Run on the Mac: node scripts/mac-check.cjs
// It opens ONE Finder window of your home folder, minimizes it and restores it. It never closes anything.
// Needs Accessibility permission for the app running this script (Terminal, iTerm, ...).
'use strict';
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (process.platform !== 'darwin') { console.log('mac-check runs on macOS only.'); process.exit(0); }

const helper = path.join(__dirname, '..', 'native', 'mac', 'deskspace-windows');
const results = [];
const row = (check, ok, note = '') => { results.push({ check, result: ok === null ? 'skipped' : ok ? 'pass' : 'FAIL', note }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  const p = spawn(helper, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '', rid = 0;
  const pending = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { const m = JSON.parse(line); pending.get(m.rid)?.(m); pending.delete(m.rid); } catch { /* ignore */ }
    }
  });
  const send = (req, ms = 5000) => new Promise((resolve) => {
    const id = ++rid;
    const t = setTimeout(() => { pending.delete(id); resolve({ error: 'timeout' }); }, ms);
    pending.set(id, (m) => { clearTimeout(t); resolve(m); });
    p.stdin.write(JSON.stringify({ ...req, rid: id }) + '\n');
  });
  return { send, close: () => p.kill() };
}

(async () => {
  if (!fs.existsSync(helper)) {
    row('Window helper is built', false, 'Run: npm run build:mac-helper');
    return finish();
  }
  row('Window helper is built', true, path.relative(process.cwd(), helper));
  const c = client();
  try {
    const st = await c.send({ cmd: 'status', prompt: true });
    if (st.error) { row('Helper answers', false, st.error); return finish(); }
    row('Helper answers', true);
    if (!st.trusted) {
      row('Accessibility permission (for this terminal)', false,
        'System Settings > Privacy & Security > Accessibility: turn on your terminal app, then run this again. Deskspace.app asks for its own permission the first time you use Minimize.');
      return finish();
    }
    row('Accessibility permission (for this terminal)', true);

    const before = await c.send({ cmd: 'list', exclude: [process.pid] });
    if (before.error) { row('List windows', false, before.error); return finish(); }
    row('List windows', true, `${before.windows.length} windows from ${new Set(before.windows.map((w) => w.appName)).size} apps`);
    const beforeIds = new Set(before.windows.map((w) => w.id));

    // Open one Finder window (a test window this script owns), then find it.
    spawn('/usr/bin/open', [os.homedir()], { stdio: 'ignore' });
    let mine = null;
    for (let i = 0; i < 20 && !mine; i++) {
      await sleep(250);
      const now = await c.send({ cmd: 'list', exclude: [process.pid] });
      mine = (now.windows || []).find((w) => !beforeIds.has(w.id) && /finder/i.test(w.appKey));
    }
    if (!mine) { row('Open a test Finder window', false, 'No new Finder window appeared (one may have been open already for your home folder).'); return finish(); }
    row('Open a test Finder window', true, mine.title || '(untitled)');

    // Ask the helper for that one window's state until it matches (apps animate minimize and restore).
    const waitFor = async (want, ms = 3000) => {
      const t0 = Date.now();
      let s = {};
      while (Date.now() - t0 < ms) {
        s = await c.send({ cmd: 'state', pid: mine.pid, wid: mine.wid });
        if (s.exists && s.minimized === want) return { ok: true, after: Date.now() - t0 };
        await sleep(150);
      }
      return { ok: false, after: Date.now() - t0, seen: s.exists ? `still ${s.minimized ? 'minimized' : 'not minimized'}` : 'window not found' };
    };

    const others = before.windows.filter((w) => !w.minimized);
    const m = await c.send({ cmd: 'minimize', pid: mine.pid, wid: mine.wid, startTime: mine.startTime });
    row('Minimize only that window', !!m.ok, m.reason || '');
    const isMin = await waitFor(true);
    row('Test window is minimized', isMin.ok, isMin.ok ? `confirmed after ${isMin.after} ms` : `${isMin.seen} after ${isMin.after} ms`);
    const after = await c.send({ cmd: 'list', exclude: [process.pid] });
    const byId = new Map((after.windows || []).map((w) => [w.id, w]));
    const changed = others.filter((w) => byId.get(w.id)?.minimized === true).length;
    row('Other windows untouched', changed === 0, `${changed} of ${others.length} changed`);

    const r = await c.send({ cmd: 'restore', pid: mine.pid, wid: mine.wid, startTime: mine.startTime });
    row('Restore the test window', !!r.ok, r.reason || '');
    const isBack = await waitFor(false);
    row('Test window is back on screen', isBack.ok, isBack.ok ? `confirmed after ${isBack.after} ms` : `${isBack.seen} after ${isBack.after} ms`);

    const stale = await c.send({ cmd: 'minimize', pid: mine.pid, wid: 999999999, startTime: mine.startTime });
    row('A window that no longer exists is skipped', !stale.ok && stale.reason === 'gone', stale.reason || '');
    const wrongStart = await c.send({ cmd: 'minimize', pid: mine.pid, wid: mine.wid, startTime: '1' });
    row('A different app instance is refused', !wrongStart.ok && wrongStart.reason === 'changed', wrongStart.reason || '');
  } finally {
    c.close();
  }

  // Default browser detection for "Open links together in a new window".
  try {
    const b = await require('../electron/browser.cjs').defaultBrowser();
    row('Default browser for links-together', b ? true : null, b ? `${b.bundleId} (${b.kind})` : 'Not supported for this browser (e.g. Safari): links open as normal tabs');
  } catch (e) { row('Default browser for links-together', false, e.message); }

  finish();
})();

function finish() {
  console.log('\nDeskspace Mac check\n');
  console.table(results);
  const failed = results.filter((r) => r.result === 'FAIL').length;
  console.log(failed ? `\n${failed} check(s) failed. The notes above say what to do.` : '\nAll checks passed. The test Finder window was left open; close it when you like.');
  process.exit(failed ? 1 : 0);
}
