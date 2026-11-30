// Development smoke test: drives the real preload API inside the real window, writes smoke-result.json, quits.
// Run: npm run smoke  (uses a throwaway data folder; opens one temporary folder in File Explorer).
'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'deskspace-smoke-'));
    const folder = path.join(tmp, 'Footage');
    fs.mkdirSync(folder);
    const missing = path.join(tmp, 'gone.txt');
    const js = `(async () => {
      const d = window.deskspace, out = {};
      out.cardsBefore = document.querySelectorAll('.card').length;
      const ws = await d.createWorkspace({ name: 'Smoke test' });
      const add = await d.addItems(ws.id, [
        { type: 'folder', target: ${JSON.stringify(folder)} },
        { type: 'file', target: ${JSON.stringify(missing)} },
        { type: 'link', target: 'javascript:alert(1)' },
      ]);
      out.added = add.added; out.rejected = add.rejected;
      out.icon = !!(await d.iconFor(${JSON.stringify(folder)}));
      out.first = await d.openWorkspace(ws.id, 'all');
      out.status = await d.openStatus(ws.id);
      out.missingRun = await d.openWorkspace(ws.id, 'missing');
      out.state = (await d.getState()).workspaces.map((w) => ({ name: w.name, items: w.items.length }));
      await document.fonts.ready; await Promise.all(['600 20px Sora','400 14px Manrope','500 14px Manrope'].map((q) => document.fonts.load(q))); out.fonts = { sora600: document.fonts.check('600 20px Sora'), manrope400: document.fonts.check('400 14px Manrope'), manrope500: document.fonts.check('500 14px Manrope'), loaded: [...document.fonts].filter((f) => f.status === 'loaded').length };
      return out;
    })()`;
    let result;
    try { result = await win.webContents.executeJavaScript(js); } catch (e) { result = { error: String(e) }; }
    // Restart check: re-read the data file from disk.
    const { Store } = require('../electron/store.cjs');
    result.afterRestart = new Store(path.join(app.getPath('userData'), 'data')).data.workspaces.map((w) => w.name);
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(result, null, 2));
    app.quit();
  });
};
