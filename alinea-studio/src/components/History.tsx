import type { ContentEvent, ContentFormat, ContentStatus, Platform, Profile } from '@/lib/types';
import { FORMAT_LABEL, PLATFORM_LABEL } from '@/lib/constants';
import { dateTime, hhmm, relative, shortDay } from '@/lib/dates';
import { useEvents, useProfileMap } from '@/data/hooks';
import { Loading, StatusBadge } from './ui';

const FIELD_LABEL: Record<string, string> = {
  title: 'el título',
  description: 'la descripción',
  objective: 'el objetivo',
  format: 'el formato',
  scheduled_date: 'la fecha',
  scheduled_time: 'la hora',
  platforms: 'las redes',
  script: 'el guion',
  copy: 'el copy',
  hashtags: 'los hashtags',
  assignee_id: 'el responsable',
};

function show(field: string, value: unknown, people: Map<string, Profile>): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (field) {
    case 'format':
      return FORMAT_LABEL[value as ContentFormat] ?? String(value);
    case 'scheduled_date':
      return shortDay(String(value));
    case 'scheduled_time':
      return hhmm(String(value));
    case 'platforms':
      return (value as Platform[]).map((p) => PLATFORM_LABEL[p] ?? p).join(', ') || '—';
    case 'assignee_id': {
      const p = people.get(String(value));
      return p?.full_name || p?.email || 'otra persona';
    }
    default:
      return String(value);
  }
}

function joinEs(list: string[]) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
}

export function HistoryTimeline({ contentId }: { contentId: string }) {
  const { data: events, isLoading } = useEvents(contentId);
  const people = useProfileMap();
  if (isLoading) return <Loading />;
  if (!events?.length) return <p className="small muted">Sin movimientos todavía.</p>;

  return (
    <ol className="timeline" aria-label="Historial de cambios">
      {events.map((e) => (
        <EventItem key={e.id} e={e} people={people} />
      ))}
    </ol>
  );
}

function EventItem({ e, people }: { e: ContentEvent; people: Map<string, Profile> }) {
  const actor = e.actor_id ? people.get(e.actor_id) : undefined;
  const who = actor?.full_name || actor?.email || (e.actor_id ? 'Alguien' : 'El sistema');
  const ch = e.changes as Record<string, unknown>;
  let text: React.ReactNode;
  let details: React.ReactNode = null;

  switch (e.action) {
    case 'created':
      text = <>creó el contenido</>;
      break;
    case 'deleted':
      text = <>borró «{String(ch.title ?? '')}»</>;
      break;
    case 'status_changed':
      text = (
        <>
          cambió el estado <StatusBadge status={ch.from as ContentStatus} /> → <StatusBadge status={ch.to as ContentStatus} />
        </>
      );
      if (ch.reason) details = <p className="tl-reason">{String(ch.reason)}</p>;
      break;
    case 'updated': {
      const fields = Object.keys(ch);
      text = <>modificó {joinEs(fields.map((f) => FIELD_LABEL[f] ?? f))}</>;
      details = (
        <details className="diff">
          <summary>Ver qué cambió</summary>
          {fields.map((f) => {
            const v = ch[f] as { from: unknown; to: unknown };
            return (
              <div key={f} className="diff-row">
                <span className="muted">{(FIELD_LABEL[f] ?? f).replace(/^(el|la|los|las) /, '')}</span>
                <span>
                  <span className="from">{show(f, v.from, people)}</span>
                  <br />
                  <span className="to">{show(f, v.to, people)}</span>
                </span>
              </div>
            );
          })}
        </details>
      );
      break;
    }
    case 'asset_added':
      text = <>añadió {ch.kind === 'link' ? 'el enlace' : 'el archivo'} «{String(ch.label ?? '')}»</>;
      break;
    case 'asset_removed':
      text = <>quitó {ch.kind === 'link' ? 'el enlace' : 'el archivo'} «{String(ch.label ?? '')}»</>;
      break;
    case 'comment_added':
      text =
        ch.kind === 'approval' ? (
          <>dio el visto bueno</>
        ) : ch.kind === 'changes_request' ? (
          <>pidió cambios: «{String(ch.excerpt ?? '')}»</>
        ) : (
          <>
            {ch.internal ? 'dejó una nota interna' : 'comentó'}: «{String(ch.excerpt ?? '')}»
          </>
        );
      break;
  }

  return (
    <li className={e.action === 'status_changed' ? 'status' : ''}>
      <div className="tl-head">
        <strong>{who}</strong> {text}
      </div>
      <time className="tl-time" dateTime={e.created_at} title={dateTime(e.created_at)}>
        {relative(e.created_at)} · {dateTime(e.created_at)}
      </time>
      {details}
    </li>
  );
}
