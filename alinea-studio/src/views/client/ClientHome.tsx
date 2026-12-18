import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { useAccess, useContentList, useMe, useProfileMap, useSignedUrls, useWorkspaceBySlug } from '@/data/hooks';
import type { ContentListItem } from '@/lib/types';
import { CLIENT_VISIBLE, FORMAT_LABEL } from '@/lib/constants';
import { canApprove, isAgency } from '@/lib/permissions';
import { dayAndTime } from '@/lib/dates';
import { plural } from '@/lib/text';
import { CoverThumb } from '@/components/ContentCard';
import { EmptyState, FormatIcon, Loading, StatusBadge } from '@/components/ui';
import { CalendarView } from '../agency/CalendarView';

type Tab = 'revisar' | 'calendario' | 'aprobado';

export function ClientHome() {
  const { slug } = useParams();
  const { workspace: ws } = useWorkspaceBySlug(slug);
  const access = useAccess(ws?.id);
  const { data: me } = useMe();
  const { data: all = [], isLoading } = useContentList(ws ? [ws.id] : undefined, !!ws);
  const people = useProfileMap();
  const [params, setParams] = useSearchParams();
  const tab: Tab = (['revisar', 'calendario', 'aprobado'] as Tab[]).includes(params.get('ver') as Tab) ? (params.get('ver') as Tab) : 'revisar';

  // Lo mismo que ve el cliente, también cuando la agencia usa la vista previa
  const items = useMemo(() => all.filter((c) => c.workspace_id === ws?.id && CLIENT_VISIBLE.includes(c.status)), [all, ws]);
  const byDate = (a: ContentListItem, b: ContentListItem) =>
    `${a.scheduled_date ?? '9999'}${a.scheduled_time ?? ''}`.localeCompare(`${b.scheduled_date ?? '9999'}${b.scheduled_time ?? ''}`);
  const toReview = items.filter((c) => c.status === 'revision').sort(byDate);
  const inChanges = items.filter((c) => c.status === 'cambios').sort(byDate);
  const done = items.filter((c) => c.status === 'aprobado' || c.status === 'publicado').sort((a, b) => byDate(b, a));
  const { data: covers = {} } = useSignedUrls(items.map((c) => c.cover?.storage_path));

  if (!ws || isLoading) return <Loading />;

  const firstName = isAgency(access) ? '' : (me?.profile.full_name || '').split(' ')[0];
  const link = (id: string) => `/portal/${ws.slug}/c/${id}`;
  const setTab = (t: Tab) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.set('ver', t);
        return n;
      },
      { replace: true },
    );

  return (
    <>
      <div className="portal-hero">
        <h1>{firstName ? `Hola, ${firstName}` : `Contenido de ${ws.name}`}</h1>
        <p>
          {toReview.length
            ? canApprove(access)
              ? `Tienes ${plural(toReview.length, 'publicación esperando', 'publicaciones esperando')} tu visto bueno. Ábrelas, revisa el texto y los materiales, y apruébalas o pide cambios.`
              : `Hay ${plural(toReview.length, 'publicación', 'publicaciones')} en revisión. Puedes verlas y dejar comentarios.`
            : 'No hay nada pendiente de revisar. Te avisaremos cuando haya nuevas propuestas.'}
        </p>
      </div>

      <div className="tabs" role="tablist" aria-label="Secciones" style={{ marginBottom: 24 }}>
        {(
          [
            ['revisar', 'Por revisar', toReview.length],
            ['calendario', 'Calendario', null],
            ['aprobado', 'Aprobado y publicado', done.length],
          ] as [Tab, string, number | null][]
        ).map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} aria-controls="portal-panel" onClick={() => setTab(id)}>
            {label}
            {n !== null && <span className="tab-count">{n}</span>}
          </button>
        ))}
      </div>

      <div id="portal-panel" role="tabpanel">
        {tab === 'revisar' && (
          <div className="stack-lg">
            {toReview.length === 0 ? (
              <EmptyState icon={<CircleCheck size={22} aria-hidden="true" />} title="Todo revisado">
                Gracias. Cuando ALINEA prepare nuevas publicaciones aparecerán aquí.
              </EmptyState>
            ) : (
              <div className="review-grid">
                {toReview.map((c) => (
                  <Link key={c.id} to={link(c.id)} className="card review-card">
                    <CoverThumb item={c} url={c.cover ? covers[c.cover.storage_path] : undefined} className="rc-media" />
                    <div className="rc-body">
                      <span className="row small muted" style={{ gap: 6 }}>
                        <FormatIcon format={c.format} size={14} /> {FORMAT_LABEL[c.format]} ·{' '}
                        <span className="mono">{dayAndTime(c.scheduled_date, c.scheduled_time)}</span>
                      </span>
                      <h2>{c.title}</h2>
                      {(c.copy || c.description) && <p className="excerpt">{c.copy || c.description}</p>}
                      <span className="row small" style={{ marginTop: 4, fontWeight: 600 }}>
                        {canApprove(access) ? 'Revisar y aprobar' : 'Ver y comentar'} <ArrowRight size={14} aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
            {inChanges.length > 0 && (
              <section className="card" aria-labelledby="in-changes">
                <div className="card-head">
                  <h2 id="in-changes">Aplicando tus cambios</h2>
                  <span className="small muted">Volverán a «Por revisar» cuando estén listos</span>
                </div>
                <ul className="list-rows">
                  {inChanges.map((c) => (
                    <li key={c.id}>
                      <Row item={c} to={link(c.id)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {tab === 'calendario' &&
          (items.length ? (
            <CalendarView
              items={items}
              workspaces={new Map([[ws.id, ws]])}
              people={people}
              covers={covers}
              linkTo={link}
              accessFor={() => access}
              single={ws}
              readOnly
            />
          ) : (
            <EmptyState title="El calendario está vacío">Aquí verás las fechas previstas de cada publicación.</EmptyState>
          ))}

        {tab === 'aprobado' &&
          (done.length ? (
            <ul className="card list-rows">
              {done.map((c) => (
                <li key={c.id}>
                  <Row item={c} to={link(c.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Aún no hay nada aprobado">Lo que apruebes aparecerá aquí, con su fecha prevista.</EmptyState>
          ))}
      </div>
    </>
  );
}

function Row({ item, to }: { item: ContentListItem; to: string }) {
  return (
    <Link className="list-row" to={to}>
      <span className="when">{dayAndTime(item.scheduled_date, item.scheduled_time)}</span>
      <FormatIcon format={item.format} size={16} />
      <span className="what">
        <strong className="ellipsis">{item.title}</strong>
        <span className="small muted">{FORMAT_LABEL[item.format]}</span>
      </span>
      <StatusBadge status={item.status} client />
    </Link>
  );
}
