// Optional, quiet interface sounds (Settings > Sounds, off by default).
// Synthesised with Web Audio, so there are no audio files to bundle or license.
let ctx = null;
let enabled = false;

export const setSoundsEnabled = (v) => { enabled = !!v; };

function tone(freq, start, dur, gain = 0.05, type = 'sine') {
  const t0 = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

const SOUNDS = {
  open: () => { tone(660, 0, 0.18); tone(990, 0.07, 0.22, 0.04); },     // soft rising two-note chime
  minimize: () => { tone(520, 0, 0.14, 0.04); tone(390, 0.06, 0.18, 0.035); }, // gentle falling pair
  restore: () => { tone(440, 0, 0.14, 0.04); tone(660, 0.06, 0.18, 0.035); },
  tick: () => tone(1200, 0, 0.05, 0.025, 'triangle'),                    // checkbox / small actions
  undo: () => tone(500, 0, 0.12, 0.035),
};

export function play(name) {
  if (!enabled || !SOUNDS[name]) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    SOUNDS[name]();
  } catch { /* sound is never essential */ }
}
