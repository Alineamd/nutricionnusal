import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Mail, Minus, Trash, UserPlus } from 'lucide-react';
import { api } from '@/data';
import { qk, useAccess, useInvitations, useMe, useMembers, useProfiles, useWorkspaceBySlug } from '@/data/hooks';
import type { Member, WorkspaceRole } from '@/lib/types';
import { ROLE_HINT, ROLE_LABEL, ROLES } from '@/lib/constants';
import { canManageTeam } from '@/lib/permissions';
import { relative } from '@/lib/dates';
import { copyText } from '@/lib/export/download';
import { DEMO_MODE } from '@/lib/config';
import { Avatar, ConfirmModal, Loading, Notice } from '@/components/ui';
import { useToast } from '@/components/toast';

const MATRIX: { what: string; roles: Record<WorkspaceRole, boolean | string> }[] = [
  { what: 'Ver ideas y piezas en producción', roles: { manager: true, editor: true, client_approver: false, client_viewer: false } },
  { what: 'Crear y editar contenido, subir materiales', roles: { manager: true, editor: true, client_approver: false, client_viewer: false } },
  { what: 'Notas internas (el cliente no las ve)', roles: { manager: true, editor: true, client_approver: false, client_viewer: false } },
  { what: 'Ver lo que está en revisión, aprobado o publicado', roles: { manager: true, editor: true, client_approver: true, client_viewer: true } },
  { what: 'Comentar', roles: { manager: true, editor: true, client_approver: true, client_viewer: true } },
  { what: 'Aprobar o pedir cambios', roles: { manager: true, editor: false, client_approver: true, client_viewer: false } },
  { what: 'Marcar como publicado', roles: { manager: true, editor: 'solo si está aprobado', client_approver: false, client_viewer: false } },
  { what: 'Borrar contenido', roles: { manager: true, editor: false, client_approver: false, client_viewer: false } },
  { what: 'Invitar personas y cambiar permisos', roles: { manager: true, editor: false, client_approver: false, client_viewer: false } },
];

export function TeamView() {
  const { slug } = useParams();
  const { workspace: ws } = useWorkspaceBySlug(slug);
  const access = useAccess(ws?.id);
  const manage = canManageTeam(access);
  const { data: me } = useMe();
  const { data: members, isLoading } = useMembers(ws?.id);
  const { data: invitations = [] } = useInvitations(ws?.id, manage);
  const { data: profiles = [] } = useProfiles();
  const qc = useQueryClient();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('client_approver');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  if (!ws || isLoading) return <Loading />;

  const pending = invitations.filter((i) => !i.accepted_at);
  const admins = profiles.filter((p) => p.is_admin);
  const accessUrl = `${window.location.origin}/acceso`;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: qk.members(ws.id) });
    void qc.invalidateQueries({ queryKey: qk.invitations(ws.id) });
    void qc.invalidateQueries({ queryKey: qk.memberships });
    void qc.invalidateQueries({ queryKey: qk.profiles });
  };

  async function invite(e: FormEvent) {
    e.preventDefault();
    if (!ws) return;
    setBusy(true);
    try {
      const { immediate } = await api.invite(ws.id, email, role);
      toast.ok(
        immediate
          ? `${email} ya tenía cuenta: tiene acceso desde ahora.`
          : `Invitación guardada. Cuando ${email} entre con ese correo verá el espacio.`,
      );
      setEmail('');
      refresh();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(m: Member, r: WorkspaceRole) {
    try {
      await api.setMemberRole(m.workspace_id, m.user_id, r);
      toast.ok(`Permiso actualizado: ${ROLE_LABEL[r]}`);
      refresh();
    } catch (err) {
      toast.error(err);
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 980 }}>
      {manage && (
        <section className="card card-pad" aria-labelledby="inv-title">
          <h2 id="inv-title" style={{ marginBottom: 4 }}>
            Invitar a alguien
          </h2>
          <p className="small muted" style={{ marginBottom: 16 }}>
            La app no envía correos por su cuenta. Guarda la invitación y pásale tú el enlace de acceso; al entrar con ese correo
            tendrá el permiso elegido.
          </p>
          <form className="row-wrap" style={{ alignItems: 'flex-end' }} onSubmit={invite}>
            <div className="field" style={{ flex: '2 1 240px' }}>
              <label htmlFor="inv-email">Correo</label>
              <input
                id="inv-email"
                className="input"
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@cliente.es"
              />
            </div>
            <div className="field" style={{ flex: '1 1 200px' }}>
              <label htmlFor="inv-role">Permiso</label>
              <select id="inv-role" className="select" value={role} onChange={(e) => setRole(e.target.value as WorkspaceRole)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy || !email.trim()}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
              Invitar
            </button>
          </form>
          <p className="field-hint" style={{ marginTop: 8 }}>
            {ROLE_HINT[role]}
          </p>
          <div className="row-wrap" style={{ marginTop: 16 }}>
            <span className="small muted">Enlace de acceso:</span>
            <code className="mono small">{accessUrl}</code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => toast.ok((await copyText(accessUrl)) ? 'Enlace copiado' : 'No se pudo copiar')}
            >
              <Copy size={14} aria-hidden="true" /> Copiar
            </button>
          </div>
          {DEMO_MODE && (
            <div style={{ marginTop: 12 }}>
              <Notice>En la demo las invitaciones se guardan, pero nadie nuevo puede entrar: solo las personas de ejemplo.</Notice>
            </div>
          )}
        </section>
      )}

      <section className="card" aria-labelledby="mem-title">
        <div className="card-head">
          <h2 id="mem-title">Personas con acceso</h2>
          <span className="small muted">{members?.length ?? 0}</span>
        </div>
        {(members ?? []).map((m) => {
          const self = m.user_id === me?.profile.id;
          return (
            <div key={m.user_id} className="member-row">
              <Avatar profile={m.profile} />
              <span className="who">
                <strong>
                  {m.profile?.full_name || m.profile?.email || 'Persona'}
                  {self && <span className="muted"> (tú)</span>}
                </strong>
                <span>{m.profile?.email}</span>
              </span>
              {manage && !self ? (
                <>
                  <label className="sr-only" htmlFor={`role-${m.user_id}`}>
                    Permiso de {m.profile?.full_name || m.profile?.email}
                  </label>
                  <select
                    id={`role-${m.user_id}`}
                    className="select select-sm"
                    value={m.role}
                    onChange={(e) => void changeRole(m, e.target.value as WorkspaceRole)}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-icon"
                    aria-label={`Quitar acceso a ${m.profile?.full_name || m.profile?.email}`}
                    onClick={() => setRemoving(m)}
                  >
                    <Trash size={16} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <span className={`badge ${m.role.startsWith('client') ? 'badge-outline' : 'badge-idea'}`}>{ROLE_LABEL[m.role]}</span>
              )}
            </div>
          );
        })}
        {pending.map((i) => (
          <div key={i.id} className="member-row">
            <span className="avatar" aria-hidden="true">
              <Mail size={14} />
            </span>
            <span className="who">
              <strong>{i.email}</strong>
              <span>Invitación pendiente · {relative(i.created_at)}</span>
            </span>
            <span className="badge badge-warn">{ROLE_LABEL[i.role]}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                try {
                  await api.cancelInvitation(i.id);
                  toast.ok('Invitación anulada');
                  refresh();
                } catch (err) {
                  toast.error(err);
                }
              }}
            >
              Anular
            </button>
          </div>
        ))}
        {admins.length > 0 && (
          <p className="card-pad small muted" style={{ borderTop: '1px solid var(--rule)' }}>
            Además, la administración de ALINEA ({admins.map((a) => a.full_name || a.email).join(', ')}) tiene acceso a todos los
            espacios.
          </p>
        )}
      </section>

      <section className="card" aria-labelledby="perm-title">
        <div className="card-head">
          <h2 id="perm-title">Qué puede hacer cada permiso</h2>
        </div>
        <div className="table-wrap" style={{ border: 0, borderRadius: 0 }} tabIndex={0} role="region" aria-label="Tabla de permisos">
          <table className="table perm-table">
            <caption className="sr-only">Permisos por tipo de persona</caption>
            <thead>
              <tr>
                <th scope="col">Acción</th>
                {ROLES.map((r) => (
                  <th key={r} scope="col">
                    {ROLE_LABEL[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row) => (
                <tr key={row.what}>
                  <th scope="row" style={{ fontWeight: 500, textAlign: 'left' }}>
                    {row.what}
                  </th>
                  {ROLES.map((r) => {
                    const v = row.roles[r];
                    return (
                      <td key={r}>
                        {v === true ? (
                          <span className="perm-yes">
                            <Check size={16} aria-hidden="true" />
                            <span className="sr-only">Sí</span>
                          </span>
                        ) : v === false ? (
                          <span className="perm-no">
                            <Minus size={16} aria-hidden="true" />
                            <span className="sr-only">No</span>
                          </span>
                        ) : (
                          <span className="small">{v}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="card-pad small muted" style={{ borderTop: '1px solid var(--rule)' }}>
          Estas reglas se aplican en la base de datos (RLS), no solo en pantalla: aunque alguien manipule la app, no puede ver ni
          cambiar lo que su permiso no le deja. Si se edita una pieza ya aprobada, vuelve sola a revisión.
        </p>
      </section>

      {removing && (
        <ConfirmModal
          title="¿Quitar el acceso?"
          confirmLabel="Quitar acceso"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            try {
              await api.removeMember(removing.workspace_id, removing.user_id);
              toast.ok('Acceso retirado');
              refresh();
            } catch (err) {
              toast.error(err);
            } finally {
              setRemoving(null);
            }
          }}
        >
          <p>
            {removing.profile?.full_name || removing.profile?.email} dejará de ver «{ws.name}». Sus comentarios se conservan en el
            historial.
          </p>
        </ConfirmModal>
      )}
    </div>
  );
}
