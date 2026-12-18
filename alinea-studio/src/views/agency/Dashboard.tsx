import { useMemo } from 'react';
import { Link, Outlet } from 'react-router';
import { addDays, endOfWeek, startOfWeek } from 'date-fns';
import { ArrowRight, Eye } from 'lucide-react';
import { useActivity, useContentList, useMe, useProfileMap, useWorkspaces } from '@/data/hooks';
import type { ContentEvent, ContentListItem, Profile, Workspace } from '@/lib/types';
import { STATUS_LABEL, STATUSES } from '@/lib/constants';
import { isAgency } from '@/lib/permissions';
import { dayAndTime, isPast, longDay, relative, toDay, todayDay } from '@/lib/dates';
import { plural } from '@/lib/text';
import { ClientTag, EmptyState, FormatIcon, Loading, StatusBadge } from '@/components/ui';
import type { ExplorerContext } from './ContentExplorer';

const UPCOMING_DAYS = 14;

export function Dashboard() {
  const { data: me } = useMe();
  const { data: workspaces = [], isLoading: wsLoading } = useWorkspaces();
  const isAdmin = !!me?.profile.is_admin;
  const scope = useMemo(
    () =>
      workspaces.filter(
        (w) => !w.archived && isAgency({ isAdmin, role: me?.memberships.find((m) => m.workspace_id === w.id)?.role ?? null }),
      ),
    [workspaces, me, isAdmin],
  );
  const wsMap = useMemo(() => new Map(scope.map((w) => [w.id, w])), [scope]);
  const ids = useMemo(() => scope.map((w) => w.id), [scope]);
  const { data: all = [], isLoading } = useContentList(undefined, !wsLoading);
  const { data: activity = [] } = useActivity(ids.length ? ids : undefined, 25);
  const people = useProfileMap();

  const content = useMemo(() => all.filter((c) => wsMap.has(c.workspace_id)), [all, wsMap]);
  const today = todayDay();
  const weekStart = toDay(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const weekEnd = toDay(endOfWeek(new Date(), { weekStartsOn: 1 }));
  const horizon = toDay(addDays(new Date(), UPCOMING_DAYS));

  const count = (fn: (c: ContentListItem) => boolean) => content.filter(fn).length;
  const kpis = {
    revision: count((c) => c.status === 'revision'),
    cambios: count((c) => c.status === 'cambios'),
    aprobado: count((c) => c.status === 'aprobado'),
    week: count((c) => !!c.scheduled_date && c.scheduled_date >= weekStart && c.scheduled_date <= weekEnd),
  };

  const upcoming = content
    .filter((c) => c.scheduled_date && c.scheduled_date >= today && c.scheduled_date <= horizon && c.status !== 'publicado')
    .sort((a, b) => `${a.scheduled_date}${a.scheduled_time ?? ''}`.localeCompare(`${b.scheduled_date}${b.scheduled_time ?? ''}`))
    .slice(0, 10);

  const attention = content
    .filter((c) => c.status === 'cambios' || (isPast(c.scheduled_date) && c.status !== 'publicado'))
    .sort((a, b) => (a.status === 'cambios' ? -1 : 0) - (b.status === 'cambios' ? -1 : 0) || (a.scheduled_date ?? '').localeCompare(b.scheduled_date ?? ''))
    .slice(0, 8);

  if (wsLoading || isLoading) {
    return (
      <div className="page">
        <Loading />
      </div>
    );
  }

  const firstName = (me?.profile.full_name || '').split(' ')[0];

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div className="titles">
          <span className="eyebrow">{longDay(today)}</span>
          <h1>{firstName ? `Hola, ${firstName}` : 'Panel de la agencia'}</h1>
          <p>Qué espera al cliente, qué ha vuelto con cambios y qué sale esta semana.</p>
        </div>
        <div className="actions">
          <Link className="btn" to="/calendario">
            Calendario
          </Link>
          <Link className="btn btn-primary" to="/tablero">
            Abrir tablero
          </Link>
        </div>
      </header>

      {scope.length === 0 ? (
        <EmptyState title="Aún no tienes clientes asignados">
          {isAdmin
            ? 'Crea el primer espacio de cliente desde «Nuevo cliente», en el menú lateral.'
            : 'Pide a la administración de ALINEA que te añada al espacio de un cliente.'}
        </EmptyState>
      ) : (
        <>
          <section className="kpis" aria-label="Resumen">
            <Link className="kpi" to="/contenidos?estado=revision">
              <span className="label">Esperando al cliente</span>
              <span className="kpi-value">{kpis.revision}</span>
              <span className="kpi-note">en revisión</span>
            </Link>
            <Link className={`kpi${kpis.cambios ? ' attention' : ''}`} to="/contenidos?estado=cambios">
              <span className="label">Cambios pedidos</span>
              <span className="kpi-value">{kpis.cambios}</span>
              <span className="kpi-note">{kpis.cambios ? 'hay que rehacer' : 'nada pendiente'}</span>
            </Link>
            <Link className="kpi" to="/exportar">
              <span className="label">Aprobado sin publicar</span>
              <span className="kpi-value">{kpis.aprobado}</span>
              <span className="kpi-note">listo para Metricool</span>
            </Link>
            <Link className="kpi" to={`/calendario?mes=${today.slice(0, 7)}`}>
              <span className="label">Esta semana</span>
              <span className="kpi-value">{kpis.week}</span>
              <span className="kpi-note">{plural(kpis.week, 'pieza programada', 'piezas programadas')}</span>
            </Link>
          </section>

          <h2 className="section-title">Clientes</h2>
          <div className="clients-grid">
            {scope.map((w) => (
              <ClientCard key={w.id} ws={w} items={content.filter((c) => c.workspace_id === w.id)} today={today} />
            ))}
          </div>

          <div className="dash-grid">
            <div className="stack-lg">
              <section className="card" aria-labelledby="dash-upcoming">
                <div className="card-head">
                  <h2 id="dash-upcoming">Próximas publicaciones</h2>
                  <span className="small muted">{UPCOMING_DAYS} días</span>
                </div>
                {upcoming.length ? (
                  <ul className="list-rows">
                    {upcoming.map((c) => (
                      <li key={c.id}>
                        <Row item={c} ws={wsMap.get(c.workspace_id)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="card-pad small muted">Nada programado en los próximos {UPCOMING_DAYS} días.</p>
                )}
              </section>

              <section className="card" aria-labelledby="dash-attention">
                <div className="card-head">
                  <h2 id="dash-attention">Necesita atención</h2>
                </div>
                {attention.length ? (
                  <ul className="list-rows">
                    {attention.map((c) => (
                      <li key={c.id}>
                        <Row item={c} ws={wsMap.get(c.workspace_id)} late={c.status !== 'cambios'} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="card-pad small muted">Todo en orden: sin cambios pedidos ni fechas pasadas.</p>
                )}
              </section>
            </div>

            <section className="card" aria-labelledby="dash-activity">
              <div className="card-head">
                <h2 id="dash-activity">Actividad reciente</h2>
              </div>
              {activity.length ? (
                <ul className="list-rows">
                  {activity.map((e) => (
                    <li key={e.id}>
                      <FeedItem e={e} ws={wsMap.get(e.workspace_id)} people={people} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="card-pad small muted">Sin actividad todavía.</p>
              )}
            </section>
          </div>
        </>
      )}
      <Outlet context={{ basePath: '/panel', workspaces: wsMap } satisfies ExplorerContext} />
    </div>
  );
}

function ClientCard({ ws, items, today }: { ws: Workspace; items: ContentListItem[]; today: string }) {
  const counts = STATUSES.map((s) => ({ s, n: items.filter((c) => c.status === s).length }));
  const total = items.length;
  const next = items
    .filter((c) => c.scheduled_date && c.scheduled_date >= today && c.status !== 'publicado')
    .sort((a, b) => (a.scheduled_date ?? '').localeCompare(b.scheduled_date ?? ''))[0];
  return (
    <article className="card client-card" style={{ ['--ws-color' as string]: ws.color }}>
      <div>
        <h3>
          <Link to={`/e/${ws.slug}`}>{ws.name}</Link>
        </h3>
        {ws.sector && <p className="small muted">{ws.sector}</p>}
      </div>
      {total > 0 ? (
        <>
          <div className="status-bar" role="img" aria-label={counts.filter((c) => c.n).map((c) => `${c.n} ${STATUS_LABEL[c.s]}`).join(', ')}>
            {counts
              .filter((c) => c.n)
              .map((c) => (
                <span key={c.s} style={{ width: `${(c.n / total) * 100}%`, background: `var(--st-${c.s}-dot)` }} />
              ))}
          </div>
          <div className="legend" aria-hidden="true">
            {counts
              .filter((c) => c.n)
              .map((c) => (
                <span key={c.s}>
                  <span className={`dot dot-${c.s}`} /> {STATUS_LABEL[c.s]} <b>{c.n}</b>
                </span>
              ))}
          </div>
        </>
      ) : (
        <p className="small muted">Sin contenido todavía.</p>
      )}
      <p className="small">
        <span className="muted">Siguiente: </span>
        {next ? (
          <>
            <span className="mono">{dayAndTime(next.scheduled_date, next.scheduled_time)}</span> · {next.title}
          </>
        ) : (
          'nada programado'
        )}
      </p>
      <div className="row" style={{ marginTop: 'auto' }}>
        <Link className="btn btn-sm" to={`/e/${ws.slug}`}>
          Abrir espacio <ArrowRight size={14} aria-hidden="true" />
        </Link>
        <Link className="btn btn-ghost btn-sm" to={`/portal/${ws.slug}`}>
          <Eye size={14} aria-hidden="true" /> Vista del cliente
        </Link>
      </div>
    </article>
  );
}

function Row({ item, ws, late }: { item: ContentListItem; ws?: Workspace; late?: boolean }) {
  return (
    <Link className="list-row" to={`/panel/c/${item.id}`}>
      <span className="when" style={late ? { color: 'var(--danger)' } : undefined}>
        {dayAndTime(item.scheduled_date, item.scheduled_time)}
      </span>
      <FormatIcon format={item.format} size={16} />
      <span className="what">
        <strong className="ellipsis">{item.title}</strong>
        <ClientTag workspace={ws} short />
      </span>
      <StatusBadge status={item.status} />
    </Link>
  );
}

function FeedItem({ e, ws, people }: { e: ContentEvent; ws?: Workspace; people: Map<string, Profile> }) {
  const actor = e.actor_id ? people.get(e.actor_id) : undefined;
  const who = actor?.full_name || actor?.email || 'El sistema';
  const ch = e.changes as Record<string, unknown>;
  const title = e.content_title || (ch.title as string) || 'un contenido';
  let what: React.ReactNode;
  switch (e.action) {
    case 'created':
      what = <>creó «{title}»</>;
      break;
    case 'deleted':
      what = <>borró «{title}»</>;
      break;
    case 'status_changed':
      what = (
        <>
          movió «{title}» a <StatusBadge status={ch.to as ContentListItem['status']} />
        </>
      );
      break;
    case 'updated':
      what = <>editó «{title}»</>;
      break;
    case 'asset_added':
      what = <>añadió material a «{title}»</>;
      break;
    case 'asset_removed':
      what = <>quitó material de «{title}»</>;
      break;
    case 'comment_added':
      what =
        ch.kind === 'approval' ? (
          <>aprobó «{title}»</>
        ) : ch.kind === 'changes_request' ? (
          <>pidió cambios en «{title}»</>
        ) : (
          <>
            {ch.internal ? 'dejó una nota interna en' : 'comentó en'} «{title}»
          </>
        );
      break;
  }
  const body = (
    <>
      <span className="what">
        <strong>{who}</strong> {what}
        <span className="small muted" style={{ display: 'block' }}>
          {ws?.name} · {relative(e.created_at)}
        </span>
      </span>
    </>
  );
  return e.content_id && e.action !== 'deleted' ? (
    <Link className="feed-item list-row" to={`/panel/c/${e.content_id}`} style={{ padding: undefined }}>
      {body}
    </Link>
  ) : (
    <div className="feed-item">{body}</div>
  );
}
