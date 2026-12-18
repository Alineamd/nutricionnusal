import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/data';
import { invalidateContent } from '@/data/hooks';
import type { ContentFormat, Workspace } from '@/lib/types';
import { FORMAT_LABEL, FORMATS } from '@/lib/constants';
import { FormatIcon, Modal } from '@/components/ui';
import { useToast } from '@/components/toast';

export function NewContentModal({
  workspaces, defaultWorkspace, onClose, linkTo, defaultDate,
}: {
  workspaces: Workspace[];
  defaultWorkspace?: Workspace;
  onClose: () => void;
  linkTo: (id: string) => string;
  defaultDate?: string;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [wsId, setWsId] = useState(defaultWorkspace?.id ?? (workspaces.length === 1 ? workspaces[0].id : ''));
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<ContentFormat>('reel');
  const [date, setDate] = useState(defaultDate ?? '');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = !!wsId && title.trim().length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const item = await api.createContent(wsId, {
        title: title.trim(),
        format,
        scheduled_date: date || null,
        scheduled_time: date && time ? time : null,
      });
      invalidateContent(qc);
      toast.ok('Contenido creado. Completa ahora guion, copy y materiales.');
      onClose();
      navigate(linkTo(item.id));
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Nuevo contenido" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {!defaultWorkspace && (
          <div className="field">
            <label htmlFor="nc-ws">Cliente</label>
            <select id="nc-ws" className="select" value={wsId} onChange={(e) => setWsId(e.target.value)} required>
              <option value="">Elige un cliente…</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="nc-title">Título</label>
          <input
            id="nc-title"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            required
            placeholder="Ej.: Reel · 3 mitos del desayuno"
            data-autofocus
          />
        </div>
        <div className="field">
          <span className="field-label" id="nc-format">Formato</span>
          <div className="segmented" role="group" aria-labelledby="nc-format">
            {FORMATS.map((f) => (
              <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)}>
                <FormatIcon format={f} size={14} /> {FORMAT_LABEL[f]}
              </button>
            ))}
          </div>
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="nc-date">Fecha prevista</label>
            <input id="nc-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="nc-time">Hora (opcional)</label>
            <input id="nc-time" className="input" type="time" value={time} disabled={!date} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
        <div className="modal-foot" style={{ padding: 0, marginTop: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!valid || busy}>
            {busy && <span className="spinner" aria-hidden="true" />}
            Crear y completar
          </button>
        </div>
      </form>
    </Modal>
  );
}
