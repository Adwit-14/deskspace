// Runs Electron in smoke mode with a throwaway data folder.
const { spawnSync } = require('child_process');
const os = require('os'); const fs = require('fs'); const path = require('path');
const kind = process.argv[2] || '';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-smoke-data-'));
const env = { ...process.env, DESKSPACE_SMOKE: dir, DESKSPACE_SMOKE_KIND: kind };
if (kind === 'v2') env.DESKSPACE_DRY_OPEN = '1'; // record opens instead of launching 16 apps
const r = spawnSync(require('electron'), ['.'], { stdio: 'ignore', env, timeout: 120000 });
console.log(fs.readFileSync(path.join(__dirname, '..', 'smoke-result.json'), 'utf8'));
process.exit(r.status ?? 1);
