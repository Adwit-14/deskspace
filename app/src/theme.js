import { useEffect, useState } from 'react';

/** Resolves the Theme setting (system, light or dark) and applies it to <html data-theme>. */
export function useTheme(setting = 'system') {
  const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const [systemDark, setSystemDark] = useState(() => !!mq?.matches);
  useEffect(() => {
    if (!mq) return undefined;
    const on = () => setSystemDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dark = setting === 'dark' || (setting === 'system' && systemDark);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  return dark;
}
