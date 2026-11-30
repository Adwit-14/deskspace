// macOS backend: talks to the small Swift helper (native/mac/DeskspaceWindows.swift) over stdin/stdout.
// UNTESTED: written on Windows. Needs Accessibility permission.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function helperPath() {
  const packaged = path.join(process.resourcesPath || '', 'deskspace-windows');
  const dev = path.join(__dirname, '..', '..', 'native', 'mac', 'deskspace-windows');
  return [packaged, dev].find((p) => p && fs.existsSync(p)) || null;
}

let proc = null;
let rid = 0;
const pending = new Map();

function ensure() {
  if (proc) return proc;
  const p = helperPath();
  if (!p) return null;
  proc = spawn(p, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  proc.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { const m = JSON.parse(line); pending.get(m.rid)?.(m); pending.delete(m.rid); } catch { /* ignore */ }
    }
  });
  proc.on('exit', () => { proc = null; for (const r of pending.values()) r({ error: 'helper-exited' }); pending.clear(); });
  app.on('will-quit', () => proc?.kill());
  return proc;
}

function send(req, timeoutMs = 4000) {
  const p = ensure();
  if (!p) return Promise.resolve({ error: 'no-helper' });
  const id = ++rid;
  return new Promise((resolve) => {
    const t = setTimeout(() => { pending.delete(id); resolve({ error: 'timeout' }); }, timeoutMs);
    pending.set(id, (m) => { clearTimeout(t); resolve(m); });
    p.stdin.write(JSON.stringify({ ...req, rid: id }) + '\n');
  });
}

const act = async (snap, cmd) => {
  const r = await send({ cmd, pid: snap.pid, wid: Number(snap.wid), startTime: snap.startTime });
  if (r.error) return { id: snap.id, ok: false, reason: r.error === 'permission' ? 'permission' : 'unconfirmed' };
  return { id: snap.id, ok: !!r.ok, already: r.already, reason: r.reason };
};

module.exports = {
  platform: 'darwin',
  async status(prompt = false) {
    if (!helperPath()) return { supported: false, reason: 'no-helper' };
    const r = await send({ cmd: 'status', prompt });
    if (r.error) return { supported: false, reason: r.error };
    return { supported: true, permission: r.trusted ? 'granted' : 'needs-accessibility' };
  },
  async list(exclude) {
    const r = await send({ cmd: 'list', exclude });
    if (r.error) throw Object.assign(new Error(r.error), { code: r.error });
    return r.windows.map((w) => ({ ...w, tabbed: /safari|chrome|firefox|edge|arc|finder|terminal|vscode/i.test(w.appKey) }));
  },
  minimize: (snap) => act(snap, 'minimize'),
  restore: (snap) => act(snap, 'restore'),
  thumbnailSourceId: (id) => `window:${String(id).split(':')[1]}:0`,
};
