// Real mouse input (not element.click()) against every popup: the control under the pointer must be the
// control inside the popup, and clicking it must work. Catches anything covering a dialog.
'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const out = {};
    const js = (s) => win.webContents.executeJavaScript(s);
    const center = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
    const click = async (sel) => {
      const c = await center(sel);
      if (!c) throw new Error('not found: ' + sel);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
      win.webContents.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await sleep(450);
    };
    // What would a real click at the centre of `sel` hit?
    const hits = async (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'missing'; const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === e || e.contains(h) ? 'ok' : 'covered by ' + (h && h.className); })()`);
    try {
      win.setSize(1280, 800); win.show(); win.focus();
      await js(`(async () => { const d = window.deskspace; const ws = await d.createWorkspace({ name: 'Dialog test' });
        await d.addItems(ws.id, [{ type: 'link', target: 'https://example.com/' }]); sessionStorage.setItem('deskspace-intro-shown', '1'); location.reload(); })()`).catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(800);

      // Minimize picker
      await click('.card [aria-label="Minimize workspace"]');
      out.pickerOpen = !!(await js(`!!document.querySelector('.dialog.picker')`));
      await sleep(600);
      out.pickerCheckboxHit = await hits('.dialog.picker .win-row');
      out.pickerCloseHit = await hits('.dialog.picker [aria-label="Close"]');
      if (await js(`!!document.querySelector('.dialog.picker .win-row')`)) {
        await click('.dialog.picker .win-row');
        out.pickerTicksByMouse = await js(`document.querySelector('.dialog.picker .win-row input').checked`);
        await click('.dialog.picker .win-row'); // untick again; nothing gets minimized
      }
      await click('.dialog.picker [aria-label="Close"]');
      out.pickerClosedByMouse = !(await js(`!!document.querySelector('.dialog.picker')`));

      // Photo: Add photo -> Take a photo -> dialog; its buttons must be reachable.
      await click('.frame .btn');
      await click('.menu [role="menuitem"]:nth-child(2)');
      await sleep(800);
      out.photoDialogOpen = !!(await js(`!!document.querySelector('.photo-dialog')`));
      out.photoCloseHit = await hits('.photo-dialog [aria-label="Close"]');
      out.photoFootHit = await hits('.photo-dialog .picker-foot .btn, .photo-dialog .picker-body .btn');
      await click('.photo-dialog [aria-label="Close"]');
      out.photoClosedByMouse = !(await js(`!!document.querySelector('.photo-dialog')`));

      // Confirm dialog from the editor (Delete workspace -> Cancel).
      await click('.card .card-head');
      await sleep(400); // the card-to-panel morph runs ~0.4 s; clicks during a page transition are ignored
      await click('.drawer .btn-danger');
      out.confirmCancelHit = await hits('.dialog [data-autofocus]');
      await click('.dialog [data-autofocus]');
      out.confirmClosedByMouse = !(await js(`!!document.querySelector('.dialog-wrap .dialog')`));
      await click('.drawer .btn-primary');
      await sleep(400); // closing morphs the panel back into the card

      // Settings -> Delete all data confirm -> Cancel.
      await click('.side-settings');
      await click('.drawer .btn-danger');
      out.deleteAllCancelHit = await hits('.dialog [data-autofocus]');
      await click('.dialog [data-autofocus]');
      out.deleteAllClosedByMouse = !(await js(`!!document.querySelector('.dialog-wrap .dialog')`));
    } catch (e) { out.error = String(e && e.stack || e); }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
