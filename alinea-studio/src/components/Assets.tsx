import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, ExternalLink, File as FileIcon, Image as ImageIcon, Link as LinkIcon,
  Share2, Trash, Upload, Film,
} from 'lucide-react';
import { api } from '@/data';
import { invalidateContent, useSignedUrls } from '@/data/hooks';
import type { Asset, ContentFormat, ContentItem } from '@/lib/types';
import { FORMAT_LABEL, FORMAT_RATIO, SHARE_TTL_OPTIONS } from '@/lib/constants';
import { ACCEPTED_MEDIA, DEMO_MODE, MAX_UPLOAD_MB } from '@/lib/config';
import { formatBytes } from '@/lib/text';
import { copyText } from '@/lib/export/download';
import { ConfirmModal, FormatIcon, Modal, Notice } from './ui';
import { useToast } from './toast';

const isVisual = (a: Asset) => a.kind === 'file' && /^(image|video)\//.test(a.mime_type ?? '');
const fileName = (a: Asset) => a.label || a.storage_path?.split('/').pop() || 'archivo';
const hostOf = (url: string | null) => {
  try {
    return new URL(url ?? '').hostname;
  } catch {
    return url ?? '';
  }
};

/* Vista previa con la proporción del formato ------------------------------------ */

export function MediaPreview({ format, assets }: { format: ContentFormat; assets: Asset[] }) {
  const visual = useMemo(() => assets.filter(isVisual), [assets]);
  const { data: urls = {} } = useSignedUrls(visual.map((a) => a.storage_path));
  const [index, setIndex] = useState(0);
  const i = Math.min(index, Math.max(visual.length - 1, 0));
  const current = visual[i];
  const url = current?.storage_path ? urls[current.storage_path] : undefined;

  return (
    <figure className="preview" style={{ margin: 0 }} aria-label={`Vista previa · ${FORMAT_LABEL[format]}`}>
      <div className="preview-media" style={{ aspectRatio: FORMAT_RATIO[format] }}>
        {current && url ? (
          current.mime_type?.startsWith('video/') ? (
            <video key={url} src={url} controls playsInline preload="metadata" aria-label={fileName(current)} />
          ) : (
            <img src={url} alt={`Material ${i + 1} de ${visual.length}: ${fileName(current)}`} />
          )
        ) : current ? (
          <span className="spinner" aria-label="Cargando archivo" />
        ) : (
          <div className="preview-empty">
            <FormatIcon format={format} size={28} />
            <span>Aún no hay imágenes ni vídeos</span>
          </div>
        )}
      </div>
      <span className="preview-format">{FORMAT_LABEL[format]}</span>
      {visual.length > 1 && (
        <div className="preview-nav">
          <button type="button" onClick={() => setIndex(i - 1)} disabled={i === 0} aria-label="Anterior">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <div className="preview-dots" aria-label={`${i + 1} de ${visual.length}`} role="img">
            {visual.map((a, n) => (
              <span key={a.id} className={n === i ? 'on' : ''} />
            ))}
          </div>
          <button type="button" onClick={() => setIndex(i + 1)} disabled={i === visual.length - 1} aria-label="Siguiente">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </figure>
  );
}

/* Gestión de materiales -------------------------------------------------------------- */

export function AssetManager({
  item, assets, editable,
}: {
  item: Pick<ContentItem, 'id' | 'workspace_id' | 'status'>;
  assets: Asset[];
  editable: boolean;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [removing, setRemoving] = useState<Asset | null>(null);
  const [sharing, setSharing] = useState<Asset | null>(null);
  const [busy, setBusy] = useState(false);
  const files = assets.filter((a) => a.kind === 'file');
  const { data: urls = {} } = useSignedUrls(files.filter(isVisual).map((a) => a.storage_path));

  const refresh = () => invalidateContent(qc, item.id);

  async function upload(list: FileList | File[]) {
    const arr = Array.from(list);
    if (!arr.length) return;
    setProgress({ done: 0, total: arr.length });
    let ok = 0;
    for (const [n, f] of arr.entries()) {
      try {
        await api.uploadFile(item, f);
        ok++;
      } catch (e) {
        toast.error(e);
      }
      setProgress({ done: n + 1, total: arr.length });
    }
    setProgress(null);
    refresh();
    if (ok) toast.ok(ok === 1 ? 'Archivo subido' : `${ok} archivos subidos`);
    if (ok && item.status === 'aprobado') toast.info('Como ya estaba aprobado, vuelve a revisión del cliente.');
  }

  async function addLink(e: FormEvent) {
    e.preventDefault();
    if (!/^https?:\/\/\S+$/i.test(url.trim())) {
      toast.error('El enlace debe empezar por https://');
      return;
    }
    setBusy(true);
    try {
      await api.addLink(item, url, label);
      setUrl('');
      setLabel('');
      refresh();
      toast.ok('Enlace añadido');
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  }

  async function move(asset: Asset, dir: -1 | 1) {
    const order = assets.slice();
    const from = order.findIndex((a) => a.id === asset.id);
    const to = from + dir;
    if (to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    try {
      await api.reorderAssets(item.id, order.map((a) => a.id));
      refresh();
    } catch (e) {
      toast.error(e);
    }
  }

  async function open(asset: Asset, download: boolean) {
    if (asset.kind === 'link' && asset.url) {
      window.open(asset.url, '_blank', 'noopener,noreferrer');
      return;
    }
    // Se abre la pestaña antes de pedir el enlace para que el navegador no la bloquee
    const tab = download ? null : window.open('', '_blank');
    try {
      const signed = await api.signedUrl(asset.storage_path!, 300, download ? fileName(asset) : undefined);
      if (tab) {
        tab.opener = null;
        tab.location.href = signed;
      } else {
        const a = document.createElement('a');
        a.href = signed;
        a.download = fileName(asset);
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (e) {
      tab?.close();
      toast.error(e);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (editable && e.dataTransfer.files.length) void upload(e.dataTransfer.files);
  };

  return (
    <div className="stack">
      {editable && (
        <>
          <div
            className={`dropzone${over ? ' active' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            onClick={() => input.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                input.current?.click();
              }
            }}
            aria-describedby="drop-hint"
          >
            {progress ? (
              <span className="row" role="status">
                <span className="spinner" aria-hidden="true" /> Subiendo {progress.done + 1 > progress.total ? progress.total : progress.done + 1} de{' '}
                {progress.total}…
              </span>
            ) : (
              <>
                <Upload size={22} aria-hidden="true" />
                <strong>Arrastra aquí imágenes o vídeos, o pulsa para elegirlos</strong>
                <span className="small" id="drop-hint">
                  Imagen, vídeo, audio o PDF · hasta {MAX_UPLOAD_MB} MB por archivo · el orden es el del carrusel
                </span>
              </>
            )}
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPTED_MEDIA}
              hidden
              onChange={(e) => {
                if (e.target.files) void upload(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
          <form className="row-wrap" onSubmit={addLink} aria-label="Añadir un enlace">
            <input
              className="input"
              style={{ flex: '2 1 220px' }}
              type="url"
              inputMode="url"
              placeholder="https://drive.google.com/… (vídeo pesado, música, referencia)"
              aria-label="Dirección del enlace"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <input
              className="input"
              style={{ flex: '1 1 140px' }}
              placeholder="Descripción (opcional)"
              aria-label="Descripción del enlace"
              value={label}
              maxLength={200}
              onChange={(e) => setLabel(e.target.value)}
            />
            <button type="submit" className="btn" disabled={!url || busy}>
              <LinkIcon size={15} aria-hidden="true" /> Añadir enlace
            </button>
          </form>
        </>
      )}

      {assets.length > 0 ? (
        <ul className="asset-list" aria-label="Materiales">
          {assets.map((a, n) => (
            <li key={a.id}>
              <span className="asset-thumb" aria-hidden="true">
                {a.kind === 'link' ? (
                  <LinkIcon size={18} />
                ) : a.mime_type?.startsWith('image/') && a.storage_path && urls[a.storage_path] ? (
                  <img src={urls[a.storage_path]} alt="" loading="lazy" />
                ) : a.mime_type?.startsWith('image/') ? (
                  <ImageIcon size={18} />
                ) : a.mime_type?.startsWith('video/') ? (
                  <Film size={18} />
                ) : (
                  <FileIcon size={18} />
                )}
              </span>
              <span className="asset-info">
                <strong title={a.kind === 'link' ? a.url ?? '' : fileName(a)}>{a.kind === 'link' ? a.label || a.url : fileName(a)}</strong>
                <span>
                  {a.kind === 'link' ? hostOf(a.url) : [a.mime_type, formatBytes(a.size_bytes)].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="asset-actions">
                {editable && (
                  <>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => move(a, -1)} disabled={n === 0} aria-label={`Subir ${fileName(a)}`}>
                      <ArrowUp size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => move(a, 1)} disabled={n === assets.length - 1} aria-label={`Bajar ${fileName(a)}`}>
                      <ArrowDown size={15} aria-hidden="true" />
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => open(a, false)} aria-label={`Abrir ${fileName(a)}`}>
                  <ExternalLink size={15} aria-hidden="true" />
                </button>
                {a.kind === 'file' && (
                  <>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => open(a, true)} aria-label={`Descargar ${fileName(a)}`}>
                      <Download size={15} aria-hidden="true" />
                    </button>
                    {editable && (
                      <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setSharing(a)} aria-label={`Crear enlace temporal de ${fileName(a)}`}>
                        <Share2 size={15} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
                {editable && (
                  <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setRemoving(a)} aria-label={`Quitar ${fileName(a)}`}>
                    <Trash size={15} aria-hidden="true" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">Todavía no hay archivos ni enlaces.</p>
      )}

      <p className="small muted">
        {DEMO_MODE
          ? 'Demo: los archivos se guardan solo en este navegador.'
          : 'Los archivos son privados: solo se ven con enlaces temporales que caducan (1 hora dentro de la app).'}
      </p>

      {removing && (
        <ConfirmModal
          title="¿Quitar este material?"
          confirmLabel="Quitar"
          danger
          busy={busy}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await api.removeAsset(removing);
              refresh();
              toast.ok('Material quitado');
              setRemoving(null);
            } catch (e) {
              toast.error(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            Se borrará <strong>{fileName(removing)}</strong>
            {removing.kind === 'file' ? ' del almacenamiento' : ''}. Queda anotado en el historial.
          </p>
          {item.status === 'aprobado' && <Notice tone="warn">El contenido está aprobado: volverá a revisión del cliente.</Notice>}
        </ConfirmModal>
      )}
      {sharing && <ShareModal asset={sharing} onClose={() => setSharing(null)} />}
    </div>
  );
}

function ShareModal({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const toast = useToast();
  const [ttl, setTtl] = useState(SHARE_TTL_OPTIONS[1].seconds);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Enlace temporal" onClose={onClose}>
      <div className="stack">
        <p className="small muted">
          Cualquiera con el enlace podrá descargar <strong>{fileName(asset)}</strong> hasta que caduque. Úsalo para pasar el archivo a
          Metricool o a quien lo necesite, sin hacerlo público.
        </p>
        <div className="field">
          <span className="field-label" id="ttl">Caduca en</span>
          <div className="segmented" role="group" aria-labelledby="ttl">
            {SHARE_TTL_OPTIONS.map((o) => (
              <button
                key={o.seconds}
                type="button"
                aria-pressed={ttl === o.seconds}
                onClick={() => {
                  setTtl(o.seconds);
                  setLink(null);
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        {link ? (
          <div className="field">
            <label htmlFor="share-link">Enlace</label>
            <input id="share-link" className="input mono small" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          </div>
        ) : null}
        <div className="modal-foot" style={{ padding: 0 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cerrar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const signed = link ?? (await api.signedUrl(asset.storage_path!, ttl, fileName(asset)));
                setLink(signed);
                const ok = await copyText(signed);
                toast.ok(ok ? 'Enlace copiado al portapapeles' : 'Enlace creado: cópialo del campo');
              } catch (e) {
                toast.error(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Share2 size={15} aria-hidden="true" /> {link ? 'Copiar de nuevo' : 'Crear y copiar'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
