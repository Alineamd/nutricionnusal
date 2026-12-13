import { Link, Navigate, NavLink, Outlet, useLocation, useParams } from 'react-router';
import { Eye } from 'lucide-react';
import { useAccess, useWorkspaceBySlug } from '@/data/hooks';
import { isAgency, isManager } from '@/lib/permissions';
import { EmptyState, Loading } from '@/components/ui';

/** Espacio de un cliente para el equipo de la agencia: /e/:slug */
export function WorkspaceLayout() {
  const { slug } = useParams();
  const location = useLocation();
  const { workspace: ws, isLoading } = useWorkspaceBySlug(slug);
  const access = useAccess(ws?.id);

  if (isLoading) {
    return (
      <div className="page">
        <Loading />
      </div>
    );
  }
  if (!ws) {
    return (
      <div className="page">
        <EmptyState title="Este espacio no existe o no tienes acceso">
          <Link to="/panel">Volver al panel</Link>
        </EmptyState>
      </div>
    );
  }
  // Las personas del cliente van a su portal
  if (!isAgency(access)) return <Navigate to={`/portal/${ws.slug}`} replace />;

  const search = location.search;
  const tabs = [
    { to: `/e/${ws.slug}`, label: 'Tablero', end: true, keep: true },
    { to: `/e/${ws.slug}/calendario`, label: 'Calendario', keep: true },
    { to: `/e/${ws.slug}/lista`, label: 'Lista', keep: true },
    { to: `/e/${ws.slug}/equipo`, label: 'Equipo' },
    ...(isManager(access) ? [{ to: `/e/${ws.slug}/ajustes`, label: 'Ajustes' }] : []),
  ];
  // El tablero es la ruta índice: queda activo también con un contenido abierto (/e/x/c/id)
  const onBoard = /^\/e\/[^/]+(\/c\/[^/]+)?$/.test(location.pathname);

  return (
    <div className="page page-wide" style={{ ['--ws-color' as string]: ws.color }}>
      <header className="page-head">
        <div className="titles">
          <span className="eyebrow">
            <span className="ws-mark" style={{ background: ws.color }} aria-hidden="true" />
            Espacio de cliente{ws.sector ? ` · ${ws.sector}` : ''}
          </span>
          <h1>{ws.name}</h1>
        </div>
        <div className="actions">
          <Link className="btn" to={`/portal/${ws.slug}`}>
            <Eye size={16} aria-hidden="true" /> Ver como el cliente
          </Link>
        </div>
      </header>
      <nav className="tabs" aria-label={`Secciones de ${ws.name}`} style={{ marginBottom: 20 }}>
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.keep ? `${t.to}${search}` : t.to}
            end={t.end}
            className={({ isActive }) => (isActive || (t.end && onBoard) ? 'active' : '')}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
