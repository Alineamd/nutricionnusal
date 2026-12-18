import { Link, Navigate, Outlet, useNavigate, useParams } from 'react-router';
import { ArrowLeft, LogOut } from 'lucide-react';
import { api } from '@/data';
import { useAccess, useIsAgencyUser, useMe, useRealtime, useWorkspaces } from '@/data/hooks';
import { isAgency, isMember } from '@/lib/permissions';
import { DEMO_MODE } from '@/lib/config';
import { EmptyState, Loading, LogoMark, Notice } from '@/components/ui';

/** Portal del cliente: /portal/:slug */
export function ClientLayout() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: workspaces = [], isLoading } = useWorkspaces();
  const ws = workspaces.find((w) => w.slug === slug && !w.archived);
  const access = useAccess(ws?.id);
  const agencyUser = useIsAgencyUser();
  useRealtime(true);

  if (isLoading || !me) return <Loading label="Cargando tu espacio…" />;

  const mySpaces = workspaces.filter((w) => !w.archived && isMember({ isAdmin: me.profile.is_admin, role: me.memberships.find((m) => m.workspace_id === w.id)?.role ?? null }));

  if (!ws) {
    return (
      <div className="portal">
        <div className="portal-main">
          <EmptyState title="No encontramos este espacio">
            Puede que el enlace no sea correcto o que ya no tengas acceso. <Link to="/">Ir al inicio</Link>
          </EmptyState>
        </div>
      </div>
    );
  }

  const preview = isAgency(access);

  return (
    <div className="portal" style={{ ['--ws-color' as string]: ws.color }}>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <header className="portal-bar">
        <Link to={`/portal/${ws.slug}`} className="row" style={{ textDecoration: 'none', color: 'inherit' }} aria-label={`Inicio de ${ws.name}`}>
          <LogoMark size={26} />
        </Link>
        <span className="sep" aria-hidden="true" />
        <span className="client-name">
          <span className="ws-mark" style={{ background: ws.color }} aria-hidden="true" />
          <span className="ellipsis">{ws.name}</span>
        </span>
        <span className="spacer" />
        {mySpaces.length > 1 && !preview && (
          <>
            <label htmlFor="portal-ws" className="sr-only">
              Cambiar de espacio
            </label>
            <select
              id="portal-ws"
              className="select select-sm hide-mobile"
              style={{ maxWidth: 200 }}
              value={ws.slug}
              onChange={(e) => navigate(`/portal/${e.target.value}`)}
            >
              {mySpaces.map((w) => (
                <option key={w.id} value={w.slug}>
                  {w.name}
                </option>
              ))}
            </select>
          </>
        )}
        {agencyUser && (
          <Link className="btn btn-ghost btn-sm" to={preview ? `/e/${ws.slug}` : '/panel'}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span className="hide-mobile">Volver a la agencia</span>
            <span className="show-mobile">Agencia</span>
          </Link>
        )}
        {!agencyUser && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Salir"
            onClick={async () => {
              await api.signOut();
              navigate('/acceso');
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            <span className="hide-mobile">Salir</span>
          </button>
        )}
      </header>
      <main id="contenido" className="portal-main" tabIndex={-1} style={{ outline: 'none' }}>
        {preview && (
          <div style={{ marginBottom: 20 }}>
            <Notice>
              Vista previa: así ve {ws.name} su portal. Solo aparece lo que está en revisión, aprobado o publicado, y nunca las notas
              internas.
            </Notice>
          </div>
        )}
        {DEMO_MODE && !preview && (
          <div style={{ marginBottom: 20 }}>
            <Notice>Demo: datos de ejemplo guardados en este navegador.</Notice>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}

/** /portal: lleva al único espacio o deja elegir */
export function PortalIndex() {
  const { data: me } = useMe();
  const { data: workspaces = [], isLoading } = useWorkspaces();
  if (isLoading || !me) return <Loading />;
  const mine = workspaces.filter((w) => !w.archived && me.memberships.some((m) => m.workspace_id === w.id));
  if (mine.length === 1) return <Navigate to={`/portal/${mine[0].slug}`} replace />;
  return (
    <div className="portal">
      <div className="portal-main" style={{ maxWidth: 640 }}>
        <div className="portal-hero">
          <h1>Elige un espacio</h1>
          <p>Tienes acceso a varios. Puedes cambiar después desde la barra superior.</p>
        </div>
        {mine.length === 0 ? (
          <EmptyState title="Todavía no tienes ningún espacio">
            Si esperabas ver tus publicaciones, pide a ALINEA que revise la invitación de {me.profile.email}.
          </EmptyState>
        ) : (
          <ul className="card list-rows">
            {mine.map((w) => (
              <li key={w.id}>
                <Link className="list-row" to={`/portal/${w.slug}`}>
                  <span className="ws-mark" style={{ background: w.color }} aria-hidden="true" />
                  <span className="what">
                    <strong>{w.name}</strong>
                    <span className="small muted">{w.sector}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
