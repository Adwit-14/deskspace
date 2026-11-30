// Starts the Vite dev server, then Electron pointed at it.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const server = await createServer({ configFile: 'vite.config.mjs' });
await server.listen();
const url = server.resolvedUrls.local[0];
const electron = spawn(require('electron'), ['.'], { stdio: 'inherit', env: { ...process.env, DESKSPACE_DEV_URL: url } });
electron.on('exit', async (code) => { await server.close(); process.exit(code ?? 0); });
