// Windows-only development test of Minimize / Restore through the real IPC, with real windows.
// The harness (not Deskspace) starts an Edge window and Character Map, and at the end closes Character Map
// by its own process id to test the "window gone" path. Deskspace itself never closes anything.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const exec = (js) => win.webContents.executeJavaScript(`(async () => { const d = window.deskspace; ${js} })()`);
    const out = {};
    let charmap;
    try {
      await exec(`await d.setSettings({ thumbnails: true });`);
      const wsId = await exec(`const ws = await d.createWorkspace({ name: 'Isolation test' });
        await d.addItems(ws.id, [{ type: 'file', target: ${JSON.stringify(path.join(app.getPath('temp'), 'ds-missing.txt'))} }]);
        return ws.id;`);
      const otherId = await exec(`return (await d.createWorkspace({ name: 'Project B' })).id;`);
      out.beforeAll = await exec(`return (await d.listWindows(${JSON.stringify(wsId)})).windows.map((w) => ({ id: w.id, min: w.minimized }));`);

      // Open workspace, then while it is "running" two windows appear: the target and an unrelated one.
      await exec(`await d.openWorkspace(${JSON.stringify(wsId)}, 'all');`);
      spawn('cmd.exe', ['/c', 'start', '""', 'msedge', '--new-window', 'https://example.com/'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      charmap = spawn('charmap.exe', [], { detached: true, stdio: 'ignore' });
      charmap.unref();
      await sleep(7000);

      const listing = await exec(`return await d.listWindows(${JSON.stringify(wsId)});`);
      out.status = listing.status;
      out.ownWindowListed = listing.windows.some((w) => /^Deskspace$/.test(w.title));
      out.preChecked = 'n/a (picker starts with nothing ticked; selection lives only in the UI)';
      const edge = listing.windows.find((w) => /Example Domain/.test(w.title));
      const cm = listing.windows.find((w) => /Character Map/i.test(w.title));
      out.hints = listing.windows.filter((w) => w.hint).map((w) => ({ app: w.appName, hint: w.hint, isTarget: w === edge, isUnrelated: w === cm }));
      out.thumbnails = { anyThumb: listing.windows.some((w) => !!w.thumbnail), edgeThumb: !!edge?.thumbnail };
      if (!edge || !cm) throw new Error('test windows did not appear: edge=' + !!edge + ' charmap=' + !!cm);

      // Person ticks only the Edge window and asks to remember it.
      out.minimize = await exec(`return await d.minimizeWindows(${JSON.stringify(wsId)}, [${JSON.stringify(edge.id)}], true);`);
      await sleep(300);
      const after = await exec(`return (await d.listWindows(${JSON.stringify(otherId)})).windows;`);
      const byId = new Map(after.map((w) => [w.id, w]));
      out.edgeMinimized = byId.get(edge.id)?.minimized === true;
      out.charmapUntouched = byId.get(cm.id)?.minimized === false;
      out.otherWindowsChanged = out.beforeAll.filter((b) => byId.has(b.id) && byId.get(b.id).minimized !== b.min).length;
      out.counts = await exec(`return await d.minimizedCounts();`);
      const relist = await exec(`return (await d.listWindows(${JSON.stringify(wsId)})).windows;`);
      out.rememberedSuggestion = relist.filter((w) => w.hint === 'remembered').map((w) => w.appName);
      out.rememberedIsTicked = 'never: hints only';

      out.restore = await exec(`return await d.restoreWindows(${JSON.stringify(wsId)});`);
      await sleep(300);
      const afterRestore = await exec(`return (await d.listWindows(${JSON.stringify(wsId)})).windows;`);
      out.edgeRestored = afterRestore.find((w) => w.id === edge.id)?.minimized === false;

      // Gone path: minimize Character Map, harness closes it, then Restore must skip it.
      out.minimizeCharmap = await exec(`return await d.minimizeWindows(${JSON.stringify(wsId)}, [${JSON.stringify(cm.id)}], false);`);
      process.kill(charmap.pid);
      await sleep(800);
      out.restoreAfterClose = await exec(`return await d.restoreWindows(${JSON.stringify(wsId)});`);
      out.stale = await exec(`return await d.minimizeWindows(${JSON.stringify(wsId)}, ['123456789'], false);`);
    } catch (e) {
      out.error = String(e && e.stack || e);
      try { if (charmap) process.kill(charmap.pid); } catch { /* already gone */ }
    }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
