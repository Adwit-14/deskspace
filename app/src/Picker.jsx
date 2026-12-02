import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { plural, trapTab } from './ui.jsx';
import { CloseIcon, MinimizeIcon } from './icons.jsx';

export const REASON = {
  gone: 'Already closed',
  changed: 'This is no longer the same window, so it was skipped',
  unconfirmed: 'Could not confirm it is the same window, so it was skipped',
  elevated: 'Runs as administrator. Windows only lets Deskspace minimize it if Deskspace also runs as administrator',
  'no-response': 'The app did not respond',
  permission: 'Accessibility permission is missing',
};

const appIconCache = new Map();
function AppIcon({ exePath }) {
  const [src, setSrc] = useState(appIconCache.get(exePath) ?? null);
  useEffect(() => {
    if (!exePath || appIconCache.has(exePath)) return;
    let live = true;
    api.iconFor(exePath).then((u) => { appIconCache.set(exePath, u); if (live) setSrc(u); });
    return () => { live = false; };
  }, [exePath]);
  return <span className="win-icon">{src ? <img src={src} alt="" /> : <MinimizeIcon />}</span>;
}

function Row({ w, checked, onToggle, collapsing }) {
  return (
    <li className={collapsing && checked ? 'collapsing' : undefined}>
      <label className={`win-row ${checked ? 'checked' : ''}`}>
        <input type="checkbox" className="check" checked={checked} onChange={onToggle} />
        <AppIcon exePath={w.exePath} />
        <span className="win-text">
          <span className="win-app">{w.appName}</span>
          <span className="win-title" title={w.title}>{w.title}</span>
          {(w.tabbed || w.adminLikely || w.minimized) && (
            <span className="win-notes">
              {w.minimized && <span>Already minimized</span>}
              {w.tabbed && <span>Minimizes with all its tabs</span>}
              {w.adminLikely && <span>May not respond: possibly running as administrator</span>}
            </span>
          )}
        </span>
        {w.thumbnail && <img className="win-thumb" src={w.thumbnail} alt="" />}
      </label>
    </li>
  );
}

const GROUPS = [
  { key: 'remembered', title: 'Picked last time' },
  { key: 'recent', title: 'Opened recently' },
  { key: null, title: 'Other windows' },
];

export function MinimizePicker({ ws, onClose, onDone, onSqueeze, notify, fallbackReason }) {
  const [collapsing, setCollapsing] = useState(false);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  // As a fallback (Deskspace couldn't tell which windows are this workspace's), remembering is on by default
  // so the next Minimize can work on its own.
  const [remember, setRemember] = useState(fallbackReason === 'unknown' || (ws.remembered || []).length > 0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  const ref = useRef(null);

  const load = useCallback(async () => {
    setData(null);
    try { setData(await api.listWindows(ws.id)); }
    catch { setData({ status: { supported: true, permission: 'error' }, windows: [] }); }
  }, [ws.id]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab') trapTab(e, ref.current); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);

  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const run = async () => {
    if (!picked.size) return;
    setBusy(true);
    try {
      const results = await api.minimizeWindows(ws.id, [...picked], remember);
      const ok = results.filter((r) => r.ok).length;
      const bad = results.filter((r) => !r.ok);
      onDone();
      if (!bad.length) {
        // Motion only (the windows are already minimized): rows collapse, then the card squeezes.
        notify({ text: `Minimized ${plural(ok, 'window')}.` });
        setCollapsing(true);
        setTimeout(() => { onClose(); onSqueeze?.(); }, 260);
      }
      else setFailed({ ok, total: results.length, bad });
    } finally { setBusy(false); }
  };

  const s = data?.status;
  let body;
  if (failed) {
    body = (
      <div className="picker-body">
        <p>{failed.ok ? `Minimized ${failed.ok} of ${plural(failed.total, 'window')}.` : 'No windows were minimized.'} Nothing was closed.</p>
        <ul className="fail-list">
          {failed.bad.map((b) => <li key={b.id}><strong>{b.appName}</strong>{b.title ? `: ${b.title}` : ''}<br /><span className="muted">{REASON[b.reason] || REASON.unconfirmed}</span></li>)}
        </ul>
      </div>
    );
  } else if (!data) {
    body = <div className="picker-body"><p className="muted">Looking for open windows…</p></div>;
  } else if (!s.supported) {
    body = (
      <div className="picker-body">
        <p>Minimize is not available on this computer yet.</p>
        <p className="muted">{s.reason === 'no-helper' ? 'The macOS window helper is missing from this build.' : 'This system is not supported.'} Open workspace and everything else keep working.</p>
      </div>
    );
  } else if (s.permission === 'needs-accessibility') {
    body = (
      <div className="picker-body">
        <p>Deskspace needs Accessibility permission to minimize other apps’ windows.</p>
        <p className="muted">Turn on Deskspace in System Settings, Privacy and Security, Accessibility. Open workspace and everything else keep working without it.</p>
        <div className="add-buttons">
          <button className="btn btn-quiet" onClick={() => api.openAccessibilitySettings()}>Open System Settings</button>
          <button className="btn btn-quiet" onClick={load}>Check again</button>
        </div>
      </div>
    );
  } else if (s.permission === 'error') {
    body = <div className="picker-body"><p>Open windows could not be listed.</p><div className="add-buttons"><button className="btn btn-quiet" onClick={load}>Try again</button></div></div>;
  } else if (!data.windows.length) {
    body = <div className="picker-body"><p className="muted">No other windows are open.</p></div>;
  } else {
    body = (
      <div className="picker-body picker-list">
        {fallbackReason === 'unknown' && (
          <p className="picker-note">Deskspace couldn’t tell which windows belong to {ws.name}. Tick them once; with Remember on, Minimize will find them on its own next time.</p>
        )}
        {GROUPS.map((g) => {
          const rows = data.windows.filter((w) => w.hint === g.key);
          if (!rows.length) return null;
          return (
            <section key={g.title} aria-label={g.title}>
              <h3 className="group-title">{g.title}</h3>
              <ul className="win-list">
                {rows.map((w) => <Row key={w.id} w={w} checked={picked.has(w.id)} collapsing={collapsing} onToggle={() => toggle(w.id)} />)}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  const listing = data && s?.supported && s.permission === 'granted' && data.windows.length > 0 && !failed;

  return (
    <div className="dialog-wrap">
      <div className="scrim" onClick={onClose} />
      <div className="dialog picker" role="dialog" aria-modal="true" aria-labelledby="picker-title" ref={ref}>
        <div className="picker-head">
          <h2 id="picker-title">Minimize windows for {ws.name}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        {body}
        <div className="picker-foot">
          {listing ? (
            <>
              <label className="remember">
                <input type="checkbox" className="check" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember for this workspace
              </label>
              <span className="spacer" />
              <span className="muted" aria-live="polite">{picked.size ? `${picked.size} selected` : 'Nothing selected'}</span>
              <button className="btn btn-primary" onClick={run} disabled={!picked.size || busy}>Minimize selected</button>
            </>
          ) : (
            <><span className="spacer" /><button className="btn btn-quiet" onClick={onClose}>{failed ? 'Done' : 'Close'}</button></>
          )}
        </div>
      </div>
    </div>
  );
}
