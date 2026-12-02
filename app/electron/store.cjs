// Local JSON store in the app data folder. No network, no account.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TAGS = ['amber', 'teal', 'clay', 'olive', 'inkblue', 'sand'];
const ICONS = ['letter', 'briefcase', 'pen', 'film', 'camera', 'book', 'code', 'music', 'palette', 'chart', 'home', 'heart', 'star', 'rocket', 'leaf', 'globe'];
const ITEM_TYPES = ['link', 'file', 'folder'];
const MAX_NAME = 120;

// Typed settings: booleans, or one of a fixed set of strings.
const SETTINGS = {
  reducedMotion: false,
  thumbnails: false,
  launchAtLogin: false,
  sounds: false,
  theme: ['system', 'light', 'dark'],
  view: ['cards', 'list'],
  particles: ['normal', 'calm', 'off'],
};
const defaultSettings = () => Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
function cleanSettings(raw = {}, base = defaultSettings()) {
  const out = { ...base };
  for (const [k, spec] of Object.entries(SETTINGS)) {
    if (!(k in raw)) continue;
    if (Array.isArray(spec)) { if (spec.includes(raw[k])) out[k] = raw[k]; }
    else out[k] = !!raw[k];
  }
  return out;
}

const defaults = () => ({ version: 1, workspaces: [], photo: null, settings: defaultSettings() });

const id = () => crypto.randomUUID();
const cleanName = (s, fallback) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, MAX_NAME);
  return t || fallback;
};

function isAllowedLink(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch { return false; }
}

function cleanItem(raw) {
  if (!raw || !ITEM_TYPES.includes(raw.type) || typeof raw.target !== 'string') return null;
  const target = raw.target.trim();
  if (raw.type === 'link' && !isAllowedLink(target)) return null;
  if (raw.type !== 'link' && !path.isAbsolute(target)) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : id(),
    type: raw.type,
    target, // the real path or URL: never changed by renaming
    name: cleanName(raw.name, defaultItemName(raw.type, target)), // display name inside Deskspace only
    favorite: !!raw.favorite, // older saves have no flag: not a favorite
  };
}

function defaultItemName(type, target) {
  if (type === 'link') {
    try {
      const u = new URL(target);
      const host = u.hostname.replace(/^www\./, '');
      const p = u.pathname.split('/').filter(Boolean)[0];
      return p ? `${host}/${p}` : host;
    } catch { return target; }
  }
  // Split on both separators, so Windows paths (for example from an import) get short names on macOS too.
  return target.split(/[\\/]+/).filter(Boolean).pop() || target;
}

function cleanRemembered(list) {
  // Remembered picks: app and window title only, stored locally. Suggestions, never acted on automatically.
  if (!Array.isArray(list)) return [];
  return list.filter((r) => r && typeof r.appKey === 'string' && typeof r.title === 'string').slice(0, 50)
    .map((r) => ({ appKey: r.appKey.slice(0, 200), appName: String(r.appName || r.appKey).slice(0, 200), title: r.title.slice(0, 512) }));
}

function cleanWorkspace(raw) {
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : id(),
    name: cleanName(raw.name, 'Untitled workspace'),
    color: TAGS.includes(raw.color) ? raw.color : 'amber',
    icon: ICONS.includes(raw.icon) ? raw.icon : 'letter',
    linksInNewWindow: !!raw.linksInNewWindow,
    items: Array.isArray(raw.items) ? raw.items.map(cleanItem).filter(Boolean) : [],
    remembered: cleanRemembered(raw.remembered),
    lastOpenedAt: typeof raw.lastOpenedAt === 'number' ? raw.lastOpenedAt : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
  };
}

/** Same workspace with brand-new ids (for duplicate and import, so nothing collides). */
function withFreshIds(ws) {
  return { ...ws, id: id(), items: ws.items.map((i) => ({ ...i, id: id() })), remembered: [], lastOpenedAt: null, createdAt: Date.now() };
}

function parseData(raw) {
  const d = defaults();
  d.workspaces = Array.isArray(raw.workspaces) ? raw.workspaces.map(cleanWorkspace) : [];
  d.photo = raw.photo && typeof raw.photo.file === 'string' ? raw.photo : null;
  d.settings = cleanSettings(raw.settings || {});
  return d;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'deskspace.json');
    this.backup = path.join(dir, 'deskspace.backup.json');
    this.recovered = false;
    this.data = this.load();
  }

  load() {
    try {
      return parseData(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (e) {
      if (e.code !== 'ENOENT' && fs.existsSync(this.file)) {
        // Keep the unreadable file instead of overwriting it, then fall back to the last good copy.
        fs.renameSync(this.file, path.join(this.dir, `deskspace.unreadable-${Date.now()}.json`));
        try {
          const d = parseData(JSON.parse(fs.readFileSync(this.backup, 'utf8')));
          this.recovered = true;
          return d;
        } catch { /* no usable backup */ }
      }
      return defaults();
    }
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    // Keep the previous good version as a backup before replacing it.
    if (fs.existsSync(this.file)) { try { fs.copyFileSync(this.file, this.backup); } catch { /* best effort */ } }
    fs.renameSync(tmp, this.file); // atomic replace
  }

  snapshot() { return structuredClone(this.data); }
  find(wsId) { return this.data.workspaces.find((w) => w.id === wsId); }

  createWorkspace({ name, color, icon } = {}) {
    const used = new Set(this.data.workspaces.map((w) => w.color));
    const ws = cleanWorkspace({ name, icon, color: color || TAGS.find((t) => !used.has(t)) || TAGS[this.data.workspaces.length % TAGS.length] });
    this.data.workspaces.push(ws);
    this.save();
    return ws;
  }

  updateWorkspace(wsId, patch = {}) {
    const ws = this.find(wsId);
    if (!ws) throw new Error('Workspace not found');
    if ('name' in patch) ws.name = cleanName(patch.name, ws.name);
    if ('color' in patch && TAGS.includes(patch.color)) ws.color = patch.color;
    if ('icon' in patch && ICONS.includes(patch.icon)) ws.icon = patch.icon;
    if ('linksInNewWindow' in patch) ws.linksInNewWindow = !!patch.linksInNewWindow;
    if ('items' in patch && Array.isArray(patch.items)) ws.items = patch.items.map(cleanItem).filter(Boolean);
    if ('remembered' in patch) ws.remembered = cleanRemembered(patch.remembered);
    this.save();
    return ws;
  }

  addItems(wsId, drafts) {
    const ws = this.find(wsId);
    if (!ws) throw new Error('Workspace not found');
    const added = (drafts || []).map(cleanItem).filter(Boolean);
    ws.items.push(...added);
    this.save();
    return { ws, added: added.length, rejected: (drafts || []).length - added.length };
  }

  reorderWorkspaces(ids) {
    const map = new Map(this.data.workspaces.map((w) => [w.id, w]));
    const next = (Array.isArray(ids) ? ids : []).map((i) => map.get(i)).filter(Boolean);
    for (const w of this.data.workspaces) if (!next.includes(w)) next.push(w);
    this.data.workspaces = next;
    this.save();
  }

  duplicateWorkspace(wsId) {
    const i = this.data.workspaces.findIndex((w) => w.id === wsId);
    if (i < 0) throw new Error('Workspace not found');
    const src = this.data.workspaces[i];
    const copy = withFreshIds(structuredClone(src));
    copy.name = cleanName(`${src.name} copy`, 'Untitled workspace');
    this.data.workspaces.splice(i + 1, 0, copy);
    this.save();
    return copy;
  }

  /** Undo for delete: put the workspace back where it was. */
  restoreWorkspace(raw, index) {
    const ws = cleanWorkspace(raw || {});
    if (this.find(ws.id)) ws.id = id();
    const at = Number.isInteger(index) ? Math.max(0, Math.min(index, this.data.workspaces.length)) : this.data.workspaces.length;
    this.data.workspaces.splice(at, 0, ws);
    this.save();
    return ws;
  }

  markOpened(wsId) {
    const ws = this.find(wsId);
    if (ws) { ws.lastOpenedAt = Date.now(); this.save(); }
  }

  deleteWorkspace(wsId) {
    this.data.workspaces = this.data.workspaces.filter((w) => w.id !== wsId);
    this.save();
  }

  setSettings(patch) {
    this.data.settings = cleanSettings(patch || {}, this.data.settings);
    this.save();
    return this.data.settings;
  }

  /** Export: workspaces and their items only. Remembered windows, history and the photo stay on this computer. */
  exportData() {
    return {
      app: 'Deskspace',
      format: 1,
      exportedAt: new Date().toISOString(),
      workspaces: this.data.workspaces.map((w) => ({
        name: w.name, color: w.color, icon: w.icon, linksInNewWindow: w.linksInNewWindow,
        items: w.items.map((i) => ({ type: i.type, target: i.target, name: i.name, favorite: i.favorite })),
      })),
    };
  }

  importData(raw) {
    if (!raw || raw.app !== 'Deskspace' || !Array.isArray(raw.workspaces)) throw new Error('not-deskspace');
    const list = raw.workspaces.slice(0, 500).map((w) => withFreshIds(cleanWorkspace(w)));
    this.data.workspaces.push(...list);
    this.save();
    return { added: list.length, items: list.reduce((n, w) => n + w.items.length, 0) };
  }

  deleteAll() {
    fs.rmSync(this.dir, { recursive: true, force: true });
    this.data = defaults();
  }
}

module.exports = { Store, TAGS, ICONS, isAllowedLink, defaultItemName, cleanSettings, defaultSettings };
