import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api } from './api.js';
import { EmptyDesk, HeroCarousel, NoResults, Sidebar, WorkspaceCard, WorkspaceRow, greeting, matches } from './Desk.jsx';
import { ParticleField, pulseField } from './ParticleField.jsx';
import { WorkspaceDrawer } from './Drawer.jsx';
import { SettingsDrawer } from './Settings.jsx';
import { MinimizePicker, REASON } from './Picker.jsx';
import { SelectItemsDialog } from './SelectItems.jsx';
import { ShareDialog } from './Share.jsx';
import { PhotoFlow, PhotoFrame, RemovePhotoDialog } from './Photo.jsx';
import { Dialog, Segmented, Toasts, menuHandlers, plural, useContextMenu } from './ui.jsx';
import { ChecklistIcon, ShareIcon, DuplicateIcon, EditIcon, GridIcon, ListIcon, Mark, MinimizeIcon, OpenIcon, PlusIcon, RemoveIcon, RestoreIcon, UpIcon, DownIcon } from './icons.jsx';
import { useTheme } from './theme.js';
import { play, setSoundsEnabled } from './sounds.js';

/** Animate a layout change with the View Transitions API when available (and motion is allowed). */
function withTransition(reduce, fn) {
  if (!reduce && document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.startViewTransition(() => flushSync(fn));
  } else fn();
}

export default function App() {
  const [state, setState] = useState(null);
  const [editing, setEditing] = useState(null); // { id, isNew }
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [repeat, setRepeat] = useState(null); // { ws, opened, total }
  const [opening, setOpening] = useState(null);
  const [picker, setPicker] = useState(null); // workspace id (manual window picker: last resort only)
  const [pickerReason, setPickerReason] = useState(null); // why the picker opened instead of minimizing directly
  const [selecting, setSelecting] = useState(null); // workspace id for "Select items to open"
  const [sharing, setSharing] = useState(null); // workspace id for "Share as zip"
  const [progress, setProgress] = useState({}); // wsId -> { done, total } while opening
  const [minimized, setMinimized] = useState({}); // wsId -> count of windows Deskspace minimized
  const [missing, setMissing] = useState({}); // wsId -> [itemId] whose file or folder is gone
  const [photoUrl, setPhotoUrl] = useState(null);
  const [justPlaced, setJustPlaced] = useState(false);
  const [photoFlow, setPhotoFlow] = useState(null); // 'upload' | 'camera'
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [flourish, setFlourish] = useState({}); // wsId -> 'open' | 'squeeze' (motion only)
  const [query, setQuery] = useState('');
  const [dragging, setDragging] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  // Startup plays once per launch (survives a renderer reload via sessionStorage).
  const [intro, setIntro] = useState(() => !sessionStorage.getItem('deskspace-intro-shown'));
  const toastId = useRef(0);
  const ctx = useContextMenu();
  const dark = useTheme(state?.settings.theme);

  const refreshMissing = useCallback(() => api.missingItems().then(setMissing).catch(() => {}), []);
  const refreshMinimized = useCallback(() => api.minimizedCounts().then(setMinimized), []);
  const reloadWorkspaces = useCallback(() => api.getState().then((st) => setState((s) => ({ ...s, workspaces: st.workspaces }))), []);

  useEffect(() => api.onOpenProgress?.((p) => setProgress((s) => ({ ...s, [p.wsId]: { done: p.done, total: p.total } }))), []);

  useEffect(() => {
    api.getState().then(setState);
    api.getPhoto().then(setPhotoUrl);
    refreshMissing();
    return api.onFocus?.(() => refreshMissing()); // re-check files when you come back to Deskspace
  }, [refreshMissing]);
  useEffect(() => { setSoundsEnabled(state?.settings.sounds); }, [state?.settings.sounds]);

  const notify = useCallback((t) => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), t.ms || (t.list?.length ? 9000 : 4500));
  }, []);
  const dismiss = (id) => setToasts((ts) => ts.filter((x) => x.id !== id));

  // If the data file was damaged and the last good copy was used, say so once.
  const recoveredShown = useRef(false);
  useEffect(() => {
    if (state?.recovered && !recoveredShown.current) {
      recoveredShown.current = true;
      notify({ text: 'Your data file could not be read, so Deskspace restored the last good copy. The damaged file was kept in the data folder.', ms: 12000 });
    }
  }, [state?.recovered, notify]);

  const endIntro = useCallback(() => { sessionStorage.setItem('deskspace-intro-shown', '1'); setIntro(false); }, []);
  useEffect(() => {
    if (!intro || !state) return;
    const reduceOs = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (state.settings.reducedMotion || reduceOs) { endIntro(); return; }
    const t = setTimeout(endIntro, 1700);
    const skip = () => endIntro();
    window.addEventListener('pointerdown', skip, { once: true });
    window.addEventListener('keydown', skip, { once: true });
    return () => { clearTimeout(t); window.removeEventListener('pointerdown', skip); window.removeEventListener('keydown', skip); };
  }, [intro, state, endIntro]);

  const flash = (wsId, kind, ms) => {
    setFlourish((f) => ({ ...f, [wsId]: kind }));
    setTimeout(() => setFlourish((f) => { const n = { ...f }; if (n[wsId] === kind) delete n[wsId]; return n; }), ms);
  };

  const replaceWs = (ws) => setState((s) => ({ ...s, workspaces: s.workspaces.map((w) => (w.id === ws.id ? ws : w)) }));

  const createWs = async () => {
    const ws = await api.createWorkspace({});
    setState((s) => ({ ...s, workspaces: [...s.workspaces, ws] }));
    setEditing({ id: ws.id, isNew: true });
  };

  // patch => save through main; given ws => already saved (e.g. items:add), just apply.
  const changeWs = async (id, patch, saved) => {
    if (saved) { replaceWs(saved); refreshMissing(); return; }
    setState((s) => ({ ...s, workspaces: s.workspaces.map((w) => (w.id === id ? { ...w, ...patch } : w)) }));
    try { replaceWs(await api.updateWorkspace(id, patch)); if ('items' in patch) refreshMissing(); }
    catch { notify({ text: 'That change could not be saved.' }); api.getState().then(setState); }
  };

  // Delete with undo: the workspace can be put back exactly where it was for 8 seconds.
  const deleteWs = async (id) => {
    const index = state.workspaces.findIndex((w) => w.id === id);
    const ws = state.workspaces[index];
    await api.deleteWorkspace(id);
    setEditing(null);
    withTransition(state.settings.reducedMotion, () => setState((s) => ({ ...s, workspaces: s.workspaces.filter((w) => w.id !== id) })));
    notify({
      text: `Deleted ${ws.name}.`, ms: 8000,
      action: { label: 'Undo', onClick: async () => {
        const back = await api.restoreWorkspace(ws, index);
        play('undo');
        withTransition(state.settings.reducedMotion, () => setState((s) => { const list = [...s.workspaces]; list.splice(index, 0, back); return { ...s, workspaces: list }; }));
        refreshMissing();
      } },
    });
  };

  const duplicateWs = async (ws) => {
    const copy = await api.duplicateWorkspace(ws.id);
    withTransition(state.settings.reducedMotion, () => setState((s) => { const list = [...s.workspaces]; list.splice(list.findIndex((w) => w.id === ws.id) + 1, 0, copy); return { ...s, workspaces: list }; }));
    notify({ text: `Made a copy of ${ws.name}.` });
  };

  const reorder = (ids) => {
    withTransition(state.settings.reducedMotion, () => setState((s) => {
      const m = new Map(s.workspaces.map((w) => [w.id, w]));
      return { ...s, workspaces: ids.map((i) => m.get(i)).filter(Boolean) };
    }));
    api.reorderWorkspaces(ids);
  };
  const moveWs = (id, dir) => {
    const ids = state.workspaces.map((w) => w.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorder(ids);
  };
  // Drag to reorder (sidebar, cards and list rows share one handler).
  const drag = {
    enabled: !query,
    dragging, over: dragOver,
    start: (e, id) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-deskspace-ws', id); setDragging(id); },
    over_: (e, id) => { if (dragging && dragging !== id) { e.preventDefault(); setDragOver(id); } },
    drop: (e, id) => {
      if (!dragging) return;
      e.preventDefault();
      const ids = state.workspaces.map((w) => w.id).filter((x) => x !== dragging);
      ids.splice(ids.indexOf(id) + (state.workspaces.findIndex((w) => w.id === dragging) < state.workspaces.findIndex((w) => w.id === id) ? 1 : 0), 0, dragging);
      setDragging(null); setDragOver(null);
      reorder(ids);
    },
    end: () => { setDragging(null); setDragOver(null); },
  };

  // mode: 'all' | 'missing' | 'selected' (with ids). Items open one by one; progress shows on the card.
  const runOpen = async (ws, mode, ids) => {
    setRepeat(null);
    setSelecting(null);
    setOpening(ws.id);
    setProgress((s) => ({ ...s, [ws.id]: { done: 0, total: mode === 'selected' ? ids.length : ws.items.length } }));
    flash(ws.id, 'open', 50 * Math.min(ws.items.length, 6) + 500); // motion runs alongside; opening never waits for it
    pulseField();
    play('open');
    try {
      const all = await api.openWorkspace(ws.id, mode, ids);
      const stopped = all.find((r) => r.note === 'stopped');
      const note = all.find((r) => r.note && r.note !== 'stopped')?.note;
      const results = all.filter((r) => !r.note);
      const failed = results.filter((r) => !r.ok);
      const together = results.find((r) => r.together)?.together;
      const extra = note ? ' Links opened as tabs: your default browser could not open a separate window.' : together ? ' Links are together in one new browser window.' : '';
      if (stopped) notify({ text: `Stopped. Opened ${results.filter((r) => r.ok).length} items; ${stopped.left} were not opened.`, list: failed.map((f) => `${f.name}: ${f.error}`) });
      else if (!results.length) notify({ text: 'Nothing left to open.' });
      else if (!failed.length) notify({ text: `Opened ${plural(results.length, 'item')} from ${ws.name}.${extra}` });
      else notify({ text: `Opened ${results.length - failed.length} of ${plural(results.length, 'item')}. These did not open:`, list: failed.map((f) => `${f.name}: ${f.error}`) });
      if (failed.length) refreshMissing();
    } finally {
      setOpening(null);
      setProgress((s) => { const n = { ...s }; delete n[ws.id]; return n; });
      reloadWorkspaces();
    }
  };

  const openWs = async (ws) => {
    const st = await api.openStatus(ws.id);
    if (st && st.opened.length > 0) setRepeat({ ws, ...st });
    else runOpen(ws, 'all');
  };

  // Minimize: no questions. Deskspace finds the workspace's windows itself; the picker is the last resort.
  const minimizeWs = async (ws) => {
    const r = await api.autoMinimize(ws.id);
    if (r.needsPicker) { setPickerReason(r.reason); setPicker(ws.id); return; }
    refreshMinimized();
    flash(ws.id, 'squeeze', 450);
    play('minimize');
    const ok = r.results.filter((x) => x.ok).length;
    const bad = r.results.filter((x) => !x.ok);
    notify({
      text: ok ? `Minimized ${plural(ok, 'window')} from ${ws.name}.` : 'No windows were minimized.',
      list: bad.map((b) => `${b.appName}: ${(REASON[b.reason] || REASON.unconfirmed).toLowerCase()}`),
      action: { label: 'Choose windows…', onClick: () => { setPickerReason(null); setPicker(ws.id); } },
    });
  };
  const choosePicker = (ws) => { setPickerReason(null); setPicker(ws.id); };

  // Card grows into the panel (and shrinks back) with a View Transition; falls back to the slide-in.
  const MORPH = 'ws-panel';
  const canMorph = () => document.startViewTransition && !state.settings.reducedMotion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reorderName = (id) => `ws-${id.replace(/[^a-zA-Z0-9-]/g, '')}`;
  const openEditor = (ws, fromEl) => {
    if (!fromEl || !canMorph()) { setEditing({ id: ws.id, isNew: false }); return; }
    fromEl.style.viewTransitionName = MORPH;
    document.startViewTransition(() => {
      fromEl.style.viewTransitionName = 'none';
      flushSync(() => setEditing({ id: ws.id, isNew: false, morph: true }));
    }).finished.finally(() => { fromEl.style.viewTransitionName = reorderName(ws.id); });
  };
  const closeEditor = () => {
    const el = editing?.morph && document.getElementById(`ws-${editing.id}`);
    if (!el || !canMorph()) { setEditing(null); return; }
    const id = editing.id;
    document.startViewTransition(() => {
      flushSync(() => setEditing(null));
      el.style.viewTransitionName = MORPH;
    }).finished.finally(() => { el.style.viewTransitionName = reorderName(id); });
  };

  const importShared = async () => {
    const r = await api.importShared();
    if (r.canceled) return;
    if (!r.ok) {
      notify({ text: { 'not-deskspace': 'That zip wasn’t made with Deskspace’s Share, so it has no workspace inside. You can still unzip it normally.', unsafe: 'That zip was refused: it tries to put files outside the folder you chose.', 'too-big': 'That zip is too large to import (over 50 GB).' }[r.error] || 'That zip could not be imported.' });
      return;
    }
    setState(r.state);
    refreshMissing();
    notify({ text: `Imported ${r.name} with ${plural(r.items, 'item')}. Its files are in ${r.folder}.`, ms: 9000 });
  };

  const restoreWs = async (ws) => {
    const results = await api.restoreWindows(ws.id);
    refreshMinimized();
    play('restore');
    const ok = results.filter((r) => r.ok).length;
    const gone = results.filter((r) => !r.ok && r.reason === 'gone');
    const other = results.filter((r) => !r.ok && r.reason !== 'gone');
    const list = [...gone.map((r) => `${r.appName}: closed in the meantime`), ...other.map((r) => `${r.appName}: ${(REASON[r.reason] || REASON.unconfirmed).toLowerCase()}`)];
    notify({
      text: ok ? `Restored ${plural(ok, 'window')}.` : 'No windows were restored.',
      list,
      action: gone.length || other.length ? { label: 'Open missing items', onClick: () => openWs(ws) } : null,
    });
  };

  const setSettings = async (p) => { setState((s) => ({ ...s, settings: { ...s.settings, ...p } })); await api.setSettings(p); };

  const importData = async () => {
    const r = await api.importData();
    if (r.canceled) return;
    if (r.error) { notify({ text: r.error === 'not-deskspace' ? 'That file isn’t a Deskspace export.' : 'That file could not be read.' }); return; }
    setState(r.state);
    refreshMissing();
    notify({ text: `Imported ${plural(r.added, 'workspace')} with ${plural(r.items, 'item')}.` });
  };

  if (!state) return null;
  const reduce = state.settings.reducedMotion;
  const editingWs = editing && state.workspaces.find((w) => w.id === editing.id);
  const empty = state.workspaces.length === 0;
  const shown = state.workspaces.filter((w) => matches(w, query));

  // Hero carousel: the three workspaces you were in most recently (or the first ones).
  const recent = [...state.workspaces].filter((w) => w.lastOpenedAt).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 3);
  const heroes = recent.length ? recent : state.workspaces.slice(0, 1);
  const minimizedTotal = Object.values(minimized).reduce((a, b) => a + b, 0);
  const missingTotal = Object.values(missing).reduce((a, b) => a + b.length, 0);

  const selectFromSidebar = (ws) => {
    document.getElementById(`ws-${ws.id}`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    setEditing({ id: ws.id, isNew: false });
  };

  const menuFor = (ws) => {
    const i = state.workspaces.findIndex((w) => w.id === ws.id);
    return [
      { label: 'Open all', icon: <OpenIcon />, onClick: () => openWs(ws), disabled: !ws.items.length },
      { label: 'Select items to open…', icon: <ChecklistIcon />, onClick: () => setSelecting(ws.id), disabled: !ws.items.length },
      minimized[ws.id] > 0
        ? { label: 'Restore windows', icon: <RestoreIcon />, onClick: () => restoreWs(ws) }
        : { label: 'Minimize', icon: <MinimizeIcon />, onClick: () => minimizeWs(ws) },
      { label: 'Choose windows to minimize…', icon: <MinimizeIcon />, onClick: () => choosePicker(ws) },
      'divider',
      { label: 'Edit', icon: <EditIcon />, onClick: () => setEditing({ id: ws.id, isNew: false }) },
      { label: 'Share as zip…', icon: <ShareIcon />, onClick: () => setSharing(ws.id), disabled: !ws.items.length },
      { label: 'Duplicate', icon: <DuplicateIcon />, onClick: () => duplicateWs(ws) },
      { label: 'Move up', icon: <UpIcon />, onClick: () => moveWs(ws.id, -1), disabled: i <= 0 },
      { label: 'Move down', icon: <DownIcon />, onClick: () => moveWs(ws.id, 1), disabled: i >= state.workspaces.length - 1 },
      'divider',
      { label: 'Delete', icon: <RemoveIcon />, danger: true, onClick: () => deleteWs(ws.id) },
    ];
  };
  const cardProps = (ws, i) => ({
    ws, index: i, flourish: flourish[ws.id], opening: opening === ws.id, progress: progress[ws.id], drag,
    minimizedCount: minimized[ws.id] || 0, missingCount: missing[ws.id]?.length || 0,
    onEdit: (e) => openEditor(ws, e?.currentTarget?.closest?.('.card, .ws-row')), onOpen: () => openWs(ws),
    onSelectItems: () => setSelecting(ws.id), onStop: () => api.cancelOpen(ws.id),
    onMinimize: () => minimizeWs(ws), onRestore: () => restoreWs(ws),
    menu: menuHandlers(ctx.openMenu, () => menuFor(ws)),
  });

  const status = [
    plural(state.workspaces.length, 'workspace'),
    minimizedTotal > 0 && `${plural(minimizedTotal, 'window')} minimized`,
    missingTotal > 0 && `${plural(missingTotal, 'item')} missing`,
  ].filter(Boolean).join(' · ');

  return (
    <div className={`app platform-${state.platform} ${reduce ? 'reduce-motion' : ''} ${intro ? 'intro' : ''}`}>
      {state.settings.particles !== 'off' && <ParticleField reducedMotion={reduce} intro={intro} dark={dark} mode={state.settings.particles} />}
      <div className="drag-strip" aria-hidden="true" />
      {intro && (
        <div className="intro-overlay" aria-hidden="true">
          <div className="intro-lockup"><Mark animated /><span className="word">Deskspace</span></div>
        </div>
      )}

      <Sidebar workspaces={state.workspaces} minimized={minimized} missing={missing} empty={empty} activeId={editing?.id}
        query={query} setQuery={setQuery} drag={drag} menuFor={menuFor} openMenu={ctx.openMenu}
        onSelect={selectFromSidebar} onNew={createWs} onSettings={() => setSettingsOpen(true)}
        photo={<PhotoFrame photoUrl={photoUrl} justPlaced={justPlaced} onAdd={setPhotoFlow} onRemove={() => setConfirmRemovePhoto(true)} />} />

      <main className="content" aria-labelledby="desk-heading" style={{ '--n': Math.min(state.workspaces.length, 6) }}>
        {empty ? <EmptyDesk onNew={createWs} onImport={importShared} /> : (
          <>
            <header className="page-head">
              <div className="titles">
                <h1 id="desk-heading">{greeting()}</h1>
                <p className="muted num">{status}</p>
              </div>
              <button className="btn btn-quiet" onClick={createWs}><PlusIcon width={18} height={18} />New workspace</button>
            </header>

            {!query && (
              <HeroCarousel list={heroes} minimized={minimized} opening={opening} progress={progress} reduce={reduce}
                onOpen={openWs} onMinimize={minimizeWs} onRestore={restoreWs}
                onSelectItems={(ws) => setSelecting(ws.id)} onStop={(ws) => api.cancelOpen(ws.id)} onShare={(ws) => setSharing(ws.id)}
                onEdit={(ws) => setEditing({ id: ws.id, isNew: false })} />
            )}

            <div className="section-head">
              <h2>{query ? `Results for “${query}”` : 'All workspaces'}</h2>
              <Segmented label="View" value={state.settings.view} onChange={(v) => setSettings({ view: v })}
                options={[
                  { value: 'cards', label: 'Cards', icon: <GridIcon width={16} height={16} />, text: false },
                  { value: 'list', label: 'List', icon: <ListIcon width={16} height={16} />, text: false },
                ]} />
            </div>
            {query && !shown.length ? <NoResults query={query} onClear={() => setQuery('')} />
              : state.settings.view === 'list' ? (
                <ul className="ws-list" aria-label="Workspaces">{shown.map((ws, i) => <WorkspaceRow key={ws.id} {...cardProps(ws, i)} />)}</ul>
              ) : (
                <div className="grid">{shown.map((ws, i) => <WorkspaceCard key={ws.id} {...cardProps(ws, i)} />)}</div>
              )}
          </>
        )}
      </main>

      {photoFlow && (
        <PhotoFlow start={photoFlow} onClose={() => setPhotoFlow(null)}
          onPlaced={(url) => { setPhotoFlow(null); setPhotoUrl(url); setJustPlaced(true); setTimeout(() => setJustPlaced(false), 600); }} />
      )}

      {confirmRemovePhoto && (
        <RemovePhotoDialog onCancel={() => setConfirmRemovePhoto(false)}
          onConfirm={async () => { await api.removePhoto(); setPhotoUrl(null); setConfirmRemovePhoto(false); }} />
      )}

      {editingWs && (
        <WorkspaceDrawer ws={editingWs} tags={state.tags} icons={state.icons} isNew={editing.isNew} notify={notify}
          missingIds={missing[editingWs.id] || []}
          morph={!!editing.morph} onShare={() => setSharing(editingWs.id)}
          onChange={changeWs} onDelete={deleteWs} onClose={closeEditor} />
      )}

      {sharing && state.workspaces.find((w) => w.id === sharing) && (
        <ShareDialog ws={state.workspaces.find((w) => w.id === sharing)} missingIds={missing[sharing] || []} notify={notify}
          reduce={reduce} onClose={() => setSharing(null)} />
      )}

      {selecting && state.workspaces.find((w) => w.id === selecting) && (
        <SelectItemsDialog ws={state.workspaces.find((w) => w.id === selecting)} missingIds={missing[selecting] || []}
          onOpen={(ids) => runOpen(state.workspaces.find((w) => w.id === selecting), 'selected', ids)}
          onClose={() => setSelecting(null)} />
      )}

      {picker && state.workspaces.find((w) => w.id === picker) && (
        <MinimizePicker ws={state.workspaces.find((w) => w.id === picker)} notify={notify} fallbackReason={pickerReason}
          onSqueeze={() => { flash(picker, 'squeeze', 450); play('minimize'); }}
          onDone={() => { refreshMinimized(); reloadWorkspaces(); }}
          onClose={() => setPicker(null)} />
      )}

      {settingsOpen && (
        <SettingsDrawer state={state} onSettings={setSettings} onImport={importData} onImportShared={importShared}
          onExported={(r) => notify({ text: `Exported ${plural(r.count, 'workspace')}.` })}
          onDeletedAll={(st) => { setState(st); setMinimized({}); setMissing({}); setPhotoUrl(null); setSettingsOpen(false); notify({ text: 'All Deskspace data was deleted.' }); }}
          onClose={() => setSettingsOpen(false)} />
      )}

      {repeat && (() => {
        const left = repeat.total - repeat.opened.length;
        return (
          <Dialog title={`Open ${repeat.ws.name} again?`} onCancel={() => setRepeat(null)}
            actions={<>
              <button className="btn btn-quiet" onClick={() => setRepeat(null)}>Cancel</button>
              <button className="btn btn-quiet" onClick={() => runOpen(repeat.ws, 'all')}>Open everything again</button>
              {left > 0 && <button className="btn btn-primary" data-autofocus onClick={() => runOpen(repeat.ws, 'missing')}>Open missing items</button>}
            </>}>
            <p className="muted">
              {left > 0
                ? `${repeat.opened.length} of ${plural(repeat.total, 'item')} were already opened this session.`
                : `All ${plural(repeat.total, 'item')} were already opened this session.`}
            </p>
          </Dialog>
        );
      })()}

      {ctx.node}
      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
