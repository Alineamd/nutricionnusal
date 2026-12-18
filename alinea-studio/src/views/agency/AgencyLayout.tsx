import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays, Download, Kanban, LayoutDashboard, List, LogOut, Menu, Plus, Settings, Users, X,
} from 'lucide-react';
import { api } from '@/data';
import { qk, useContentList, useMe, useRealtime, useWorkspaces } from '@/data/hooks';
import { DEMO_MODE } from '@/lib/config';
import { isAgency } from '@/lib/permissions';
import { Avatar, Logo, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { NewWorkspaceModal } from './NewWorkspaceModal';

export function AgencyLayout() {
  const { data: me } = useMe();
  const { data: workspaces = [] } = useWorkspaces();
  const { data: content = [] } = useContentList();
  const [open, setOpen] = useState(false);
  const [newWs, setNewWs] = useState(false);
  const [account, setAccount] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useRealtime(true);

  useEffect(() => setOpen(false), [location.pathname]);

  const isAdmin = !!me?.profile.is_admin;
  const agencySpaces = useMemo(
    () =>
      workspaces.filter(
        (w) => !w.archived && isAgency({ isAdmin, role: me?.memberships.find((m) => m.workspace_id === w.id)?.role ?? null }),
      ),
    [workspaces, me, isAdmin],
  );
  const clientSpaces = useMemo(
    () => workspaces.filter((w) => !w.archived && !agencySpaces.includes(w)),
    [workspaces, agencySpaces],
  );
  const pending = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of content) if (c.status === 'cambios') m.set(c.workspace_id, (m.get(c.workspace_id) ?? 0) + 1);
    return m;
  }, [content]);

  const sidebar = (
    <nav className={`sidebar${open ? ' open' : ''}`} aria-label="Navegación principal">
      <div className="sidebar-head">
        <NavLink to="/panel" className="logo">
          <Logo />
        </NavLink>
        <button type="button" className="btn btn-ghost btn-sm btn-icon show-mobile" onClick={() => setOpen(false)} aria-label="Cerrar menú">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {DEMO_MODE && (
        <p className="demo-flag">
          <strong>Demo</strong> · datos de ejemplo guardados en este navegador
        </p>
      )}
      <div className="sidebar-section">
        <NavLink to="/panel" className="nav-link">
          <LayoutDashboard size={17} aria-hidden="true" /> Panel
        </NavLink>
        <NavLink to="/tablero" className="nav-link">
          <Kanban size={17} aria-hidden="true" /> Tablero
        </NavLink>
        <NavLink to="/calendario" className="nav-link">
          <CalendarDays size={17} aria-hidden="true" /> Calendario
        </NavLink>
        <NavLink to="/contenidos" className="nav-link">
          <List size={17} aria-hidden="true" /> Contenidos
        </NavLink>
        <NavLink to="/exportar" className="nav-link">
          <Download size={17} aria-hidden="true" /> Exportar
        </NavLink>
      </div>
      <div className="sidebar-section">
        <span className="label">Clientes</span>
        {agencySpaces.map((w) => (
          <NavLink key={w.id} to={`/e/${w.slug}`} className="nav-link">
            <span className="swatch" style={{ background: w.color }} aria-hidden="true" />
            <span className="ellipsis">{w.name}</span>
            {pending.get(w.id) ? (
              <span className="count" title="Cambios pedidos por el cliente">
                {pending.get(w.id)}
                <span className="sr-only"> con cambios pedidos</span>
              </span>
            ) : null}
          </NavLink>
        ))}
        {isAdmin && (
          <button type="button" className="nav-link btn-ghost" style={{ width: '100%', border: 0, background: 'none', cursor: 'pointer' }} onClick={() => setNewWs(true)}>
            <Plus size={17} aria-hidden="true" /> Nuevo cliente
          </button>
        )}
        {clientSpaces.length > 0 && (
          <>
            <span className="label">Como cliente</span>
            {clientSpaces.map((w) => (
              <NavLink key={w.id} to={`/portal/${w.slug}`} className="nav-link">
                <span className="swatch" style={{ background: w.color }} aria-hidden="true" />
                <span className="ellipsis">{w.name}</span>
              </NavLink>
            ))}
          </>
        )}
      </div>
      {isAdmin && (
        <div className="sidebar-section">
          <span className="label">Agencia</span>
          <NavLink to="/usuarios" className="nav-link">
            <Users size={17} aria-hidden="true" /> Usuarios y permisos
          </NavLink>
        </div>
      )}
      <div className="sidebar-foot">
        <div className="user-chip">
          <Avatar profile={me?.profile} />
          <span className="who">
            <strong className="ellipsis">{me?.profile.full_name || me?.profile.email}</strong>
            <span>{isAdmin ? 'Administración' : 'Equipo ALINEA'}</span>
          </span>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setAccount(true)} aria-label="Mi cuenta">
            <Settings size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-icon"
            onClick={async () => {
              await api.signOut();
              navigate('/acceso');
            }}
            aria-label="Salir"
          >
            <LogOut size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="app">
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      {sidebar}
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className="main">
        <header className="topbar">
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setOpen(true)} aria-label="Abrir menú" aria-expanded={open}>
            <Menu size={20} aria-hidden="true" />
          </button>
          <NavLink to="/panel" className="logo">
            <Logo />
          </NavLink>
        </header>
        <main id="contenido" tabIndex={-1} style={{ outline: 'none' }}>
          <Outlet />
        </main>
      </div>
      {newWs && <NewWorkspaceModal onClose={() => setNewWs(false)} />}
      {account && <AccountModal onClose={() => setAccount(false)} />}
    </div>
  );
}

function AccountModal({ onClose }: { onClose: () => void }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(me?.profile.full_name ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Mi cuenta"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await api.updateMyName(name);
                await qc.invalidateQueries({ queryKey: qk.me });
                await qc.invalidateQueries({ queryKey: qk.profiles });
                toast.ok('Nombre actualizado');
                onClose();
              } catch (e) {
                toast.error(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="acc-name">Nombre que ven los demás</label>
          <input id="acc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </div>
        <p className="small muted">Correo: {me?.profile.email}</p>
        {!DEMO_MODE && (
          <p className="small muted">
            Para cambiar la contraseña, sal y usa «He olvidado mi contraseña» en la pantalla de acceso.
          </p>
        )}
      </div>
    </Modal>
  );
}
