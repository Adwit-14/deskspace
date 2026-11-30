// Runs Electron in smoke mode with a throwaway data folder.
const { spawnSync } = require('child_process');
const os = require('os'); const fs = require('fs'); const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-smoke-data-'));
const r = spawnSync(require('electron'), ['.'], { stdio: 'ignore', env: { ...process.env, DESKSPACE_SMOKE: dir, DESKSPACE_SMOKE_KIND: process.argv[2] || '' }, timeout: 60000 });
console.log(fs.readFileSync(path.join(__dirname, '..', 'smoke-result.json'), 'utf8'));
process.exit(r.status ?? 1);
