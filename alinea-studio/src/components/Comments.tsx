import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Lock, Send, Trash } from 'lucide-react';
import { api } from '@/data';
import { invalidateContent, useComments, useMe, useProfileMap } from '@/data/hooks';
import { relative, dateTime } from '@/lib/dates';
import { Avatar, Loading } from './ui';
import { useToast } from './toast';

export function CommentThread({
  contentId, canInternal, canModerate, emptyText = 'Aún no hay comentarios.', hideInternal = false, placeholder,
}: {
  contentId: string;
  canInternal: boolean;
  canModerate: boolean;
  emptyText?: string;
  /** Oculta las notas internas (vista previa del portal del cliente) */
  hideInternal?: boolean;
  placeholder?: string;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: me } = useMe();
  const { data: all, isLoading } = useComments(contentId);
  const comments = hideInternal ? all?.filter((c) => !c.internal) : all;
  const people = useProfileMap();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.addComment(contentId, body, internal && canInternal);
      setBody('');
      invalidateContent(qc, contentId);
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Loading />;

  return (
    <div>
      {comments && comments.length > 0 ? (
        <ol className="thread" aria-label="Conversación">
          {comments.map((c) => {
            const author = c.author_id ? people.get(c.author_id) : undefined;
            const mine = c.author_id === me?.profile.id;
            return (
              <li key={c.id} className={`msg${c.internal ? ' internal' : ''} ${c.kind}`}>
                <Avatar profile={author ?? null} />
                <div className="msg-bubble">
                  <div className="msg-head">
                    <strong>{author?.full_name || author?.email || 'Alguien'}</strong>
                    {c.kind === 'approval' && <span className="badge badge-aprobado">Dio el visto bueno</span>}
                    {c.kind === 'changes_request' && <span className="badge badge-cambios">Pidió cambios</span>}
                    {c.internal && (
                      <span className="badge badge-lock">
                        <Lock size={11} aria-hidden="true" /> Nota interna
                      </span>
                    )}
                    <time dateTime={c.created_at} title={dateTime(c.created_at)}>
                      {relative(c.created_at)}
                    </time>
                    {((mine && c.kind === 'comment') || canModerate) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-icon"
                        style={{ marginLeft: 'auto', width: 26, minHeight: 26 }}
                        aria-label="Borrar comentario"
                        onClick={async () => {
                          try {
                            await api.deleteComment(c.id);
                            invalidateContent(qc, contentId);
                          } catch (err) {
                            toast.error(err);
                          }
                        }}
                      >
                        <Trash size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="msg-body">{c.body}</div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="small muted" style={{ marginBottom: 16 }}>
          {emptyText}
        </p>
      )}

      <form className={`composer${internal ? ' internal' : ''}`} onSubmit={submit}>
        <label htmlFor={`c-${contentId}`} className="sr-only">
          Escribe un comentario
        </label>
        <textarea
          id={`c-${contentId}`}
          className="textarea"
          placeholder={internal ? 'Nota para el equipo (el cliente no la verá)…' : (placeholder ?? 'Escribe un comentario…')}
          value={body}
          maxLength={5000}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit(e);
          }}
        />
        <div className="row-wrap">
          {canInternal && (
            <label className="switch">
              <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
              <Lock size={13} aria-hidden="true" /> Nota interna
            </label>
          )}
          <span className="spacer" />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !body.trim()}>
            <Send size={14} aria-hidden="true" /> Enviar
          </button>
        </div>
      </form>
    </div>
  );
}
