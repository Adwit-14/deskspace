// Opens workspace items in their normal apps through the OS. Never closes anything.
'use strict';
const fs = require('fs');
const { shell } = require('electron');
const { isAllowedLink } = require('./store.cjs');
const { openTogether } = require('./browser.cjs');

// Which items were opened in this app session: wsId -> Set(itemId). Cleared on quit (in memory only).
const openedThisSession = new Map();

async function openItem(item) {
  try {
    if (item.type === 'link') {
      if (!isAllowedLink(item.target)) return { ok: false, error: 'Only web links (http or https) can be opened.' };
      await shell.openExternal(item.target);
      return { ok: true };
    }
    let st;
    try { st = fs.statSync(item.target); } catch { return { ok: false, error: item.type === 'folder' ? 'Folder not found' : 'File not found' }; }
    if (item.type === 'folder' && !st.isDirectory()) return { ok: false, error: 'This is no longer a folder' };
    if (item.type === 'file' && st.isDirectory()) return { ok: false, error: 'This is now a folder, not a file' };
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

/** mode: 'all' opens every item, 'missing' opens items not yet opened this session. */
async function openWorkspace(ws, mode = 'all') {
  const done = openedThisSession.get(ws.id) || new Set();
  const items = mode === 'missing' ? ws.items.filter((i) => !done.has(i.id)) : ws.items;
  const results = [];
  let rest = items;
  // Option: all links together in one new browser window (falls back to normal opening if not possible).
  if (ws.linksInNewWindow) {
    const links = items.filter((i) => i.type === 'link');
    if (links.length) {
      const r = await openTogether(links.map((l) => l.target));
      if (r.ok) {
        for (const l of links) { markOpened(ws.id, l.id); results.push({ itemId: l.id, name: l.name, ok: true, together: r.browser }); }
        rest = items.filter((i) => i.type !== 'link');
      } else {
        results.push({ note: r.reason });
      }
    }
  }
  for (const item of rest) {
    const r = await openItem(item);
    if (r.ok) markOpened(ws.id, item.id);
    results.push({ itemId: item.id, name: item.name, ...r });
  }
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

module.exports = { openWorkspace, openOne, sessionStatus, clearSession: () => openedThisSession.clear() };
