import { useEffect, useRef, useState } from 'react';
import { ItemIcon, plural, trapTab } from './ui.jsx';
import { CloseIcon, StarIcon } from './icons.jsx';

const TYPE = { link: 'Link', file: 'File', folder: 'Folder' };

/** Checklist of a workspace's items. Nothing opens until "Open selected"; then they open one by one. */
export function SelectItemsDialog({ ws, missingIds = [], onOpen, onClose }) {
  const [picked, setPicked] = useState(() => new Set());
  const ref = useRef(null);

  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input, button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab') trapTab(e, ref.current); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);

  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  // Favorites first, then the rest, each in the workspace's own order.
  const items = [...ws.items.filter((i) => i.favorite), ...ws.items.filter((i) => !i.favorite)];

  return (
    <div className="dialog-wrap">
      <div className="scrim" onClick={onClose} />
      <div className="dialog picker" role="dialog" aria-modal="true" aria-labelledby="select-title" ref={ref}>
        <div className="picker-head">
          <h2 id="select-title">Open from {ws.name}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="picker-body">
          <div className="add-buttons">
            <button className="btn btn-quiet btn-sm" onClick={() => setPicked(new Set(ws.items.map((i) => i.id)))}>Select all</button>
            <button className="btn btn-quiet btn-sm" onClick={() => setPicked(new Set())} disabled={!picked.size}>Clear</button>
          </div>
          <ul className="win-list" aria-label="Items">
            {items.map((i) => (
              <li key={i.id}>
                <label className={`win-row ${picked.has(i.id) ? 'checked' : ''}`}>
                  <input type="checkbox" className="check" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
                  <span className="win-icon"><ItemIcon item={i} /></span>
                  <span className="win-text">
                    <span className="win-app">{i.name}{i.favorite && <StarIcon filled className="inline-star" width={14} height={14} />}</span>
                    <span className="win-title">{TYPE[i.type]}{missingIds.includes(i.id) ? ' · moved or deleted' : ''}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="picker-foot">
          <span className="spacer" />
          <span className="muted" aria-live="polite">{picked.size ? `${picked.size} selected` : 'Nothing selected'}</span>
          <button className="btn btn-primary" disabled={!picked.size}
            onClick={() => onOpen(ws.items.filter((i) => picked.has(i.id)).map((i) => i.id))}>
            {picked.size ? `Open ${plural(picked.size, 'item')}` : 'Open selected'}
          </button>
        </div>
      </div>
    </div>
  );
}
