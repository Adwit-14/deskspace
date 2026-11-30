// Minimize / Restore for a workspace. Rule: Deskspace never decides by itself that a window belongs to a workspace.
// It only acts on window ids the person ticked in the picker, revalidated right before every action.
'use strict';
const { app, desktopCapturer } = require('electron');
const backend = require('./windows/index.cjs');

const ownPids = () => app.getAppMetrics().map((m) => m.pid);

// In memory only (never written to disk).
const lastListing = new Map();  // window id -> snapshot from the most recent picker listing
const recentByWs = new Map();   // wsId -> Set(window id) that appeared shortly after Open workspace (hint only)
const minimizedByWs = new Map(); // wsId -> [snapshot] that Deskspace minimized

async function safeList() {
  try { return await backend.list(ownPids()); } catch { return null; }
}

/** Called right before a workspace's items are opened: watch which windows appear in the next ~10 s. */
async function noteOpen(wsId) {
  const before = await safeList();
  if (!before) return;
  const beforeIds = new Set(before.map((w) => w.id));
  const recent = new Set();
  recentByWs.set(wsId, recent);
  for (const delay of [2500, 6000, 10000]) {
    setTimeout(async () => {
      const now = await safeList();
      if (now) for (const w of now) if (!beforeIds.has(w.id)) recent.add(w.id);
    }, delay);
  }
}

async function thumbnails(windows) {
  const out = new Map();
  try {
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 240, height: 150 }, fetchWindowIcons: false });
    const byId = new Map(sources.map((s) => [s.id, s]));
    for (const w of windows) {
      const s = byId.get(backend.thumbnailSourceId(w.id));
      if (s && !s.thumbnail.isEmpty()) out.set(w.id, s.thumbnail.toDataURL());
    }
  } catch { /* no permission or not available: picker works without thumbnails */ }
  return out;
}

const sameWindowAsRemembered = (w, r) => w.appKey === r.appKey && w.title === r.title;

async function pickerData(ws, { withThumbnails = false, prompt = false } = {}) {
  const status = await backend.status(prompt);
  if (!status.supported || status.permission !== 'granted') return { status, windows: [] };
  let windows;
  try { windows = await backend.list(ownPids()); }
  catch (e) { return { status: { supported: true, permission: e.code === 'permission' ? 'needs-accessibility' : 'error' }, windows: [] }; }

  lastListing.clear();
  for (const w of windows) lastListing.set(w.id, w);

  const recent = recentByWs.get(ws.id) || new Set();
  const remembered = ws.remembered || [];
  const thumbs = withThumbnails ? await thumbnails(windows) : new Map();
  const rows = windows.map((w) => ({
    id: w.id,
    appName: w.appName,
    title: w.title,
    exePath: w.exePath,
    minimized: w.minimized,
    tabbed: !!w.tabbed,
    adminLikely: w.elevated !== false && backend.platform === 'win32',
    hint: remembered.some((r) => sameWindowAsRemembered(w, r)) ? 'remembered' : recent.has(w.id) ? 'recent' : null,
    thumbnail: thumbs.get(w.id) || null,
  }));
  const rank = { remembered: 0, recent: 1 };
  rows.sort((a, b) => (rank[a.hint] ?? 2) - (rank[b.hint] ?? 2));
  return { status, windows: rows };
}

async function minimize(ws, ids, remember, store) {
  const results = [];
  const done = minimizedByWs.get(ws.id) || [];
  for (const id of ids) {
    const snap = lastListing.get(id);
    if (!snap) { results.push({ id, ok: false, reason: 'unconfirmed' }); continue; }
    const r = await backend.minimize(snap);
    results.push({ ...r, id, appName: snap.appName, title: snap.title });
    if (r.ok && !done.some((d) => d.id === snap.id)) done.push(snap);
  }
  minimizedByWs.set(ws.id, done);
  if (remember) {
    const picks = ids.map((id) => lastListing.get(id)).filter(Boolean).map((s) => ({ appKey: s.appKey, appName: s.appName, title: s.title }));
    store.updateWorkspace(ws.id, { remembered: picks });
  }
  return results;
}

async function restore(ws) {
  const list = minimizedByWs.get(ws.id) || [];
  const results = [];
  const keep = [];
  for (const snap of list) {
    const r = await backend.restore(snap);
    results.push({ ...r, id: snap.id, appName: snap.appName, title: snap.title });
    if (!r.ok && r.reason === 'no-response') keep.push(snap);
  }
  minimizedByWs.set(ws.id, keep);
  return results;
}

const minimizedCount = (wsId) => (minimizedByWs.get(wsId) || []).length;
const allMinimizedCounts = () => Object.fromEntries([...minimizedByWs].map(([k, v]) => [k, v.length]));
const forget = (wsId) => { minimizedByWs.delete(wsId); recentByWs.delete(wsId); };
const clearAll = () => { minimizedByWs.clear(); recentByWs.clear(); lastListing.clear(); };

module.exports = { noteOpen, pickerData, minimize, restore, minimizedCount, allMinimizedCounts, forget, clearAll, status: (p) => backend.status(p) };
