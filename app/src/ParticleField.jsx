import { useEffect, useRef } from 'react';
import { createParticleField } from './particles.js';

let current = null;
/** Lets other parts of the UI make the ring swell (for example when a workspace opens). */
export const pulseField = () => current?.pulse();

/** Full-window canvas fixed behind the UI. pointer-events: none; listens to the window instead. */
export function ParticleField({ reducedMotion, intro, dark, mode }) {
  const ref = useRef(null);
  const field = useRef(null);
  const osReduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    field.current = createParticleField(ref.current, { reducedMotion: reducedMotion || osReduce(), dark, mode });
    current = field.current;
    window.__particles = field.current; // for tuning in dev tools
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => field.current?.setReducedMotion(reducedMotion || mq.matches);
    mq.addEventListener('change', onChange);
    return () => { mq.removeEventListener('change', onChange); field.current?.destroy(); field.current = null; current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { field.current?.setReducedMotion(reducedMotion || osReduce()); }, [reducedMotion]);
  useEffect(() => { field.current?.setTheme(dark); }, [dark]);
  useEffect(() => { field.current?.setMode(mode); }, [mode]);
  useEffect(() => { if (intro) field.current?.intro(); }, [intro]);
  return <canvas ref={ref} className="particle-field" aria-hidden="true" />;
}
