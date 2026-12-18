import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowUpDown, MessageSquare } from 'lucide-react';
import type { ContentListItem } from '@/lib/types';
import { STATUSES } from '@/lib/constants';
import { dayAndTime, isPast } from '@/lib/dates';
import { Avatar, ClientTag, FormatTag, StatusBadge } from '@/components/ui';
import { CoverThumb } from '@/components/ContentCard';
import type { ViewProps } from './ContentExplorer';

type SortKey = 'date' | 'title' | 'status';

export function ListView({ items, workspaces, people, covers, linkTo, single }: ViewProps) {
  const navigate = useNavigate();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: 1 });
  const sorted = useMemo(() => {
    const out = items.slice();
    out.sort((a, b) => {
      let r = 0;
      if (sort.key === 'date') r = (a.scheduled_date ?? '9999').localeCompare(b.scheduled_date ?? '9999') || (a.scheduled_time ?? '').localeCompare(b.scheduled_time ?? '');
      if (sort.key === 'title') r = a.title.localeCompare(b.title, 'es');
      if (sort.key === 'status') r = STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status);
      return r * sort.dir;
    });
    return out;
  }, [items, sort]);

  const header = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))}>
        {label} <ArrowUpDown size={12} aria-hidden="true" />
      </button>
    </th>
  );

  if (!items.length) return <p className="muted">Ningún contenido coincide con los filtros.</p>;

  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabla de contenidos">
      <table className="table table-responsive">
        <thead>
          <tr>
            {header('date', 'Fecha')}
            <th className="hide-mobile">
              <span className="sr-only">Portada</span>
            </th>
            {header('title', 'Título')}
            {!single && <th>Cliente</th>}
            <th>Formato</th>
            {header('status', 'Estado')}
            <th>Responsable</th>
            <th>
              <MessageSquare size={13} aria-hidden="true" />
              <span className="sr-only">Comentarios</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((c: ContentListItem) => {
            const late = isPast(c.scheduled_date) && c.status !== 'publicado';
            const assignee = c.assignee_id ? people.get(c.assignee_id) : undefined;
            return (
              <tr key={c.id} className="clickable" onClick={() => navigate(linkTo(c.id))}>
                <td data-label="Fecha" className={`mono nowrap small${late ? ' late' : ''}`} style={late ? { color: 'var(--danger)' } : undefined}>
                  {dayAndTime(c.scheduled_date, c.scheduled_time)}
                </td>
                <td className="hide-mobile" style={{ width: 60 }}>
                  <CoverThumb item={c} url={c.cover ? covers[c.cover.storage_path] : undefined} />
                </td>
                <td className="title-cell">
                  <Link to={linkTo(c.id)} onClick={(e) => e.stopPropagation()}>
                    {c.title}
                  </Link>
                  {c.objective && <div className="small muted">{c.objective}</div>}
                </td>
                {!single && (
                  <td data-label="Cliente">
                    <ClientTag workspace={workspaces.get(c.workspace_id)} />
                  </td>
                )}
                <td>
                  <FormatTag format={c.format} />
                </td>
                <td>
                  <StatusBadge status={c.status} />
                </td>
                <td data-label="Responsable">
                  {assignee ? (
                    <span className="row small">
                      <Avatar profile={assignee} size="sm" /> {assignee.full_name}
                    </span>
                  ) : (
                    <span className="small muted">Sin asignar</span>
                  )}
                </td>
                <td className="mono small muted" data-label="Comentarios">
                  {c.comment_count || ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
