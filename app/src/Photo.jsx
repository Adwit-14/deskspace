import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { Dialog, trapTab } from './ui.jsx';
import { CloseIcon } from './icons.jsx';

const OUT_W = 800, OUT_H = 1000; // saved photo size (4:5, the frame shape)
const isMac = navigator.userAgent.includes('Mac');

/* ---------- Frame on the desk ---------- */

export function PhotoFrame({ photoUrl, justPlaced, onAdd, onRemove }) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    const esc = (e) => { if (e.key === 'Escape') setMenu(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    menuRef.current?.querySelector('button')?.focus();
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [menu]);

  const choose = (how) => { setMenu(false); onAdd(how); };

  return (
    <div className="frame-wrap">
      <figure className={`frame ${photoUrl ? 'has-photo' : 'empty-frame'}`}>
        {photoUrl ? (
          <>
            <img src={photoUrl} alt="Your desk photo" className={justPlaced ? 'placing' : ''} />
            <div className="frame-actions">
              <button className="btn btn-sm frame-btn" onClick={() => setMenu(true)} aria-haspopup="menu">Change photo</button>
              <button className="btn btn-sm frame-btn" onClick={onRemove}>Remove photo</button>
            </div>
          </>
        ) : (
          <button className="btn btn-quiet" onClick={() => setMenu(true)} aria-haspopup="menu">Add photo</button>
        )}
      </figure>
      {menu && (
        <div className="menu" role="menu" ref={menuRef}>
          <button role="menuitem" onClick={() => choose('upload')}>Upload from device</button>
          <button role="menuitem" onClick={() => choose('camera')}>Take a photo</button>
        </div>
      )}
    </div>
  );
}

/* ---------- Add photo flow: upload or camera, then crop ---------- */

export function PhotoFlow({ start, onPlaced, onClose }) {
  const [step, setStep] = useState(start === 'camera' ? 'camera' : 'loading');
  const [src, setSrc] = useState(null);
  const [error, setError] = useState('');
  const ref = useRef(null);

  const upload = useCallback(async () => {
    setError('');
    setStep('loading');
    const r = await api.pickPhoto();
    if (r.canceled) { if (start === 'upload') onClose(); else setStep('camera'); return; }
    if (r.error) {
      setError({
        heic: 'HEIC photos can’t be opened here yet. Save the photo as JPG or PNG and try again.',
        'too-big': 'That file is over 30 MB. Choose a smaller photo.',
        'not-image': 'That file isn’t a JPG, PNG or WebP photo.',
      }[r.error] || 'That photo could not be opened.');
      setStep('error');
      return;
    }
    setSrc(r.dataUrl);
    setStep('crop');
  }, [start, onClose]);

  useEffect(() => { if (start === 'upload') upload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const prev = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab') trapTab(e, ref.current); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);

  const title = step === 'camera' ? 'Take a photo' : step === 'crop' ? 'Position your photo' : 'Add photo';

  return (
    <div className="dialog-wrap">
      <div className="scrim" onClick={onClose} />
      <div className="dialog photo-dialog" role="dialog" aria-modal="true" aria-labelledby="photo-title" ref={ref}>
        <div className="picker-head">
          <h2 id="photo-title">{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        {step === 'loading' && <div className="picker-body"><p className="muted">Waiting for a photo…</p></div>}
        {step === 'error' && (
          <div className="picker-body">
            <p>{error}</p>
            <div className="add-buttons"><button className="btn btn-quiet" onClick={upload}>Choose another photo</button></div>
          </div>
        )}
        {step === 'camera' && <Camera onUse={(u) => { setSrc(u); setStep('crop'); }} onUpload={upload} />}
        {step === 'crop' && src && <Cropper src={src} onPlaced={onPlaced} onBack={() => (start === 'camera' ? setStep('camera') : upload())} backLabel={start === 'camera' ? 'Retake' : 'Choose another'} />}
      </div>
    </div>
  );
}

/* ---------- Camera ---------- */

const CAMERA_COPY = {
  denied: isMac
    ? 'Deskspace isn’t allowed to use the camera. Turn it on in System Settings, Privacy and Security, Camera, then reopen Deskspace.'
    : 'Deskspace can’t use the camera. Turn on “Let desktop apps access your camera” in Windows Settings, Privacy and security, Camera.',
  none: 'No camera was found on this computer.',
  busy: 'The camera is in use by another app or blocked in privacy settings.',
  other: 'The camera could not be started.',
};

function Camera({ onUse, onUpload }) {
  const [state, setState] = useState('starting'); // starting | live | captured | denied | none | busy | other
  const [shot, setShot] = useState(null);
  const [flash, setFlash] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const os = await api.cameraAccess(true);
      if (cancelled) return;
      if (os === 'denied' || os === 'restricted') return setState('denied');
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!devices.some((d) => d.kind === 'videoinput')) return setState('none');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        setState('live');
      } catch (e) {
        if (cancelled) return;
        setState({ NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'none', OverconstrainedError: 'none', NotReadableError: 'busy', AbortError: 'busy' }[e.name] || 'other');
      }
    })();
    // Release the camera the moment this screen goes away.
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  }, []);

  const capture = () => {
    const v = videoRef.current;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    ctx.translate(c.width, 0); ctx.scale(-1, 1); // keep the photo the same way round as the mirrored preview
    ctx.drawImage(v, 0, 0);
    setShot(c.toDataURL('image/jpeg', 0.92));
    setFlash(true);
    setTimeout(() => setFlash(false), 220);
    setState('captured');
  };

  if (['denied', 'none', 'busy', 'other'].includes(state)) {
    return (
      <div className="picker-body">
        <p>{CAMERA_COPY[state]}</p>
        <div className="add-buttons"><button className="btn btn-primary" onClick={onUpload}>Upload from device</button></div>
      </div>
    );
  }

  return (
    <>
      <div className="picker-body camera-body">
        <div className="camera-view">
          <video ref={videoRef} autoPlay playsInline muted hidden={state === 'captured'} />
          {state === 'captured' && <img src={shot} alt="Captured photo" />}
          {state === 'starting' && <p className="camera-wait">Starting the camera…</p>}
          {flash && <div className="flash" />}
        </div>
      </div>
      <div className="picker-foot">
        <button className="btn btn-quiet" onClick={onUpload}>Upload instead</button>
        <span className="spacer" />
        {state === 'captured' ? (
          <>
            <button className="btn btn-quiet" onClick={() => { setShot(null); setState('live'); }}>Retake</button>
            <button className="btn btn-primary" onClick={() => onUse(shot)}>Use photo</button>
          </>
        ) : (
          <button className="btn btn-primary" onClick={capture} disabled={state !== 'live'}>Capture</button>
        )}
      </div>
    </>
  );
}

/* ---------- Crop and position ---------- */

const VIEW_W = 320, VIEW_H = 400;

function Cropper({ src, onPlaced, onBack, backLabel }) {
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const drag = useRef(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setFailed(true);
    i.src = src;
  }, [src]);

  const base = img ? Math.max(VIEW_W / img.naturalWidth, VIEW_H / img.naturalHeight) : 1;
  const dw = img ? img.naturalWidth * base * zoom : 0;
  const dh = img ? img.naturalHeight * base * zoom : 0;
  const clamp = useCallback((p, z = zoom) => {
    if (!img) return p;
    const w = img.naturalWidth * base * z, h = img.naturalHeight * base * z;
    const mx = (w - VIEW_W) / 2, my = (h - VIEW_H) / 2;
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  }, [img, base, zoom]);

  const setZ = (z) => { const nz = Math.max(1, Math.min(4, z)); setZoom(nz); setPos((p) => clamp(p, nz)); };

  const place = async () => {
    setSaving(true);
    const c = document.createElement('canvas');
    c.width = OUT_W; c.height = OUT_H;
    const k = OUT_W / VIEW_W;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, k * ((VIEW_W - dw) / 2 + pos.x), k * ((VIEW_H - dh) / 2 + pos.y), k * dw, k * dh);
    const url = c.toDataURL('image/jpeg', 0.88);
    try { await api.savePhoto(url); onPlaced(url); }
    catch { setSaving(false); setFailed(true); }
  };

  if (failed) return <div className="picker-body"><p>That photo could not be used.</p><div className="add-buttons"><button className="btn btn-quiet" onClick={onBack}>{backLabel}</button></div></div>;

  return (
    <>
      <div className="picker-body crop-body">
        <div
          className="crop-view" tabIndex={0} role="img" aria-label="Photo position. Drag or use arrow keys to move, plus and minus to zoom."
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { sx: e.clientX, sy: e.clientY, ...pos }; }}
          onPointerMove={(e) => { if (drag.current) setPos(clamp({ x: drag.current.x + e.clientX - drag.current.sx, y: drag.current.y + e.clientY - drag.current.sy })); }}
          onPointerUp={() => { drag.current = null; }}
          onWheel={(e) => setZ(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 32 : 8;
            const m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (m) { e.preventDefault(); setPos((p) => clamp({ x: p.x + m[0], y: p.y + m[1] })); }
            if (e.key === '+' || e.key === '=') setZ(zoom * 1.1);
            if (e.key === '-') setZ(zoom / 1.1);
          }}
        >
          {img && <img src={src} alt="" draggable={false} style={{ width: dw, height: dh, transform: `translate(${(VIEW_W - dw) / 2 + pos.x}px, ${(VIEW_H - dh) / 2 + pos.y}px)` }} />}
        </div>
        <label className="zoom">
          <span>Zoom</span>
          <input type="range" min="1" max="4" step="0.01" value={zoom} onChange={(e) => setZ(Number(e.target.value))} />
        </label>
      </div>
      <div className="picker-foot">
        <button className="btn btn-quiet" onClick={onBack}>{backLabel}</button>
        <span className="spacer" />
        <button className="btn btn-primary" onClick={place} disabled={!img || saving}>Place on desk</button>
      </div>
    </>
  );
}

export function RemovePhotoDialog({ onConfirm, onCancel }) {
  return (
    <Dialog title="Remove photo from your desk?" onCancel={onCancel}
      actions={<>
        <button className="btn btn-quiet" data-autofocus onClick={onCancel}>Cancel</button>
        <button className="btn btn-danger-solid" onClick={onConfirm}>Remove photo</button>
      </>}>
      <p>Deskspace deletes its own copy. The original photo on your device is not touched.</p>
    </Dialog>
  );
}
