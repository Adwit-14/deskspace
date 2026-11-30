// Desk photo: stored only in the app data folder as photo.jpg. Never uploaded anywhere.
'use strict';
const fs = require('fs');
const path = require('path');
const { dialog, systemPreferences } = require('electron');

const MAX_INPUT = 30 * 1024 * 1024; // 30 MB source image
const MAX_SAVED = 8 * 1024 * 1024;  // cropped JPEG from the renderer

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  const brand = buf.toString('ascii', 4, 12);
  if (/^ftyp(heic|heix|hevc|mif1|msf1|heim|heis)/.test(brand)) return 'image/heic';
  return null;
}

/** Opens the system file picker and returns the image as a data URL for the crop step. */
async function pick(win) {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose a photo',
    properties: ['openFile'],
    filters: [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'] }],
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const file = r.filePaths[0];
  const st = fs.statSync(file);
  if (st.size > MAX_INPUT) return { error: 'too-big' };
  const buf = fs.readFileSync(file);
  const type = sniff(buf);
  // Chromium cannot decode HEIC, so say so instead of failing silently.
  if (type === 'image/heic') return { error: 'heic' };
  if (!type) return { error: 'not-image' };
  return { dataUrl: `data:${type};base64,${buf.toString('base64')}` };
}

function photoFile(dir) { return path.join(dir, 'photo.jpg'); }

function get(dir, photo) {
  if (!photo) return null;
  try { return `data:image/jpeg;base64,${fs.readFileSync(photoFile(dir)).toString('base64')}`; } catch { return null; }
}

/** Saves the cropped JPEG (data URL from the renderer's canvas). */
function save(dir, dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Bad image');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > MAX_SAVED || sniff(buf) !== 'image/jpeg') throw new Error('Bad image');
  fs.mkdirSync(dir, { recursive: true });
  const tmp = photoFile(dir) + '.tmp';
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, photoFile(dir));
  return { file: 'photo.jpg', updatedAt: Date.now() };
}

function remove(dir) {
  fs.rmSync(photoFile(dir), { force: true });
}

/** Camera permission at the OS level. macOS asks the person once; Windows is controlled in Settings. */
async function cameraAccess(ask) {
  if (process.platform === 'darwin') {
    let s = systemPreferences.getMediaAccessStatus('camera');
    if (s === 'not-determined' && ask) s = (await systemPreferences.askForMediaAccess('camera')) ? 'granted' : 'denied';
    return s; // not-determined | granted | denied | restricted
  }
  if (process.platform === 'win32') {
    try { return systemPreferences.getMediaAccessStatus('camera'); } catch { return 'unknown'; }
  }
  return 'unknown';
}

module.exports = { pick, get, save, remove, cameraAccess, sniff };
