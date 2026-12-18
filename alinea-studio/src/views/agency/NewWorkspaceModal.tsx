import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/data';
import type { WorkspaceInput } from '@/data/api';
import { qk } from '@/data/hooks';
import { Modal } from '@/components/ui';
import { useToast } from '@/components/toast';
import { WorkspaceForm } from './WorkspaceForm';

export function NewWorkspaceModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState<WorkspaceInput>({
    name: '', slug: '', sector: '', color: '#2F62D8', publishing_days: [2, 4, 6], default_platforms: ['instagram'],
  });
  const valid = value.name.trim().length > 0 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value.slug);

  return (
    <Modal
      title="Nuevo espacio de cliente"
      width={640}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!valid || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const ws = await api.createWorkspace({ ...value, name: value.name.trim() });
                await qc.invalidateQueries({ queryKey: qk.workspaces });
                toast.ok(`Espacio «${ws.name}» creado. Invita ahora al cliente.`);
                onClose();
                navigate(`/e/${ws.slug}/equipo`);
              } catch (e) {
                toast.error(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <span className="spinner" aria-hidden="true" />}
            Crear espacio
          </button>
        </>
      }
    >
      <p className="muted small" style={{ marginBottom: 16 }}>
        Cada cliente tiene su propio espacio: sus contenidos, archivos y personas no se mezclan con los de otros.
      </p>
      <WorkspaceForm value={value} onChange={setValue} />
    </Modal>
  );
}
