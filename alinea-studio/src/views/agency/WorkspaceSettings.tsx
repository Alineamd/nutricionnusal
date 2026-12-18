import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/data';
import type { WorkspaceInput } from '@/data/api';
import { qk, useAccess, useWorkspaceBySlug } from '@/data/hooks';
import { isManager } from '@/lib/permissions';
import { ConfirmModal, Loading } from '@/components/ui';
import { useToast } from '@/components/toast';
import { WorkspaceForm } from './WorkspaceForm';

export function WorkspaceSettings() {
  const { slug } = useParams();
  const { workspace: ws } = useWorkspaceBySlug(slug);
  const access = useAccess(ws?.id);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [value, setValue] = useState<WorkspaceInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (ws)
      setValue({
        name: ws.name,
        slug: ws.slug,
        sector: ws.sector,
        color: ws.color,
        publishing_days: ws.publishing_days,
        default_platforms: ws.default_platforms,
      });
  }, [ws]);

  if (!ws || !value) return <Loading />;
  if (!isManager(access)) return <Navigate to={`/e/${ws.slug}`} replace />;

  const dirty =
    value.name !== ws.name ||
    value.sector !== ws.sector ||
    value.color !== ws.color ||
    JSON.stringify(value.publishing_days) !== JSON.stringify(ws.publishing_days) ||
    JSON.stringify(value.default_platforms) !== JSON.stringify(ws.default_platforms);

  async function save() {
    if (!ws || !value) return;
    setBusy(true);
    try {
      const { slug: _slug, ...patch } = value;
      void _slug;
      await api.updateWorkspace(ws.id, { ...patch, name: patch.name.trim() });
      await qc.invalidateQueries({ queryKey: qk.workspaces });
      toast.ok('Ajustes guardados');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 760 }}>
      <section className="card card-pad">
        <h2 style={{ marginBottom: 16 }}>Datos del cliente</h2>
        <WorkspaceForm value={value} onChange={setValue} slugLocked />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-primary" disabled={!dirty || busy || !value.name.trim()} onClick={save}>
            {busy && <span className="spinner" aria-hidden="true" />}
            Guardar ajustes
          </button>
        </div>
      </section>

      <section className="card card-pad">
        <h2 style={{ marginBottom: 4 }}>Archivar espacio</h2>
        <p className="small muted" style={{ marginBottom: 16 }}>
          Lo oculta del menú y del tablero general. No se borra nada: el contenido, los archivos y el historial se conservan y se
          puede reactivar.
        </p>
        <button type="button" className="btn btn-danger" onClick={() => setArchiving(true)}>
          Archivar «{ws.name}»
        </button>
      </section>

      {archiving && (
        <ConfirmModal
          title="¿Archivar este espacio?"
          confirmLabel="Archivar"
          danger
          busy={busy}
          onClose={() => setArchiving(false)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await api.updateWorkspace(ws.id, { archived: true });
              await qc.invalidateQueries({ queryKey: qk.workspaces });
              toast.ok('Espacio archivado. La administración puede reactivarlo desde «Usuarios y permisos».');
              navigate('/panel');
            } catch (e) {
              toast.error(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>«{ws.name}» dejará de aparecer en los menús, en el tablero general y en el portal del cliente. No se borra nada.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
