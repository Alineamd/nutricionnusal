import { useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import { Plus } from 'lucide-react';
import { useContentList, useMe, useMemberships, useProfiles, useSignedUrls, useWorkspaces } from '@/data/hooks';
import type { ContentListItem, Profile, Workspace } from '@/lib/types';
import { applyFilters, useFilters } from '@/lib/filters';
import { isAgency, type Access } from '@/lib/permissions';
import { EmptyState, Loading } from '@/components/ui';
import { FiltersBar } from '@/components/FiltersBar';
import { BoardView } from './BoardView';
import { CalendarView } from './CalendarView';
import { ListView } from './ListView';
import { NewContentModal } from './NewContentModal';

export type ExplorerView = 'board' | 'calendar' | 'list';

export interface ExplorerContext {
  basePath: string;
  workspaces: Map<string, Workspace>;
}

export interface ViewProps {
  items: ContentListItem[];
  workspaces: Map<string, Workspace>;
  people: Map<string, Profile>;
  covers: Record<string, string>;
  linkTo: (id: string) => string;
  accessFor: (workspaceId: string) => Access;
  /** Solo hay un cliente a la vista */
  single?: Workspace;
  /** Sin arrastrar (portal del cliente) */
  readOnly?: boolean;
}

const TITLES: Record<ExplorerView, { title: string; sub: string }> = {
  board: { title: 'Tablero', sub: 'Arrastra cada pieza a su estado. Todos los clientes en una vista.' },
  calendar: { title: 'Calendario editorial', sub: 'Lo que sale cada día. Arrastra para cambiar la fecha.' },
  list: { title: 'Contenidos', sub: 'Todo el contenido con filtros y búsqueda.' },
};

export function ContentExplorer({ view }: { view: ExplorerView }) {
  const { slug } = useParams();
  const location = useLocation();
  const { data: me } = useMe();
  const { data: allWorkspaces = [], isLoading: wsLoading } = useWorkspaces();
  const { data: profiles = [] } = useProfiles();
  const { data: memberships = [] } = useMemberships();
  const { filters } = useFilters();
  const [creating, setCreating] = useState(false);

  const isAdmin = !!me?.profile.is_admin;
  const accessFor = (wsId: string): Access => ({
    isAdmin,
    role: me?.memberships.find((m) => m.workspace_id === wsId)?.role ?? null,
  });

  const single = slug ? allWorkspaces.find((w) => w.slug === slug) : undefined;
  const scope = useMemo(
    () => (single ? [single] : allWorkspaces.filter((w) => !w.archived && isAgency(accessFor(w.id)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [single, allWorkspaces, me],
  );
  const wsMap = useMemo(() => new Map(scope.map((w) => [w.id, w])), [scope]);
  const scopeIds = single ? [single.id] : undefined;
  const { data: content, isLoading } = useContentList(scopeIds, !wsLoading);

  const inScope = useMemo(() => (content ?? []).filter((c) => wsMap.has(c.workspace_id)), [content, wsMap]);
  const items = useMemo(() => applyFilters(inScope, filters, wsMap, { ignoreStatus: view === 'board' }), [inScope, filters, wsMap, view]);

  // Equipo de la agencia en los espacios visibles (posibles responsables)
  const people = useMemo(() => {
    const ids = new Set(
      memberships.filter((m) => wsMap.has(m.workspace_id) && (m.role === 'manager' || m.role === 'editor')).map((m) => m.user_id),
    );
    return profiles.filter((p) => p.is_admin || ids.has(p.id));
  }, [profiles, memberships, wsMap]);
  const peopleMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const coverPaths = useMemo(() => items.map((c) => c.cover?.storage_path), [items]);
  const { data: covers = {} } = useSignedUrls(coverPaths);

  const basePath = location.pathname.replace(/\/c\/[^/]+$/, '');
  const linkTo = (id: string) => `${basePath}/c/${id}${location.search}`;
  const canCreate = scope.some((w) => isAgency(accessFor(w.id)));

  if (wsLoading || isLoading) return single ? <Loading /> : <div className="page"><Loading /></div>;

  const body =
    inScope.length === 0 ? (
      <EmptyState
        icon={<Plus size={22} aria-hidden="true" />}
        title="Todavía no hay contenido"
        action={
          canCreate && (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden="true" /> Crear el primero
            </button>
          )
        }
      >
        Empieza por una idea: título y formato bastan. Después se completa guion, copy y materiales.
      </EmptyState>
    ) : (
      <>
        <FiltersBar workspaces={single ? undefined : scope} people={people} showStatus={view !== 'board'} count={items.length} />
        {view === 'board' && (
          <BoardView items={items} workspaces={wsMap} people={peopleMap} covers={covers} linkTo={linkTo} accessFor={accessFor} single={single} />
        )}
        {view === 'calendar' && (
          <CalendarView items={items} workspaces={wsMap} people={peopleMap} covers={covers} linkTo={linkTo} accessFor={accessFor} single={single} />
        )}
        {view === 'list' && (
          <ListView items={items} workspaces={wsMap} people={peopleMap} covers={covers} linkTo={linkTo} accessFor={accessFor} single={single} />
        )}
      </>
    );

  const newButton = canCreate && (
    <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
      <Plus size={16} aria-hidden="true" /> Nuevo contenido
    </button>
  );

  return (
    <>
      {single ? (
        <>
          <div className="row-wrap" style={{ justifyContent: 'flex-end', marginTop: -8, marginBottom: 12 }}>
            {newButton}
          </div>
          {body}
        </>
      ) : (
        <div className="page page-wide">
          <header className="page-head">
            <div className="titles">
              <h1>{TITLES[view].title}</h1>
              <p>{TITLES[view].sub}</p>
            </div>
            <div className="actions">
              <Link className="btn" to={`/exportar${location.search}`}>
                Exportar
              </Link>
              {newButton}
            </div>
          </header>
          {body}
        </div>
      )}
      {creating && (
        <NewContentModal
          workspaces={scope.filter((w) => isAgency(accessFor(w.id)))}
          defaultWorkspace={single}
          onClose={() => setCreating(false)}
          linkTo={linkTo}
        />
      )}
      <Outlet context={{ basePath: `${basePath}${location.search}`, workspaces: wsMap } satisfies ExplorerContext} />
    </>
  );
}

export function useExplorer() {
  return useOutletContext<ExplorerContext>();
}
