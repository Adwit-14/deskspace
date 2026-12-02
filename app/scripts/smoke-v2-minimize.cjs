// v2 Minimize check with REAL windows (Windows): Minimize must act with no question, only on the workspace's
// windows, and fall back to the picker only when it can't tell. The harness (not Deskspace) starts Character Map
// as an unrelated window and closes it again at the end by its own process id. Deskspace itself closes nothing.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const out = {};
    const js = (s) => win.webContents.executeJavaScript(s);
    const at = (sel, nth = 0) => js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
    const click = async (sel, nth = 0, wait = 500) => {
      const c = await at(sel, nth);
      if (!c) throw new Error('not found: ' + sel);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      win.webContents.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await sleep(wait);
    };
    const w32 = require('../electron/windows/win32.cjs');
    const windows = () => w32.list([process.pid, ...app.getAppMetrics().map((m) => m.pid)]);
    let charmap;
    try {
      win.setSize(1280, 820); win.show(); win.focus();
      // Unrelated window, open BEFORE the workspace: must stay untouched.
      charmap = spawn('charmap.exe', [], { detached: true, stdio: 'ignore' });
      charmap.unref();
      await sleep(2500);
      const folderName = `DeskspaceMinTest-${Date.now().toString(36)}`;
      const folder = path.join(os.tmpdir(), folderName);
      fs.mkdirSync(folder);
      await js(`(async () => { const d = window.deskspace;
        const a = await d.createWorkspace({ name: 'Video edit', color: 'clay' });
        await d.addItems(a.id, [{ type: 'folder', target: ${JSON.stringify(folder)} }]);
        const b = await d.createWorkspace({ name: 'Never opened', color: 'olive' });
        await d.addItems(b.id, [{ type: 'link', target: 'https://example.com/never' }]);
        sessionStorage.setItem('deskspace-intro-shown', '1'); location.reload(); })()`).catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(900);
      const idxA = await js(`[...document.querySelectorAll('.grid .card')].findIndex((c) => c.getAttribute('aria-label') === 'Video edit')`);
      const idxB = await js(`[...document.querySelectorAll('.grid .card')].findIndex((c) => c.getAttribute('aria-label') === 'Never opened')`);

      // Open the workspace for real (opens a File Explorer window), then Minimize.
      await click('.grid .card .open-btn', idxA, 3500);
      const before = await windows();
      const explorer = before.find((w) => w.title.includes(folderName));
      const cm = before.find((w) => /Character Map/i.test(w.title));
      out.setup = { explorerOpened: !!explorer, unrelatedOpen: !!cm };
      await click('.grid .card [aria-label="Minimize workspace"]', idxA, 1200);
      out.pickerShown = await js(`!!document.querySelector('.dialog.picker')`);
      out.toast = await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ')`);
      const after = await windows();
      const byId = new Map(after.map((w) => [w.id, w]));
      out.explorerMinimized = byId.get(explorer?.id)?.minimized === true;
      out.unrelatedUntouched = byId.get(cm?.id)?.minimized === false;
      const othersChanged = before.filter((w) => w.id !== explorer?.id && !w.minimized && byId.get(w.id)?.minimized);
      out.otherWindowsChanged = othersChanged.map((w) => w.appName);

      // Restore brings it back.
      await click('.grid .card [aria-label^="Restore workspace"]', idxA, 1200);
      out.restored = (await windows()).find((w) => w.id === explorer?.id)?.minimized === false;

      // A workspace whose windows can't be identified falls back to the picker, as a last resort.
      await click('.grid .card [aria-label="Minimize workspace"]', idxB, 1500);
      out.fallback = { pickerShown: await js(`!!document.querySelector('.dialog.picker')`), note: await js(`document.querySelector('.picker-note')?.textContent || null`), rememberOn: await js(`document.querySelector('.remember input')?.checked ?? null`) };
    } catch (e) { out.error = String(e && e.stack || e); }
    try { if (charmap) process.kill(charmap.pid); } catch { /* already gone */ }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
