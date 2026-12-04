import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { Dialog, Segmented, Switch, trapTab } from './ui.jsx';
import { CloseIcon } from './icons.jsx';
import { play } from './sounds.js';

export function SettingsDrawer({ state, onSettings, onDeletedAll, onImport, onImportShared, onExported, onClose }) {
  const [confirm, setConfirm] = useState(false);
  const ref = useRef(null);
  const s = state.settings;

  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('button')?.focus();
    const onKey = (e) => { if (confirm) return; if (e.key === 'Escape') onClose(); if (e.key === 'Tab') trapTab(e, ref.current); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose, confirm]);

  const set = (k) => (v) => onSettings({ [k]: v });

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="settings-title" ref={ref}>
        <div className="drawer-head">
          <h2 id="settings-title">Settings</h2>
          <span className="spacer" />
          <button className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="drawer-body">
          <section className="settings-group" aria-labelledby="set-appearance">
            <h3 id="set-appearance">Appearance</h3>
            <div className="setting">
              <span className="field-label">Theme</span>
              <Segmented label="Theme" value={s.theme} onChange={set('theme')}
                options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
            </div>
            <div className="setting">
              <span className="field-label">Background</span>
              <Segmented label="Background" value={s.particles} onChange={set('particles')}
                options={[{ value: 'normal', label: 'Lively' }, { value: 'calm', label: 'Calm' }, { value: 'off', label: 'Off' }]} />
              <span className="muted">The dotted field that gathers around your cursor.</span>
            </div>
            <div className="setting">
              <span className="field-label">Reduce motion</span>
              <Switch checked={s.reducedMotion} onChange={set('reducedMotion')} label="Reduce motion" />
              <span className="muted">Movement is replaced with short fades.</span>
            </div>
            <div className="setting">
              <span className="field-label">Sounds</span>
              <Switch checked={s.sounds} onChange={(v) => { onSettings({ sounds: v }); if (v) setTimeout(() => play('open'), 50); }} label="Sounds" />
              <span className="muted">Quiet chimes when you open, minimize or restore a workspace.</span>
            </div>
          </section>

          <section className="settings-group" aria-labelledby="set-windows">
            <h3 id="set-windows">Windows</h3>
            <div className="setting">
              <span className="field-label">Window thumbnails</span>
              <Switch checked={s.thumbnails} onChange={set('thumbnails')} label="Window thumbnails" />
              <span className="muted">Shows small previews when you pick windows to minimize. They stay on this computer and are never saved.</span>
            </div>
            <div className="setting">
              <span className="field-label">Launch at login</span>
              <Switch checked={s.launchAtLogin} onChange={set('launchAtLogin')} label="Launch at login" />
              <span className="muted">Applies to the installed app only.</span>
            </div>
          </section>

          <section className="settings-group" aria-labelledby="set-data">
            <h3 id="set-data">Your data</h3>
            <span className="muted">Workspaces, settings and your desk photo are stored only on this computer:</span>
            <span className="path">{state.dataPath}</span>
            <div className="add-buttons">
              <button className="btn btn-quiet" onClick={async () => { const r = await api.exportData(); if (r?.ok) onExported(r); }}>Export workspaces…</button>
              <button className="btn btn-quiet" onClick={onImport}>Import…</button>
              <button className="btn btn-quiet" onClick={() => api.revealData()}>Show folder</button>
            </div>
            <span className="muted">An export holds your workspaces and their items, so you can move them to another computer. Remembered windows and your photo are not included.</span>
            <div className="add-buttons">
              <button className="btn btn-quiet" onClick={onImportShared}>Import shared workspace (.zip)…</button>
            </div>
            <span className="muted">For a .zip someone made with Share: its files are unzipped into a folder you choose and it appears as a workspace.</span>
            <div className="add-buttons">
              <button className="btn btn-danger" onClick={() => setConfirm(true)}>Delete all data</button>
            </div>
          </section>
        </div>
      </div>
      {confirm && (
        <Dialog
          title="Delete all data?"
          onCancel={() => setConfirm(false)}
          actions={<>
            <button className="btn btn-quiet" data-autofocus onClick={() => setConfirm(false)}>Cancel</button>
            <button className="btn btn-danger-solid" onClick={async () => { const st = await api.deleteAllData(); setConfirm(false); onDeletedAll(st); }}>Delete all data</button>
          </>}
        >
          <p>Every workspace, setting and your desk photo will be removed from Deskspace. This cannot be undone. Your own files, folders and links are not touched.</p>
        </Dialog>
      )}
    </>
  );
}
