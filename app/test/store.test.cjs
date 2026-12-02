'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, defaultItemName } = require('../electron/store.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-test-'));

test('workspaces and items survive a restart', () => {
  const dir = tmp();
  const s = new Store(dir);
  const ws = s.createWorkspace({ name: 'Fellowship task' });
  s.addItems(ws.id, [
    { type: 'link', target: 'https://www.figma.com/file/abc/Brief' },
    { type: 'folder', target: path.join(dir) },
  ]);
  const again = new Store(dir);
  assert.equal(again.data.workspaces.length, 1);
  assert.equal(again.data.workspaces[0].name, 'Fellowship task');
  assert.equal(again.data.workspaces[0].items.length, 2);
  assert.equal(again.data.workspaces[0].items[0].name, 'figma.com/file');
});

test('rejects unsafe or malformed items', () => {
  const s = new Store(tmp());
  const ws = s.createWorkspace({});
  const r = s.addItems(ws.id, [
    { type: 'link', target: 'javascript:alert(1)' },
    { type: 'link', target: 'file:///C:/Windows/System32/cmd.exe' },
    { type: 'file', target: 'relative/path.txt' },
    { type: 'program', target: 'C:\\x.exe' },
    { type: 'link', target: 'https://ok.example/' },
  ]);
  assert.equal(r.added, 1);
  assert.equal(r.rejected, 4);
});

test('update keeps valid fields, ignores bad colour, reorders items', () => {
  const s = new Store(tmp());
  const ws = s.createWorkspace({ name: 'A' });
  s.addItems(ws.id, [{ type: 'link', target: 'https://a.example/' }, { type: 'link', target: 'https://b.example/' }]);
  const items = [...s.find(ws.id).items].reverse();
  const u = s.updateWorkspace(ws.id, { name: '  Amble case study ', color: 'purple', items });
  assert.equal(u.name, 'Amble case study');
  assert.equal(u.color, ws.color);
  assert.deepEqual(u.items.map((i) => i.target), ['https://b.example/', 'https://a.example/']);
});

test('new workspaces take unused colours', () => {
  const s = new Store(tmp());
  const colours = [1, 2, 3].map(() => s.createWorkspace({}).color);
  assert.equal(new Set(colours).size, 3);
});

test('unreadable data file is kept aside, not overwritten', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'deskspace.json'), '{ not json');
  const s = new Store(dir);
  assert.equal(s.data.workspaces.length, 0);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('deskspace.unreadable-')));
});

test('delete all removes the data folder', () => {
  const dir = tmp();
  const s = new Store(dir);
  s.createWorkspace({ name: 'X' });
  s.deleteAll();
  assert.equal(fs.existsSync(dir), false);
  assert.equal(new Store(dir).data.workspaces.length, 0);
});

test('typed settings: booleans and fixed choices only', () => {
  const s = new Store(tmp());
  assert.equal(s.data.settings.theme, 'system');
  s.setSettings({ theme: 'dark', view: 'list', particles: 'calm', sounds: 1, bogus: true });
  assert.deepEqual([s.data.settings.theme, s.data.settings.view, s.data.settings.particles, s.data.settings.sounds], ['dark', 'list', 'calm', true]);
  s.setSettings({ theme: 'purple', view: 7 });
  assert.equal(s.data.settings.theme, 'dark');
  assert.equal(s.data.settings.view, 'list');
  assert.equal('bogus' in s.data.settings, false);
});

test('damaged data file falls back to the last good backup', () => {
  const dir = tmp();
  const s = new Store(dir);
  s.createWorkspace({ name: 'Keep me' });
  s.createWorkspace({ name: 'Second' }); // backup now holds the version with "Keep me"
  fs.writeFileSync(path.join(dir, 'deskspace.json'), '{ broken');
  const again = new Store(dir);
  assert.equal(again.recovered, true);
  assert.ok(again.data.workspaces.some((w) => w.name === 'Keep me'));
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('deskspace.unreadable-')));
});

test('duplicate gets fresh ids; restore puts a deleted workspace back in place', () => {
  const s = new Store(tmp());
  const a = s.createWorkspace({ name: 'A' });
  s.addItems(a.id, [{ type: 'link', target: 'https://a.example/' }]);
  s.createWorkspace({ name: 'B' });
  const copy = s.duplicateWorkspace(a.id);
  assert.equal(copy.name, 'A copy');
  assert.notEqual(copy.id, a.id);
  assert.notEqual(copy.items[0].id, s.find(a.id).items[0].id);
  assert.deepEqual(s.data.workspaces.map((w) => w.name), ['A', 'A copy', 'B']);
  const snap = structuredClone(s.find(a.id));
  s.deleteWorkspace(a.id);
  s.restoreWorkspace(snap, 0);
  assert.deepEqual(s.data.workspaces.map((w) => w.name), ['A', 'A copy', 'B']);
  assert.equal(s.find(a.id).items.length, 1);
});

test('export leaves out remembered windows; import adds with new ids and rejects other files', () => {
  const s = new Store(tmp());
  const a = s.createWorkspace({ name: 'Video', icon: 'film' });
  s.addItems(a.id, [{ type: 'link', target: 'https://studio.youtube.com/' }]);
  s.updateWorkspace(a.id, { remembered: [{ appKey: 'msedge', appName: 'Edge', title: 'private title' }], linksInNewWindow: true });
  const out = s.exportData();
  assert.equal(JSON.stringify(out).includes('private title'), false);
  const other = new Store(tmp());
  const r = other.importData(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(r, { added: 1, items: 1 });
  assert.equal(other.data.workspaces[0].icon, 'film');
  assert.equal(other.data.workspaces[0].linksInNewWindow, true);
  assert.notEqual(other.data.workspaces[0].id, a.id);
  assert.throws(() => other.importData({ workspaces: [] }), /not-deskspace/);
});

test('workspace icon and link option are validated', () => {
  const s = new Store(tmp());
  const w = s.createWorkspace({});
  assert.equal(w.icon, 'letter');
  s.updateWorkspace(w.id, { icon: 'rocket' });
  s.updateWorkspace(w.id, { icon: '<script>' });
  assert.equal(s.find(w.id).icon, 'rocket');
});

test('a data file from before favorites and display names loads without changes or loss', () => {
  const dir = tmp();
  // Exactly the shape version 0.1 saved: no icon, favorite, linksInNewWindow or remembered fields.
  fs.writeFileSync(path.join(dir, 'deskspace.json'), JSON.stringify({
    version: 1,
    workspaces: [{ id: 'old-1', name: 'Fellowship task', color: 'teal', createdAt: 1, items: [
      { id: 'i1', type: 'link', target: 'https://www.figma.com/file/abc', name: 'Figma file' },
      { id: 'i2', type: 'folder', target: path.join(dir), name: 'Drive' },
    ] }],
    settings: { reducedMotion: true, thumbnails: false, launchAtLogin: false },
  }));
  const s = new Store(dir);
  const ws = s.find('old-1');
  assert.equal(ws.name, 'Fellowship task');
  assert.deepEqual(ws.items.map((i) => [i.id, i.name, i.favorite]), [['i1', 'Figma file', false], ['i2', 'Drive', false]]);
  assert.equal(s.data.settings.reducedMotion, true);
  assert.equal(s.data.settings.theme, 'system');
});

test('favorite and display name persist; renaming never changes the real target', () => {
  const dir = tmp();
  const s = new Store(dir);
  const w = s.createWorkspace({ name: 'A' });
  s.addItems(w.id, [{ type: 'folder', target: dir }]);
  const item = s.find(w.id).items[0];
  s.updateWorkspace(w.id, { items: [{ ...item, name: 'My exports', favorite: true }] });
  const again = new Store(dir).find(w.id).items[0];
  assert.deepEqual([again.id, again.name, again.favorite, again.target], [item.id, 'My exports', true, dir]);
  s.updateWorkspace(w.id, { items: [{ ...item, name: '   ' }] }); // empty name: falls back, never blank
  assert.ok(s.find(w.id).items[0].name.trim().length > 0);
});

test('default item names', () => {
  assert.equal(defaultItemName('link', 'https://studio.youtube.com/channel/x'), 'studio.youtube.com/channel');
  assert.equal(defaultItemName('folder', 'C:\\Users\\me\\Footage'), 'Footage'); // Windows path, on any OS
  assert.equal(defaultItemName('folder', '/Users/me/Movies/Footage/'), 'Footage'); // macOS path, trailing slash
  assert.equal(defaultItemName('file', '/Users/me/notes.md'), 'notes.md');
});
