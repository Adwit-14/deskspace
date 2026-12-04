// Share a workspace as one .zip, and import a shared .zip back into Deskspace.
//
// The zip is an ordinary zip: anyone can unzip it on their desktop and get the project's files and folders.
// Inside one top folder named after the workspace:
//   <files and folders of the workspace>   copied as they are (folders with everything inside them)
//   Links.html                              the workspace's links, clickable in any browser
//   README.txt                              what this is
//   deskspace-workspace.json                lets Deskspace import it as a workspace pointing at the unzipped files
// The originals are only read, never changed.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const yazl = require('yazl');
const yauzl = require('yauzl');
const { isAllowedLink } = require('./store.cjs');

const MANIFEST = 'deskspace-workspace.json';
const JUNK = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '.localized']);
const STORED = /\.(jpe?g|png|gif|webp|heic|mp4|mov|m4v|mkv|webm|mp3|m4a|aac|zip|7z|rar|gz|pdf|docx|xlsx|pptx)$/i; // already compressed
const MAX_IMPORT_ENTRIES = 200000;
const MAX_IMPORT_BYTES = 50 * 1024 ** 3; // 50 GB

/** Names that are safe as file/folder names on Windows and macOS. */
function safeName(s, fallback = 'Workspace') {
  const t = String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/[. ]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(t) || !t ? fallback : t;
}

/** Walks a folder: every file (relative path, size, mtime) and every folder, skipping links and system clutter. */
async function walk(root) {
  const files = [];
  const dirs = [];
  const skipped = [];
  async function visit(dir, rel) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { skipped.push({ path: dir, error: e.code || e.message }); return; }
    if (!entries.length && rel) dirs.push(rel);
    for (const d of entries) {
      if (JUNK.has(d.name) || d.isSymbolicLink()) continue;
      const abs = path.join(dir, d.name);
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) await visit(abs, r);
      else if (d.isFile()) {
        try { const st = await fsp.stat(abs); files.push({ abs, rel: r, size: st.size, mtime: st.mtime }); }
        catch (e) { skipped.push({ path: abs, error: e.code || e.message }); }
      }
    }
  }
  await visit(root, '');
  return { files, dirs, skipped };
}

/** Size of each item, so the Share dialog can show what goes in before packing. */
async function scan(ws) {
  const out = [];
  for (const item of ws.items) {
    if (item.type === 'link') { out.push({ itemId: item.id, ok: true, size: 0, files: 0 }); continue; }
    try {
      const st = await fsp.stat(item.target);
      if (item.type === 'file') {
        out.push(st.isFile() ? { itemId: item.id, ok: true, size: st.size, files: 1 } : { itemId: item.id, ok: false, error: 'Not a file any more' });
      } else if (!st.isDirectory()) {
        out.push({ itemId: item.id, ok: false, error: 'Not a folder any more' });
      } else {
        const w = await walk(item.target);
        out.push({ itemId: item.id, ok: true, size: w.files.reduce((a, f) => a + f.size, 0), files: w.files.length });
      }
    } catch {
      out.push({ itemId: item.id, ok: false, error: item.type === 'folder' ? 'Folder not found' : 'File not found' });
    }
  }
  return out;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function linksHtml(ws, links) {
  const rows = links.map((l) => `<li><a href="${esc(l.target)}">${esc(l.name)}</a><span>${esc(l.target)}</span></li>`).join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(ws.name)}: links</title>
<style>body{font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;background:#f4efe6;color:#1b1a17;max-width:720px;margin:48px auto;padding:0 24px}
h1{font-size:28px;margin:0 0 4px}p{color:#6b655b;margin:0 0 24px}ul{list-style:none;padding:0;display:grid;gap:8px}
li{background:#fffbf3;border-radius:14px;padding:12px 16px;box-shadow:0 0 0 1px rgba(27,26,23,.07)}a{color:#1b1a17;font-weight:600;text-decoration:none}
a:hover{color:#a35e1a}span{display:block;color:#6b655b;font-size:14px;overflow-wrap:anywhere}</style>
<h1>${esc(ws.name)}</h1><p>Links from this Deskspace workspace.</p><ul>
${rows}
</ul></html>`;
}

function readme(ws) {
  return [
    `${ws.name}`,
    '',
    'This folder is a workspace shared from Deskspace.',
    '',
    '- The files and folders here are copies of the project files.',
    '- Links.html lists the project\'s links: open it in any browser.',
    '- In Deskspace, use Import shared workspace (in Settings, or on an empty desk) and choose the .zip',
    '  to get this workspace with all its items ready to open.',
    '',
  ].join('\r\n');
}

/**
 * Packs the chosen items into outPath (.zip). onProgress({ doneBytes, totalBytes, doneFiles, totalFiles, name }).
 * isCancelled() is polled; a cancelled or failed pack leaves no file behind.
 */
async function pack(ws, itemIds, outPath, { onProgress = () => {}, isCancelled = () => false } = {}) {
  const pick = new Set(itemIds);
  const items = ws.items.filter((i) => pick.has(i.id));
  const root = safeName(ws.name);
  const used = new Set(['Links.html', 'README.txt', MANIFEST].map((n) => n.toLowerCase()));
  const unique = (name) => {
    const ext = path.extname(name);
    const base = name.slice(0, name.length - ext.length);
    let n = name, k = 2;
    while (used.has(n.toLowerCase())) n = `${base} (${k++})${ext}`;
    used.add(n.toLowerCase());
    return n;
  };

  const plan = [];        // { abs, entry, size, mtime }
  const emptyDirs = [];
  const skipped = [];
  const manifestItems = [];
  for (const item of items) {
    if (item.type === 'link') {
      if (isAllowedLink(item.target)) manifestItems.push({ type: 'link', name: item.name, url: item.target, favorite: !!item.favorite });
      continue;
    }
    const base = unique(safeName(path.basename(item.target), item.type === 'folder' ? 'Folder' : 'File'));
    try {
      const st = await fsp.stat(item.target);
      if (item.type === 'file' && st.isFile()) {
        plan.push({ abs: item.target, entry: `${root}/${base}`, size: st.size, mtime: st.mtime });
      } else if (item.type === 'folder' && st.isDirectory()) {
        const w = await walk(item.target);
        for (const f of w.files) plan.push({ abs: f.abs, entry: `${root}/${base}/${f.rel}`, size: f.size, mtime: f.mtime });
        emptyDirs.push(`${root}/${base}/`, ...w.dirs.map((d) => `${root}/${base}/${d}/`));
        skipped.push(...w.skipped);
      } else { skipped.push({ path: item.target, error: 'changed type' }); continue; }
      manifestItems.push({ type: item.type, name: item.name, path: base, favorite: !!item.favorite });
    } catch (e) {
      skipped.push({ path: item.target, error: e.code === 'ENOENT' ? 'not found' : e.code || e.message });
    }
  }

  const totalBytes = plan.reduce((a, p) => a + p.size, 0);
  const zip = new yazl.ZipFile();
  const tmp = `${outPath}.part`;
  const out = fs.createWriteStream(tmp);
  let doneBytes = 0, doneFiles = 0, cancelled = false, lastTick = 0;
  const tick = (name, force) => {
    const now = Date.now();
    if (force || now - lastTick > 80) { lastTick = now; onProgress({ doneBytes, totalBytes, doneFiles, totalFiles: plan.length, name }); }
  };

  const finished = new Promise((resolve, reject) => {
    out.on('close', resolve);
    out.on('error', reject);
    zip.outputStream.on('error', reject);
  });
  zip.outputStream.pipe(out);

  zip.addBuffer(Buffer.from(readme(ws), 'utf8'), `${root}/README.txt`);
  const links = items.filter((i) => i.type === 'link' && isAllowedLink(i.target));
  if (links.length) zip.addBuffer(Buffer.from(linksHtml(ws, links), 'utf8'), `${root}/Links.html`);
  zip.addBuffer(Buffer.from(JSON.stringify({
    app: 'Deskspace', format: 1, kind: 'shared-workspace', sharedAt: new Date().toISOString(),
    workspace: { name: ws.name, color: ws.color, icon: ws.icon, linksInNewWindow: !!ws.linksInNewWindow, items: manifestItems },
  }, null, 2), 'utf8'), `${root}/${MANIFEST}`);
  for (const d of emptyDirs) zip.addEmptyDirectory(d);

  for (const p of plan) {
    zip.addReadStreamLazy(p.entry, { mtime: p.mtime, size: p.size, compress: !STORED.test(p.abs) }, (cb) => {
      if (isCancelled()) { cancelled = true; return cb(new Error('cancelled')); }
      const rs = fs.createReadStream(p.abs);
      rs.on('data', (chunk) => { doneBytes += chunk.length; tick(path.basename(p.abs)); });
      rs.on('end', () => { doneFiles += 1; tick(path.basename(p.abs), true); });
      cb(null, rs);
    });
  }
  zip.end();

  try {
    await finished;
  } catch (e) {
    out.destroy();
    await fsp.rm(tmp, { force: true });
    if (cancelled || isCancelled()) return { cancelled: true };
    return { ok: false, error: e.code === 'ENOSPC' ? 'Not enough disk space' : e.message };
  }
  if (isCancelled()) { await fsp.rm(tmp, { force: true }); return { cancelled: true }; }
  await fsp.rm(outPath, { force: true });
  await fsp.rename(tmp, outPath);
  tick('', true);
  const size = (await fsp.stat(outPath)).size;
  return { ok: true, file: outPath, files: plan.length, links: links.length, bytes: totalBytes, zipBytes: size, skipped };
}

/** True only for a relative path that stays inside the folder it is extracted into. */
function safeEntry(name) {
  if (!name || name.includes('\\') || name.startsWith('/') || /^[a-z]:/i.test(name)) return false;
  return !name.split('/').some((seg) => seg === '..' || seg === '.');
}

/**
 * Extracts a shared zip into destParent/<top folder> (a new folder; never overwrites) and returns the
 * workspace described by its manifest, with items pointing at the extracted files.
 */
function importShared(zipPath, destParent, { onProgress = () => {} } = {}) {
  return new Promise((resolve) => {
    yauzl.open(zipPath, { lazyEntries: true, autoClose: true }, (err, zf) => {
      if (err) return resolve({ error: 'unreadable' });
      const entries = [];
      zf.on('entry', (e) => { entries.push(e); zf.readEntry(); });
      zf.on('error', () => resolve({ error: 'unreadable' }));
      zf.on('end', async () => {
        const manifestEntry = entries.find((e) => /^[^/]+\/deskspace-workspace\.json$/.test(e.fileName));
        if (!manifestEntry) return resolve({ error: 'not-deskspace' });
        const top = manifestEntry.fileName.split('/')[0];
        if (entries.length > MAX_IMPORT_ENTRIES || entries.some((e) => !safeEntry(e.fileName) || !e.fileName.startsWith(`${top}/`))) return resolve({ error: 'unsafe' });
        const total = entries.reduce((a, e) => a + e.uncompressedSize, 0);
        if (total > MAX_IMPORT_BYTES) return resolve({ error: 'too-big' });
        let dest = path.join(destParent, safeName(top));
        for (let k = 2; fs.existsSync(dest); k++) dest = path.join(destParent, `${safeName(top)} (${k})`);
        let manifest = null;
        let done = 0;
        try {
          await new Promise((res, rej) => {
            yauzl.open(zipPath, { lazyEntries: true, autoClose: true }, (e2, z2) => {
              if (e2) return rej(e2);
              z2.on('error', rej);
              z2.on('end', res);
              z2.on('entry', (e) => {
                const rel = e.fileName.slice(top.length + 1);
                const target = path.join(dest, ...rel.split('/').filter(Boolean));
                if (target !== dest && !target.startsWith(dest + path.sep)) return rej(new Error('unsafe'));
                const isSymlink = ((e.externalFileAttributes >>> 16) & 0o170000) === 0o120000;
                if (e.fileName.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); return z2.readEntry(); }
                if (isSymlink) return z2.readEntry(); // never recreate links from a zip
                fs.mkdirSync(path.dirname(target), { recursive: true });
                z2.openReadStream(e, (e3, rs) => {
                  if (e3) return rej(e3);
                  const chunks = [];
                  const isManifest = e.fileName === manifestEntry.fileName;
                  const ws = isManifest ? null : fs.createWriteStream(target);
                  rs.on('data', (c) => { if (isManifest) chunks.push(c); done += c.length; onProgress({ doneBytes: done, totalBytes: total }); });
                  rs.on('error', rej);
                  if (isManifest) rs.on('end', () => { try { manifest = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* checked below */ } z2.readEntry(); });
                  else { ws.on('error', rej); ws.on('close', () => { if (e.getLastModDate) { try { fs.utimesSync(target, new Date(), e.getLastModDate()); } catch { /* keep */ } } z2.readEntry(); }); rs.pipe(ws); }
                });
              });
              z2.readEntry();
            });
          });
        } catch (e) {
          await fsp.rm(dest, { recursive: true, force: true }); // no half-extracted folder left behind
          return resolve({ error: e.message === 'unsafe' ? 'unsafe' : 'extract-failed', detail: e.message });
        }
        const w = manifest?.app === 'Deskspace' && manifest.workspace;
        if (!w || !Array.isArray(w.items)) return resolve({ error: 'not-deskspace' });
        const items = w.items.map((i) => (i.type === 'link'
          ? { type: 'link', target: i.url, name: i.name, favorite: i.favorite }
          : (typeof i.path === 'string' && safeEntry(i.path) ? { type: i.type, target: path.join(dest, i.path), name: i.name, favorite: i.favorite } : null))).filter(Boolean);
        resolve({ ok: true, folder: dest, workspace: { name: w.name, color: w.color, icon: w.icon, linksInNewWindow: w.linksInNewWindow, items } });
      });
      zf.readEntry();
    });
  });
}

module.exports = { scan, pack, importShared, safeName, safeEntry, MANIFEST };
