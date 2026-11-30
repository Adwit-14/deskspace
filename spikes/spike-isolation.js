// Spike 3/4 round 2 (plain Node, Windows): `node spike-isolation.js snap` saves current window ids;
// `node spike-isolation.js run <titleRegex>` minimizes only NEW windows whose title matches (the simulated "tick"),
// checks no other window changed state, then restores. Never closes anything.
'use strict';
const fs = require('fs');
const w = require('./winwindows');
const snapFile = require('path').join(__dirname, '.snap.json');
const mode = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (mode === 'snap') {
    fs.writeFileSync(snapFile, JSON.stringify(w.listWindows([process.pid]).map((x) => x.id)));
    return console.log('snapshot saved');
  }
  const before = new Set(JSON.parse(fs.readFileSync(snapFile, 'utf8')));
  const re = new RegExp(process.argv[3], 'i');
  const all = w.listWindows([process.pid]);
  const recent = all.filter((x) => !before.has(x.id));
  const ticked = recent.filter((x) => re.test(x.title));
  const others = all.filter((x) => !ticked.includes(x));
  console.log('opened recently:', recent.map((x) => `${x.appName}: ${x.title}`));
  console.log('ticked:', ticked.map((x) => `${x.appName}: ${x.title}`));
  const mins = [];
  for (const t of ticked) mins.push({ app: t.appName, ...(await w.minimize(t)) });
  await sleep(300);
  const now = new Map(w.listWindows([process.pid]).map((x) => [x.id, x]));
  const changed = others.filter((o) => now.has(o.id) && now.get(o.id).minimized !== o.minimized).map((o) => o.appName);
  console.log('minimize results:', mins);
  console.log('other windows that changed state (must be empty):', changed, 'of', others.length, 'others');
  await sleep(1000);
  const res = [];
  for (const t of ticked) res.push({ app: t.appName, ...(await w.restore(t)) });
  console.log('restore results:', res);
})();
