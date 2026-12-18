import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, PencilLine } from 'lucide-react';
import { api } from '@/data';
import { invalidateContent, useAccess, useAssets, useContentItem, useProfileMap, useWorkspaceBySlug } from '@/data/hooks';
import { CLIENT_VISIBLE, FORMAT_LABEL, PLATFORM_LABEL } from '@/lib/constants';
import { canApprove, isAgency } from '@/lib/permissions';
import { dateTime, dayAndTime } from '@/lib/dates';
import { formatHashtags } from '@/lib/text';
import { AssetManager, MediaPreview } from '@/components/Assets';
import { CommentThread } from '@/components/Comments';
import { EmptyState, Loading, Modal, Notice, StatusBadge } from '@/components/ui';
import { useToast } from '@/components/toast';

export function ClientReview() {
  const { slug, contentId } = useParams();
  const { workspace: ws } = useWorkspaceBySlug(slug);
  const access = useAccess(ws?.id);
  const { data: item, isLoading } = useContentItem(contentId);
  const { data: assets = [] } = useAssets(contentId);
  const people = useProfileMap();
  const qc = useQueryClient();
  const toast = useToast();
  const [deciding, setDeciding] = useState<null | 'aprobado' | 'cambios'>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  if (isLoading || !ws) return <Loading />;
  const back = `/portal/${ws.slug}`;
  if (!item || item.workspace_id !== ws.id || !CLIENT_VISIBLE.includes(item.status)) {
    return (
      <EmptyState title="Esta publicación no está disponible">
        Puede que ALINEA la esté preparando todavía. <Link to={back}>Volver</Link>
      </EmptyState>
    );
  }

  const approver = canApprove(access);
  const preview = isAgency(access);
  const tags = formatHashtags(item.hashtags);
  const links = assets.filter((a) => a.kind === 'link' || !/^(image|video)\//.test(a.mime_type ?? ''));
  const approvedBy = item.approved_by ? people.get(item.approved_by) : undefined;

  async function decide() {
    if (!item || !deciding) return;
    if (deciding === 'cambios' && !note.trim()) {
      toast.error('Cuéntanos qué quieres cambiar.');
      return;
    }
    setBusy(true);
    try {
      await api.reviewContent(item.id, deciding, note.trim() || undefined);
      invalidateContent(qc, item.id);
      toast.ok(deciding === 'aprobado' ? '¡Aprobado! Gracias.' : 'Cambios enviados a ALINEA.');
      setDeciding(null);
      setNote('');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article>
      <Link to={back} className="btn btn-ghost btn-sm" style={{ marginLeft: -10, marginBottom: 12 }}>
        <ArrowLeft size={16} aria-hidden="true" /> Volver
      </Link>
      <header style={{ marginBottom: 24 }}>
        <div className="row-wrap" style={{ marginBottom: 8 }}>
          <StatusBadge status={item.status} client />
          <span className="small muted">
            {FORMAT_LABEL[item.format]} · <span className="mono">{dayAndTime(item.scheduled_date, item.scheduled_time)}</span>
          </span>
        </div>
        <h1>{item.title}</h1>
      </header>

      <div className="review-layout">
        <MediaPreview format={item.format} assets={assets} />

        <div className="stack-lg">
          {item.status === 'revision' &&
            (approver ? (
              <div className="decision" role="region" aria-label="Tu decisión">
                <p>{preview ? 'Vista previa: el cliente decide aquí.' : '¿Está todo bien? Apruébala o dinos qué cambiar.'}</p>
                <button type="button" className="btn" onClick={() => setDeciding('cambios')}>
                  <PencilLine size={16} aria-hidden="true" /> Pedir cambios
                </button>
                <button type="button" className="btn btn-approve" onClick={() => setDeciding('aprobado')}>
                  <Check size={16} aria-hidden="true" /> Aprobar
                </button>
              </div>
            ) : (
              <Notice>Puedes dejar comentarios. La aprobación la da la persona responsable de tu empresa.</Notice>
            ))}
          {item.status === 'cambios' && (
            <Notice tone="warn">Has pedido cambios. ALINEA está con ello y te la volverá a enviar para revisar.</Notice>
          )}
          {item.status === 'aprobado' && (
            <Notice tone="ok">
              Aprobada{item.approved_at ? ` el ${dateTime(item.approved_at)}` : ''}
              {approvedBy ? ` por ${approvedBy.full_name || approvedBy.email}` : ''}. Saldrá en la fecha prevista.
            </Notice>
          )}
          {item.status === 'publicado' && <Notice tone="ok">Publicada.</Notice>}

          <section aria-labelledby="txt">
            <h2 id="txt" className="section-title">
              Texto de la publicación
            </h2>
            <div className="caption">
              {item.copy.trim() ? <p className="copy">{item.copy}</p> : <p className="muted">Sin texto.</p>}
              {tags && <p className="tags">{tags}</p>}
            </div>
          </section>

          <dl className="meta-list">
            {item.objective && (
              <>
                <dt>Objetivo</dt>
                <dd>{item.objective}</dd>
              </>
            )}
            <dt>Dónde</dt>
            <dd>{item.platforms.map((p) => PLATFORM_LABEL[p]).join(', ') || '—'}</dd>
            <dt>Cuándo</dt>
            <dd>{dayAndTime(item.scheduled_date, item.scheduled_time)}</dd>
          </dl>

          {item.description && (
            <section aria-labelledby="desc">
              <h2 id="desc" className="section-title">
                La idea
              </h2>
              <p className="prewrap">{item.description}</p>
            </section>
          )}

          {item.script.trim() && (
            <details className="script">
              <summary>Guion</summary>
              <div className="prewrap">{item.script}</div>
            </details>
          )}

          {links.length > 0 && (
            <section aria-labelledby="docs">
              <h2 id="docs" className="section-title">
                Otros materiales
              </h2>
              <AssetManager item={item} assets={links} editable={false} />
            </section>
          )}

          <section aria-labelledby="conv">
            <h2 id="conv" className="section-title">
              Comentarios
            </h2>
            <CommentThread
              contentId={item.id}
              canInternal={false}
              canModerate={false}
              hideInternal
              emptyText="¿Alguna duda o sugerencia? Escríbela aquí."
              placeholder="Escribe un comentario para ALINEA…"
            />
          </section>
        </div>
      </div>

      {deciding && (
        <Modal
          title={deciding === 'aprobado' ? 'Aprobar publicación' : 'Pedir cambios'}
          onClose={() => setDeciding(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setDeciding(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className={`btn ${deciding === 'aprobado' ? 'btn-approve' : 'btn-primary'}`}
                disabled={busy || (deciding === 'cambios' && !note.trim())}
                onClick={decide}
              >
                {busy && <span className="spinner" aria-hidden="true" />}
                {deciding === 'aprobado' ? 'Aprobar' : 'Enviar cambios'}
              </button>
            </>
          }
        >
          <div className="stack">
            <p>
              {deciding === 'aprobado'
                ? `Das el visto bueno a «${item.title}» tal y como está. ALINEA la programará para la fecha prevista.`
                : 'Explica qué quieres cambiar: texto, imagen, tono, fecha… Cuanto más concreto, mejor.'}
            </p>
            <div className="field">
              <label htmlFor="decision-note">{deciding === 'aprobado' ? 'Comentario (opcional)' : 'Qué cambiarías'}</label>
              <textarea
                id="decision-note"
                className="textarea"
                value={note}
                maxLength={5000}
                required={deciding === 'cambios'}
                onChange={(e) => setNote(e.target.value)}
                data-autofocus
              />
            </div>
          </div>
        </Modal>
      )}
    </article>
  );
}
