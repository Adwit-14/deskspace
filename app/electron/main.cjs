'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, systemPreferences, nativeTheme, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');
const { Store, TAGS, ICONS } = require('./store.cjs');
const opener = require('./opener.cjs');
const minimizer = require('./minimizer.cjs');
const photo = require('./photo.cjs');
const share = require('./share.cjs');

const DEV_URL = process.env.DESKSPACE_DEV_URL; // set by scripts/dev.mjs
let store;
let mainWindow;

// Smoke test mode (development only): separate data folder, scripted run, then quit.
const SMOKE = !app.isPackaged && process.env.DESKSPACE_SMOKE;
if (SMOKE) app.setPath('userData', SMOKE);
else if (!app.requestSingleInstanceLock()) app.quit();

const dataDir = () => path.join(app.getPath('userData'), 'data');

// Errors are written to a local log file (never sent anywhere) so problems can be diagnosed.
function logError(where, err) {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'deskspace.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.renameSync(file, file + '.old');
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${where}: ${(err && err.stack) || err}\n`);
  } catch { /* logging must never crash the app */ }
}
process.on('uncaughtException', (e) => logError('main', e));
process.on('unhandledRejection', (e) => logError('main (promise)', e));

// Light / dark: follows Settings (system, light or dark). The OS window controls follow too.
function applyTheme() {
  nativeTheme.themeSource = store?.data.settings.theme || 'system';
  const dark = nativeTheme.shouldUseDarkColors;
  if (mainWindow && process.platform === 'win32') {
    try { mainWindow.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#F2EDE4' : '#1B1A17', height: 40 }); } catch { /* older Windows */ }
  }
  mainWindow?.setBackgroundColor(dark ? '#161513' : '#F4EFE6');
}

/** Which file and folder items no longer exist (or changed type), per workspace. */
function missingItems() {
  const out = {};
  for (const ws of store.data.workspaces) {
    const miss = ws.items.filter((i) => {
      if (i.type === 'link') return false;
      try { const st = fs.statSync(i.target); return i.type === 'folder' ? !st.isDirectory() : st.isDirectory(); } catch { return true; }
    }).map((i) => i.id);
    if (miss.length) out[ws.id] = miss;
  }
  return out;
}
const findItem = (wsId, itemId) => store.find(wsId)?.items.find((i) => i.id === itemId);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 880,
    minHeight: 600,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#161513' : '#F4EFE6',
    show: false,
    // Clean, Apple-like chrome: content runs to the top edge; the OS keeps its own window controls.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 24, y: 24 } } : {}),
    ...(process.platform === 'win32' ? { titleBarOverlay: { color: '#00000000', symbolColor: '#1B1A17', height: 40 } } : {}),
    title: 'Deskspace',
    icon: path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  mainWindow.removeMenu();
  mainWindow.once('ready-to-show', () => { applyTheme(); mainWindow.show(); });
  mainWindow.on('focus', () => mainWindow.webContents.send('app:focus'));
  mainWindow.webContents.on('render-process-gone', (_e, d) => logError('renderer gone', d.reason));
  // The UI never navigates away or opens its own windows. Links always go to the OS.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (e, url) => { if (url !== mainWindow.webContents.getURL()) e.preventDefault(); });
  if (DEV_URL) mainWindow.loadURL(DEV_URL);
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function stateForUi() {
  return { ...store.snapshot(), dataPath: dataDir(), tags: TAGS, icons: ICONS, platform: process.platform, recovered: store.recovered };
}

const iconCache = new Map();
async function iconFor(p) {
  if (iconCache.has(p)) return iconCache.get(p);
  let url = null;
  try {
    const img = await app.getFileIcon(p, { size: 'normal' });
    url = img.isEmpty() ? null : img.toDataURL();
  } catch { url = null; }
  iconCache.set(p, url);
  return url;
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    if (e.senderFrame?.url && mainWindow && e.sender !== mainWindow.webContents) throw new Error('Unknown sender');
    try { return await fn(...args); } catch (err) { logError(channel, err); throw err; }
  });
}

function registerIpc() {
  handle('state:get', () => stateForUi());
  handle('workspace:create', (opts) => store.createWorkspace(opts));
  handle('workspace:update', (wsId, patch) => store.updateWorkspace(wsId, patch));
  handle('workspace:delete', (wsId) => { store.deleteWorkspace(wsId); minimizer.forget(wsId); return true; });
  handle('workspace:reorder', (ids) => { store.reorderWorkspaces(ids); return true; });
  handle('workspace:duplicate', (wsId) => store.duplicateWorkspace(wsId));
  handle('workspace:restore', (ws, index) => store.restoreWorkspace(ws, index));
  handle('items:missing', () => missingItems());
  handle('item:reveal', (wsId, itemId) => {
    const it = findItem(wsId, itemId);
    if (!it || it.type === 'link') return false;
    shell.showItemInFolder(it.target);
    return true;
  });
  handle('item:copy', (wsId, itemId) => { const it = findItem(wsId, itemId); if (!it) return false; clipboard.writeText(it.target); return true; });
  handle('data:export', async () => {
    const r = await dialog.showSaveDialog(mainWindow, { title: 'Export workspaces', defaultPath: `Deskspace workspaces ${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'Deskspace export', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, JSON.stringify(store.exportData(), null, 2));
    return { ok: true, count: store.data.workspaces.length, file: r.filePath };
  });
  handle('data:import', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { title: 'Import workspaces', properties: ['openFile'], filters: [{ name: 'Deskspace export', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    try {
      if (fs.statSync(r.filePaths[0]).size > 5 * 1024 * 1024) return { error: 'too-big' };
      return { ok: true, ...store.importData(JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'))), state: stateForUi() };
    } catch (e) { return { error: e.message === 'not-deskspace' ? 'not-deskspace' : 'unreadable' }; }
  });
  handle('log:error', (where, msg) => { logError('ui ' + String(where).slice(0, 60), String(msg).slice(0, 4000)); return true; });
  handle('items:add', (wsId, drafts) => store.addItems(wsId, drafts));
  handle('items:pick', async (kind) => {
    const r = await dialog.showOpenDialog(mainWindow, {
      title: kind === 'folder' ? 'Choose folders' : 'Choose files',
      properties: kind === 'folder' ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'],
    });
    return r.canceled ? [] : r.filePaths;
  });
  handle('items:classify', (paths) => {
    const fs = require('fs');
    return (paths || []).filter((p) => typeof p === 'string' && path.isAbsolute(p)).map((p) => {
      try { return { target: p, type: fs.statSync(p).isDirectory() ? 'folder' : 'file' }; } catch { return null; }
    }).filter(Boolean);
  });
  handle('icon:get', (p) => (typeof p === 'string' && path.isAbsolute(p) ? iconFor(p) : null));
  handle('open:status', (wsId) => { const ws = store.find(wsId); return ws ? opener.sessionStatus(ws) : null; });
  handle('open:workspace', async (wsId, mode, ids) => {
    const ws = store.find(wsId);
    if (!ws) throw new Error('Workspace not found');
    const watched = await minimizer.noteOpen(ws.id); // windows that appear now belong to this workspace (for Minimize)
    const results = await opener.openWorkspace(ws, ['missing', 'selected'].includes(mode) ? mode : 'all', {
      ids: Array.isArray(ids) ? ids.filter((i) => typeof i === 'string') : [],
      onProgress: (p) => mainWindow?.webContents.send('open:progress', { wsId: ws.id, ...p }),
    });
    watched();
    if (results.some((x) => x.ok)) store.markOpened(ws.id);
    return results;
  });
  handle('open:cancel', (wsId) => { opener.cancel(wsId); return true; });

  // Share a workspace as a .zip; import a shared .zip.
  let shareCancelled = false;
  const sharedFiles = new Set(); // zips made in this session (the only files "Show in folder" may reveal)
  handle('share:scan', (wsId) => { const ws = store.find(wsId); if (!ws) throw new Error('Workspace not found'); return share.scan(ws); });
  handle('share:pack', async (wsId, ids) => {
    const ws = store.find(wsId);
    if (!ws || !Array.isArray(ids)) throw new Error('Bad request');
    const r = SMOKE && process.env.DESKSPACE_SHARE_OUT ? { filePath: process.env.DESKSPACE_SHARE_OUT } // dev tests only
      : await dialog.showSaveDialog(mainWindow, {
        title: `Share ${ws.name}`,
        defaultPath: path.join(app.getPath('desktop'), `${share.safeName(ws.name)}.zip`),
        filters: [{ name: 'Zip archive', extensions: ['zip'] }],
      });
    if (r.canceled || !r.filePath) return { canceled: true };
    shareCancelled = false;
    const out = /\.zip$/i.test(r.filePath) ? r.filePath : `${r.filePath}.zip`;
    const res = await share.pack(ws, ids.filter((i) => typeof i === 'string'), out, {
      onProgress: (p) => mainWindow?.webContents.send('share:progress', { wsId, ...p }),
      isCancelled: () => shareCancelled,
    });
    if (res.ok) sharedFiles.add(res.file);
    return res;
  });
  handle('share:cancel', () => { shareCancelled = true; return true; });
  handle('share:reveal', (file) => { if (sharedFiles.has(file)) shell.showItemInFolder(file); return true; });
  handle('share:import', async () => {
    const dev = SMOKE && process.env.DESKSPACE_IMPORT_ZIP; // dev tests only
    const pickZip = dev ? { filePaths: [process.env.DESKSPACE_IMPORT_ZIP] }
      : await dialog.showOpenDialog(mainWindow, { title: 'Import a shared workspace', properties: ['openFile'], filters: [{ name: 'Zip archive', extensions: ['zip'] }] });
    if (pickZip.canceled || !pickZip.filePaths[0]) return { canceled: true };
    const pickDir = dev ? { filePaths: [process.env.DESKSPACE_IMPORT_DIR] } : await dialog.showOpenDialog(mainWindow, {
      title: 'Where should its files go?', buttonLabel: 'Unzip here',
      defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'],
    });
    if (pickDir.canceled || !pickDir.filePaths[0]) return { canceled: true };
    const r = await share.importShared(pickZip.filePaths[0], pickDir.filePaths[0], {
      onProgress: (p) => mainWindow?.webContents.send('share:progress', { wsId: 'import', ...p }),
    });
    if (!r.ok) return r;
    const added = store.importData({ app: 'Deskspace', workspaces: [r.workspace] });
    return { ok: true, folder: r.folder, name: r.workspace.name, items: added.items, state: stateForUi() };
  });
  handle('windows:autoMinimize', (wsId) => { const ws = store.find(wsId); if (!ws) throw new Error('Workspace not found'); return minimizer.autoMinimize(ws); });
  handle('windows:status', (prompt) => minimizer.status(!!prompt));
  handle('windows:list', (wsId) => {
    const ws = store.find(wsId);
    if (!ws) throw new Error('Workspace not found');
    return minimizer.pickerData(ws, { withThumbnails: store.data.settings.thumbnails });
  });
  handle('windows:minimize', (wsId, ids, remember) => {
    const ws = store.find(wsId);
    if (!ws || !Array.isArray(ids)) throw new Error('Bad request');
    return minimizer.minimize(ws, ids.filter((i) => typeof i === 'string').slice(0, 200), !!remember, store);
  });
  handle('windows:restore', (wsId) => { const ws = store.find(wsId); if (!ws) throw new Error('Workspace not found'); return minimizer.restore(ws); });
  handle('windows:minimizedCounts', () => minimizer.allMinimizedCounts());
  handle('windows:openAccessibilitySettings', () => {
    if (process.platform === 'darwin') {
      systemPreferences.isTrustedAccessibilityClient(true);
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    }
    return true;
  });
  handle('photo:pick', () => photo.pick(mainWindow));
  handle('photo:get', () => photo.get(dataDir(), store.data.photo));
  handle('photo:save', (dataUrl) => { store.data.photo = photo.save(dataDir(), dataUrl); store.save(); return store.data.photo; });
  handle('photo:remove', () => { photo.remove(dataDir()); store.data.photo = null; store.save(); return true; });
  handle('camera:access', (ask) => photo.cameraAccess(!!ask));
  handle('workspace:forgetRemembered', (wsId) => store.updateWorkspace(wsId, { remembered: [] }));
  handle('open:item', (wsId, itemId) => {
    const ws = store.find(wsId);
    const item = ws?.items.find((i) => i.id === itemId);
    if (!item) throw new Error('Item not found');
    return minimizer.noteOpen(ws.id).then((watched) => opener.openOne(ws, item).then((x) => { watched(); if (x.ok) store.markOpened(ws.id); return x; }));
  });
  if (SMOKE) handle('dev:openLog', () => opener.dryLog());
  handle('settings:set', (patch) => {
    const s = store.setSettings(patch || {});
    if ('launchAtLogin' in (patch || {}) && app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.launchAtLogin });
    if ('theme' in (patch || {})) applyTheme();
    return s;
  });
  handle('data:reveal', () => { store.save(); shell.openPath(dataDir()); return true; });
  handle('data:deleteAll', () => {
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: false });
    store.deleteAll();
    opener.clearSession();
    minimizer.clearAll();
    iconCache.clear();
    return stateForUi();
  });
}

app.whenReady().then(() => {
  store = new Store(dataDir());
  if (!DEV_URL) {
    session.defaultSession.webRequest.onHeadersReceived((d, cb) => cb({ responseHeaders: { ...d.responseHeaders,
      'Content-Security-Policy': ["default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'"] } }));
  }
  // Camera is the only permission the UI may ask for (photo frame, Phase 3).
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb, details) => cb(perm === 'media' && (details.mediaTypes || []).every((t) => t === 'video')));
  registerIpc();
  nativeTheme.themeSource = store.data.settings.theme;
  nativeTheme.on('updated', applyTheme);
  createWindow();
  if (SMOKE) require({ windows: '../scripts/smoke-windows.cjs', photo: '../scripts/smoke-photo.cjs', particles: '../scripts/smoke-particles.cjs', dialogs: '../scripts/smoke-dialogs.cjs', ui: '../scripts/smoke-ui.cjs', v2: '../scripts/smoke-v2.cjs', minimize: '../scripts/smoke-v2-minimize.cjs', v3: '../scripts/smoke-v3.cjs' }[process.env.DESKSPACE_SMOKE_KIND] || '../scripts/smoke.cjs')(mainWindow);
});

app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
app.on('window-all-closed', () => app.quit());
