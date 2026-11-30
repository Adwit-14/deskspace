// Development check of the UI update in the real window, with real mouse and keyboard input:
// search, list view, context menu, duplicate, delete + undo, move, carousel, dark theme, missing items,
// plus an axe accessibility scan in light and dark. Writes screenshots to test-output/.
'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const out = {};
    const dir = path.join(__dirname, '..', 'test-output');
    fs.mkdirSync(dir, { recursive: true });
    const js = (s) => win.webContents.executeJavaScript(s);
    // Wait for two painted frames first, so the capture shows the current state (not the previous one).
    const shot = async (name) => {
      await js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      await sleep(250);
      fs.writeFileSync(path.join(dir, name), (await win.webContents.capturePage()).toPNG());
    };
    const at = (sel, nth = 0) => js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + Math.min(r.width / 2, 60)), y: Math.round(r.y + r.height / 2) }; })()`);
    const click = async (sel, { button = 'left', nth = 0 } = {}) => {
      const c = await at(sel, nth);
      if (!c) throw new Error('not found: ' + sel);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      win.webContents.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button, clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button, clickCount: 1 });
      await sleep(400);
    };
    const clickMenu = async (label) => {
      const i = await js(`[...document.querySelectorAll('.context-menu button')].findIndex((b) => b.textContent.trim() === ${JSON.stringify(label)})`);
      if (i < 0) throw new Error('menu item missing: ' + label);
      await click('.context-menu button', { nth: i });
    };
    const names = () => js(`[...document.querySelectorAll('.grid .card .card-name, .ws-list .card-name')].map((e) => e.textContent)`);
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const runAxe = async () => {
      await js(axe + ';0');
      return js(`axe.run(document, { resultTypes: ['violations'] }).then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) })))`);
    };
    try {
      win.setSize(1280, 800); win.show(); win.focus();
      const day = 3600 * 1000;
      await js(`(async () => { const d = window.deskspace;
        const mk = async (name, color, icon, opened, items) => { const ws = await d.createWorkspace({ name, color, icon }); await d.addItems(ws.id, items); const st = await d.getState(); const w = st.workspaces.find((x) => x.id === ws.id); await d.deleteWorkspace(ws.id); await d.restoreWorkspace({ ...w, lastOpenedAt: opened }, 99); };
        await mk('Fellowship task', 'amber', 'briefcase', Date.now() - ${2 * day}, [{ type: 'link', target: 'https://www.figma.com/file/abc' }, { type: 'file', target: 'C:\\\\nowhere\\\\gone-notes.md' }]);
        await mk('Amble case study', 'teal', 'palette', Date.now() - ${5 * 60000}, [{ type: 'link', target: 'https://www.are.na/board' }]);
        await mk('Kya Scene Tha', 'clay', 'film', Date.now() - ${3 * day}, [{ type: 'link', target: 'https://studio.youtube.com/' }]);
        await d.setSettings({ theme: 'light' });
        sessionStorage.setItem('deskspace-intro-shown', '1'); location.reload(); })()`).catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(900);
      out.cards = await names();
      out.heroOrder = await js(`[...document.querySelectorAll('.hero h2')].map((e) => e.textContent)`);
      out.missingChip = await js(`document.querySelector('.status-chip.warn')?.textContent || null`);
      out.statusLine = await js(`document.querySelector('.page-head p').textContent`);
      await shot('ui-1-light.png');

      // Carousel: next arrow moves to the second recent workspace.
      await click('[aria-label="Next workspace"]');
      await sleep(500);
      out.carouselSelected = await js(`document.querySelector('.hero-dot[aria-selected="true"]').getAttribute('aria-label')`);

      // Search with real typing.
      await click('.search input');
      for (const ch of 'kya') { win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(30); }
      await sleep(300);
      out.searchKya = await names();
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      await sleep(300);
      out.afterEscape = (await names()).length;

      // List view and back.
      await click('.segmented [aria-label="List"]');
      out.listRows = await js(`document.querySelectorAll('.ws-row').length`);
      await shot('ui-2-list.png');
      await click('.segmented [aria-label="Cards"]');

      // Context menu on a card: Duplicate.
      await click('.grid .card', { button: 'right', nth: 1 });
      out.menuItems = await js(`[...document.querySelectorAll('.context-menu button')].map((b) => b.textContent.trim())`);
      await shot('ui-3-context-menu.png');
      await clickMenu('Duplicate');
      await sleep(500);
      out.afterDuplicate = await names();

      // Delete via the menu, then Undo from the toast.
      await click('.grid .card', { button: 'right', nth: 2 });
      await clickMenu('Delete');
      await sleep(500);
      out.afterDelete = await names();
      await click('.toast .toast-action');
      await sleep(600);
      out.afterUndo = await names();

      // Move down via the menu.
      await click('.grid .card', { button: 'right', nth: 0 });
      await clickMenu('Move down');
      await sleep(500);
      out.afterMoveDown = await names();

      // Editor: icon picker, missing item row, links switch.
      await click('.grid .card .card-head', { nth: 1 });
      await sleep(500);
      out.editor = await js(`({ icons: document.querySelectorAll('.icon-choice').length, missingRows: document.querySelectorAll('.item.is-missing').length, findIt: !!document.querySelector('[aria-label^="Find it"]'), linksSwitch: !!document.querySelector('[aria-label="Open links together in a new window"]') })`);
      await shot('ui-4-editor.png');
      out.axeEditorLight = await runAxe();
      await click('.drawer .btn-primary');

      out.axeDeskLight = await runAxe();

      // Dark theme through Settings with real clicks.
      await click('.side-settings');
      await click('.segmented [aria-label="Dark"]');
      await sleep(400);
      out.themeAttr = await js(`document.documentElement.dataset.theme`);
      out.axeSettingsDark = await runAxe();
      await click('.drawer [aria-label="Close"]');
      await sleep(400);
      await shot('ui-5-dark.png');
      out.axeDeskDark = await runAxe();
      await click('.grid .card', { button: 'right', nth: 0 });
      await shot('ui-6-dark-menu.png');
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      out.persistedSettings = await js(`window.deskspace.getState().then((s) => s.settings)`);
    } catch (e) { out.error = String(e && e.stack || e); }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
