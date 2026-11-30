// Phase 0 spike harness. `electron . --auto` runs spikes 1-4 unattended and writes results-<platform>.json.
// `electron .` opens a small window for the camera / upload spike (spike 5) and manual minimize tests.
'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, systemPreferences } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const isWin = process.platform === 'win32';
const win = isWin ? require('./winwindows') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = { platform: process.platform, arch: process.arch, electron: process.versions.electron, when: new Date().toISOString(), spikes: {} };
const log = (...a) => console.log('[spike]', ...a);

function ownPids() {
  return app.getAppMetrics().map((m) => m.pid);
}

async function spikeOpen(dir) {
  const a = path.join(dir, 'ProjectA-notes.txt');
  const b = path.join(dir, 'ProjectB-notes.txt');
  const folder = path.join(dir, 'ProjectA-folder');
  const missing = path.join(dir, 'does-not-exist.txt');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(a, 'Project A notes\n');
  fs.writeFileSync(b, 'Project B notes\n');
  fs.writeFileSync(path.join(folder, 'export.txt'), 'x');
  const out = {};
  out.fileA = await shell.openPath(a);
  out.folderA = await shell.openPath(folder);
  out.missingFile = await shell.openPath(missing);
  if (process.argv.includes('--link')) {
    try { await shell.openExternal('https://example.com/'); out.link = ''; } catch (e) { out.link = String(e); }
  } else out.link = 'skipped (run with --link)';
  return { out, paths: { a, b, folder } };
}

async function runAuto() {
  const dir = path.join(app.getPath('temp'), 'deskspace-spike');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  // Spike 2: listing
  const t0 = Date.now();
  const before = win.listWindows(ownPids());
  results.spikes.list = { ok: true, count: before.length, ms: Date.now() - t0, selfElevated: win.selfElevated(),
    sample: before.map((w) => ({ app: w.appName, cls: w.className, elevated: w.elevated })) };
  const icon = before.find((w) => w.exePath);
  if (icon) {
    try { const img = await app.getFileIcon(icon.exePath, { size: 'normal' }); results.spikes.list.iconOk = !img.isEmpty(); } catch (e) { results.spikes.list.iconOk = String(e); }
  }
  const beforeIds = new Set(before.map((w) => w.id));

  // Spike 1: open file, folder, (link), missing file. Mid-open, an unrelated window appears (acceptance isolation test).
  const opened = await spikeOpen(dir);
  const unrelated = path.join(dir, 'Unrelated.txt');
  fs.writeFileSync(unrelated, 'unrelated\n');
  spawn('notepad.exe', [unrelated], { detached: true, stdio: 'ignore' }).unref();
  await sleep(400);
  await shell.openPath(opened.paths.b);
  results.spikes.open = opened.out;
  await sleep(3500);

  const after = win.listWindows(ownPids());
  const recent = after.filter((w) => !beforeIds.has(w.id));
  results.spikes.open.newWindows = recent.map((w) => ({ app: w.appName, cls: w.className, title: w.title }));

  // Spike 3/4: "person ticks" only Project A windows. Simulated tick = title contains ProjectA.
  const ticked = after.filter((w) => /ProjectA/i.test(w.title));
  const untouched = after.filter((w) => !/ProjectA/i.test(w.title));
  const minRes = [];
  for (const w of ticked) minRes.push({ app: w.appName, title: w.title, ...(await win.minimize(w)) });
  await sleep(300);
  const check = win.listWindows(ownPids());
  const byId = new Map(check.map((w) => [w.id, w]));
  const collateral = untouched.filter((w) => !w.minimized && byId.get(w.id)?.minimized).map((w) => ({ app: w.appName, title: w.title }));
  results.spikes.minimize = { ticked: ticked.length, results: minRes, collateralMinimized: collateral,
    note: 'Notepad and Explorer may merge files/folders into tabs of one window: then a "ProjectA" window may also hold other work.' };

  // Restore
  const resRes = [];
  for (const w of ticked) resRes.push({ app: w.appName, ...(await win.restore(w)) });
  results.spikes.restore = resRes;

  // Revalidation of a non-existent window
  results.spikes.revalidateGone = win.revalidate({ id: '1', pid: 0, startTime: '0' });

  const out = path.join(__dirname, `results-${process.platform}.json`);
  fs.writeFileSync(out, JSON.stringify(results, null, 2));
  log('wrote', out);
  app.quit();
}

function createUi() {
  const w = new BrowserWindow({ width: 900, height: 720, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  w.loadFile('index.html');
}

ipcMain.handle('list', () => (win ? win.listWindows(ownPids()) : { error: 'not implemented on ' + process.platform }));
ipcMain.handle('minimize', (_e, snaps) => Promise.all(snaps.map((s) => win.minimize(s))));
ipcMain.handle('restore', (_e, snaps) => Promise.all(snaps.map((s) => win.restore(s))));
ipcMain.handle('cameraStatus', () => (process.platform === 'darwin' || isWin) && systemPreferences.getMediaAccessStatus ? systemPreferences.getMediaAccessStatus('camera') : 'n/a');
ipcMain.handle('pickImage', async () => {
  const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic'] }] });
  if (r.canceled) return null;
  const p = r.filePaths[0];
  return { path: p, dataUrl: 'data:image/' + path.extname(p).slice(1).replace('jpg', 'jpeg') + ';base64,' + fs.readFileSync(p).toString('base64') };
});

app.whenReady().then(() => (process.argv.includes('--auto') ? runAuto().catch((e) => { console.error(e); app.exit(1); }) : createUi()));
app.on('window-all-closed', () => app.quit());
