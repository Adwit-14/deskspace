import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { api, isMock } from './api.js';
import { Dialog, ItemIcon, Switch, trapTab, useContextMenu, menuHandlers } from './ui.jsx';
import { CloseIcon, CopyIcon, DownIcon, EditIcon, FileIcon, FolderIcon, Glyph, OpenIcon, RemoveIcon, RevealIcon, ShareIcon, StarIcon, UpIcon, WarnIcon } from './icons.jsx';

const TAG_LABEL = { amber: 'Amber', teal: 'Teal', clay: 'Clay', olive: 'Olive', inkblue: 'Ink blue', sand: 'Sand' };
const ICON_LABEL = {
  letter: 'First letter', briefcase: 'Briefcase', pen: 'Pen', film: 'Film', camera: 'Camera', book: 'Book', code: 'Code', music: 'Music',
  palette: 'Palette', chart: 'Chart', home: 'Home', heart: 'Heart', star: 'Star', rocket: 'Rocket', leaf: 'Leaf', globe: 'Globe',
};

/** Accepts "figma.com/file/x" as well as full URLs. Only http(s). */
export function normalizeLink(text) {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const withProto = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withProto);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return null;
    return u.href;
  } catch { return null; }
}

/**
 * One item in the workspace view. Click selects, double-click (or Enter) opens just this item, the star pins it
 * to Favorites, the pencil renames it inside Deskspace only (the real file, folder or link is never touched).
 * Memoized with a single stable `act(kind, item, arg)` callback, so 20+ rows don't all re-render on each change.
 */
const ItemRow = memo(function ItemRow({ item, index, count, missing, selected, inFavorites, dragging, dragOver, act, dragApi, openMenu }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const inputRef = useRef(null);
  const rowRef = useRef(null);
  useEffect(() => { setDraft(item.name); }, [item.name]);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  // Remove: the row fades, the list closes the gap, then the change is saved.
  const remove = () => {
    const el = rowRef.current;
    if (!el || el.closest('.reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return act('remove', item);
    el.style.height = `${el.offsetHeight}px`;
    void el.offsetHeight;
    el.classList.add('removing');
    el.style.height = '0px';
    el.style.paddingTop = el.style.paddingBottom = '0px';
    setTimeout(() => act('remove', item), 210);
  };
  // Enter or clicking away saves; Esc cancels; an empty name is not allowed (keeps the old one).
  const commit = () => { setEditing(false); const v = draft.trim(); if (v && v !== item.name) act('rename', item, v); else setDraft(item.name); };
  const original = item.target.split(/[\\/]+/).filter(Boolean).pop();
  const renamed = item.type !== 'link' && original && original !== item.name;
  const menuItems = () => [
    { label: 'Open', icon: <OpenIcon />, onClick: () => act('open', item), disabled: missing },
    ...(item.type !== 'link' ? [{ label: 'Show in folder', icon: <RevealIcon />, onClick: () => act('reveal', item), disabled: missing }] : []),
    { label: item.type === 'link' ? 'Copy link' : 'Copy path', icon: <CopyIcon />, onClick: () => act('copy', item) },
    { label: 'Rename', icon: <EditIcon />, onClick: () => setEditing(true) },
    { label: item.favorite ? 'Remove from Favorites' : 'Add to Favorites', icon: <StarIcon filled={item.favorite} />, onClick: () => act('star', item) },
    ...(inFavorites ? [] : ['divider',
      { label: 'Move up', icon: <UpIcon />, onClick: () => act('move', item, -1), disabled: index === 0 },
      { label: 'Move down', icon: <DownIcon />, onClick: () => act('move', item, 1), disabled: index === count - 1 }]),
    'divider',
    { label: 'Remove', icon: <RemoveIcon />, danger: true, onClick: remove },
  ];
  const handlers = menuHandlers(openMenu, menuItems);
  const draggable = !inFavorites && !editing;
  return (
    <li
      ref={rowRef}
      className={`item ${selected ? 'selected' : ''} ${missing ? 'is-missing' : ''} ${dragging ? 'dragging' : ''} ${dragOver ? 'drag-over' : ''}`}
      draggable={draggable}
      onContextMenu={handlers.onContextMenu}
      {...(draggable ? {
        onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-deskspace-item', item.id); dragApi.start(item.id); },
        onDragEnd: dragApi.end,
        onDragOver: (e) => { if (dragApi.active()) { e.preventDefault(); dragApi.over(item.id); } },
        onDrop: (e) => { if (dragApi.active()) { e.preventDefault(); e.stopPropagation(); dragApi.drop(item.id); } },
      } : {})}
    >
      {editing ? (
        <span className="item-main">
          <span className="item-icon"><ItemIcon item={item} /></span>
          <span className="item-text">
            <input ref={inputRef} className="item-rename" value={draft} aria-label={`New name for ${item.name}`} maxLength={120}
              onChange={(e) => setDraft(e.target.value)} onBlur={commit}
              onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(item.name); setEditing(false); } }} />
            <span className="item-target">Renames it in Deskspace only. The real {item.type === 'link' ? 'link' : item.type} stays as it is.</span>
          </span>
        </span>
      ) : (
        <button className="item-main" aria-pressed={selected}
          title={missing ? undefined : 'Double-click to open'}
          onClick={() => act('select', item)}
          onDoubleClick={() => { if (!missing) act('open', item); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!missing) act('open', item); } else handlers.onKeyDown(e); }}>
          <span className="item-icon">{missing ? <WarnIcon className="warn-icon" /> : <ItemIcon item={item} />}</span>
          <span className="item-text">
            <span className="item-name">{item.name}</span>
            {missing
              ? <span className="item-missing">{item.type === 'folder' ? 'Folder' : 'File'} moved or deleted</span>
              : <span className="item-target" title={renamed ? `Original name: ${original}\n${item.target}` : item.target}>{renamed ? `${original} · ${item.target}` : item.target}</span>}
          </span>
        </button>
      )}
      <span className="item-actions">
        <button className={`icon-btn star-btn ${item.favorite ? 'on' : ''}`} aria-pressed={!!item.favorite}
          aria-label={item.favorite ? `Remove ${item.name} from Favorites` : `Add ${item.name} to Favorites`}
          title={item.favorite ? 'Remove from Favorites' : 'Add to Favorites'} onClick={() => act('star', item)}>
          <StarIcon filled={item.favorite} />
        </button>
        <button className="icon-btn" aria-label={`Rename ${item.name}`} title="Rename" onClick={() => setEditing(true)}><EditIcon /></button>
        {/* Reordering: drag the row, or right-click (menu key) > Move up / Move down. Kept out of the row so names have room. */}
        <button className="icon-btn reveal" aria-label={`Remove ${item.name}`} onClick={remove}><RemoveIcon /></button>
        {missing
          ? <button className="btn btn-quiet btn-sm" onClick={() => act('find', item)} aria-label={`Find it: ${item.name}`}>Find it</button>
          : <button className="btn btn-quiet btn-sm" onClick={() => act('open', item)} aria-label={`Open ${item.name}`}><OpenIcon width={16} height={16} />Open</button>}
      </span>
    </li>
  );
});

export function WorkspaceDrawer({ ws, tags, icons = ['letter'], isNew, missingIds = [], morph, onShare, onChange, onClose, onDelete, notify }) {
  const [name, setName] = useState(ws.name);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const [dropping, setDropping] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const ref = useRef(null);
  const nameRef = useRef(null);
  const latest = useRef(ws);
  latest.current = ws;
  const ctx = useContextMenu();

  useEffect(() => { setName(ws.name); }, [ws.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (isNew) nameRef.current?.select(); else nameRef.current?.focus(); }, [isNew]);
  useEffect(() => {
    const prev = document.activeElement;
    const onKey = (e) => {
      if (confirmDelete || document.querySelector('.context-menu')) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') trapTab(e, ref.current);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose, confirmDelete]);

  const update = (patch) => onChange(ws.id, patch);
  const saveName = () => { const v = name.trim(); if (v && v !== ws.name) update({ name: v }); else setName(ws.name); };
  const setItems = (items) => update({ items });

  const addDrafts = async (drafts) => {
    if (!drafts.length) return;
    const r = await api.addItems(ws.id, drafts);
    onChange(ws.id, null, r.ws);
    if (r.rejected) notify({ text: `${r.rejected} could not be added.` });
  };

  const addLink = () => {
    const url = normalizeLink(link);
    if (!url) { setLinkError('Paste a full web link, for example figma.com/file/…'); return; }
    setLinkError('');
    setLink('');
    addDrafts([{ type: 'link', target: url }]);
  };

  const pick = async (kind) => {
    const paths = await api.pickPaths(kind);
    if (paths.length) addDrafts(await api.classifyPaths(paths));
  };

  // A moved file or folder: point the item at its new place, keeping its name and position.
  const findItem = async (item) => {
    const paths = await api.pickPaths(item.type === 'folder' ? 'folder' : 'file');
    if (!paths.length) return;
    const [c] = await api.classifyPaths([paths[0]]);
    if (!c) return;
    setItems(latest.current.items.map((x) => (x.id === item.id ? { ...x, type: c.type, target: c.target } : x)));
    notify({ text: `${item.name} found.` });
  };

  // Remove with undo: put the item back where it was.
  const removeItem = (item) => {
    const index = latest.current.items.findIndex((x) => x.id === item.id);
    setItems(latest.current.items.filter((x) => x.id !== item.id));
    notify({
      text: `Removed ${item.name}.`, ms: 8000,
      action: { label: 'Undo', onClick: () => {
        const list = latest.current.items.filter((x) => x.id !== item.id);
        list.splice(Math.min(index, list.length), 0, item);
        onChange(ws.id, { items: list });
      } },
    });
  };

  const onDrop = async (e) => {
    e.preventDefault();
    setDropping(false);
    if (dragging) return;
    const files = [...(e.dataTransfer.files || [])];
    const paths = files.map((f) => api.pathForFile(f)).filter(Boolean);
    if (paths.length) return addDrafts(await api.classifyPaths(paths));
    const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    const url = text && normalizeLink(text.split('\n')[0]);
    if (url) addDrafts([{ type: 'link', target: url }]);
    else if (files.length && isMock) notify({ text: 'Dropping files works in the desktop app only.' });
  };

  const move = (index, dir) => {
    const items = [...ws.items];
    const [it] = items.splice(index, 1);
    items.splice(index + dir, 0, it);
    setItems(items);
  };
  const dropOn = (targetId) => {
    const items = [...ws.items];
    const from = items.findIndex((i) => i.id === dragging);
    const to = items.findIndex((i) => i.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [it] = items.splice(from, 1);
    items.splice(to, 0, it);
    setItems(items);
    setDragging(null); setOver(null);
  };

  const openOne = async (item) => {
    const r = await api.openItem(ws.id, item.id);
    if (!r.ok) notify({ text: `${item.name} did not open.`, list: [r.error] });
  };
  const linkCount = ws.items.filter((i) => i.type === 'link').length;

  // One stable callback for every row (rows are memoized); it always calls the latest handlers.
  const handlers = useRef(null);
  handlers.current = {
    select: (item) => setSelectedId(item.id),
    open: (item) => { setSelectedId(item.id); openOne(item); },
    find: findItem,
    reveal: (item) => api.revealItem(ws.id, item.id),
    copy: async (item) => { await api.copyItem(ws.id, item.id); notify({ text: item.type === 'link' ? 'Link copied.' : 'Path copied.' }); },
    rename: (item, n) => setItems(latest.current.items.map((x) => (x.id === item.id ? { ...x, name: n } : x))),
    star: (item) => setItems(latest.current.items.map((x) => (x.id === item.id ? { ...x, favorite: !x.favorite } : x))),
    move: (item, d) => move(latest.current.items.findIndex((x) => x.id === item.id), d),
    remove: removeItem,
  };
  const act = useCallback((kind, item, arg) => handlers.current[kind](item, arg), []);
  const dragRef = useRef(null);
  dragRef.current = { dragging, drop: dropOn };
  const dragApi = useRef({
    start: (id) => setDragging(id),
    end: () => { setDragging(null); setOver(null); },
    over: (id) => setOver(id),
    active: () => !!dragRef.current.dragging,
    drop: (id) => dragRef.current.drop(id),
  }).current;
  const favorites = ws.items.filter((i) => i.favorite);
  const rowProps = (item, i, inFavorites) => ({
    item, index: i, count: ws.items.length, missing: missingIds.includes(item.id), selected: selectedId === item.id,
    inFavorites, dragging: !inFavorites && dragging === item.id, dragOver: !inFavorites && over === item.id,
    act, dragApi, openMenu: ctx.openMenu,
  });

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div
        ref={ref}
        className={`drawer ${dropping ? 'dropping' : ''} ${morph ? 'morph' : ''}`}
        style={morph ? { viewTransitionName: 'ws-panel' } : undefined}
        data-tag={ws.color}
        role="dialog" aria-modal="true" aria-label={`Edit ${ws.name}`}
        onDragOver={(e) => { if (!dragging) { e.preventDefault(); setDropping(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDropping(false); }}
        onDrop={onDrop}
      >
        <div className="drawer-head">
          <input ref={nameRef} className="name-input" value={name} maxLength={120} aria-label="Workspace name"
            onChange={(e) => setName(e.target.value)} onBlur={saveName}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          {onShare && ws.items.length > 0 && <button className="icon-btn" aria-label={`Share ${ws.name} as zip`} title="Share as zip" onClick={onShare}><ShareIcon /></button>}
          <button className="icon-btn" aria-label="Close" onClick={() => { saveName(); onClose(); }}><CloseIcon /></button>
        </div>

        <div className="drawer-body">
          {favorites.length > 0 && (
            <section className="item-section" aria-labelledby="fav-title">
              <h3 id="fav-title" className="list-title">Favorites</h3>
              <ul className="items" aria-label="Favorites">
                {favorites.map((item) => <ItemRow key={item.id} {...rowProps(item, ws.items.indexOf(item), true)} />)}
              </ul>
            </section>
          )}

          {ws.items.length > 0 ? (
            <section className="item-section" aria-labelledby="all-title">
              <h3 id="all-title" className="list-title">{favorites.length ? 'All items' : 'Items'} <span className="muted num">{ws.items.length}</span></h3>
              <ul className="items" aria-label="All items">
                {ws.items.map((item, i) => <ItemRow key={item.id} {...rowProps(item, i, false)} />)}
              </ul>
              <span className="muted">Double-click an item to open just that one. Star the ones you use most.</span>
            </section>
          ) : (
            <div className="items-empty">
              <p>No items yet.</p>
              <p className="muted">Paste a link below, choose files or folders, or drop them anywhere on this panel.</p>
            </div>
          )}

          <div className="field">
            <label className="field-label" htmlFor="add-link">Add items</label>
            <div className="add-row">
              <input id="add-link" className="text-input" placeholder="Paste a link" value={link}
                aria-invalid={!!linkError} aria-describedby={linkError ? 'link-err' : undefined}
                onChange={(e) => { setLink(e.target.value); setLinkError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') addLink(); }} />
              <button className="btn btn-quiet" onClick={addLink} disabled={!link.trim()}>Add link</button>
            </div>
            {linkError && <span className="field-error" id="link-err">{linkError}</span>}
            <div className="add-buttons">
              <button className="btn btn-quiet" onClick={() => pick('file')}><FileIcon width={18} height={18} />Choose files</button>
              <button className="btn btn-quiet" onClick={() => pick('folder')}><FolderIcon width={18} height={18} />Choose folders</button>
            </div>
            <span className="muted">You can also drop files, folders or links here. Right-click an item for more.</span>
          </div>

          <div className="field">
            <span className="field-label" id="tag-label">Colour</span>
            <div className="swatches" role="radiogroup" aria-labelledby="tag-label">
              {tags.map((t, i) => (
                <button key={t} className="swatch" data-tag={t} role="radio" aria-checked={ws.color === t} aria-label={TAG_LABEL[t]} title={TAG_LABEL[t]}
                  tabIndex={ws.color === t ? 0 : -1}
                  onClick={() => update({ color: t })}
                  onKeyDown={(e) => {
                    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                    if (!d) return;
                    e.preventDefault();
                    const next = tags[(i + d + tags.length) % tags.length];
                    update({ color: next });
                    e.currentTarget.parentElement.querySelector(`[data-tag="${next}"]`)?.focus();
                  }} />
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label" id="icon-label">Icon</span>
            <div className="icon-picker" role="radiogroup" aria-labelledby="icon-label" data-tag={ws.color}>
              {icons.map((g, i) => (
                <button key={g} className="icon-choice" role="radio" aria-checked={ws.icon === g} aria-label={ICON_LABEL[g] || g} title={ICON_LABEL[g] || g}
                  tabIndex={(ws.icon || 'letter') === g ? 0 : -1}
                  onClick={() => update({ icon: g })}
                  onKeyDown={(e) => {
                    const d = { ArrowRight: 1, ArrowDown: 8, ArrowLeft: -1, ArrowUp: -8 }[e.key];
                    if (!d) return;
                    e.preventDefault();
                    const next = icons[(i + d + icons.length) % icons.length];
                    update({ icon: next });
                    e.currentTarget.parentElement.children[(i + d + icons.length) % icons.length]?.focus();
                  }}>
                  {g === 'letter' ? <span className="icon-letter">{(ws.name.trim()[0] || '?').toUpperCase()}</span> : <Glyph name={g} width={18} height={18} />}
                </button>
              ))}
            </div>
          </div>

          {linkCount > 0 && (
            <div className="setting">
              <span className="field-label">Open links together in a new window</span>
              <Switch checked={!!ws.linksInNewWindow} onChange={(v) => update({ linksInNewWindow: v })} label="Open links together in a new window" />
              <span className="muted">Keeps this workspace’s links in their own browser window, apart from your other tabs, so Minimize can tuck them away together.</span>
            </div>
          )}
        </div>

        {(ws.remembered || []).length > 0 && (
          <div className="drawer-remembered">
            <span className="muted">{ws.remembered.length === 1 ? '1 window is' : `${ws.remembered.length} windows are`} remembered, so Minimize can find them (app and window title only).</span>
            <button className="btn btn-quiet btn-sm" onClick={async () => onChange(ws.id, null, await api.forgetRemembered(ws.id))}>Forget</button>
          </div>
        )}

        <div className="drawer-foot">
          <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete workspace</button>
          <span className="spacer" />
          <button className="btn btn-primary" onClick={() => { saveName(); onClose(); }}>Done</button>
        </div>
      </div>

      {ctx.node}

      {confirmDelete && (
        <Dialog
          title={`Delete ${ws.name}?`}
          onCancel={() => setConfirmDelete(false)}
          actions={<>
            <button className="btn btn-quiet" data-autofocus onClick={() => setConfirmDelete(false)}>Cancel</button>
            <button className="btn btn-danger-solid" onClick={() => onDelete(ws.id)}>Delete workspace</button>
          </>}
        >
          <p>The workspace and its item list are removed from Deskspace. Your files, folders and links are not touched. You can undo this for a few seconds.</p>
        </Dialog>
      )}
    </>
  );
}
