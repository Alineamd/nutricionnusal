import { lazy, Suspense, type ComponentType } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { LoginPage } from '@/auth/LoginPage';
import { useIsAgencyUser, useMe } from '@/data/hooks';
import { EmptyState, Loading, Logo } from '@/components/ui';

// Cada zona se descarga solo cuando hace falta (el cliente no baja el código de la agencia)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function named<M extends Record<K, ComponentType<any>>, K extends keyof M>(loader: () => Promise<M>, name: K) {
  return lazy(() => loader().then((m) => ({ default: m[name] })));
}
const agency = () => import('@/views/agency');
const client = () => import('@/views/client');
const AgencyLayout = named(agency, 'AgencyLayout');
const ContentDrawer = named(agency, 'ContentDrawer');
const ContentExplorer = named(agency, 'ContentExplorer');
const Dashboard = named(agency, 'Dashboard');
const ExportView = named(agency, 'ExportView');
const TeamView = named(agency, 'TeamView');
const UsersAdmin = named(agency, 'UsersAdmin');
const WorkspaceLayout = named(agency, 'WorkspaceLayout');
const WorkspaceSettings = named(agency, 'WorkspaceSettings');
const ClientHome = named(client, 'ClientHome');
const ClientLayout = named(client, 'ClientLayout');
const PortalIndex = named(client, 'PortalIndex');
const ClientReview = named(client, 'ClientReview');

const drawer = <Route path="c/:contentId" element={<ContentDrawer />} />;

export function App() {
  return (
    <Suspense fallback={<FullLoading />}>
    <Routes>
      <Route path="/acceso" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route index element={<RootRedirect />} />

        {/* Agencia */}
        <Route element={<RequireAgency />}>
          <Route element={<AgencyLayout />}>
            <Route path="panel" element={<Dashboard />}>
              {drawer}
            </Route>
            <Route path="tablero" element={<ContentExplorer key="board" view="board" />}>
              {drawer}
            </Route>
            <Route path="calendario" element={<ContentExplorer key="calendar" view="calendar" />}>
              {drawer}
            </Route>
            <Route path="contenidos" element={<ContentExplorer key="list" view="list" />}>
              {drawer}
            </Route>
            <Route path="exportar" element={<ExportView />}>
              {drawer}
            </Route>
            <Route path="usuarios" element={<UsersAdmin />} />
            <Route path="e/:slug" element={<WorkspaceLayout />}>
              <Route element={<ContentExplorer key="ws-board" view="board" />}>
                <Route index element={null} />
                {drawer}
              </Route>
              <Route path="calendario" element={<ContentExplorer key="ws-calendar" view="calendar" />}>
                {drawer}
              </Route>
              <Route path="lista" element={<ContentExplorer key="ws-list" view="list" />}>
                {drawer}
              </Route>
              <Route path="equipo" element={<TeamView />} />
              <Route path="ajustes" element={<WorkspaceSettings />} />
            </Route>
          </Route>
        </Route>

        {/* Cliente */}
        <Route path="portal" element={<PortalIndex />} />
        <Route path="portal/:slug" element={<ClientLayout />}>
          <Route index element={<ClientHome />} />
          <Route path="c/:contentId" element={<ClientReview />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
  );
}

function FullLoading() {
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
      <Loading />
    </div>
  );
}

function RequireAuth() {
  const { ready, userId } = useAuth();
  const location = useLocation();
  const { data: me, isLoading, error } = useMe();
  if (!ready) return <FullLoading />;
  if (!userId) {
    const back = location.pathname + location.search;
    return <Navigate to={back === '/' ? '/acceso' : `/acceso?volver=${encodeURIComponent(back)}`} replace />;
  }
  if (isLoading) return <FullLoading />;
  if (error || !me) {
    return (
      <div className="page">
        <EmptyState title="No hemos podido cargar tu cuenta">
          Recarga la página. Si sigue pasando, escribe a ALINEA. <Link to="/acceso">Volver al acceso</Link>
        </EmptyState>
      </div>
    );
  }
  return <Outlet />;
}

function RootRedirect() {
  const agency = useIsAgencyUser();
  if (agency === undefined) return <FullLoading />;
  return <Navigate to={agency ? '/panel' : '/portal'} replace />;
}

function RequireAgency() {
  const agency = useIsAgencyUser();
  if (agency === undefined) return <FullLoading />;
  if (!agency) return <Navigate to="/portal" replace />;
  return <Outlet />;
}

function NotFound() {
  return (
    <div className="page" style={{ maxWidth: 560 }}>
      <Logo />
      <EmptyState title="Esta página no existe">
        <Link to="/">Ir al inicio</Link>
      </EmptyState>
    </div>
  );
}
