// Renders build/logo.svg to PNGs, a Windows .ico and a light/dark preview sheet.
// Run: npx electron scripts/make-icons.cjs   (electron-builder makes the macOS .icns from build/icon.png)
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'build');
const svg = fs.readFileSync(path.join(root, 'logo.svg'), 'utf8');
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function ico(pngs) {
  // ICO container with PNG-compressed entries (supported since Windows Vista).
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, buf }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o); dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(buf.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.buf)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<html><body></body></html>');
  const render = (size, bg) => win.webContents.executeJavaScript(`new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = ${size};
      const x = c.getContext('2d');
      ${bg ? `x.fillStyle = '${bg}'; x.fillRect(0, 0, ${size}, ${size});` : ''}
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, ${size}, ${size});
      res(c.toDataURL('image/png'));
    };
    img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
  })`);
  const toBuf = (u) => Buffer.from(u.split(',')[1], 'base64');

  fs.mkdirSync(path.join(root, 'icons'), { recursive: true });
  const pngs = {};
  for (const s of SIZES) {
    pngs[s] = toBuf(await render(s));
    fs.writeFileSync(path.join(root, 'icons', `${s}x${s}.png`), pngs[s]);
  }
  fs.writeFileSync(path.join(root, 'icon.png'), pngs[1024]);
  fs.writeFileSync(path.join(root, 'icon.ico'), ico(ICO_SIZES.map((s) => ({ size: s, buf: pngs[s] }))));

  // Preview: each size on light (ground) and dark backgrounds, for checking legibility.
  const sheet = await win.webContents.executeJavaScript(`new Promise(async (res) => {
    const sizes = [16, 32, 64, 128, 256];
    const c = document.createElement('canvas'); c.width = 900; c.height = 600;
    const x = c.getContext('2d');
    x.fillStyle = '#F4EFE6'; x.fillRect(0, 0, 900, 300);
    x.fillStyle = '#1E1E1E'; x.fillRect(0, 300, 900, 300);
    const img = new Image();
    img.onload = () => {
      let px = 24;
      for (const s of sizes) { x.drawImage(img, px, 150 - s / 2, s, s); x.drawImage(img, px, 450 - s / 2, s, s); px += s + 40; }
      res(c.toDataURL('image/png'));
    };
    img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
  })`);
  fs.writeFileSync(path.join(root, 'icon-preview.png'), toBuf(sheet));
  console.log('icons written to', root);
  app.quit();
});
