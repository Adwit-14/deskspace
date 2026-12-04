// v3 checks in the real window with real mouse input: Share as zip (packing scene, ring, done state, a zip that
// unzips with every file), Import of that zip, the card-to-panel morph, and the hover tilt + light.
// run-smoke.cjs passes DESKSPACE_SHARE_OUT / DESKSPACE_IMPORT_ZIP / DESKSPACE_IMPORT_DIR so no native picker is needed.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');
const { execFileSync } = require('child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const out = {};
    const shots = path.join(__dirname, '..', 'test-output');
    fs.mkdirSync(shots, { recursive: true });
    const js = (s) => win.webContents.executeJavaScript(s);
    const shot = async (name) => {
      await js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      fs.writeFileSync(path.join(shots, name), (await win.webContents.capturePage()).toPNG());
    };
    const at = (sel, nth = 0, dx) => js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + ${dx == null ? 'Math.min(r.width / 2, 60)' : dx}), y: Math.round(r.y + r.height / 2) }; })()`);
    const click = async (sel, { nth = 0, button = 'left', wait = 400 } = {}) => {
      const c = await at(sel, nth);
      if (!c) throw new Error('not found: ' + sel);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      win.webContents.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button, clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button, clickCount: 1 });
      await sleep(wait);
    };
    const clickMenu = async (label) => {
      const i = await js(`[...document.querySelectorAll('.context-menu button')].findIndex((b) => b.textContent.trim() === ${JSON.stringify(label)})`);
      if (i < 0) throw new Error('menu item missing: ' + label);
      await click('.context-menu button', { nth: i });
    };
    try {
      win.setSize(1280, 820); win.show(); win.focus();
      const src = process.env.DESKSPACE_V3_SRC;
      // A real project: a footage folder of 24 x 1.5 MB files (incompressible, so packing takes a moment), notes, a link.
      const footage = path.join(src, 'Footage');
      fs.mkdirSync(path.join(footage, 'day 2'), { recursive: true });
      for (let n = 0; n < 24; n++) fs.writeFileSync(path.join(footage, n < 12 ? '' : 'day 2', `clip-${n}.bin`), crypto.randomBytes(1.5 * 1024 * 1024));
      const notes = path.join(src, 'notes.md');
      fs.writeFileSync(notes, '# Shot list');
      const before = fs.readFileSync(notes, 'utf8');
      await js(`(async () => { const d = window.deskspace;
        const ws = await d.createWorkspace({ name: 'Kya Scene Tha', color: 'clay', icon: 'film' });
        await d.addItems(ws.id, [{ type: 'folder', target: ${JSON.stringify(footage)} }, { type: 'file', target: ${JSON.stringify(notes)} }, { type: 'link', target: 'https://studio.youtube.com/' }]);
        await d.setSettings({ theme: 'light' });
        sessionStorage.setItem('deskspace-intro-shown', '1'); location.reload(); })()`).catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(1000);

      // Tilt + light: hover the right side of the card.
      const card = await at('.grid .card', 0, 'r.width * 0.85');
      for (let k = 0; k < 6; k++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: card.x + k, y: card.y - 30 }); await sleep(40); }
      await sleep(350);
      out.tilt = await js(`(() => { const c = document.querySelector('.grid .card'); return { ry: c.style.getPropertyValue('--ry'), rx: c.style.getPropertyValue('--rx'), transform: getComputedStyle(c).transform.slice(0, 40), lightOpacity: getComputedStyle(c.querySelector('.light')).opacity }; })()`);
      await shot('v3-1-tilt.png');

      // Card grows into the panel (View Transition) and shrinks back.
      await js(`window.__vt = 0; const o = document.startViewTransition.bind(document); document.startViewTransition = (cb) => { window.__vt++; return o(cb); }; 0`);
      await click('.grid .card .card-head', { wait: 120 });
      await shot('v3-2-morph-mid.png');
      await sleep(600);
      out.morphOpen = await js(`({ transitions: window.__vt, drawerMorph: !!document.querySelector('.drawer.morph'), name: document.querySelector('.drawer')?.style.viewTransitionName })`);
      await click('.drawer [aria-label="Close"]', { wait: 800 });
      out.morphClose = await js(`({ transitions: window.__vt, drawerGone: !document.querySelector('.drawer'), cardName: document.querySelector('.grid .card').style.viewTransitionName })`);

      // Share as zip from the card's right-click menu.
      await click('.grid .card', { button: 'right' });
      await clickMenu('Share as zip…');
      await sleep(800);
      out.shareChoose = await js(`({ rows: [...document.querySelectorAll('.share-dialog .win-title')].map((e) => e.textContent), total: document.querySelector('.share-dialog .picker-foot .muted').textContent })`);
      await shot('v3-3-share-choose.png');
      const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      await js(axe + ';0');
      out.axeShare = await js(`axe.run(document.querySelector('.share-dialog'), { resultTypes: ['violations'] }).then((r) => r.violations.map((v) => v.id))`);
      await click('.share-dialog .picker-foot .btn-primary', { wait: 150 });
      await shot('v3-4-packing.png');
      out.packingSeen = await js(`({ scene: !!document.querySelector('.pack-scene'), chips: document.querySelectorAll('.pack-chip').length, status: document.querySelector('.share-status')?.textContent })`);
      for (let k = 0; k < 60 && !(await js(`!!document.querySelector('.pack-scene.is-done')`)); k++) await sleep(250);
      await sleep(900);
      await shot('v3-5-done.png');
      out.shareDone = await js(`({ title: document.querySelector('#share-title').textContent, status: document.querySelector('.share-status')?.textContent })`);
      const zip = process.env.DESKSPACE_SHARE_OUT;
      out.zip = { exists: fs.existsSync(zip), mb: fs.existsSync(zip) ? +(fs.statSync(zip).size / 1048576).toFixed(1) : 0, noPartFile: !fs.existsSync(zip + '.part') };
      // Unzip with the operating system's own tool (not the app's library).
      const check = path.join(path.dirname(zip), 'os-unzip');
      fs.mkdirSync(check, { recursive: true });
      execFileSync('tar', ['-xf', zip, '-C', check]);
      const root = path.join(check, 'Kya Scene Tha');
      out.osUnzip = {
        clips: fs.readdirSync(path.join(root, 'Footage')).filter((f) => f.endsWith('.bin')).length + fs.readdirSync(path.join(root, 'Footage', 'day 2')).length,
        notesSame: fs.readFileSync(path.join(root, 'notes.md'), 'utf8') === before,
        linksPage: fs.readFileSync(path.join(root, 'Links.html'), 'utf8').includes('studio.youtube.com'),
        originalsUntouched: fs.readFileSync(notes, 'utf8') === before,
      };
      await click('.share-dialog .picker-foot .btn-primary');

      // Import the zip back as a workspace.
      await click('.side-settings', { wait: 500 });
      await js(`[...document.querySelectorAll('.drawer button')].find((b) => b.textContent.startsWith('Import shared workspace')).scrollIntoView({ block: 'center' })`);
      const i = await js(`[...document.querySelectorAll('.drawer button')].findIndex((b) => b.textContent.startsWith('Import shared workspace'))`);
      await click('.drawer button', { nth: i, wait: 2500 });
      const st = await js('window.deskspace.getState()');
      const imported = st.workspaces.filter((w) => w.name === 'Kya Scene Tha')[1];
      out.import = imported ? {
        workspaces: st.workspaces.length, items: imported.items.map((x) => `${x.type}:${x.name}`), icon: imported.icon,
        filesExist: imported.items.filter((x) => x.type !== 'link').every((x) => fs.existsSync(x.target)),
        intoChosenFolder: imported.items.filter((x) => x.type !== 'link').every((x) => x.target.startsWith(process.env.DESKSPACE_IMPORT_DIR)),
        toast: await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ')`),
      } : { error: 'not imported', toast: await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ')`) };
    } catch (e) { out.error = String(e && e.stack || e); }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
