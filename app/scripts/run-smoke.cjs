// Runs Electron in smoke mode with a throwaway data folder.
const { spawnSync } = require('child_process');
const os = require('os'); const fs = require('fs'); const path = require('path');
const kind = process.argv[2] || '';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-smoke-data-'));
const env = { ...process.env, DESKSPACE_SMOKE: dir, DESKSPACE_SMOKE_KIND: kind };
if (kind === 'v2') env.DESKSPACE_DRY_OPEN = '1'; // record opens instead of launching 16 apps
if (kind === 'v3') { // a real project folder, where the zip goes, and where an import unzips (no native pickers in tests)
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-v3-'));
  for (const d of ['src', 'shared', 'imported']) fs.mkdirSync(path.join(work, d));
  Object.assign(env, {
    DESKSPACE_V3_SRC: path.join(work, 'src'),
    DESKSPACE_SHARE_OUT: path.join(work, 'shared', 'Kya Scene Tha.zip'),
    DESKSPACE_IMPORT_ZIP: path.join(work, 'shared', 'Kya Scene Tha.zip'),
    DESKSPACE_IMPORT_DIR: path.join(work, 'imported'),
  });
}
const r = spawnSync(require('electron'), ['.'], { stdio: 'ignore', env, timeout: 180000 });
console.log(fs.readFileSync(path.join(__dirname, '..', 'smoke-result.json'), 'utf8'));
process.exit(r.status ?? 1);
