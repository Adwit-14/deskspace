'use strict';
const unsupported = {
  platform: process.platform,
  status: async () => ({ supported: false, reason: 'platform' }),
  list: async () => [],
  minimize: async (s) => ({ id: s.id, ok: false, reason: 'unconfirmed' }),
  restore: async (s) => ({ id: s.id, ok: false, reason: 'unconfirmed' }),
  thumbnailSourceId: () => null,
};

function load() {
  try {
    if (process.platform === 'win32') return require('./win32.cjs');
    if (process.platform === 'darwin') return require('./darwin.cjs');
  } catch (e) {
    return { ...unsupported, status: async () => ({ supported: false, reason: 'load-failed', detail: e.message }) };
  }
  return unsupported;
}

module.exports = load();
