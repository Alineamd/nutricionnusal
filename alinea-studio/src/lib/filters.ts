import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { ContentFormat, ContentItem, ContentStatus, Workspace } from './types';
import { FORMATS, STATUSES } from './constants';

export interface Filters {
  q: string;
  clients: string[]; // slugs
  formats: ContentFormat[];
  statuses: ContentStatus[];
  assignee: string; // '' = todos · 'nadie' = sin asignar · id
  from: string;
  to: string;
}

const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Filtros guardados en la URL (se pueden compartir y sobreviven a recargar) */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo<Filters>(
    () => ({
      q: params.get('q') ?? '',
      clients: list(params.get('cliente')),
      formats: list(params.get('formato')).filter((f): f is ContentFormat => FORMATS.includes(f as ContentFormat)),
      statuses: list(params.get('estado')).filter((s): s is ContentStatus => STATUSES.includes(s as ContentStatus)),
      assignee: params.get('resp') ?? '',
      from: DAY.test(params.get('desde') ?? '') ? params.get('desde')! : '',
      to: DAY.test(params.get('hasta') ?? '') ? params.get('hasta')! : '',
    }),
    [params],
  );

  const update = useCallback(
    (patch: Partial<Filters>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const set = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
          if (patch.q !== undefined) set('q', patch.q);
          if (patch.clients) set('cliente', patch.clients.join(','));
          if (patch.formats) set('formato', patch.formats.join(','));
          if (patch.statuses) set('estado', patch.statuses.join(','));
          if (patch.assignee !== undefined) set('resp', patch.assignee);
          if (patch.from !== undefined) set('desde', patch.from);
          if (patch.to !== undefined) set('hasta', patch.to);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const clear = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        ['q', 'cliente', 'formato', 'estado', 'resp', 'desde', 'hasta'].forEach((k) => next.delete(k));
        return next;
      },
      { replace: true },
    );
  }, [setParams]);

  const active =
    !!filters.q || filters.clients.length + filters.formats.length + filters.statuses.length > 0 || !!filters.assignee || !!filters.from || !!filters.to;

  return { filters, update, clear, active };
}

function norm(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function applyFilters<T extends ContentItem>(
  items: T[],
  f: Filters,
  workspaces: Map<string, Workspace>,
  opts: { ignoreStatus?: boolean } = {},
): T[] {
  const q = norm(f.q.trim());
  return items.filter((c) => {
    if (f.clients.length) {
      const ws = workspaces.get(c.workspace_id);
      if (!ws || !f.clients.includes(ws.slug)) return false;
    }
    if (f.formats.length && !f.formats.includes(c.format)) return false;
    if (!opts.ignoreStatus && f.statuses.length && !f.statuses.includes(c.status)) return false;
    if (f.assignee === 'nadie' && c.assignee_id) return false;
    if (f.assignee && f.assignee !== 'nadie' && c.assignee_id !== f.assignee) return false;
    if (f.from && (!c.scheduled_date || c.scheduled_date < f.from)) return false;
    if (f.to && (!c.scheduled_date || c.scheduled_date > f.to)) return false;
    if (q) {
      const hay = norm(`${c.title} ${c.description} ${c.copy} ${c.hashtags} ${c.objective} ${c.script}`);
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}
