import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/data';
import { qk, useMe, useMemberships, useProfiles, useWorkspaces } from '@/data/hooks';
import type { Profile } from '@/lib/types';
import { ROLE_LABEL } from '@/lib/constants';
import { Avatar, ConfirmModal, Loading, Notice } from '@/components/ui';
import { useToast } from '@/components/toast';

export function UsersAdmin() {
  const { data: me } = useMe();
  const { data: profiles = [], isLoading } = useProfiles();
  const { data: memberships = [] } = useMemberships();
  const { data: workspaces = [] } = useWorkspaces();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [toggling, setToggling] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);

  const wsMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const archived = workspaces.filter((w) => w.archived);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return profiles
      .filter((p) => !term || `${p.full_name} ${p.email}`.toLowerCase().includes(term))
      .sort((a, b) => Number(b.is_admin) - Number(a.is_admin) || (a.full_name || a.email).localeCompare(b.full_name || b.email, 'es'));
  }, [profiles, q]);

  if (me && !me.profile.is_admin) return <Navigate to="/panel" replace />;
  if (isLoading) {
    return (
      <div className="page">
        <Loading />
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div className="titles">
          <h1>Usuarios y permisos</h1>
          <p>Quién entra, en qué espacios y con qué permiso. Los permisos de cada cliente se cambian en su pestaña «Equipo».</p>
        </div>
      </header>

      <div className="stack-lg">
        <Notice>
          Para dar acceso a alguien nuevo, invítalo desde el «Equipo» de cada cliente. La administración ve y gestiona todos los
          espacios: dala solo a personas de ALINEA.
        </Notice>

        <section className="card" aria-labelledby="users-title">
          <div className="card-head">
            <h2 id="users-title">Personas ({profiles.length})</h2>
            <label className="sr-only" htmlFor="users-q">
              Buscar persona
            </label>
            <input
              id="users-q"
              className="input"
              style={{ maxWidth: 240 }}
              type="search"
              placeholder="Buscar…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {list.map((p) => {
            const mine = memberships.filter((m) => m.user_id === p.id && wsMap.has(m.workspace_id));
            const self = p.id === me?.profile.id;
            return (
              <div key={p.id} className="member-row">
                <Avatar profile={p} />
                <span className="who">
                  <strong>
                    {p.full_name || p.email}
                    {self && <span className="muted"> (tú)</span>}
                  </strong>
                  <span>{p.email}</span>
                </span>
                <span className="row-wrap" style={{ flex: '2 1 260px', gap: 6 }}>
                  {p.is_admin && <span className="badge badge-lock">Administración · todos los espacios</span>}
                  {mine.map((m) => {
                    const w = wsMap.get(m.workspace_id)!;
                    return (
                      <Link
                        key={m.workspace_id}
                        to={`/e/${w.slug}/equipo`}
                        className={`badge ${m.role.startsWith('client') ? 'badge-outline' : 'badge-idea'}`}
                        style={{ textDecoration: 'none' }}
                      >
                        {w.name} · {ROLE_LABEL[m.role]}
                      </Link>
                    );
                  })}
                  {!p.is_admin && mine.length === 0 && <span className="small muted">Sin espacios asignados</span>}
                </span>
                {!self && (
                  <button type="button" className="btn btn-sm" onClick={() => setToggling(p)}>
                    {p.is_admin ? 'Quitar administración' : 'Hacer administración'}
                  </button>
                )}
              </div>
            );
          })}
        </section>

        {archived.length > 0 && (
          <section className="card" aria-labelledby="arch-title">
            <div className="card-head">
              <h2 id="arch-title">Espacios archivados</h2>
            </div>
            {archived.map((w) => (
              <div key={w.id} className="member-row">
                <span className="ws-mark" style={{ background: w.color }} aria-hidden="true" />
                <span className="who">
                  <strong>{w.name}</strong>
                  <span>{w.sector}</span>
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      await api.updateWorkspace(w.id, { archived: false });
                      await qc.invalidateQueries({ queryKey: qk.workspaces });
                      toast.ok(`«${w.name}» vuelve a estar activo`);
                    } catch (e) {
                      toast.error(e);
                    }
                  }}
                >
                  Reactivar
                </button>
              </div>
            ))}
          </section>
        )}
      </div>

      {toggling && (
        <ConfirmModal
          title={toggling.is_admin ? '¿Quitar la administración?' : '¿Dar acceso de administración?'}
          confirmLabel={toggling.is_admin ? 'Quitar administración' : 'Dar administración'}
          danger={!toggling.is_admin}
          busy={busy}
          onClose={() => setToggling(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await api.setAdmin(toggling.id, !toggling.is_admin);
              await qc.invalidateQueries({ queryKey: qk.profiles });
              toast.ok('Permiso actualizado');
              setToggling(null);
            } catch (e) {
              toast.error(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            {toggling.is_admin
              ? `${toggling.full_name || toggling.email} conservará solo los permisos que tenga en cada espacio.`
              : `${toggling.full_name || toggling.email} podrá ver y gestionar todos los clientes, sus archivos y sus permisos.`}
          </p>
        </ConfirmModal>
      )}
    </div>
  );
}
