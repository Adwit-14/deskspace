// Bridge to the Electron main process. In a plain browser (UI preview only) a local mock stands in,
// so the screens can be checked without Electron. The mock never opens anything.
const TAGS = ['amber', 'teal', 'clay', 'olive', 'inkblue', 'sand'];
const ICONS = ['letter', 'briefcase', 'pen', 'film', 'camera', 'book', 'code', 'music', 'palette', 'chart', 'home', 'heart', 'star', 'rocket', 'leaf', 'globe'];
const DEFAULT_SETTINGS = { reducedMotion: false, thumbnails: false, launchAtLogin: false, sounds: false, theme: 'system', view: 'cards', particles: 'normal' };

function mockApi() {
  const KEY = 'deskspace-mock';
  const uid = () => Math.random().toString(36).slice(2, 10);
  const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || { version: 1, workspaces: [], photo: null, settings: { ...DEFAULT_SETTINGS } };
  let d = load();
  d.settings = { ...DEFAULT_SETTINGS, ...d.settings };
  const save = () => localStorage.setItem(KEY, JSON.stringify(d));
  const opened = new Map();
  const mins = new Set();
  const byWs = new Map();
  let lastWins = [];
  const find = (id) => d.workspaces.find((w) => w.id === id);
  const nameFor = (t, target) => {
    if (t === 'link') { try { const u = new URL(target); return u.hostname.replace(/^www\./, ''); } catch { return target; } }
    return target.split(/[\\/]/).filter(Boolean).pop() || target;
  };
  const clean = (it) => ({ id: it.id || uid(), type: it.type, target: it.target, name: (it.name || '').trim() || nameFor(it.type, it.target), favorite: !!it.favorite });
  const progressFns = new Set();
  const okLink = (s) => { try { return ['http:', 'https:'].includes(new URL(s).protocol); } catch { return false; } };
  const state = () => structuredClone({ ...d, dataPath: '(browser preview: localStorage)', tags: TAGS, icons: ICONS, platform: 'web' });
  return {
    mock: true,
    getState: async () => state(),
    createWorkspace: async ({ name, color } = {}) => {
      const used = new Set(d.workspaces.map((w) => w.color));
      const ws = { id: uid(), name: name || 'Untitled workspace', color: color || TAGS.find((t) => !used.has(t)) || 'amber', icon: 'letter', linksInNewWindow: false, items: [], createdAt: Date.now() };
      d.workspaces.push(ws); save(); return structuredClone(ws);
    },
    updateWorkspace: async (id, patch) => { const ws = find(id); Object.assign(ws, patch); if (patch.items) ws.items = patch.items.map(clean); save(); return structuredClone(ws); },
    deleteWorkspace: async (id) => { d.workspaces = d.workspaces.filter((w) => w.id !== id); save(); return true; },
    reorderWorkspaces: async (ids) => { const m = new Map(d.workspaces.map((w) => [w.id, w])); d.workspaces = ids.map((i) => m.get(i)).filter(Boolean); save(); return true; },
    duplicateWorkspace: async (id) => { const i = d.workspaces.findIndex((w) => w.id === id); const c = { ...structuredClone(d.workspaces[i]), id: uid(), name: d.workspaces[i].name + ' copy', lastOpenedAt: null, remembered: [] }; c.items = c.items.map((x) => ({ ...x, id: uid() })); d.workspaces.splice(i + 1, 0, c); save(); return structuredClone(c); },
    restoreWorkspace: async (ws, index) => { d.workspaces.splice(index ?? d.workspaces.length, 0, ws); save(); return structuredClone(ws); },
    missingItems: async () => { const out = {}; for (const w of d.workspaces) { const m = w.items.filter((i) => i.type !== 'link' && /gone|missing/i.test(i.target)).map((i) => i.id); if (m.length) out[w.id] = m; } return out; },
    revealItem: async () => true,
    copyItem: async (id, itemId) => { const it = find(id)?.items.find((i) => i.id === itemId); try { await navigator.clipboard.writeText(it.target); } catch { /* preview */ } return true; },
    exportData: async () => ({ ok: true, count: d.workspaces.length, file: '(preview)' }),
    importData: async () => ({ canceled: true }),
    logError: async (w, m) => { console.error('[deskspace]', w, m); return true; },
    onFocus: (fn) => { window.addEventListener('focus', fn); return () => window.removeEventListener('focus', fn); },
    addItems: async (id, drafts) => {
      const ok = drafts.filter((x) => x.type !== 'link' || okLink(x.target)).map(clean);
      const ws = find(id); ws.items.push(...ok); save();
      return { ws: structuredClone(ws), added: ok.length, rejected: drafts.length - ok.length };
    },
    pickPaths: async (kind) => [kind === 'folder' ? 'C:\\Users\\you\\Videos\\Footage' : 'C:\\Users\\you\\Documents\\script.docx'],
    classifyPaths: async (paths) => paths.map((p) => ({ target: p, type: /\.\w+$/.test(p) ? 'file' : 'folder' })),
    pathForFile: () => null,
    iconFor: async () => null,
    openStatus: async (id) => { const ws = find(id); const s = opened.get(id) || new Set(); return { opened: ws.items.filter((i) => s.has(i.id)).map((i) => i.id), total: ws.items.length }; },
    openWorkspace: async (id, mode, ids = []) => {
      const ws = find(id); const s = opened.get(id) || new Set(); opened.set(id, s);
      const items = mode === 'missing' ? ws.items.filter((i) => !s.has(i.id)) : mode === 'selected' ? ws.items.filter((i) => ids.includes(i.id)) : ws.items;
      ws.lastOpenedAt = Date.now(); save();
      const out = [];
      for (let n = 0; n < items.length; n++) {
        s.add(items[n].id); out.push({ itemId: items[n].id, name: items[n].name, ok: true });
        progressFns.forEach((fn) => fn({ wsId: id, done: n + 1, total: items.length, name: items[n].name }));
        if (n < items.length - 1) await new Promise((r) => setTimeout(r, 400));
      }
      return out;
    },
    cancelOpen: async () => true,
    shareScan: async (id) => find(id).items.map((i) => ({ itemId: i.id, ok: true, size: i.type === 'link' ? 0 : 1024 * 1024 * 3, files: i.type === 'folder' ? 12 : i.type === 'file' ? 1 : 0 })),
    sharePack: async () => ({ canceled: true }), // the browser preview can't write zips
    shareCancel: async () => true,
    shareReveal: async () => true,
    importShared: async () => ({ canceled: true }),
    onShareProgress: () => () => {},
    onOpenProgress: (fn) => { progressFns.add(fn); return () => progressFns.delete(fn); },
    autoMinimize: async () => ({ needsPicker: true, reason: 'unknown' }),
    openItem: async (id, itemId) => { const ws = find(id); const i = ws.items.find((x) => x.id === itemId); (opened.get(id) || opened.set(id, new Set()).get(id)).add(itemId); return { itemId, name: i.name, ok: true }; },
    // Fake windows so the picker can be previewed. Nothing real is listed or minimized in the browser.
    windowsStatus: async () => ({ supported: true, permission: 'granted' }),
    listWindows: async (id) => {
      const ws = find(id);
      const rem = ws.remembered || [];
      const wins = [
        { id: 'm1', appName: 'Microsoft Edge', appKey: 'msedge', title: 'Figma file – Fellowship', tabbed: true },
        { id: 'm2', appName: 'Windows Explorer', appKey: 'explorer', title: 'Fellowship Drive - File Explorer', tabbed: true },
        { id: 'm3', appName: 'Notepad', appKey: 'notepad', title: 'notes.md - Notepad', tabbed: true },
        { id: 'm4', appName: 'Spotify', appKey: 'spotify', title: 'Spotify Premium' },
        { id: 'm5', appName: 'Task Manager', appKey: 'taskmgr', title: 'Task Manager', adminLikely: true },
      ].map((w) => ({ ...w, minimized: mins.has(w.id), hint: rem.some((r) => r.appKey === w.appKey && r.title === w.title) ? 'remembered' : ['m2', 'm3'].includes(w.id) ? 'recent' : null }));
      lastWins = wins;
      return { status: { supported: true, permission: 'granted' }, windows: wins.sort((a, b) => ({ remembered: 0, recent: 1 }[a.hint] ?? 2) - ({ remembered: 0, recent: 1 }[b.hint] ?? 2)) };
    },
    minimizeWindows: async (id, ids, remember) => {
      const res = ids.map((wid) => { const w = lastWins.find((x) => x.id === wid); if (w.adminLikely) return { id: wid, ok: false, reason: 'elevated', appName: w.appName, title: w.title }; mins.add(wid); byWs.set(id, [...(byWs.get(id) || []), w]); return { id: wid, ok: true, appName: w.appName, title: w.title }; });
      if (remember) { find(id).remembered = ids.map((wid) => lastWins.find((x) => x.id === wid)).map((w) => ({ appKey: w.appKey, appName: w.appName, title: w.title })); save(); }
      return res;
    },
    restoreWindows: async (id) => { const l = byWs.get(id) || []; byWs.delete(id); return l.map((w, i) => { mins.delete(w.id); return i === 0 && l.length > 1 ? { id: w.id, ok: false, reason: 'gone', appName: w.appName } : { id: w.id, ok: true, appName: w.appName }; }); },
    minimizedCounts: async () => Object.fromEntries([...byWs].map(([k, v]) => [k, v.length])),
    openAccessibilitySettings: async () => true,
    forgetRemembered: async (id) => { find(id).remembered = []; save(); return structuredClone(find(id)); },
    pickPhoto: () => window.__previewPhoto ? Promise.resolve({ dataUrl: window.__previewPhoto }) : new Promise((resolve) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      input.onchange = () => {
        const f = input.files[0];
        if (!f) return resolve({ canceled: true });
        const r = new FileReader(); r.onload = () => resolve({ dataUrl: r.result }); r.readAsDataURL(f);
      };
      input.click();
    }),
    getPhoto: async () => localStorage.getItem(KEY + '-photo'),
    savePhoto: async (u) => { localStorage.setItem(KEY + '-photo', u); d.photo = { file: 'photo.jpg', updatedAt: Date.now() }; save(); return d.photo; },
    removePhoto: async () => { localStorage.removeItem(KEY + '-photo'); d.photo = null; save(); return true; },
    cameraAccess: async () => 'unknown',
    setSettings: async (p) => { Object.assign(d.settings, p); save(); return d.settings; },
    revealData: async () => true,
    deleteAllData: async () => { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-photo'); d = load(); return state(); },
  };
}

export const api = window.deskspace || mockApi();
export const isMock = !window.deskspace;
