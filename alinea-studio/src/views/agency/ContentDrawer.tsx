import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, Eye, FileDown, FolderDown, Trash, X } from 'lucide-react';
import { api } from '@/data';
import {
  invalidateContent, updateContentOptimistic, useAccess, useAssets, useComments, useContentItem, useMemberships, useProfileMap,
  useProfiles, useWorkspaces,
} from '@/data/hooks';
import type { ContentInput, ContentItem, ContentStatus, Platform } from '@/lib/types';
import {
  FORMAT_LABEL, FORMATS, OBJECTIVE_SUGGESTIONS, PLATFORM_LABEL, PLATFORMS, STATUS_LABEL, STATUSES,
} from '@/lib/constants';
import { canDelete, canEdit, checkMove, isManager, canWriteInternal } from '@/lib/permissions';
import { dateTime, hhmm, relative } from '@/lib/dates';
import { parseHashtags, postText, slugify } from '@/lib/text';
import { copyText, downloadBlob } from '@/lib/export/download';
import { fichaMarkdown } from '@/lib/export/ficha';
import { exportPackage } from '@/data/exportRunner';
import { ClientTag, ConfirmModal, Drawer, FormatIcon, Loading, Notice, StatusDot } from '@/components/ui';
import { AssetManager, MediaPreview } from '@/components/Assets';
import { CommentThread } from '@/components/Comments';
import { HistoryTimeline } from '@/components/History';
import { useToast } from '@/components/toast';
import { useExplorer } from './ContentExplorer';

type Tab = 'ficha' | 'materiales' | 'conversacion' | 'historial';
type Draft = Required<Omit<ContentInput, 'status'>>;

const IG_COPY_MAX = 2200;
const IG_TAGS_MAX = 30;

const toDraft = (c: ContentItem): Draft => ({
  title: c.title,
  description: c.description,
  objective: c.objective,
  format: c.format,
  scheduled_date: c.scheduled_date,
  scheduled_time: c.scheduled_time ? hhmm(c.scheduled_time) : null,
  platforms: c.platforms,
  script: c.script,
  copy: c.copy,
  hashtags: c.hashtags,
  assignee_id: c.assignee_id,
});

function diff(item: ContentItem, d: Draft): ContentInput {
  const base = toDraft(item);
  const out: ContentInput = {};
  (Object.keys(d) as (keyof Draft)[]).forEach((k) => {
    if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) (out as Record<string, unknown>)[k] = d[k];
  });
  return out;
}

export function ContentDrawer() {
  const { contentId } = useParams();
  const { basePath } = useExplorer();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: item, isLoading, error } = useContentItem(contentId);
  const { data: workspaces = [] } = useWorkspaces();
  const ws = workspaces.find((w) => w.id === item?.workspace_id);
  const access = useAccess(item?.workspace_id);
  const { data: assets = [] } = useAssets(contentId);
  const { data: comments = [] } = useComments(contentId);
  const { data: profiles = [] } = useProfiles();
  const { data: memberships = [] } = useMemberships();
  const people = useProfileMap();

  const [tab, setTab] = useState<Tab>('ficha');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Se recarga el borrador si cambia el contenido y no hay cambios sin guardar
  const pending = item && draft ? diff(item, draft) : {};
  const dirty = Object.keys(pending).length > 0;
  useEffect(() => {
    if (item && !dirty) setDraft(toDraft(item));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  const team = useMemo(() => {
    const ids = new Set(
      memberships.filter((m) => m.workspace_id === item?.workspace_id && (m.role === 'manager' || m.role === 'editor')).map((m) => m.user_id),
    );
    return profiles.filter((p) => p.is_admin || ids.has(p.id));
  }, [profiles, memberships, item?.workspace_id]);

  const close = () => (dirty ? setConfirmClose(true) : navigate(basePath));

  if (isLoading || (!item && !error)) {
    return (
      <Drawer label="Cargando contenido" onClose={() => navigate(basePath)}>
        <Loading />
      </Drawer>
    );
  }
  if (!item || !draft) {
    return (
      <Drawer label="Contenido no encontrado" onClose={() => navigate(basePath)}>
        <div className="drawer-body">
          <Notice tone="warn">Este contenido no existe o no tienes acceso.</Notice>
          <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => navigate(basePath)}>
            Volver
          </button>
        </div>
      </Drawer>
    );
  }

  const editable = canEdit(access);
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const tags = parseHashtags(draft.hashtags);

  async function save() {
    if (!item || !dirty) return;
    if (pending.title !== undefined && !pending.title?.trim()) {
      toast.error('El título no puede quedar vacío.');
      return;
    }
    setSaving(true);
    try {
      const patch = { ...pending };
      if (patch.scheduled_date === '') patch.scheduled_date = null;
      if (!draft?.scheduled_date) patch.scheduled_time = null;
      const updated = await updateContentOptimistic(qc, item.id, patch);
      setDraft(toDraft(updated));
      toast.ok(updated.status !== item.status ? `Guardado. Vuelve a ${STATUS_LABEL[updated.status]}: el cliente debe revisarlo de nuevo.` : 'Cambios guardados');
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(to: ContentStatus) {
    if (!item) return;
    try {
      await updateContentOptimistic(qc, item.id, { status: to });
      toast.ok(to === 'revision' ? 'Enviado a revisión: el cliente ya puede verlo.' : `Estado: ${STATUS_LABEL[to]}`);
    } catch (e) {
      toast.error(e);
    }
  }

  async function downloadZip() {
    if (!item || !ws) return;
    setExporting(true);
    try {
      const { blob, failed } = await exportPackage([{ item, workspace: ws }], { ttl: 60 * 60 * 24, defaultTime: '10:00' });
      downloadBlob(blob, `${item.scheduled_date ?? 'sin-fecha'}_${ws.slug}_${slugify(item.title, 40)}.zip`);
      if (failed.length) toast.error(`No se pudieron incluir ${failed.length} archivos.`);
      else toast.ok('Paquete descargado (textos, materiales y CSV para Metricool).');
    } catch (e) {
      toast.error(e);
    } finally {
      setExporting(false);
    }
  }

  const statusOptions = STATUSES.map((s) => ({ s, why: checkMove(access, item.status, s) }));

  return (
    <Drawer label={`Contenido: ${item.title}`} onClose={close}>
      <div className="drawer-head">
        <ClientTag workspace={ws} />
        <span className="format-tag">
          <FormatIcon format={item.format} size={13} />
          {FORMAT_LABEL[item.format]}
        </span>
        <label className="row small" style={{ gap: 6 }}>
          <StatusDot status={item.status} />
          <span className="sr-only">Estado</span>
          <select
            className="select select-sm"
            value={item.status}
            disabled={!editable}
            onChange={(e) => void changeStatus(e.target.value as ContentStatus)}
            aria-label="Estado del contenido"
          >
            {statusOptions.map(({ s, why }) => (
              <option key={s} value={s} disabled={!!why}>
                {STATUS_LABEL[s]}
                {why && s !== item.status ? ' (sin permiso)' : ''}
              </option>
            ))}
          </select>
        </label>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-icon"
          aria-label="Copiar texto para publicar"
          title="Copiar copy + hashtags"
          onClick={async () => toast.ok((await copyText(postText(item.copy, item.hashtags))) ? 'Texto copiado' : 'No se pudo copiar')}
        >
          <Copy size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-icon"
          aria-label="Descargar ficha (Markdown)"
          title="Descargar ficha"
          onClick={() => ws && downloadBlob(fichaMarkdown(item, ws, assets), `${slugify(item.title, 50)}.md`, 'text/markdown;charset=utf-8')}
        >
          <FileDown size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-icon"
          aria-label="Descargar paquete ZIP"
          title="Descargar paquete para Metricool"
          disabled={exporting}
          onClick={downloadZip}
        >
          {exporting ? <span className="spinner" aria-hidden="true" /> : <FolderDown size={16} aria-hidden="true" />}
        </button>
        {ws && (
          <Link className="btn btn-ghost btn-sm btn-icon" to={`/portal/${ws.slug}/c/${item.id}`} aria-label="Ver como el cliente" title="Ver como el cliente">
            <Eye size={16} aria-hidden="true" />
          </Link>
        )}
        {canDelete(access) && (
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Borrar contenido" title="Borrar" onClick={() => setConfirmDelete(true)}>
            <Trash size={16} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Cerrar" onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="drawer-title">
        <h2>{item.title}</h2>
        <p className="small muted" style={{ marginTop: 4, paddingBottom: 12 }}>
          Actualizado {relative(item.updated_at)}
          {item.updated_by && people.get(item.updated_by) ? ` por ${people.get(item.updated_by)!.full_name}` : ''}
          {item.approved_at && (
            <>
              {' · '}
              <span style={{ color: 'var(--ok)' }}>
                Aprobado el {dateTime(item.approved_at)}
                {item.approved_by && people.get(item.approved_by) ? ` por ${people.get(item.approved_by)!.full_name}` : ''}
              </span>
            </>
          )}
        </p>
      </div>

      <div className="tabs" role="tablist" aria-label="Secciones del contenido">
        {(
          [
            ['ficha', 'Ficha'],
            ['materiales', `Materiales`],
            ['conversacion', 'Conversación'],
            ['historial', 'Historial'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls={`panel-${id}`} aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
            {id === 'materiales' && <span className="tab-count">{assets.length}</span>}
            {id === 'conversacion' && <span className="tab-count">{comments.length}</span>}
            {id === 'ficha' && dirty && <span className="dirty-dot" aria-label="cambios sin guardar" />}
          </button>
        ))}
      </div>

      <div className="drawer-body" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'ficha' && (
          <div className="stack-lg">
            {item.status === 'aprobado' && editable && (
              <Notice tone="warn">Está aprobado. Si cambias textos, formato o materiales volverá a revisión del cliente. La fecha se puede mover sin problema.</Notice>
            )}
            {item.status === 'cambios' && (
              <Notice tone="danger">
                El cliente ha pedido cambios. Revisa la conversación, aplica los ajustes y vuelve a pasarlo a «Revisión».
              </Notice>
            )}
            <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
              <h3 className="section-title">Planificación</h3>
              <div className="form-grid">
                <div className="field full">
                  <label htmlFor="d-title">Título</label>
                  <input id="d-title" className="input" value={draft.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} />
                </div>
                <div className="field full">
                  <span className="field-label" id="d-format">Formato</span>
                  <div className="segmented" role="group" aria-labelledby="d-format">
                    {FORMATS.map((f) => (
                      <button key={f} type="button" aria-pressed={draft.format === f} onClick={() => set({ format: f })}>
                        <FormatIcon format={f} size={14} /> {FORMAT_LABEL[f]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="d-date">Fecha prevista</label>
                  <input id="d-date" className="input" type="date" value={draft.scheduled_date ?? ''} onChange={(e) => set({ scheduled_date: e.target.value || null })} />
                </div>
                <div className="field">
                  <label htmlFor="d-time">Hora</label>
                  <input
                    id="d-time"
                    className="input"
                    type="time"
                    value={draft.scheduled_time ?? ''}
                    disabled={!draft.scheduled_date}
                    onChange={(e) => set({ scheduled_time: e.target.value || null })}
                  />
                </div>
                <div className="field full">
                  <span className="field-label" id="d-nets">Redes</span>
                  <div className="chips" role="group" aria-labelledby="d-nets">
                    {PLATFORMS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="chip"
                        aria-pressed={draft.platforms.includes(p)}
                        onClick={() =>
                          set({ platforms: draft.platforms.includes(p) ? draft.platforms.filter((x) => x !== p) : ([...draft.platforms, p] as Platform[]) })
                        }
                      >
                        {PLATFORM_LABEL[p]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="d-objective">Objetivo</label>
                  <input
                    id="d-objective"
                    className="input"
                    list="objetivos"
                    value={draft.objective}
                    maxLength={300}
                    onChange={(e) => set({ objective: e.target.value })}
                  />
                  <datalist id="objetivos">
                    {OBJECTIVE_SUGGESTIONS.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                </div>
                <div className="field">
                  <label htmlFor="d-assignee">Responsable</label>
                  <select id="d-assignee" className="select" value={draft.assignee_id ?? ''} onChange={(e) => set({ assignee_id: e.target.value || null })}>
                    <option value="">Sin asignar</option>
                    {team.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name || p.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field full">
                  <label htmlFor="d-desc">Descripción</label>
                  <textarea
                    id="d-desc"
                    className="textarea"
                    value={draft.description}
                    maxLength={5000}
                    onChange={(e) => set({ description: e.target.value })}
                    placeholder="Qué es, por qué lo hacemos, referencias…"
                  />
                </div>
              </div>

              <h3 className="section-title">Guion</h3>
              <div className="field">
                <label htmlFor="d-script" className="sr-only">
                  Guion
                </label>
                <textarea
                  id="d-script"
                  className="textarea tall script"
                  value={draft.script}
                  maxLength={20000}
                  onChange={(e) => set({ script: e.target.value })}
                  placeholder={'Gancho (0–3 s): …\nDesarrollo: …\nCierre y llamada a la acción: …'}
                />
              </div>

              <h3 className="section-title">Texto de la publicación</h3>
              <div className="stack">
                <div className="field">
                  <label htmlFor="d-copy">Copy</label>
                  <textarea id="d-copy" className="textarea tall" value={draft.copy} maxLength={5000} onChange={(e) => set({ copy: e.target.value })} />
                  <span className={`counter${draft.copy.length > IG_COPY_MAX ? ' over' : ''}`}>
                    {draft.copy.length.toLocaleString('es-ES')} / {IG_COPY_MAX.toLocaleString('es-ES')} (límite de Instagram)
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="d-tags">Hashtags</label>
                  <input
                    id="d-tags"
                    className="input"
                    value={draft.hashtags}
                    maxLength={2000}
                    onChange={(e) => set({ hashtags: e.target.value })}
                    placeholder="nutricion, habitossaludables… (con o sin #)"
                    aria-describedby="d-tags-count"
                  />
                  {tags.length > 0 && (
                    <div className="tag-preview" aria-hidden="true">
                      {tags.map((t) => (
                        <span key={t}>{t}</span>
                      ))}
                    </div>
                  )}
                  <span id="d-tags-count" className={`counter${tags.length > IG_TAGS_MAX ? ' over' : ''}`}>
                    {tags.length} / {IG_TAGS_MAX} hashtags
                  </span>
                </div>
              </div>
            </fieldset>
          </div>
        )}

        {tab === 'materiales' && (
          <div className="materials">
            <MediaPreview format={item.format} assets={assets} />
            <AssetManager item={item} assets={assets} editable={editable} />
          </div>
        )}

        {tab === 'conversacion' && (
          <CommentThread contentId={item.id} canInternal={canWriteInternal(access)} canModerate={isManager(access)} />
        )}

        {tab === 'historial' && <HistoryTimeline contentId={item.id} />}
      </div>

      {tab === 'ficha' && editable && (
        <div className="drawer-foot">
          {dirty ? (
            <span className="row small" role="status">
              <span className="dirty-dot" aria-hidden="true" /> Cambios sin guardar
            </span>
          ) : (
            <span className="small muted">Todo guardado</span>
          )}
          <span className="spacer" />
          <button type="button" className="btn" disabled={!dirty || saving} onClick={() => setDraft(toDraft(item))}>
            Descartar
          </button>
          <button type="button" className="btn btn-primary" disabled={!dirty || saving} onClick={save}>
            {saving && <span className="spinner" aria-hidden="true" />}
            Guardar cambios
          </button>
        </div>
      )}

      {confirmClose && (
        <ConfirmModal
          title="¿Salir sin guardar?"
          confirmLabel="Salir sin guardar"
          danger
          onClose={() => setConfirmClose(false)}
          onConfirm={() => navigate(basePath)}
        >
          <p>Hay cambios en la ficha que todavía no se han guardado.</p>
        </ConfirmModal>
      )}
      {confirmDelete && (
        <ConfirmModal
          title="¿Borrar este contenido?"
          confirmLabel="Borrar definitivamente"
          danger
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await api.deleteContent(item.id);
              invalidateContent(qc);
              toast.ok('Contenido borrado');
              navigate(basePath);
            } catch (e) {
              toast.error(e);
            }
          }}
        >
          <p>
            Se borrarán «{item.title}», sus {assets.length} materiales y la conversación. El borrado queda anotado en el registro del
            espacio. No se puede deshacer.
          </p>
        </ConfirmModal>
      )}
    </Drawer>
  );
}
