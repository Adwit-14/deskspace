const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
const I = (d) => (props) => <svg viewBox="0 0 24 24" aria-hidden="true" {...props}><g {...s}>{d}</g></svg>;

export const LinkIcon = I(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></>);
export const FileIcon = I(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>);
export const FolderIcon = I(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />);
export const OpenIcon = I(<><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></>);
export const UpIcon = I(<path d="M6 15l6-6 6 6" />);
export const DownIcon = I(<path d="M6 9l6 6 6-6" />);
export const RemoveIcon = I(<><path d="M5 7h14" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" /><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></>);
export const CloseIcon = I(<path d="M6 6l12 12M18 6L6 18" />);
export const SettingsIcon = I(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>);
export const PlusIcon = I(<path d="M12 5v14M5 12h14" />);
export const MinimizeIcon = I(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M8 15h8" /></>);
export const RestoreIcon = I(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M12 16V9" /><path d="M8.5 12.5L12 9l3.5 3.5" /></>);
export const EditIcon = I(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>);
export const GripIcon = I(<><circle cx="9" cy="7" r=".6" /><circle cx="15" cy="7" r=".6" /><circle cx="9" cy="12" r=".6" /><circle cx="15" cy="12" r=".6" /><circle cx="9" cy="17" r=".6" /><circle cx="15" cy="17" r=".6" /></>);

/** Logo mark: a desk drawer with its corner tab lifted (same drawing as build/logo.svg). */
export const MARK_BODY = 'M15 6h21.5L58 27.5V49a9 9 0 0 1-9 9H15a9 9 0 0 1-9-9V15a9 9 0 0 1 9-9z';
export function Mark({ animated, ...props }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={animated ? 'mark-draw' : undefined} {...props}>
      <path className="mark-body" pathLength="1" d={MARK_BODY} fill="#E8923A" stroke="#E8923A" strokeWidth="2" />
      <path className="mark-shade" d="M36.5 6L58 27.5 41.6 30.4a3.2 3.2 0 0 1-3.7-2.6z" fill="#7A3E10" opacity=".55" />
      <path className="mark-tab" d="M37.2 5.2l17.6 4.5a3 3 0 0 1 2.1 2.1l4.5 17.6-20.6-3.2a3 3 0 0 1-2.5-2.5z" fill="#FFFBF3" />
      <rect className="mark-handle" x="21" y="42" width="22" height="5.5" rx="2.75" fill="#1B1A17" />
    </svg>
  );
}

export const typeIcon = { link: LinkIcon, file: FileIcon, folder: FolderIcon };

// Interface icons added with the UI update.
export const SearchIcon = I(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>);
export const GridIcon = I(<><rect x="4" y="4" width="7" height="7" rx="1.8" /><rect x="13" y="4" width="7" height="7" rx="1.8" /><rect x="4" y="13" width="7" height="7" rx="1.8" /><rect x="13" y="13" width="7" height="7" rx="1.8" /></>);
export const ListIcon = I(<><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r=".8" /><circle cx="4.5" cy="12" r=".8" /><circle cx="4.5" cy="18" r=".8" /></>);
export const MoreIcon = I(<><circle cx="6" cy="12" r=".9" /><circle cx="12" cy="12" r=".9" /><circle cx="18" cy="12" r=".9" /></>);
export const CopyIcon = I(<><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>);
export const RevealIcon = I(<><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M12 11v5M9.5 13.5L12 11l2.5 2.5" /></>);
export const DuplicateIcon = I(<><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M14 11v6M11 14h6" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>);
export const ChevronLeft = I(<path d="M15 6l-6 6 6 6" />);
export const ChevronRight = I(<path d="M9 6l6 6-6 6" />);
export const WarnIcon = I(<><path d="M12 4l9 16H3z" /><path d="M12 10v4" /><circle cx="12" cy="17" r=".6" /></>);
export const ChecklistIcon = I(<><path d="M4 6.5l1.5 1.5L8.5 5M4 12.5l1.5 1.5 3-3M4 18.5l1.5 1.5 3-3" /><path d="M12 7h8M12 13h8M12 19h8" /></>);
export const StarIcon = ({ filled, ...p }) => <svg viewBox="0 0 24 24" aria-hidden="true" {...p}><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;
export const ShareIcon = I(<><path d="M12 15V4" /><path d="M8 8l4-4 4 4" /><path d="M6 12H5a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1h-1" /></>);
export const StopIcon = I(<rect x="7" y="7" width="10" height="10" rx="2" />);
export const WindowIcon = I(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M3.5 9h17" /></>);

/** Workspace icons: simple line glyphs, drawn white on the colour tile. */
export const GLYPHS = {
  briefcase: <><rect x="3.5" y="7.5" width="17" height="12" rx="2.5" /><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17" /></>,
  pen: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>,
  film: <><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M8 5v14M16 5v14M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5" /></>,
  camera: <><path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5L16 6.5h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><circle cx="12" cy="12.5" r="3.5" /></>,
  book: <><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /></>,
  code: <><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></>,
  music: <><path d="M9 18V6l11-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1-.8-1.4-.8-2.4 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.7 17 3 12 3z" /><circle cx="7.5" cy="11" r=".9" /><circle cx="10.5" cy="7" r=".9" /><circle cx="15" cy="7.5" r=".9" /></>,
  chart: <><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>,
  home: <><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /></>,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />,
  rocket: <><path d="M12 3c3 2 5 5.5 5 9l-2.5 3h-5L7 12c0-3.5 2-7 5-9z" /><circle cx="12" cy="9.5" r="1.6" /><path d="M9.5 15L8 19.5l2.5-1.5M14.5 15l1.5 4.5-2.5-1.5" /></>,
  leaf: <><path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15" /><path d="M5 19l8-8" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.6 3.6 5.4 3.6 8.5s-1.2 5.9-3.6 8.5c-2.4-2.6-3.6-5.4-3.6-8.5s1.2-5.9 3.6-8.5z" /></>,
};

export function Glyph({ name, ...props }) {
  const g = GLYPHS[name];
  if (!g) return null;
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...props}><g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{g}</g></svg>;
}

/** Empty-state illustration: an open desk drawer with a few cards inside, in the paper-and-ink style. */
export function DeskIllustration(props) {
  return (
    <svg viewBox="0 0 220 150" aria-hidden="true" {...props}>
      <ellipse cx="110" cy="136" rx="86" ry="8" fill="currentColor" opacity=".08" />
      <rect x="34" y="62" width="152" height="70" rx="16" fill="#E8923A" />
      <rect x="34" y="62" width="152" height="18" rx="9" fill="#C77A2C" opacity=".55" />
      <rect x="92" y="104" width="36" height="8" rx="4" fill="#1B1A17" />
      <g transform="rotate(-8 80 50)"><rect x="56" y="22" width="52" height="64" rx="8" fill="#FFFBF3" stroke="#E3DACB" /><rect x="64" y="32" width="28" height="4" rx="2" fill="#1F6F6B" /><rect x="64" y="41" width="34" height="3" rx="1.5" fill="#E3DACB" /><rect x="64" y="48" width="24" height="3" rx="1.5" fill="#E3DACB" /></g>
      <g transform="rotate(6 138 46)"><rect x="112" y="16" width="52" height="64" rx="8" fill="#FFFBF3" stroke="#E3DACB" /><rect x="120" y="26" width="22" height="4" rx="2" fill="#C5573B" /><rect x="120" y="35" width="34" height="3" rx="1.5" fill="#E3DACB" /><rect x="120" y="42" width="28" height="3" rx="1.5" fill="#E3DACB" /></g>
      <path d="M158 62l22-14 6 9-18 5z" fill="#FFFBF3" opacity=".9" />
    </svg>
  );
}
