import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  CircleExclamationPoint, Film, GalleryHorizontalEnd, Image, Info, Smartphone, TriangleExclamationPoint, X,
} from 'lucide-react';
import type { ContentFormat, ContentStatus, Profile, Workspace } from '@/lib/types';
import { FORMAT_LABEL, STATUS_LABEL, STATUS_LABEL_CLIENT } from '@/lib/constants';
import { initials } from '@/lib/text';

/* Marca ------------------------------------------------------------------ */

/** Marca provisional de ALINEA: tres líneas alineadas a la izquierda sobre una guía.
 *  [NECESITO: logo oficial de ALINEA] → sustituir este SVG. */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#D2F24A" />
      <rect x="7" y="6" width="2" height="20" rx="1" fill="#15171C" />
      <rect x="11" y="9" width="14" height="3" rx="1.5" fill="#15171C" />
      <rect x="11" y="14.5" width="10" height="3" rx="1.5" fill="#15171C" />
      <rect x="11" y="20" width="6" height="3" rx="1.5" fill="#15171C" />
    </svg>
  );
}

export function Logo({ sub = 'Studio' }: { sub?: string }) {
  return (
    <span className="logo">
      <LogoMark />
      <span>
        <span className="logo-word">ALINEA</span>
        <span className="logo-sub">{sub}</span>
      </span>
    </span>
  );
}

/* Insignias ---------------------------------------------------------------- */

export function StatusDot({ status }: { status: ContentStatus }) {
  return <span className={`dot dot-${status}`} aria-hidden="true" />;
}

export function StatusBadge({ status, client = false }: { status: ContentStatus; client?: boolean }) {
  return (
    <span className={`badge badge-${status}`}>
      <StatusDot status={status} />
      {client ? STATUS_LABEL_CLIENT[status] : STATUS_LABEL[status]}
    </span>
  );
}

export function FormatIcon({ format, size = 14 }: { format: ContentFormat; size?: number }) {
  const props = { size, 'aria-hidden': true as const };
  switch (format) {
    case 'reel':
      return <Film {...props} />;
    case 'carrusel':
      return <GalleryHorizontalEnd {...props} />;
    case 'historia':
      return <Smartphone {...props} />;
    default:
      return <Image {...props} />;
  }
}

export function FormatTag({ format }: { format: ContentFormat }) {
  return (
    <span className="format-tag">
      <FormatIcon format={format} size={13} />
      {FORMAT_LABEL[format]}
    </span>
  );
}

export function ClientTag({ workspace, short = false }: { workspace: Pick<Workspace, 'name' | 'color'> | undefined; short?: boolean }) {
  if (!workspace) return null;
  const name = short ? workspace.name.split(/\s+/)[0] : workspace.name;
  return (
    <span className="client-tag" title={workspace.name}>
      <span className="ws-mark" style={{ background: workspace.color, width: 10, height: 10, borderRadius: 3 }} aria-hidden="true" />
      <span className="ellipsis">{name}</span>
    </span>
  );
}

export function Avatar({ profile, size }: { profile: Pick<Profile, 'full_name' | 'email'> | null | undefined; size?: 'sm' | 'lg' }) {
  const name = profile?.full_name || profile?.email || '';
  return (
    <span className={`avatar${size ? ` avatar-${size}` : ''}`} title={name || 'Sin asignar'} aria-hidden="true">
      {profile ? initials(name) : '–'}
    </span>
  );
}

/* Estados de carga y vacíos -------------------------------------------------- */

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="row" role="status">
      <span className="spinner" aria-hidden="true" />
      {label ? <span>{label}</span> : <span className="sr-only">Cargando…</span>}
    </span>
  );
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="loading-block">
      <Spinner label={label} />
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-mark">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode }) {
  const Icon = tone === 'warn' ? TriangleExclamationPoint : tone === 'danger' ? CircleExclamationPoint : Info;
  return (
    <div className={`notice${tone !== 'info' ? ` notice-${tone}` : ''}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon size={16} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/* Diálogos --------------------------------------------------------------------- */

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
}

/** Mantiene el foco dentro del diálogo y lo devuelve al cerrar */
function useFocusTrap(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    if (!node) return;
    const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const first = node.querySelector<HTMLElement>('[data-autofocus]') ?? node.querySelector<HTMLElement>(selector);
    (first ?? node).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(selector)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const a = items[0];
      const z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    node.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      node.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      previous?.focus?.();
    };
  }, [ref]);
}

export function Modal({
  title, onClose, children, footer, width,
}: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEscape(onClose);
  useFocusTrap(ref);
  return createPortal(
    <>
      <div className="backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        style={width ? { width: `min(${width}px, calc(100vw - 24px))` } : undefined}
      >
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

export function Drawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useFocusTrap(ref);
  return createPortal(
    <>
      <div className="backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className="drawer" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </>,
    document.body,
  );
}

export function ConfirmModal({
  title, children, confirmLabel, danger, busy, onConfirm, onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            Cancelar
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy && <span className="spinner" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="stack">{children}</div>
    </Modal>
  );
}
