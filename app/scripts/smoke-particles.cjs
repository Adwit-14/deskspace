// Development check of the particle field in the real window: moves the mouse, captures screenshots,
// measures frame rate and CPU, and checks the ring lag, the over-card dimming and the leave fade.
'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = (win) => {
  win.webContents.once('did-finish-load', async () => {
    const out = {};
    const dir = path.join(__dirname, '..', 'test-output');
    fs.mkdirSync(dir, { recursive: true });
    const shot = async (name) => fs.writeFileSync(path.join(dir, name), (await win.webContents.capturePage()).toPNG());
    const js = (s) => win.webContents.executeJavaScript(s);
    const move = (x, y) => win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
    try {
      win.setSize(1280, 800); win.center(); win.show(); win.focus();
      // Seed a few workspaces so every screen has content.
      await js(`(async () => { const d = window.deskspace;
        for (const [n, c] of [['Fellowship task','amber'],['Amble case study','teal'],['Kya Scene Tha','clay']]) {
          const ws = await d.createWorkspace({ name: n, color: c });
          await d.addItems(ws.id, [{ type: 'link', target: 'https://www.figma.com/file/x' }, { type: 'link', target: 'https://docs.google.com/document/d/y' }]);
        } })()`);
      await js('sessionStorage.clear(); location.reload()').catch(() => {});
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await sleep(450); await shot('1-intro-450ms.png');
      await sleep(900); await shot('2-intro-1350ms.png');
      await sleep(800);
      out.particles = await js('window.__particles.stats().particles');

      // Circle the mouse over empty desk area and sample how far the ring centre trails behind.
      const cx = 900, cy = 640, r = 90;
      const cpuBefore = app.getAppMetrics().find((m) => m.type === 'Tab')?.cpu.percentCPUUsage;
      const fpsP = js(`new Promise((res) => { let f = 0; const t0 = performance.now(); (function tick() { f++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(Math.round(f / ((performance.now() - t0) / 1000))); })(); })`);
      const lags = [];
      for (let i = 0; i < 120; i++) {
        const a = (i / 60) * Math.PI;
        move(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        await sleep(16);
        if (i % 20 === 19) {
          const s = await js('window.__particles.stats().ring');
          lags.push(Math.round(Math.hypot(s.x - (cx + Math.cos(a) * r), s.y - (cy + Math.sin(a) * r))));
        }
      }
      out.fpsWhileMoving = await fpsP;
      out.ringLagPx = lags;
      await sleep(100);
      out.cpuPercentRendererWhileMoving = Math.round(app.getAppMetrics().find((m) => m.type === 'Tab')?.cpu.percentCPUUsage ?? -1);
      out.cpuBefore = cpuBefore;
      await sleep(700); // settle
      const settled = await js('window.__particles.stats().ring');
      out.settledLagPx = Math.round(Math.hypot(settled.x - (cx + Math.cos(2 * Math.PI) * r), settled.y - (cy + Math.sin(2 * Math.PI) * r)));
      await shot('3-ring-on-desk.png');

      // Idle CPU with the cursor resting.
      await sleep(1500);
      out.cpuPercentRendererIdle = Math.round(app.getAppMetrics().find((m) => m.type === 'Tab')?.cpu.percentCPUUsage ?? -1);

      // Over a card: field dims.
      const rect = await js(`(() => { const r = document.querySelector('.card').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 20 }; })()`);
      for (let i = 0; i < 10; i++) { move(rect.x + i, rect.y); await sleep(16); }
      await sleep(700);
      out.fieldOpacityOverCard = +(await js('window.__particles.stats().fieldOpacity')).toFixed(2);
      await shot('4-ring-over-card.png');

      // Over the hero (text on dark gradient) for readability.
      const hero = await js(`(() => { const r = document.querySelector('.hero').getBoundingClientRect(); return { x: r.x + 160, y: r.y + 60 }; })()`);
      for (let i = 0; i < 10; i++) { move(hero.x + i, hero.y); await sleep(16); }
      await sleep(600); await shot('5-ring-over-hero.png');

      // Leave the window: ring relaxes within about a second.
      win.webContents.sendInputEvent({ type: 'mouseLeave', x: 0, y: 0 });
      await js(`document.dispatchEvent(new PointerEvent('pointerout', { relatedTarget: null }))`);
      await sleep(1100);
      out.ringActiveAfterLeave1s = +(await js('window.__particles.stats().ring.active')).toFixed(2);

      // Editor drawer open (readability over the field).
      await js(`document.querySelector('.card-head').click()`);
      await sleep(500); await shot('6-drawer.png');
    } catch (e) { out.error = String(e && e.stack || e); }
    fs.writeFileSync(path.join(__dirname, '..', 'smoke-result.json'), JSON.stringify(out, null, 2));
    app.quit();
  });
};
