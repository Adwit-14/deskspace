// Development test of the photo frame through the real IPC: save, read back after "restart", reject bad data,
// remove, and camera detection. The camera is started for under a second only if one exists, then released.
'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const exec = (js) => win.webContents.executeJavaScript(`(async () => { const d = window.deskspace; ${js} })()`);
    const out = {};
    try {
      const jpeg = await exec(`const c = document.createElement('canvas'); c.width = 800; c.height = 1000;
        const x = c.getContext('2d'); x.fillStyle = '#E8923A'; x.fillRect(0, 0, 800, 1000); return c.toDataURL('image/jpeg', 0.88);`);
      out.saved = await exec(`return await d.savePhoto(${JSON.stringify(jpeg)});`);
      const file = path.join(app.getPath('userData'), 'data', 'photo.jpg');
      out.fileOnDisk = fs.existsSync(file) && fs.statSync(file).size > 0;
      out.readBack = (await exec(`return await d.getPhoto();`))?.startsWith('data:image/jpeg;base64,');
      out.stateHasPhoto = !!(await exec(`return (await d.getState()).photo;`));
      out.rejectsPng = await exec(`try { await d.savePhoto('data:image/png;base64,iVBORw0KGgo='); return false; } catch { return true; }`);
      out.rejectsGarbage = await exec(`try { await d.savePhoto('data:image/jpeg;base64,AAAA'); return false; } catch { return true; }`);
      const { sniff } = require('../electron/photo.cjs');
      out.heicDetected = sniff(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(8)])) === 'image/heic';
      await exec(`await d.removePhoto();`);
      out.removed = !fs.existsSync(file) && !(await exec(`return (await d.getState()).photo;`));
      out.cameraOsStatus = await exec(`return await d.cameraAccess(false);`);
      out.camera = await exec(`
        const devs = await navigator.mediaDevices.enumerateDevices();
        const n = devs.filter((x) => x.kind === 'videoinput').length;
        if (!n) return { cameras: 0, state: 'none' };
        try {
          const s = await navigator.mediaDevices.getUserMedia({ video: true });
          const live = s.getVideoTracks()[0].readyState;
          s.getTracks().forEach((t) => t.stop());
          return { cameras: n, state: 'granted', track: live, releasedTrack: s.getVideoTracks()[0].readyState };
        } catch (e) { return { cameras: n, state: 'error', name: e.name }; }`);
      out.micRefused = await exec(`try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return false; } catch (e) { return e.name; }`);
    } catch (e) { out.error = String(e && e.stack || e); }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
