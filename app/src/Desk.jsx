import { useEffect, useRef, useState } from 'react';
import { ItemIcon, plural, menuHandlers, tiltHandlers } from './ui.jsx';
import { ProgressRing } from './Share.jsx';
import {
  ChevronLeft, ChevronRight, DeskIllustration, EditIcon, Glyph, Mark, MinimizeIcon, PlusIcon, RestoreIcon,
  SearchIcon, SettingsIcon, WarnIcon, CloseIcon, ChecklistIcon, StopIcon, ShareIcon,
} from './icons.jsx';
import { PhotoFrame } from './Photo.jsx';

const MAX_CHIPS = 6;
const initial = (name) => (name.trim()[0] || '?').toUpperCase();

export function timeAgo(ts) {
  if (!ts) return null;
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** Search: workspace name, item names and item targets. */
export function matches(ws, q) {
  if (!q) return true;
  const s = q.toLowerCase();
  return ws.name.toLowerCase().includes(s) || ws.items.some((i) => i.name.toLowerCase().includes(s) || i.target.toLowerCase().includes(s));
}

/** Colour tile with the workspace's glyph, or its first letter. */
export function WsTile({ ws, size = 40 }) {
  return (
    <span className="ws-tile" aria-hidden="true" data-tag={ws.color} style={{ width: size, height: size }}>
      {ws.icon && ws.icon !== 'letter' ? <Glyph name={ws.icon} width={size * 0.5} height={size * 0.5} /> : initial(ws.name)}
    </span>
  );
}

export function EmptyDesk({ onNew, onImport }) {
  return (
    <div className="empty">
      <div className="empty-inner">
        <DeskIllustration className="empty-art" />
        <h1>Your desk is empty</h1>
        <p className="muted">A workspace keeps the links, files and folders for one project, ready to open together.</p>
        <button className="btn btn-primary" onClick={onNew}><PlusIcon width={18} height={18} />New workspace</button>
        {onImport && <button className="btn-link" onClick={onImport}>Import a shared workspace (.zip)</button>}
      </div>
    </div>
  );
}

export function NoResults({ query, onClear }) {
  return (
    <div className="no-results">
      <SearchIcon width={28} height={28} />
      <h2>No workspaces match “{query}”</h2>
      <p className="muted">Search looks at workspace names, item names and links.</p>
      <button className="btn btn-quiet" onClick={onClear}>Clear search</button>
    </div>
  );
}

/** Floating glass sidebar: wordmark, search, workspace list (drag to reorder), photo frame, settings. */
export function Sidebar({ workspaces, minimized, missing, activeId, empty, query, setQuery, drag, onSelect, onNew, onSettings, photo, menuFor, openMenu }) {
  const searchRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const shown = workspaces.filter((w) => matches(w, query));
  return (
    <aside className="sidebar" aria-label="Sidebar">
      <div className="wordmark"><Mark />Deskspace</div>
      {!empty && (
        <label className="search">
          <SearchIcon width={16} height={16} />
          <input ref={searchRef} type="search" placeholder="Search" value={query} aria-label="Search workspaces"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur(); } }} />
          {query && <button className="search-clear" aria-label="Clear search" onClick={() => { setQuery(''); searchRef.current?.focus(); }}><CloseIcon width={14} height={14} /></button>}
          {!query && <kbd aria-hidden="true">{navigator.userAgent.includes('Mac') ? '⌘F' : 'Ctrl F'}</kbd>}
        </label>
      )}
      {!empty && (
        <nav className="side-section" aria-labelledby="side-ws">
          <h2 id="side-ws" className="side-heading">Workspaces</h2>
          <ul className="side-list">
            {shown.map((ws) => (
              <li key={ws.id}
                className={`${drag.over === ws.id ? 'drag-over' : ''} ${drag.dragging === ws.id ? 'dragging' : ''}`}
                draggable={!query}
                onDragStart={(e) => drag.start(e, ws.id)}
                onDragOver={(e) => drag.over_(e, ws.id)}
                onDrop={(e) => drag.drop(e, ws.id)}
                onDragEnd={drag.end}>
                <button className={`side-item ${activeId === ws.id ? 'active' : ''}`} data-tag={ws.color} data-ws={ws.id}
                  onClick={() => onSelect(ws)} {...menuHandlers(openMenu, () => menuFor(ws))}>
                  <span className="side-dot" aria-hidden="true" />
                  <span className="side-name">{ws.name}</span>
                  {missing[ws.id]?.length > 0
                    ? <span className="side-warn" title={`${plural(missing[ws.id].length, 'item')} missing`}><WarnIcon width={14} height={14} /><span className="sr-only">{plural(missing[ws.id].length, 'item')} missing</span></span>
                    : minimized[ws.id] > 0
                      ? <span className="side-badge" title="Windows minimized by Deskspace">{minimized[ws.id]} min</span>
                      : <span className="side-count">{ws.items.length}</span>}
                </button>
              </li>
            ))}
            {query && !shown.length && <li className="side-none muted">No matches</li>}
          </ul>
          <button className="btn side-new" onClick={onNew}><PlusIcon width={16} height={16} />New workspace</button>
        </nav>
      )}
      <div className="side-spacer" />
      <div className="side-foot">
        {!empty && photo}
        <button className="btn side-settings" onClick={onSettings}><SettingsIcon width={16} height={16} />Settings</button>
      </div>
    </aside>
  );
}

/** The workspaces you were last in (up to three), as a swipeable carousel of large cards. */
export function HeroCarousel({ list, minimized, opening, progress = {}, onOpen, onSelectItems, onStop, onMinimize, onRestore, onEdit, onShare, reduce }) {
  const [i, setI] = useState(0);
  const idx = Math.min(i, list.length - 1);
  useEffect(() => { if (i > list.length - 1) setI(0); }, [list.length, i]);
  const go = (d) => setI((idx + d + list.length) % list.length);
  return (
    <section className="hero-wrap" aria-roledescription="carousel" aria-label="Recent workspaces"
      onKeyDown={(e) => { if (list.length > 1 && e.target === e.currentTarget) { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); } }}>
      <div className="hero-track" style={{ transform: `translateX(calc(${-idx} * (100% + 48px)))`, transition: reduce ? 'none' : undefined }}>
        {list.map((ws, n) => (
          <Hero key={ws.id} ws={ws} hidden={n !== idx} minimizedCount={minimized[ws.id] || 0} opening={opening === ws.id} progress={progress[ws.id]}
            onOpen={() => onOpen(ws)} onSelectItems={() => onSelectItems(ws)} onStop={() => onStop(ws)}
            onMinimize={() => onMinimize(ws)} onRestore={() => onRestore(ws)} onEdit={() => onEdit(ws)} onShare={onShare && (() => onShare(ws))} />
        ))}
      </div>
      {list.length > 1 && (
        <div className="hero-nav">
          <button className="icon-btn" aria-label="Previous workspace" onClick={() => go(-1)}><ChevronLeft /></button>
          <div className="hero-dots" role="tablist" aria-label="Choose a recent workspace">
            {list.map((ws, n) => (
              <button key={ws.id} role="tab" aria-selected={n === idx} aria-label={ws.name} className="hero-dot" onClick={() => setI(n)} />
            ))}
          </div>
          <button className="icon-btn" aria-label="Next workspace" onClick={() => go(1)}><ChevronRight /></button>
        </div>
      )}
    </section>
  );
}

function Hero({ ws, hidden, minimizedCount, opening, progress, onOpen, onSelectItems, onStop, onMinimize, onRestore, onEdit, onShare }) {
  const shown = ws.items.slice(0, 4);
  const more = ws.items.length - shown.length;
  const ago = timeAgo(ws.lastOpenedAt);
  return (
    <article className="hero tilt" data-tag={ws.color} aria-hidden={hidden} inert={hidden || undefined} aria-label={ws.name} {...tiltHandlers(1.2)}>
      <span className="light" aria-hidden="true" />
      <div className="hero-tools">
        {ws.items.length > 0 && onShare && <button className="icon-btn hero-edit" aria-label={`Share ${ws.name} as zip`} title="Share as zip" onClick={onShare}><ShareIcon /></button>}
        <button className="icon-btn hero-edit" aria-label={`Edit ${ws.name}`} title="Edit" onClick={onEdit}><EditIcon /></button>
      </div>
      <div className="hero-main">
        <div className="hero-title-row">
          <WsTile ws={ws} size={44} />
          <h2>{ws.name}</h2>
        </div>
        <p className="hero-meta">{plural(ws.items.length, 'item')} · {ago ? `Opened ${ago}` : 'Not opened yet'}</p>
        {shown.length > 0 && (
          <div className="hero-pills">
            {shown.map((i) => <span className="pill" key={i.id} title={i.target}><ItemIcon item={i} /><span>{i.name}</span></span>)}
            {more > 0 && <span className="pill"><span>+{more} more</span></span>}
          </div>
        )}
      </div>
      <div className="hero-actions">
        <OpenButtons ws={ws} opening={opening} progress={progress} onOpen={onOpen} onSelectItems={onSelectItems} onStop={onStop} onEdit={onEdit} variant="hero" />
        {minimizedCount > 0
          ? <button className="btn btn-glass" onClick={onRestore}><RestoreIcon width={18} height={18} />Restore</button>
          : <button className="btn btn-glass" onClick={onMinimize}><MinimizeIcon width={18} height={18} />Minimize</button>}
      </div>
    </article>
  );
}

/**
 * "Open all" (shows "Opening 4 of 12" with a progress fill while it runs) and "Select items to open"
 * (becomes "Stop" while opening). variant: 'card' | 'hero' | 'row'.
 */
function OpenButtons({ ws, opening, progress, onOpen, onSelectItems, onStop, onEdit, variant = 'card' }) {
  const primary = variant === 'hero' ? 'btn btn-on-dark' : variant === 'row' ? 'btn btn-primary btn-sm' : 'btn btn-primary';
  const quiet = `${variant === 'hero' ? 'btn btn-glass' : variant === 'row' ? 'btn btn-quiet btn-sm' : 'btn btn-quiet btn-icon'}`;
  if (!ws.items.length) return <button className={primary} onClick={onEdit}><PlusIcon width={18} height={18} />Add items</button>;
  const total = progress?.total || 0;
  const step = Math.min((progress?.done || 0) + 1, total);
  const label = opening ? (total ? `Opening ${step} of ${total}` : 'Opening…') : 'Open all';
  const pct = opening && total ? Math.round(((progress?.done || 0) / total) * 100) : 0;
  const withText = variant === 'hero';
  return (
    <>
      <button className={`${primary} open-btn ${opening ? 'is-busy' : ''}`} onClick={onOpen} disabled={opening} style={{ '--p': `${pct}%` }}>
        {opening && <span className="open-ring"><ProgressRing value={total ? (progress?.done || 0) / total : 0} size={16} stroke={2.5} /></span>}
        <span className="num">{label}</span>
      </button>
      {opening
        ? <button className={quiet} onClick={onStop} title="Stop opening" aria-label="Stop opening"><StopIcon width={18} height={18} />{withText && 'Stop'}</button>
        : <button className={quiet} onClick={onSelectItems} title="Select items to open" aria-label="Select items to open"><ChecklistIcon width={18} height={18} />{withText && 'Select items'}</button>}
      {opening && <span className="sr-only" role="status">{label}</span>}
    </>
  );
}

function StatusChips({ ws, minimizedCount, missingCount, onEdit }) {
  if (!minimizedCount && !missingCount) return null;
  return (
    <div className="status-chips">
      {missingCount > 0 && <button className="status-chip warn" onClick={onEdit}><WarnIcon width={14} height={14} />{plural(missingCount, 'item')} missing</button>}
      {minimizedCount > 0 && <span className="status-chip">{plural(minimizedCount, 'window')} minimized</span>}
    </div>
  );
}

export function WorkspaceCard({ ws, index = 0, flourish, onEdit, onOpen, onSelectItems, onStop, onMinimize, onRestore, minimizedCount, missingCount, opening, progress, drag, menu }) {
  const chips = ws.items.slice(0, MAX_CHIPS);
  const more = ws.items.length - chips.length;
  const ago = timeAgo(ws.lastOpenedAt);
  return (
    <article id={`ws-${ws.id}`}
      className={`card tilt ${flourish === 'open' ? 'is-opening' : flourish === 'squeeze' ? 'is-squeezing' : ''} ${drag?.over === ws.id ? 'drag-over' : ''} ${drag?.dragging === ws.id ? 'dragging' : ''}`}
      data-tag={ws.color} aria-label={ws.name} style={{ '--i': Math.min(index, 6), viewTransitionName: `ws-${ws.id.replace(/[^a-zA-Z0-9-]/g, '')}` }}
      draggable={!!drag?.enabled} onDragStart={(e) => drag?.start(e, ws.id)} onDragOver={(e) => drag?.over_(e, ws.id)} onDrop={(e) => drag?.drop(e, ws.id)} onDragEnd={drag?.end}
      {...tiltHandlers(3)}
      {...(menu ? { onContextMenu: menu.onContextMenu } : {})}>
      <span className="light" aria-hidden="true" />
      <div className="card-top">
        <WsTile ws={ws} />
        <h3 className="card-title">
          <button className="card-head" onClick={onEdit} {...(menu ? { onKeyDown: menu.onKeyDown } : {})}>
            <span className="card-name">{ws.name}</span>
            <span className="card-meta">{ws.items.length ? plural(ws.items.length, 'item') : 'No items yet'}{ago ? ` · ${ago}` : ''}</span>
            <span className="sr-only">, edit</span>
          </button>
        </h3>
      </div>
      <div className="chips" aria-hidden="true">
        {chips.map((i, n) => <span className="chip-icon" key={i.id} title={i.name} style={{ '--c': n }}><ItemIcon item={i} /></span>)}
        {more > 0 && <span className="chip-icon chip-more">+{more}</span>}
      </div>
      <StatusChips ws={ws} minimizedCount={minimizedCount} missingCount={missingCount} onEdit={onEdit} />
      <div className="card-actions">
        <OpenButtons ws={ws} opening={opening} progress={progress} onOpen={onOpen} onSelectItems={onSelectItems} onStop={onStop} onEdit={onEdit} />
        {minimizedCount > 0 ? (
          <>
            <button className="btn btn-quiet" onClick={onRestore} title={`Restore ${plural(minimizedCount, 'window')}`} aria-label={`Restore workspace, ${plural(minimizedCount, 'window')}`}>
              <RestoreIcon width={18} height={18} />
              <span>Restore</span>
            </button>
            <button className="btn btn-quiet btn-icon" onClick={onMinimize} title="Minimize more windows" aria-label="Minimize more windows">
              <MinimizeIcon width={18} height={18} />
            </button>
          </>
        ) : (
          <button className="btn btn-quiet" onClick={onMinimize} title="Minimize workspace" aria-label="Minimize workspace">
            <MinimizeIcon width={18} height={18} />
            <span>Minimize</span>
          </button>
        )}
      </div>
    </article>
  );
}

/** List view: one compact row per workspace. */
export function WorkspaceRow({ ws, onEdit, onOpen, onSelectItems, onStop, onMinimize, onRestore, minimizedCount, missingCount, opening, progress, drag, menu }) {
  const ago = timeAgo(ws.lastOpenedAt);
  return (
    <li id={`ws-${ws.id}`} className={`ws-row ${drag?.over === ws.id ? 'drag-over' : ''} ${drag?.dragging === ws.id ? 'dragging' : ''}`} data-tag={ws.color}
      style={{ viewTransitionName: `ws-${ws.id.replace(/[^a-zA-Z0-9-]/g, '')}` }}
      draggable={!!drag?.enabled} onDragStart={(e) => drag?.start(e, ws.id)} onDragOver={(e) => drag?.over_(e, ws.id)} onDrop={(e) => drag?.drop(e, ws.id)} onDragEnd={drag?.end}
      {...(menu ? { onContextMenu: menu.onContextMenu } : {})}>
      <WsTile ws={ws} size={32} />
      <button className="row-name" onClick={onEdit} {...(menu ? { onKeyDown: menu.onKeyDown } : {})}>
        <span className="card-name">{ws.name}</span>
        <span className="sr-only">, edit</span>
      </button>
      <span className="row-meta muted num">{plural(ws.items.length, 'item')}</span>
      <span className="row-meta muted">{ago ? `Opened ${ago}` : 'Not opened yet'}</span>
      <span className="row-status">
        {missingCount > 0 && <span className="status-chip warn"><WarnIcon width={14} height={14} />{missingCount} missing</span>}
        {minimizedCount > 0 && <span className="status-chip">{minimizedCount} minimized</span>}
      </span>
      <span className="row-actions">
        <OpenButtons ws={ws} opening={opening} progress={progress} onOpen={onOpen} onSelectItems={onSelectItems} onStop={onStop} onEdit={onEdit} variant="row" />
        {minimizedCount > 0
          ? <button className="btn btn-quiet btn-sm" onClick={onRestore} aria-label="Restore workspace" title="Restore workspace"><RestoreIcon width={16} height={16} /></button>
          : <button className="btn btn-quiet btn-sm" onClick={onMinimize} aria-label="Minimize workspace" title="Minimize workspace"><MinimizeIcon width={16} height={16} /></button>}
      </span>
    </li>
  );
}

export { PhotoFrame };
