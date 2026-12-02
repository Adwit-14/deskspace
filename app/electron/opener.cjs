// Opens workspace items in their normal apps through the OS. Never closes anything.
'use strict';
const fs = require('fs');
const { shell } = require('electron');
const { isAllowedLink } = require('./store.cjs');
const { openTogether } = require('./browser.cjs');

// Pause between items so 10-20 items never launch in the same instant (which can hang the computer).
const OPEN_STAGGER_MS = 400;

// Development tests only: record opens instead of launching apps (see scripts/smoke-v2.cjs).
const DRY = process.env.DESKSPACE_DRY_OPEN === '1' && !require('electron').app.isPackaged;
const dryLog = [];

// Which items were opened in this app session: wsId -> Set(itemId). Cleared on quit (in memory only).
const openedThisSession = new Map();
const cancelled = new Set(); // wsIds whose running "Open all" was stopped

async function openItem(item) {
  try {
    if (item.type === 'link') {
      if (!isAllowedLink(item.target)) return { ok: false, error: 'Only web links (http or https) can be opened.' };
      if (DRY) { dryLog.push({ id: item.id, at: Date.now() }); return { ok: true }; }
      await shell.openExternal(item.target);
      return { ok: true };
    }
    let st;
    try { st = fs.statSync(item.target); } catch { return { ok: false, error: item.type === 'folder' ? 'Folder not found' : 'File not found' }; }
    if (item.type === 'folder' && !st.isDirectory()) return { ok: false, error: 'This is no longer a folder' };
    if (item.type === 'file' && st.isDirectory()) return { ok: false, error: 'This is now a folder, not a file' };
    if (DRY) { dryLog.push({ id: item.id, at: Date.now() }); return { ok: true }; }
    const err = await shell.openPath(item.target);
    return err ? { ok: false, error: err } : { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || 'Could not open' };
  }
}

function markOpened(wsId, itemId) {
  if (!openedThisSession.has(wsId)) openedThisSession.set(wsId, new Set());
  openedThisSession.get(wsId).add(itemId);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * mode: 'all' every item, 'missing' items not yet opened this session, 'selected' only `ids`.
 * Items open one at a time, OPEN_STAGGER_MS apart; onProgress({ done, total, name }) after each step.
 * A failed item is skipped and reported; the rest keep going.
 */
async function openWorkspace(ws, mode = 'all', { ids = [], onProgress = () => {} } = {}) {
  const done = openedThisSession.get(ws.id) || new Set();
  const pick = new Set(ids);
  const items = mode === 'missing' ? ws.items.filter((i) => !done.has(i.id))
    : mode === 'selected' ? ws.items.filter((i) => pick.has(i.id))
    : ws.items;
  cancelled.delete(ws.id);
  const results = [];
  // Steps: the links as one step when they open together in a new window, then each other item.
  const steps = [];
  const links = ws.linksInNewWindow ? items.filter((i) => i.type === 'link') : [];
  if (links.length) steps.push({ links });
  for (const i of items) if (!links.includes(i)) steps.push({ item: i });
  const total = items.length;
  let count = 0;
  for (let s = 0; s < steps.length; s++) {
    if (cancelled.has(ws.id)) { results.push({ note: 'stopped', left: total - count }); break; }
    const step = steps[s];
    if (step.links) {
      const r = DRY ? { ok: true, browser: 'test' } : await openTogether(step.links.map((l) => l.target));
      if (r.ok) {
        if (DRY) step.links.forEach((l) => dryLog.push({ id: l.id, at: Date.now() }));
        for (const l of step.links) { markOpened(ws.id, l.id); results.push({ itemId: l.id, name: l.name, ok: true, together: r.browser }); }
      } else {
        results.push({ note: r.reason });
        for (const l of step.links) { const x = await openItem(l); if (x.ok) markOpened(ws.id, l.id); results.push({ itemId: l.id, name: l.name, ...x }); }
      }
      count += step.links.length;
    } else {
      const r = await openItem(step.item);
      if (r.ok) markOpened(ws.id, step.item.id);
      results.push({ itemId: step.item.id, name: step.item.name, ...r });
      count += 1;
    }
    onProgress({ done: count, total, name: step.item?.name || 'Links' });
    if (s < steps.length - 1) await sleep(OPEN_STAGGER_MS);
  }
  cancelled.delete(ws.id);
  return results;
}

async function openOne(ws, item) {
  const r = await openItem(item);
  if (r.ok) markOpened(ws.id, item.id);
  return { itemId: item.id, name: item.name, ...r };
}

function sessionStatus(ws) {
  const done = openedThisSession.get(ws.id) || new Set();
  const opened = ws.items.filter((i) => done.has(i.id)).map((i) => i.id);
  return { opened, total: ws.items.length };
}

module.exports = {
  OPEN_STAGGER_MS, openWorkspace, openOne, sessionStatus,
  cancel: (wsId) => cancelled.add(wsId),
  clearSession: () => openedThisSession.clear(),
  dryLog: () => (DRY ? dryLog.slice() : null),
};
