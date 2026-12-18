import { useState } from 'react';
import { ListFilter, Search, X } from 'lucide-react';
import type { Profile, Workspace } from '@/lib/types';
import { FORMAT_LABEL, FORMATS, STATUS_LABEL, STATUSES } from '@/lib/constants';
import { useFilters } from '@/lib/filters';
import { plural } from '@/lib/text';
import { FormatIcon } from './ui';

export function FiltersBar({
  workspaces, people, showStatus = true, count,
}: {
  workspaces?: Workspace[];
  people: Profile[];
  showStatus?: boolean;
  count: number;
}) {
  const { filters, update, clear, active } = useFilters();
  const [expanded, setExpanded] = useState(false);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className={`filters${expanded ? ' expanded' : ''}`} role="search" aria-label="Filtrar contenidos">
      <div className="field search">
        <label htmlFor="f-q">Buscar</label>
        <Search size={15} aria-hidden="true" />
        <input
          id="f-q"
          className="input"
          type="search"
          placeholder="Título, copy, hashtags…"
          value={filters.q}
          onChange={(e) => update({ q: e.target.value })}
        />
      </div>
      <button
        type="button"
        className="btn btn-sm filter-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <ListFilter size={15} aria-hidden="true" /> Filtros{active ? ' ·' : ''}
      </button>

      <div className="filters-more">
        {workspaces && workspaces.length > 1 && (
          <div className="field">
            <label htmlFor="f-cliente">Cliente</label>
            <select
              id="f-cliente"
              className="select"
              value={filters.clients[0] ?? ''}
              onChange={(e) => update({ clients: e.target.value ? [e.target.value] : [] })}
            >
              <option value="">Todos</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.slug}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <span className="field-label" id="f-formato">Formato</span>
          <div className="chips" role="group" aria-labelledby="f-formato">
            {FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                className="chip"
                aria-pressed={filters.formats.includes(f)}
                onClick={() => update({ formats: toggle(filters.formats, f) })}
              >
                <FormatIcon format={f} size={13} />
                {FORMAT_LABEL[f]}
              </button>
            ))}
          </div>
        </div>
        {showStatus && (
          <div className="field">
            <label htmlFor="f-estado">Estado</label>
            <select
              id="f-estado"
              className="select"
              value={filters.statuses.length === 1 ? filters.statuses[0] : filters.statuses.length ? 'varios' : ''}
              onChange={(e) =>
                update({
                  statuses:
                    e.target.value === 'pendientes'
                      ? ['revision', 'cambios']
                      : e.target.value && e.target.value !== 'varios'
                        ? [e.target.value as (typeof STATUSES)[number]]
                        : [],
                })
              }
            >
              <option value="">Todos</option>
              <option value="pendientes">Pendientes del cliente</option>
              {filters.statuses.length > 1 && <option value="varios">Varios ({filters.statuses.length})</option>}
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="f-resp">Responsable</label>
          <select id="f-resp" className="select" value={filters.assignee} onChange={(e) => update({ assignee: e.target.value })}>
            <option value="">Cualquiera</option>
            <option value="nadie">Sin asignar</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-desde">Desde</label>
          <input id="f-desde" className="input" type="date" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="f-hasta">Hasta</label>
          <input id="f-hasta" className="input" type="date" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
        </div>
      </div>
      {active && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>
          <X size={14} aria-hidden="true" /> Quitar filtros
        </button>
      )}
      <span className="result-count" aria-live="polite">
        {plural(count, 'contenido', 'contenidos')}
      </span>
    </div>
  );
}
