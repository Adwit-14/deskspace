import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { ItemIcon, plural, trapTab } from './ui.jsx';
import { CloseIcon, WarnIcon } from './icons.jsx';

const TYPE = { link: 'Link', file: 'File', folder: 'Folder' };
export const fmtBytes = (b) => (b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(0)} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`);

/** Circular progress (0..1). `done` turns it into a check mark. */
export function ProgressRing({ value = 0, size = 120, stroke = 6, done = false, label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className={`ring ${done ? 'is-done' : ''}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
      <circle className="ring-value" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none"
        strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, done ? 1 : value)))}
        transform={`rotate(-90 ${size / 2} ${size / 2})`} strokeLinecap="round" />
      {done && <path className="ring-check" d={`M${size * 0.36} ${size * 0.51} l${size * 0.09} ${size * 0.09} l${size * 0.19} -${size * 0.2}`} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" pathLength="1" />}
    </svg>
  );
}

/** The packing scene: the workspace's item icons fly into a box, which closes when the zip is ready. */
function PackingScene({ items, progress, done }) {
  const icons = items.slice(0, 8);
  return (
    <div className={`pack-scene ${done ? 'is-done' : ''}`} aria-hidden="true">
      <div className="pack-ring"><ProgressRing value={progress} size={168} stroke={5} done={done} /></div>
      <div className="pack-box">
        <div className="pack-lid" />
        <div className="pack-body"><span className="pack-zipper" /></div>
      </div>
      {!done && icons.map((i, n) => (
        <span key={i.id} className="pack-chip" style={{ '--n': n, '--x': `${((n % 4) - 1.5) * 46}px` }}><ItemIcon item={i} /></span>
      ))}
    </div>
  );
}

/**
 * Share a workspace as one .zip: choose items (sizes shown), pick where to save, watch it pack.
 * The zip unzips anywhere; Deskspace can import it as a ready workspace.
 */
export function ShareDialog({ ws, missingIds = [], notify, onClose, reduce }) {
  const [sizes, setSizes] = useState(null); // itemId -> { ok, size, files, error }
  const [picked, setPicked] = useState(() => new Set(ws.items.filter((i) => !missingIds.includes(i.id)).map((i) => i.id)));
  const [phase, setPhase] = useState('choose'); // choose | packing | done | error
  const [prog, setProg] = useState({ doneBytes: 0, totalBytes: 0, doneFiles: 0, totalFiles: 0 });
  const [result, setResult] = useState(null);
  const ref = useRef(null);

  useEffect(() => { api.shareScan(ws.id).then((r) => setSizes(Object.fromEntries(r.map((x) => [x.itemId, x])))); }, [ws.id]);
  useEffect(() => {
    if (!sizes) return;
    setPicked((s) => new Set([...s].filter((id) => sizes[id]?.ok !== false)));
  }, [sizes]);
  useEffect(() => api.onShareProgress?.((p) => { if (p.wsId === ws.id) setProg(p); }), [ws.id]);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('button, input')?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && phase !== 'packing') onClose(); if (e.key === 'Tab') trapTab(e, ref.current); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose, phase]);

  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const chosen = ws.items.filter((i) => picked.has(i.id));
  const total = chosen.reduce((a, i) => a + (sizes?.[i.id]?.size || 0), 0);
  const fileCount = chosen.reduce((a, i) => a + (sizes?.[i.id]?.files || 0), 0);
  const links = chosen.filter((i) => i.type === 'link').length;

  const start = async () => {
    setPhase('packing');
    setProg({ doneBytes: 0, totalBytes: total, doneFiles: 0, totalFiles: fileCount });
    const r = await api.sharePack(ws.id, chosen.map((i) => i.id));
    if (r.canceled) { setPhase('choose'); return; }
    if (r.cancelled) { setPhase('choose'); notify({ text: 'Sharing stopped. No zip was made.' }); return; }
    setResult(r);
    setPhase(r.ok ? 'done' : 'error');
  };

  const pct = phase === 'done' ? 1 : prog.totalBytes ? prog.doneBytes / prog.totalBytes : prog.totalFiles ? prog.doneFiles / prog.totalFiles : 0;
  const file = result?.file || '';
  const fileName = file.split(/[\\/]/).pop();
  const where = file.split(/[\\/]/).slice(-2, -1)[0];

  return (
    <div className="dialog-wrap">
      <div className="scrim" onClick={() => { if (phase !== 'packing') onClose(); }} />
      <div className="dialog picker share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title" ref={ref} data-tag={ws.color}>
        <div className="picker-head">
          <h2 id="share-title">{phase === 'done' ? 'Ready to share' : `Share ${ws.name}`}</h2>
          {phase !== 'packing' && <button className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>}
        </div>

        {phase === 'choose' && (
          <div className="picker-body">
            <p className="muted">Makes one .zip with copies of these files and folders, plus a page with the links. Anyone can unzip it, and Deskspace can import it as a workspace. Your files stay as they are.</p>
            <div className="add-buttons">
              <button className="btn btn-quiet btn-sm" onClick={() => setPicked(new Set(ws.items.filter((i) => sizes?.[i.id]?.ok !== false).map((i) => i.id)))}>Select all</button>
              <button className="btn btn-quiet btn-sm" onClick={() => setPicked(new Set())} disabled={!picked.size}>Clear</button>
            </div>
            <ul className="win-list" aria-label="Items to share">
              {ws.items.map((i) => {
                const s = sizes?.[i.id];
                const bad = s && !s.ok;
                return (
                  <li key={i.id}>
                    <label className={`win-row ${picked.has(i.id) ? 'checked' : ''} ${bad ? 'is-disabled' : ''}`}>
                      <input type="checkbox" className="check" checked={picked.has(i.id)} disabled={bad} onChange={() => toggle(i.id)} />
                      <span className="win-icon">{bad ? <WarnIcon className="warn-icon" /> : <ItemIcon item={i} />}</span>
                      <span className="win-text">
                        <span className="win-app">{i.name}</span>
                        <span className="win-title">
                          {bad ? s.error : i.type === 'link' ? 'Link, added to Links.html' : !s ? `${TYPE[i.type]} · measuring…` : i.type === 'folder' ? `Folder · ${plural(s.files, 'file')} · ${fmtBytes(s.size)}` : `File · ${fmtBytes(s.size)}`}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {(phase === 'packing' || phase === 'done') && (
          <div className={`picker-body share-stage ${reduce ? 'still' : ''}`}>
            <PackingScene items={chosen} progress={pct} done={phase === 'done'} />
            <div className="share-status" role="status" aria-live="polite">
              {phase === 'packing' ? (
                <>
                  <strong className="num">{Math.round(pct * 100)}%</strong>
                  <span className="muted num">Packing {Math.min(prog.doneFiles + 1, Math.max(prog.totalFiles, 1))} of {plural(Math.max(prog.totalFiles, 0), 'file')} · {fmtBytes(prog.doneBytes)} of {fmtBytes(prog.totalBytes)}</span>
                </>
              ) : (
                <>
                  <strong>{fileName}</strong>
                  <span className="muted num">{fmtBytes(result.zipBytes)} · {plural(result.files, 'file')}{result.links ? ` and ${plural(result.links, 'link')}` : ''} · saved in {where}</span>
                  {result.skipped?.length > 0 && <span className="muted">{plural(result.skipped.length, 'item')} could not be read and was left out.</span>}
                </>
              )}
            </div>
          </div>
        )}

        {phase === 'error' && (
          <div className="picker-body">
            <p>The zip could not be made: {result?.error || 'unknown error'}.</p>
            <p className="muted">Nothing was left half-written. Your files are untouched.</p>
          </div>
        )}

        <div className="picker-foot">
          {phase === 'choose' && (
            <>
              <span className="muted num" aria-live="polite">{picked.size ? `${fmtBytes(total)}${fileCount ? ` · ${plural(fileCount, 'file')}` : ''}${links ? ` · ${plural(links, 'link')}` : ''}` : 'Nothing selected'}</span>
              <span className="spacer" />
              <button className="btn btn-primary" disabled={!picked.size || !sizes} onClick={start}>Create zip…</button>
            </>
          )}
          {phase === 'packing' && (<><span className="spacer" /><button className="btn btn-quiet" onClick={() => api.shareCancel()}>Stop</button></>)}
          {phase === 'done' && (
            <>
              <button className="btn btn-quiet" onClick={() => api.shareReveal(file)}>Show in folder</button>
              <span className="spacer" />
              <button className="btn btn-primary" data-autofocus onClick={onClose}>Done</button>
            </>
          )}
          {phase === 'error' && (<><span className="spacer" /><button className="btn btn-quiet" onClick={() => setPhase('choose')}>Back</button></>)}
        </div>
      </div>
    </div>
  );
}
