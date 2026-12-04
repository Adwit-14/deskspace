import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { CloseIcon, typeIcon } from './icons.jsx';

const iconCache = new Map();
export function ItemIcon({ item }) {
  const [src, setSrc] = useState(item.type === 'link' ? null : iconCache.get(item.target) ?? null);
  useEffect(() => {
    if (item.type === 'link' || iconCache.has(item.target)) return;
    let live = true;
    api.iconFor(item.target).then((u) => { iconCache.set(item.target, u); if (live) setSrc(u); });
    return () => { live = false; };
  }, [item.target, item.type]);
  const Fallback = typeIcon[item.type];
  return src ? <img src={src} alt="" /> : <Fallback />;
}

/** Modal dialog with focus trap-lite: focuses first button, Escape cancels, focus returns on close. */
export function Dialog({ title, children, actions, onCancel, labelledBy = 'dlg-title' }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('[data-autofocus]')?.focus() || ref.current?.querySelector('button')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onCancel(); }
      if (e.key === 'Tab') trapTab(e, ref.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, [onCancel]);
  return (
    <div className="dialog-wrap">
      <div className="scrim" onClick={onCancel} />
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={ref}>
        <h2 id={labelledBy}>{title}</h2>
        {children}
        <div className="dialog-actions">{actions}</div>
      </div>
    </div>
  );
}

export function trapTab(e, root) {
  if (!root) return;
  const f = [...root.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function Toasts({ toasts, dismiss }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div className="toast" key={t.id}>
          <div className="grow">
            <div>{t.text}</div>
            {t.list?.length > 0 && <ul>{t.list.map((l, i) => <li key={i}>{l}</li>)}</ul>}
            {t.action && <button className="toast-action" onClick={() => { dismiss(t.id); t.action.onClick(); }}>{t.action.label}</button>}
          </div>
          <button className="icon-btn" aria-label="Dismiss" onClick={() => dismiss(t.id)}><CloseIcon /></button>
        </div>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/**
 * Hover tilt and light: the element leans a few degrees toward the cursor and a soft light follows it.
 * Writes CSS variables straight onto the element (no React re-render per mouse move). Off with reduced motion.
 */
export function tiltHandlers(maxDeg = 3) {
  return {
    onPointerMove: (e) => {
      const el = e.currentTarget;
      if (e.pointerType !== 'mouse' || el.closest('.reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--ry', `${((x - 0.5) * 2 * maxDeg).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${((0.5 - y) * 2 * maxDeg).toFixed(2)}deg`);
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    },
    onPointerLeave: (e) => {
      e.currentTarget.style.setProperty('--rx', '0deg');
      e.currentTarget.style.setProperty('--ry', '0deg');
    },
  };
}

/** Segmented control (radio group): System / Light / Dark, Cards / List, and so on. */
export function Segmented({ label, value, options, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} tabIndex={value === o.value ? 0 : -1}
          title={o.title || o.label} aria-label={o.ariaLabel || o.label}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!d) return;
            e.preventDefault();
            const next = options[(i + d + options.length) % options.length];
            onChange(next.value);
            e.currentTarget.parentElement.querySelectorAll('button')[(i + d + options.length) % options.length]?.focus();
          }}>
          {o.icon}{o.text !== false && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Context menu at a point. items: [{ label, icon, onClick, danger, disabled } | 'divider'].
 * Opens on right-click or the keyboard menu key; arrow keys move, Enter picks, Escape closes.
 */
export function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {
    const el = ref.current;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) });
    el.querySelector('button:not(:disabled)')?.focus();
    const close = (e) => { if (!el.contains(e.target)) onClose(); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const b = [...el.querySelectorAll('button:not(:disabled)')];
        const i = b.indexOf(document.activeElement);
        b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus();
      }
      if (e.key === 'Tab') e.preventDefault();
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', onClose);
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', key, true); window.removeEventListener('blur', onClose); };
  }, [x, y, onClose]);
  return (
    <div className="context-menu" role="menu" ref={ref} style={{ left: pos.x, top: pos.y }}>
      {items.map((it, i) => it === 'divider'
        ? <div key={i} className="cm-divider" role="separator" />
        : (
          <button key={i} role="menuitem" className={it.danger ? 'danger' : ''} disabled={it.disabled} onClick={() => { onClose(); it.onClick(); }}>
            {it.icon && <span className="cm-icon">{it.icon}</span>}{it.label}
          </button>
        ))}
    </div>
  );
}

/** Hook: { menu, openMenu(event, items), closeMenu } — supports right-click and the keyboard menu key. */
export function useContextMenu() {
  const [menu, setMenu] = useState(null);
  const openMenu = (e, items) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const fromKeyboard = e.type === 'keydown';
    setMenu({ x: fromKeyboard ? r.left + 16 : e.clientX, y: fromKeyboard ? r.top + 16 : e.clientY, items });
  };
  const closeMenu = () => setMenu(null);
  const node = menu ? <ContextMenu {...menu} onClose={closeMenu} /> : null;
  return { node, openMenu, closeMenu };
}
/** Spread onto an element to give it a context menu from the mouse and from the keyboard (menu key, Shift+F10). */
export const menuHandlers = (openMenu, getItems) => ({
  onContextMenu: (e) => openMenu(e, getItems()),
  onKeyDown: (e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) openMenu(e, getItems()); },
});
