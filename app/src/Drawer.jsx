import { useEffect, useRef, useState } from 'react';
import { api, isMock } from './api.js';
import { Dialog, ItemIcon, Switch, trapTab, useContextMenu, menuHandlers } from './ui.jsx';
import { CloseIcon, CopyIcon, DownIcon, EditIcon, FileIcon, FolderIcon, Glyph, OpenIcon, RemoveIcon, RevealIcon, UpIcon, WarnIcon } from './icons.jsx';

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

function ItemRow({ item, index, count, missing, onRename, onMove, onRemove, onOpen, onFind, onReveal, onCopy, drag, openMenu }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.name);
  const inputRef = useRef(null);
  const rowRef = useRef(null);
  useEffect(() => { setDraft(item.name); }, [item.name]);
  // Remove: the row fades, the list closes the gap, then the change is saved.
  const remove = () => {
    const el = rowRef.current;
    if (!el || el.closest('.reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onRemove();
    el.style.height = `${el.offsetHeight}px`;
    void el.offsetHeight;
    el.classList.add('removing');
    el.style.height = '0px';
    el.style.paddingTop = el.style.paddingBottom = '0px';
    setTimeout(onRemove, 210);
  };
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  const commit = () => { setEditing(false); const v = draft.trim(); if (v && v !== item.name) onRename(v); else setDraft(item.name); };
  const menuItems = () => [
    { label: 'Open', icon: <OpenIcon />, onClick: onOpen, disabled: missing },
    ...(item.type !== 'link' ? [{ label: 'Show in folder', icon: <RevealIcon />, onClick: onReveal, disabled: missing }] : []),
    { label: item.type === 'link' ? 'Copy link' : 'Copy path', icon: <CopyIcon />, onClick: onCopy },
    { label: 'Rename', icon: <EditIcon />, onClick: () => setEditing(true) },
    'divider',
    { label: 'Move up', icon: <UpIcon />, onClick: () => onMove(-1), disabled: index === 0 },
    { label: 'Move down', icon: <DownIcon />, onClick: () => onMove(1), disabled: index === count - 1 },
    'divider',
    { label: 'Remove', icon: <RemoveIcon />, danger: true, onClick: remove },
  ];
  const handlers = menuHandlers(openMenu, menuItems);
  return (
    <li
      ref={rowRef}
      className={`item ${missing ? 'is-missing' : ''} ${drag.dragging === item.id ? 'dragging' : ''} ${drag.over === item.id ? 'drag-over' : ''}`}
      draggable={!editing}
      onContextMenu={handlers.onContextMenu}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-deskspace-item', item.id); drag.setDragging(item.id); }}
      onDragEnd={() => { drag.setDragging(null); drag.setOver(null); }}
      onDragOver={(e) => { if (drag.dragging) { e.preventDefault(); drag.setOver(item.id); } }}
      onDrop={(e) => { if (drag.dragging) { e.preventDefault(); e.stopPropagation(); drag.drop(item.id); } }}
    >
      <span className="item-icon">{missing ? <WarnIcon className="warn-icon" /> : <ItemIcon item={item} />}</span>
      <span className="item-text">
        {editing ? (
          <input ref={inputRef} className="item-rename" value={draft} aria-label="Item name" maxLength={120}
            onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(item.name); setEditing(false); } }} />
        ) : (
          <button className="item-name" onClick={() => setEditing(true)} title="Rename" onKeyDown={handlers.onKeyDown}>{item.name}</button>
        )}
        {missing
          ? <span className="item-missing">{item.type === 'folder' ? 'Folder' : 'File'} moved or deleted</span>
          : <span className="item-target" title={item.target}>{item.target}</span>}
      </span>
      <span className="item-actions">
        <button className="icon-btn reveal" aria-label={`Move ${item.name} up`} disabled={index === 0} onClick={() => onMove(-1)}><UpIcon /></button>
        <button className="icon-btn reveal" aria-label={`Move ${item.name} down`} disabled={index === count - 1} onClick={() => onMove(1)}><DownIcon /></button>
        <button className="icon-btn reveal" aria-label={`Remove ${item.name}`} onClick={remove}><RemoveIcon /></button>
        {missing
          ? <button className="btn btn-quiet btn-sm" onClick={onFind} aria-label={`Find it: ${item.name}`}>Find it</button>
          : <button className="btn btn-quiet btn-sm" onClick={onOpen} aria-label={`Open ${item.name}`}><OpenIcon width={16} height={16} />Open</button>}
      </span>
    </li>
  );
}

export function WorkspaceDrawer({ ws, tags, icons = ['letter'], isNew, missingIds = [], onChange, onClose, onDelete, notify }) {
  const [name, setName] = useState(ws.name);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const [dropping, setDropping] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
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

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div
        ref={ref}
        className={`drawer ${dropping ? 'dropping' : ''}`}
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
          <button className="icon-btn" aria-label="Close" onClick={() => { saveName(); onClose(); }}><CloseIcon /></button>
        </div>

        <div className="drawer-body">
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

          {ws.items.length > 0 ? (
            <ul className="items" aria-label="Items">
              {ws.items.map((item, i) => (
                <ItemRow key={item.id} item={item} index={i} count={ws.items.length} missing={missingIds.includes(item.id)}
                  openMenu={ctx.openMenu}
                  onRename={(n) => setItems(latest.current.items.map((x) => (x.id === item.id ? { ...x, name: n } : x)))}
                  onMove={(d) => move(i, d)}
                  onRemove={() => removeItem(item)}
                  onOpen={() => openOne(item)}
                  onFind={() => findItem(item)}
                  onReveal={() => api.revealItem(ws.id, item.id)}
                  onCopy={async () => { await api.copyItem(ws.id, item.id); notify({ text: item.type === 'link' ? 'Link copied.' : 'Path copied.' }); }}
                  drag={{ dragging, over, setDragging, setOver, drop: dropOn }} />
              ))}
            </ul>
          ) : (
            <div className="items-empty">
              <p>No items yet.</p>
              <p className="muted">Paste a link above, choose files or folders, or drop them anywhere on this panel.</p>
            </div>
          )}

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
            <span className="muted">{ws.remembered.length === 1 ? '1 window is' : `${ws.remembered.length} windows are`} remembered as suggestions for Minimize (app and window title only).</span>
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
