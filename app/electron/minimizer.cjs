// Minimize / Restore for a workspace. Minimize works out the workspace's windows by itself (see autoMinimize);
// the picker is only the last resort when it can't tell. Every window is revalidated right before acting,
// and Deskspace only ever minimizes or restores: it never closes a window or ends a program.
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

/**
 * Called right before a workspace's items open. Returns a function to call when opening has finished:
 * windows that appear from now until ~8 s after that are remembered as this workspace's (for this session).
 */
async function noteOpen(wsId) {
  const before = await safeList();
  if (!before) return () => {};
  const beforeIds = new Set(before.map((w) => w.id));
  const recent = recentByWs.get(wsId) || new Set(); // adds to earlier opens of the same workspace
  recentByWs.set(wsId, recent);
  const check = async () => {
    const now = await safeList();
    if (now) for (const w of now) if (!beforeIds.has(w.id)) recent.add(w.id);
  };
  return () => { for (const delay of [1500, 4000, 8000]) setTimeout(check, delay); };
}

// File and folder names (with and without extension) that show up in window titles, e.g. "notes.md - Notepad".
function itemNames(ws) {
  return ws.items.filter((i) => i.type !== 'link').flatMap((i) => {
    const base = i.target.split(/[\\/]+/).filter(Boolean).pop() || '';
    return [base, base.replace(/\.[^.]+$/, '')];
  }).filter((n) => n.length >= 4).map((n) => n.toLowerCase());
}

/**
 * Minimize this workspace's windows without asking. A window counts as the workspace's when it
 *   - appeared after Deskspace opened this workspace (this session), or
 *   - matches a window picked for this workspace before ("Remember"), or
 *   - has one of the workspace's file or folder names in its title.
 * Only when none can be found does it return { needsPicker } so the UI falls back to the manual picker.
 */
async function autoMinimize(ws) {
  const status = await backend.status(false);
  if (!status.supported || status.permission !== 'granted') return { needsPicker: true, reason: 'permission' };
  const all = await safeList();
  if (!all) return { needsPicker: true, reason: 'error' };
  lastListing.clear();
  for (const w of all) lastListing.set(w.id, w);
  const recent = recentByWs.get(ws.id) || new Set();
  const names = itemNames(ws);
  const why = (w) => (recent.has(w.id) ? 'opened'
    : (ws.remembered || []).some((r) => sameWindowAsRemembered(w, r)) ? 'remembered'
    : names.some((n) => (w.title || '').toLowerCase().includes(n)) ? 'title' : null);
  const mine = all.filter((w) => !w.minimized && why(w));
  if (!mine.length) return { needsPicker: true, reason: 'unknown' };
  const results = await minimize(ws, mine.map((w) => w.id), false);
  return { results: results.map((r, i) => ({ ...r, why: why(mine[i]) })) };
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

module.exports = { noteOpen, pickerData, minimize, autoMinimize, itemNames, restore, minimizedCount, allMinimizedCounts, forget, clearAll, status: (p) => backend.status(p) };
