// v2 checks in the real window with real mouse/keyboard input. Runs with DESKSPACE_DRY_OPEN=1, so "opening" an item
// is recorded with a timestamp instead of launching apps (16 items would otherwise flood the screen).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const out = {};
    const dir = path.join(__dirname, '..', 'test-output');
    fs.mkdirSync(dir, { recursive: true });
    const js = (s) => win.webContents.executeJavaScript(s);
    const shot = async (name) => {
      await js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      await sleep(250);
      fs.writeFileSync(path.join(dir, name), (await win.webContents.capturePage()).toPNG());
    };
    const at = (sel, nth = 0) => js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + Math.min(r.width / 2, 40)), y: Math.round(r.y + r.height / 2) }; })()`);
    const press = (c, clickCount) => {
      win.webContents.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button: 'left', clickCount });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button: 'left', clickCount });
    };
    const click = async (sel, nth = 0, wait = 350) => {
      const c = await at(sel, nth);
      if (!c) throw new Error('not found: ' + sel);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      press(c, 1);
      await sleep(wait);
    };
    const dblclick = async (sel, nth = 0) => {
      const c = await at(sel, nth);
      if (!c) throw new Error('not found: ' + sel);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      press(c, 1); press(c, 2);
      await sleep(400);
    };
    const type = async (text) => { for (const ch of text) { win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(15); } };
    const key = (k) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); };
    const log = () => js('window.deskspace.devOpenLog()');
    const state = () => js('window.deskspace.getState()');

    try {
      win.setSize(1280, 820); win.show(); win.focus();
      // A workspace with 16 items: 10 links, 3 real temporary files, 3 real temporary folders.
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-v2-'));
      const files = [1, 2, 3].map((n) => { const f = path.join(tmp, `notes-${n}.md`); fs.writeFileSync(f, `original ${n}`); return f; });
      const folders = [1, 2, 3].map((n) => { const d = path.join(tmp, `Exports-${n}`); fs.mkdirSync(d); return d; });
      const before = files.map((f) => ({ f, text: fs.readFileSync(f, 'utf8'), mtime: fs.statSync(f).mtimeMs }));
      const items = [
        ...Array.from({ length: 10 }, (_, n) => ({ type: 'link', target: `https://example.com/page-${n + 1}` })),
        ...files.map((f) => ({ type: 'file', target: f })),
        ...folders.map((d) => ({ type: 'folder', target: d })),
      ];
      await js(`(async () => { const d = window.deskspace;
        const ws = await d.createWorkspace({ name: 'Big project', color: 'teal' });
        await d.addItems(ws.id, ${JSON.stringify(items)});
        await d.createWorkspace({ name: 'Second', color: 'amber' });
        sessionStorage.setItem('deskspace-intro-shown', '1'); location.reload(); })()`).catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(900);
      const ws = (await state()).workspaces.find((w) => w.name === 'Big project');
      const idx = (await js(`[...document.querySelectorAll('.grid .card')].findIndex((c) => c.getAttribute('aria-label') === 'Big project')`));

      // 1. Open all: one by one, with progress, app stays responsive.
      const fpsP = js(`new Promise((res) => { let f = 0, worst = 0, last = performance.now(); const t0 = last; (function tick(t) { f++; worst = Math.max(worst, t - last); last = t; if (t - t0 < 4000) requestAnimationFrame(tick); else res({ fps: Math.round(f / ((t - t0) / 1000)), worstFrameMs: Math.round(worst) }); })(t0); })`);
      await click('.grid .card .open-btn', idx, 50);
      const labels = [];
      for (let k = 0; k < 8; k++) { labels.push(await js(`document.querySelectorAll('.grid .card .open-btn')[${idx}].textContent`)); await sleep(500); }
      await shot('v2-1-opening-progress.png');
      out.fpsDuringOpenAll = await fpsP;
      await sleep(4000);
      const l1 = await log();
      const gaps = l1.slice(1).map((e, i) => e.at - l1[i].at);
      out.openAll = { opened: l1.length, of: items.length, minGapMs: Math.min(...gaps), maxGapMs: Math.max(...gaps), progressLabels: [...new Set(labels)].slice(0, 5) };
      out.openAllToast = await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ')`);
      const doneLabel = await js(`document.querySelectorAll('.grid .card .open-btn')[${idx}].textContent`);
      out.openAllButtonAfter = doneLabel;

      // 2. Select items to open: only the ticked ones.
      await click('.grid .card [aria-label="Select items to open"]', idx);
      out.checklistRows = await js(`document.querySelectorAll('.dialog.picker .win-row').length`);
      out.opensBeforeTicking = (await log()).length - l1.length;
      await click('.dialog.picker .win-row', 2);
      await click('.dialog.picker .win-row', 11);
      await shot('v2-2-select-items.png');
      const ticked = await js(`[...document.querySelectorAll('.dialog.picker .win-row.checked .win-app')].map((e) => e.textContent)`);
      await click('.dialog.picker .picker-foot .btn-primary', 0, 1500);
      const l2 = (await log()).slice(l1.length);
      out.selectItems = { ticked, opened: l2.map((e) => ws.items.find((i) => i.id === e.id)?.name) };

      // 4. Favorites: star, persists after reload, unstar.
      await click('.grid .card .card-head', idx, 600);
      await click('.items[aria-label="All items"] .star-btn', 1);
      out.favoritesAfterStar = await js(`[...document.querySelectorAll('.items[aria-label="Favorites"] .item-name')].map((e) => e.textContent)`);
      await shot('v2-3-favorites.png');
      await js('location.reload()').catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(900);
      await click('.grid .card .card-head', idx, 600);
      out.favoritesAfterReload = await js(`[...document.querySelectorAll('.items[aria-label="Favorites"] .item-name')].map((e) => e.textContent)`);
      await click('.items[aria-label="Favorites"] .star-btn', 0);
      out.favoritesSectionAfterUnstar = await js(`!!document.querySelector('.items[aria-label="Favorites"]')`);

      // 5. Single click selects only; double-click opens one; the row's Open does the same.
      let n0 = (await log()).length;
      await click('.items[aria-label="All items"] .item-main', 3);
      out.singleClick = { selected: await js(`document.querySelectorAll('.items[aria-label="All items"] .item')[3].classList.contains('selected')`), opened: (await log()).length - n0 };
      n0 = (await log()).length;
      await dblclick('.items[aria-label="All items"] .item-main', 3);
      const dbl = (await log()).slice(n0);
      out.doubleClick = { opened: dbl.length, item: ws.items.find((i) => i.id === dbl[0]?.id)?.name, expected: ws.items[3].name };
      n0 = (await log()).length;
      await click('.items[aria-label="All items"] .item-actions .btn-sm', 4);
      const viaButton = (await log()).slice(n0);
      out.openButton = { opened: viaButton.length, item: ws.items.find((i) => i.id === viaButton[0]?.id)?.name, expected: ws.items[4].name };

      // 6. Rename with the pencil (a real file), persists, still opens, file untouched.
      const fileIndex = 10; // first temp file
      await click(`.items[aria-label="All items"] [aria-label="Rename ${ws.items[fileIndex].name}"]`);
      await type('Script draft');
      key('Return');
      await sleep(500);
      await shot('v2-4-renamed.png');
      await js('location.reload()').catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(900);
      const after = (await state()).workspaces.find((w) => w.id === ws.id).items[fileIndex];
      out.rename = { name: after.name, targetUnchanged: after.target === ws.items[fileIndex].target };
      await click('.grid .card .card-head', idx, 600);
      out.rename.shownInList = await js(`[...document.querySelectorAll('.items[aria-label="All items"] .item-name')].some((e) => e.textContent === 'Script draft')`);
      n0 = (await log()).length;
      await dblclick('.items[aria-label="All items"] .item-main', fileIndex);
      const rl = (await log()).slice(n0);
      out.rename.stillOpens = rl.length === 1 && rl[0].id === after.id;
      out.rename.fileOnDiskUntouched = before.every((b) => fs.existsSync(b.f) && fs.readFileSync(b.f, 'utf8') === b.text && fs.statSync(b.f).mtimeMs === b.mtime);
      await click('.drawer .btn-primary');
      await click('.grid .card [aria-label="Select items to open"]', idx);
      out.rename.shownInChecklist = await js(`[...document.querySelectorAll('.dialog.picker .win-app')].some((e) => e.textContent.startsWith('Script draft'))`);
      key('Escape');
      await sleep(300);

      // 8. Look: accessibility scan (light) on the desk, the workspace view and the checklist.
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      const runAxe = async () => { await js(axe + ';0'); return js(`axe.run(document, { resultTypes: ['violations'] }).then((r) => r.violations.map((v) => ({ id: v.id, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) })))`); };
      out.axeDesk = await runAxe();
      await click('.grid .card .card-head', idx, 600);
      out.axeWorkspaceView = await runAxe();
      await click('.drawer .btn-primary');
      await click('.grid .card [aria-label="Select items to open"]', idx);
      out.axeChecklist = await runAxe();
      await shot('v2-5-desk.png');
    } catch (e) { out.error = String(e && e.stack || e); }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
