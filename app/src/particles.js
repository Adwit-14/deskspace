// Interactive dotted-particle background for Deskspace.
// One full-window canvas behind the UI. Around the cursor, particles gather into a soft halo ring of tiny dashes
// that point along the ring. Far from the cursor they rest as sparse, faint dots.
// Tune the feel with the constants below.

// ---------- Tuning ----------
export const PARTICLE_COUNT = 2000;        // at a 1440x900 window; scaled by window area, kept within MIN..MAX
export const PARTICLE_MIN = 1500;
export const PARTICLE_MAX = 2500;
export const RING_RADIUS = 170;            // px, halo radius around the cursor (brief: 140-200)
export const RING_THICKNESS = 26;          // px, how wide the dense band of the ring is
export const RING_REACH = 2.1;             // particles up to RING_RADIUS * this distance get pulled onto the ring
export const FOLLOW_SPEED = 0.1;           // lerp per frame for the ring centre following the cursor (brief: 0.08-0.12)
export const PARTICLE_EASE = 0.085;        // lerp per frame for each particle moving to its target
export const BREATH_AMOUNT = 0.08;         // ring radius breathes +-8 %
export const BREATH_PERIOD = 5000;         // ms per breath cycle
export const DRIFT = 1.6;                  // px, tiny idle drift per particle so the field never looks frozen
export const DASH_LENGTH = [3, 5];         // px, dash length range on the ring
export const DOT_LENGTH = 1.2;             // px, length far from the cursor (reads as a dot)
export const DASH_WIDTH = 1.5;             // px
export const FAR_ALPHA = 0.16;             // opacity of resting dots
export const NEAR_ALPHA = 0.78;            // opacity on the ring
export const REST_FRACTION = 0.42;         // share of particles visible at rest (sparse field); the rest appear only near the ring
export const LEAVE_EASE = 0.045;           // how fast the ring fades when the cursor leaves (about 1 s)
export const OVER_UI_OPACITY = 0.55;       // whole-field opacity while the cursor is over a card, drawer or dialog
export const COLORS = [                    // [colour, weight]: mostly ink and amber, a few warm accents
  ['#1B1A17', 0.5],
  ['#E8923A', 0.36],
  ['#C5573B', 0.08],
  ['#C9B58A', 0.06],
];
export const COLORS_DARK = [               // dark theme: light warm dashes instead of ink
  ['#F2EDE4', 0.5],
  ['#E8923A', 0.36],
  ['#E58468', 0.08],
  ['#D4C29A', 0.06],
];
export const CALM = { count: 0.6, follow: 0.06, nearAlpha: 0.55 }; // "Calm" background setting
export const PULSE_GROWTH = 0.35;          // ring grows 35 % for a moment when a workspace opens
const ALPHA_LEVELS = 7;                    // alpha is bucketed so each frame is a handful of stroke() calls

// ---------- Implementation ----------
const TAU = Math.PI * 2;
const pickColor = (r) => { let a = 0; for (let i = 0; i < COLORS.length; i++) { a += COLORS[i][1]; if (r <= a) return i; } return 0; };

export function createParticleField(canvas, { reducedMotion = false, dark = false, mode = 'normal' } = {}) {
  let palette = dark ? COLORS_DARK : COLORS;
  let calm = mode === 'calm';
  let pulse = 0;
  const ctx = canvas.getContext('2d', { alpha: true });
  let w = 0, h = 0, dpr = 1, n = 0;
  // Plain typed arrays, one pass per frame.
  let hx, hy, px, py, len, col, phase, spread, rest;
  let raf = 0, running = false, reduced = reducedMotion;
  const mouse = { x: 0, y: 0, inside: false, overUi: false };
  const ring = { x: 0, y: 0, active: 0, scale: 1, introStart: 0 };
  let fieldOpacity = 1;

  function seed() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    n = Math.round(Math.min(PARTICLE_MAX, Math.max(PARTICLE_MIN, PARTICLE_COUNT * (w * h) / (1440 * 900))) * (calm ? CALM.count : 1));
    hx = new Float32Array(n); hy = new Float32Array(n); px = new Float32Array(n); py = new Float32Array(n);
    len = new Float32Array(n); col = new Uint8Array(n); phase = new Float32Array(n); spread = new Float32Array(n); rest = new Uint8Array(n);
    // Jittered grid gives an even, calm resting field.
    const cols = Math.ceil(Math.sqrt(n * w / h)), rows = Math.ceil(n / cols);
    const cw = w / cols, ch = h / rows;
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = (i / cols) | 0;
      hx[i] = (c + 0.15 + Math.random() * 0.7) * cw;
      hy[i] = (r + 0.15 + Math.random() * 0.7) * ch;
      px[i] = hx[i]; py[i] = hy[i];
      len[i] = DASH_LENGTH[0] + Math.random() * (DASH_LENGTH[1] - DASH_LENGTH[0]);
      col[i] = pickColor(Math.random());
      phase[i] = Math.random() * TAU;
      // Gaussian-ish offset so the band is densest at the ring edge and fades out softly.
      spread[i] = ((Math.random() + Math.random() + Math.random()) / 3 - 0.5) * 2 * RING_THICKNESS;
      rest[i] = Math.random() < REST_FRACTION ? 1 : 0;
    }
    if (!mouse.inside) { ring.x = w / 2; ring.y = h / 2; }
  }

  // Buckets: per colour, per alpha level -> flat array of segment coordinates.
  const buckets = COLORS.map(() => Array.from({ length: ALPHA_LEVELS }, () => []));

  function frame(t) {
    raf = running ? requestAnimationFrame(frame) : 0;
    // Ring centre trails the cursor.
    const follow = calm ? CALM.follow : FOLLOW_SPEED;
    if (mouse.inside) { ring.x += (mouse.x - ring.x) * follow; ring.y += (mouse.y - ring.y) * follow; }
    pulse *= 0.93;
    ring.active += ((mouse.inside ? 1 : 0) - ring.active) * LEAVE_EASE;
    // Startup: the ring grows out from the centre while the desk lights up.
    if (ring.introStart) {
      const k = Math.min(1, (t - ring.introStart) / 1400);
      ring.scale = 1 - Math.pow(1 - k, 3);
      if (!mouse.inside) ring.active = 1; // hold the ring at the centre until the cursor takes over
      if (k >= 1) ring.introStart = 0;
    }
    fieldOpacity += ((mouse.overUi ? OVER_UI_OPACITY : 1) - fieldOpacity) * 0.08;

    const R = RING_RADIUS * ring.scale * (1 + BREATH_AMOUNT * Math.sin((t / BREATH_PERIOD) * TAU) + PULSE_GROWTH * pulse);
    const reach = R * RING_REACH + 1;
    const act = ring.active;
    const tt = t * 0.001;

    for (const b of buckets) for (const l of b) l.length = 0;

    for (let i = 0; i < n; i++) {
      // Tiny drift around home so the field never freezes.
      const ph = phase[i];
      const homeX = hx[i] + Math.sin(tt * 0.6 + ph) * DRIFT;
      const homeY = hy[i] + Math.cos(tt * 0.5 + ph * 1.3) * DRIFT;
      let dx = homeX - ring.x, dy = homeY - ring.y;
      let dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
      let tx = homeX, ty = homeY, pull = 0;
      if (act > 0.002 && dist < reach) {
        // Full pull near the centre, fading to none at the reach edge.
        const f = dist < R ? 1 : 1 - (dist - R) / (reach - R);
        pull = act * f * f * (3 - 2 * f);
        const target = R + spread[i];
        const nd = dist + (target - dist) * pull;
        tx = ring.x + (dx / dist) * nd; ty = ring.y + (dy / dist) * nd;
      }
      px[i] += (tx - px[i]) * PARTICLE_EASE;
      py[i] += (ty - py[i]) * PARTICLE_EASE;

      // How "on the ring" the particle is now: drives length and opacity.
      const ex = px[i] - ring.x, ey = py[i] - ring.y;
      const ed = Math.sqrt(ex * ex + ey * ey) || 0.001;
      const off = (ed - R) / (RING_THICKNESS * 1.6);
      const on = act * Math.exp(-off * off) * (pull > 0 ? 1 : 0.4);
      if (!rest[i] && on < 0.06) continue; // sparse when resting

      const a = Math.min(1, FAR_ALPHA + ((calm ? CALM.nearAlpha : NEAR_ALPHA) - FAR_ALPHA) * on * (1 + pulse * 0.4));
      const level = Math.min(ALPHA_LEVELS - 1, (a * ALPHA_LEVELS) | 0);
      const L = (DOT_LENGTH + (len[i] - DOT_LENGTH) * on) * 0.5;
      // Tangent to the ring (perpendicular to the radius) so the ring looks like it flows.
      const ux = -ey / ed, uy = ex / ed;
      buckets[col[i]][level].push(px[i] - ux * L, py[i] - uy * L, px[i] + ux * L, py[i] + uy * L);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = DASH_WIDTH;
    ctx.lineCap = 'round';
    for (let c = 0; c < buckets.length; c++) {
      ctx.strokeStyle = palette[c][0];
      for (let l = 0; l < ALPHA_LEVELS; l++) {
        const seg = buckets[c][l];
        if (!seg.length) continue;
        ctx.globalAlpha = ((l + 0.5) / ALPHA_LEVELS) * fieldOpacity;
        ctx.beginPath();
        for (let k = 0; k < seg.length; k += 4) { ctx.moveTo(seg[k], seg[k + 1]); ctx.lineTo(seg[k + 2], seg[k + 3]); }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // Reduced motion: static sparse dots only, drawn once.
  function drawStatic() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = FAR_ALPHA;
    ctx.lineWidth = DASH_WIDTH; ctx.lineCap = 'round';
    for (let c = 0; c < palette.length; c++) {
      ctx.strokeStyle = palette[c][0];
      ctx.beginPath();
      for (let i = 0; i < n; i++) if (rest[i] && col[i] === c) { ctx.moveTo(hx[i] - 0.6, hy[i]); ctx.lineTo(hx[i] + 0.6, hy[i]); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const start = () => { if (reduced || running || document.hidden) return; running = true; raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; };

  const UI_SELECTOR = '.card, .drawer, .dialog, .sidebar, .hero, .toast, .menu';
  const onMove = (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (!mouse.inside) { mouse.inside = true; if (ring.active < 0.05) { ring.x = mouse.x; ring.y = mouse.y; } }
    mouse.overUi = !!(e.target && e.target.closest && e.target.closest(UI_SELECTOR));
  };
  const onLeave = (e) => { if (!e.relatedTarget) { mouse.inside = false; mouse.overUi = false; } };
  const onBlur = () => { mouse.inside = false; };
  const onVis = () => (document.hidden ? stop() : start());
  let resizeT = 0;
  const onResize = () => { clearTimeout(resizeT); resizeT = setTimeout(() => { seed(); if (reduced) drawStatic(); }, 120); };

  seed();
  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerout', onLeave, { passive: true });
  window.addEventListener('blur', onBlur);
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  if (reduced) drawStatic(); else start();

  return {
    /** Opening a workspace: the ring swells for a moment. */
    pulse() { if (!reduced) { pulse = 1; if (!mouse.inside) ring.active = Math.max(ring.active, 0.8); } },
    setTheme(isDark) { palette = isDark ? COLORS_DARK : COLORS; if (reduced) drawStatic(); },
    setMode(m) { const was = calm; calm = m === 'calm'; if (was !== calm) { seed(); if (reduced) drawStatic(); } },
    /** Startup: ring grows out from the window centre, then follows the cursor once it moves. */
    intro() { if (reduced) return; ring.x = w / 2; ring.y = h / 2; ring.scale = 0; ring.introStart = performance.now(); },
    setReducedMotion(v) { reduced = v; if (v) { stop(); drawStatic(); } else start(); },
    stats: () => ({ particles: n, running, ring: { ...ring }, fieldOpacity }),
    destroy() {
      stop();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerout', onLeave);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}
