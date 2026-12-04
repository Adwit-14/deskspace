'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yauzl = require('yauzl');
const { pack, importShared, scan, safeEntry, safeName } = require('../electron/share.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-share-'));
const listZip = (file) => new Promise((resolve, reject) => {
  yauzl.open(file, { lazyEntries: true }, (err, zf) => {
    if (err) return reject(err);
    const names = [];
    zf.on('entry', (e) => { names.push(e.fileName); zf.readEntry(); });
    zf.on('end', () => resolve(names));
    zf.readEntry();
  });
});

function fixture() {
  const src = tmp();
  const proj = path.join(src, 'Footage');
  fs.mkdirSync(path.join(proj, 'day 1', 'raw'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'empty'));
  fs.writeFileSync(path.join(proj, 'day 1', 'raw', 'clip.txt'), 'clip data');
  fs.writeFileSync(path.join(proj, 'notes.md'), '# notes');
  fs.writeFileSync(path.join(proj, '.DS_Store'), 'junk');
  const script = path.join(src, 'script.md');
  fs.writeFileSync(script, 'the script ✓ unicode');
  const other = path.join(src, 'other'); fs.mkdirSync(other);
  const dup = path.join(other, 'script.md'); fs.writeFileSync(dup, 'second script'); // same file name as script.md
  const ws = { id: 'w1', name: 'Kya: Scene / Tha', color: 'clay', icon: 'film', linksInNewWindow: true, items: [
    { id: 'a', type: 'folder', target: proj, name: 'Footage', favorite: true },
    { id: 'b', type: 'file', target: script, name: 'Script draft' },
    { id: 'c', type: 'file', target: dup, name: 'Old script' },
    { id: 'd', type: 'link', target: 'https://studio.youtube.com/', name: 'YouTube Studio' },
    { id: 'e', type: 'file', target: path.join(src, 'gone.txt'), name: 'Gone' },
  ] };
  return { src, ws, script, dup, proj };
}

test('pack: a normal zip with the files, folders (incl. empty), links page and manifest; originals untouched', async () => {
  const { ws, script, proj } = fixture();
  const before = fs.readFileSync(script);
  const out = path.join(tmp(), 'share.zip');
  const seen = [];
  const r = await pack(ws, ws.items.map((i) => i.id), out, { onProgress: (p) => seen.push(p) });
  assert.equal(r.ok, true);
  assert.equal(r.files, 4); // clip.txt, notes.md, script.md, script (2).md  (.DS_Store skipped)
  assert.equal(r.links, 1);
  assert.equal(r.skipped.length, 1); // the missing file is reported, not fatal
  const names = await listZip(out);
  const root = 'Kya Scene Tha'; // unsafe characters removed
  for (const n of [`${root}/Footage/day 1/raw/clip.txt`, `${root}/Footage/notes.md`, `${root}/Footage/empty/`, `${root}/script.md`, `${root}/script (2).md`, `${root}/Links.html`, `${root}/README.txt`, `${root}/deskspace-workspace.json`]) {
    assert.ok(names.includes(n), `missing ${n} in ${names.join(', ')}`);
  }
  assert.ok(!names.some((n) => n.includes('.DS_Store')));
  assert.ok(seen.length > 0 && seen.at(-1).doneBytes === seen.at(-1).totalBytes);
  assert.deepEqual(fs.readFileSync(script), before);
  assert.ok(fs.existsSync(path.join(proj, 'notes.md')));
  assert.ok(!fs.existsSync(`${out}.part`));
});

test('import: unzips into a new folder and returns a workspace pointing at the unzipped files', async () => {
  const { ws } = fixture();
  const out = path.join(tmp(), 'share.zip');
  await pack(ws, ws.items.map((i) => i.id), out);
  const dest = tmp();
  const r = await importShared(out, dest);
  assert.equal(r.ok, true);
  assert.equal(path.basename(r.folder), 'Kya Scene Tha');
  assert.equal(fs.readFileSync(path.join(r.folder, 'Footage', 'day 1', 'raw', 'clip.txt'), 'utf8'), 'clip data');
  assert.equal(fs.readFileSync(path.join(r.folder, 'script.md'), 'utf8'), 'the script ✓ unicode');
  assert.equal(fs.readFileSync(path.join(r.folder, 'script (2).md'), 'utf8'), 'second script');
  assert.ok(fs.statSync(path.join(r.folder, 'Footage', 'empty')).isDirectory());
  const w = r.workspace;
  assert.equal(w.name, 'Kya: Scene / Tha');
  assert.deepEqual(w.items.map((i) => [i.type, i.name]), [['folder', 'Footage'], ['file', 'Script draft'], ['file', 'Old script'], ['link', 'YouTube Studio']]);
  assert.equal(w.items[0].favorite, true);
  assert.equal(w.items[1].target, path.join(r.folder, 'script.md'));
  assert.equal(w.items[3].target, 'https://studio.youtube.com/');
  // A second import never overwrites: it gets its own folder.
  const again = await importShared(out, dest);
  assert.equal(path.basename(again.folder), 'Kya Scene Tha (2)');
});

test('only selected items are packed; a non-Deskspace zip is refused on import', async () => {
  const { ws } = fixture();
  const out = path.join(tmp(), 'some.zip');
  const r = await pack(ws, ['d'], out); // just the link
  assert.equal(r.files, 0);
  const names = await listZip(out);
  assert.ok(names.every((n) => !n.includes('Footage') && !n.includes('script')));
  // a plain zip without the manifest
  const yazl = require('yazl');
  const plain = path.join(tmp(), 'plain.zip');
  await new Promise((res) => { const z = new yazl.ZipFile(); z.addBuffer(Buffer.from('x'), 'a.txt'); z.outputStream.pipe(fs.createWriteStream(plain)).on('close', res); z.end(); });
  assert.deepEqual(await importShared(plain, tmp()), { error: 'not-deskspace' });
});

test('scan reports sizes, file counts and missing items', async () => {
  const { ws } = fixture();
  const r = await scan(ws);
  const by = Object.fromEntries(r.map((x) => [x.itemId, x]));
  assert.equal(by.a.files, 2);
  assert.equal(by.a.size, 'clip data'.length + '# notes'.length);
  assert.equal(by.d.size, 0);
  assert.equal(by.e.ok, false);
});

test('paths that escape the folder are refused; names are made safe', () => {
  for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\b', './x', '']) assert.equal(safeEntry(bad), false, bad);
  for (const good of ['a/b.txt', 'Footage/day 1/clip.mp4']) assert.equal(safeEntry(good), true, good);
  assert.equal(safeName('CON'), 'Workspace');
  assert.equal(safeName('a<b>c:d.'), 'a b c d');
});
