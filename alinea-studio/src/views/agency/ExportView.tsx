import { useMemo, useState } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { addDays } from 'date-fns';
import { CheckCheck, ClipboardCopy, FileSpreadsheet, FolderDown } from 'lucide-react';
import { updateContentOptimistic, useContentList, useMe, useWorkspaces } from '@/data/hooks';
import { exportMetricoolCsv, exportPackage } from '@/data/exportRunner';
import type { ContentListItem, ContentStatus, Workspace } from '@/lib/types';
import { FORMAT_LABEL, PLATFORM_LABEL, SHARE_TTL_OPTIONS, STATUS_LABEL, STATUSES } from '@/lib/constants';
import { checkMove, isAgency } from '@/lib/permissions';
import { dayAndTime, toDay, todayDay } from '@/lib/dates';
import { plural, postText } from '@/lib/text';
import { copyText, downloadBlob } from '@/lib/export/download';
import { ClientTag, EmptyState, FormatIcon, Loading, Notice, StatusBadge } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { ExplorerContext } from './ContentExplorer';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function ExportView() {
  const { data: me } = useMe();
  const { data: workspaces = [], isLoading: wsLoading } = useWorkspaces();
  const { data: all = [], isLoading } = useContentList(undefined, !wsLoading);
  const [params] = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();

  const isAdmin = !!me?.profile.is_admin;
  const accessFor = (wsId: string) => ({ isAdmin, role: me?.memberships.find((m) => m.workspace_id === wsId)?.role ?? null });
  const scope = useMemo(
    () => workspaces.filter((w) => !w.archived && isAgency(accessFor(w.id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaces, me],
  );
  const wsMap = useMemo(() => new Map(scope.map((w) => [w.id, w])), [scope]);

  // Filtros iniciales: los que vengan en la URL; si no, aprobado y próximos 30 días
  const initialStatuses = (params.get('estado') ?? '').split(',').filter((s): s is ContentStatus => STATUSES.includes(s as ContentStatus));
  const [clients, setClients] = useState<string[]>((params.get('cliente') ?? '').split(',').filter(Boolean));
  const [statuses, setStatuses] = useState<ContentStatus[]>(initialStatuses.length ? initialStatuses : ['aprobado']);
  const [from, setFrom] = useState(DAY.test(params.get('desde') ?? '') ? params.get('desde')! : todayDay());
  const [to, setTo] = useState(DAY.test(params.get('hasta') ?? '') ? params.get('hasta')! : toDay(addDays(new Date(), 30)));
  const [defaultTime, setDefaultTime] = useState('10:00');
  const [ttl, setTtl] = useState(SHARE_TTL_OPTIONS[2].seconds);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<null | 'csv' | 'zip' | 'pub'>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const rows = useMemo(
    () =>
      all
        .filter((c) => {
          const ws = wsMap.get(c.workspace_id);
          if (!ws) return false;
          if (clients.length && !clients.includes(ws.slug)) return false;
          if (statuses.length && !statuses.includes(c.status)) return false;
          if (from && (!c.scheduled_date || c.scheduled_date < from)) return false;
          if (to && (!c.scheduled_date || c.scheduled_date > to)) return false;
          return true;
        })
        .sort((a, b) => `${a.scheduled_date}${a.scheduled_time ?? ''}`.localeCompare(`${b.scheduled_date}${b.scheduled_time ?? ''}`)),
    [all, wsMap, clients, statuses, from, to],
  );
  const selected = rows.filter((r) => !excluded.has(r.id));
  const entries = selected.map((item) => ({ item, workspace: wsMap.get(item.workspace_id)! }));
  const noDate = selected.filter((r) => !r.scheduled_date).length;
  const ttlLabel = SHARE_TTL_OPTIONS.find((o) => o.seconds === ttl)?.label ?? '';
  const stamp = todayDay();

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const toggleRow = (id: string) =>
    setExcluded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allOn = selected.length === rows.length && rows.length > 0;

  async function downloadCsv() {
    setBusy('csv');
    try {
      const csv = await exportMetricoolCsv(entries, ttl, defaultTime);
      downloadBlob('﻿' + csv, `metricool_${stamp}.csv`, 'text/csv;charset=utf-8');
      toast.ok(`CSV con ${plural(entries.length, 'publicación', 'publicaciones')} descargado`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  }

  async function downloadZip() {
    setBusy('zip');
    setProgress({ done: 0, total: 1 });
    try {
      const { blob, failed } = await exportPackage(entries, {
        ttl,
        defaultTime,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      downloadBlob(blob, `alinea-contenidos_${stamp}.zip`);
      if (failed.length) toast.error(`Paquete descargado, pero faltan ${failed.length} archivos: ${failed.slice(0, 3).join(', ')}…`);
      else toast.ok('Paquete descargado');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function copyAll() {
    const text = selected
      .map((c) => {
        const ws = wsMap.get(c.workspace_id);
        return `### ${ws?.name ?? ''} · ${dayAndTime(c.scheduled_date, c.scheduled_time)} · ${FORMAT_LABEL[c.format]}\n${c.title}\n\n${postText(c.copy, c.hashtags)}`;
      })
      .join('\n\n---\n\n');
    toast.ok((await copyText(text)) ? `Textos de ${plural(selected.length, 'pieza copiados', 'piezas copiados')}` : 'No se pudo copiar');
  }

  async function markPublished() {
    const movable = selected.filter((c) => !checkMove(accessFor(c.workspace_id), c.status, 'publicado') && c.status !== 'publicado');
    if (!movable.length) {
      toast.info('No hay piezas que puedas marcar como publicadas (solo las aprobadas).');
      return;
    }
    setBusy('pub');
    let ok = 0;
    for (const c of movable) {
      try {
        await updateContentOptimistic(qc, c.id, { status: 'publicado' });
        ok += 1;
      } catch (e) {
        toast.error(e);
      }
    }
    setBusy(null);
    toast.ok(`${plural(ok, 'pieza marcada', 'piezas marcadas')} como publicada${ok === 1 ? '' : 's'}`);
  }

  if (wsLoading || isLoading) {
    return (
      <div className="page">
        <Loading />
      </div>
    );
  }

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div className="titles">
          <h1>Exportar para Metricool</h1>
          <p>Elige lo que quieres programar, descarga el CSV o el paquete con materiales y súbelo a Metricool. Aquí no se publica nada.</p>
        </div>
      </header>

      <div className="export-layout">
        <div className="stack-lg">
          <section className="filters expanded" aria-label="Qué exportar">
            <div className="field" style={{ flex: '1 1 100%' }}>
              <span className="field-label" id="ex-clients">
                Clientes
              </span>
              <div className="chips" role="group" aria-labelledby="ex-clients">
                {scope.map((w) => (
                  <button key={w.id} type="button" className="chip" aria-pressed={clients.includes(w.slug)} onClick={() => setClients(toggle(clients, w.slug))}>
                    <span className="dot" style={{ background: w.color }} aria-hidden="true" />
                    {w.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="field" style={{ flex: '1 1 100%' }}>
              <span className="field-label" id="ex-status">
                Estado
              </span>
              <div className="chips" role="group" aria-labelledby="ex-status">
                {STATUSES.map((s) => (
                  <button key={s} type="button" className="chip" aria-pressed={statuses.includes(s)} onClick={() => setStatuses(toggle(statuses, s))}>
                    <span className={`dot dot-${s}`} aria-hidden="true" />
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="ex-from">Desde</label>
              <input id="ex-from" className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="ex-to">Hasta</label>
              <input id="ex-to" className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <span className="result-count" role="status">
              {selected.length} de {plural(rows.length, 'pieza', 'piezas')}
            </span>
          </section>

          {rows.length === 0 ? (
            <EmptyState title="Nada que exportar con estos filtros">
              Lo normal es exportar lo <strong>aprobado</strong> con fecha. Amplía las fechas o revisa el{' '}
              <Link to="/tablero">tablero</Link>.
            </EmptyState>
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Contenidos a exportar">
              <table className="table table-responsive">
                <caption className="sr-only">Contenidos a exportar</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 40 }}>
                      <input
                        type="checkbox"
                        aria-label="Seleccionar todo"
                        checked={allOn}
                        onChange={() => setExcluded(allOn ? new Set(rows.map((r) => r.id)) : new Set())}
                      />
                    </th>
                    <th scope="col">Fecha</th>
                    <th scope="col">Contenido</th>
                    <th scope="col">Redes</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Material</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <ExportRow key={c.id} c={c} ws={wsMap.get(c.workspace_id)} on={!excluded.has(c.id)} onToggle={() => toggleRow(c.id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="stack-lg">
          <section className="card card-pad stack" aria-labelledby="ex-opts">
            <h2 id="ex-opts">Opciones</h2>
            <div className="field">
              <label htmlFor="ex-time">Hora si la pieza no tiene</label>
              <input id="ex-time" className="input" type="time" value={defaultTime} onChange={(e) => setDefaultTime(e.target.value || '10:00')} />
            </div>
            <div className="field">
              <label htmlFor="ex-ttl">Caducidad de los enlaces a imágenes y vídeos</label>
              <select id="ex-ttl" className="select" value={ttl} onChange={(e) => setTtl(Number(e.target.value))}>
                {SHARE_TTL_OPTIONS.map((o) => (
                  <option key={o.seconds} value={o.seconds}>
                    {o.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">Metricool descarga las imágenes al importar: hazlo antes de {ttlLabel}.</span>
            </div>
            {noDate > 0 && <Notice tone="warn">{plural(noDate, 'pieza no tiene', 'piezas no tienen')} fecha: Metricool la dejará sin programar.</Notice>}
            <button type="button" className="btn btn-primary btn-block" disabled={!selected.length || !!busy} onClick={downloadCsv}>
              {busy === 'csv' ? <span className="spinner" aria-hidden="true" /> : <FileSpreadsheet size={16} aria-hidden="true" />}
              Descargar CSV para Metricool
            </button>
            <button type="button" className="btn btn-block" disabled={!selected.length || !!busy} onClick={downloadZip}>
              {busy === 'zip' ? <span className="spinner" aria-hidden="true" /> : <FolderDown size={16} aria-hidden="true" />}
              Paquete ZIP con textos y materiales
            </button>
            {progress && (
              <div>
                <div
                  className="progress"
                  role="progressbar"
                  aria-label="Preparando paquete"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done}
                >
                  <span style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }} />
                </div>
                <p className="small muted" style={{ marginTop: 4 }}>
                  {progress.done} de {progress.total} archivos
                </p>
              </div>
            )}
            <button type="button" className="btn btn-ghost btn-block" disabled={!selected.length} onClick={copyAll}>
              <ClipboardCopy size={16} aria-hidden="true" /> Copiar todos los textos
            </button>
          </section>

          <section className="card card-pad stack" aria-labelledby="ex-steps">
            <h2 id="ex-steps">Cómo se sube</h2>
            <ol className="export-steps">
              <li>Descarga el CSV (o el ZIP, que lo incluye junto con textos y archivos).</li>
              <li>En Metricool: Planificación → Importar CSV → elige la marca del cliente y sube el archivo.</li>
              <li>Revisa la vista previa: todo entra como borrador, nada se publica solo.</li>
              <li>Cuando quede programado, márcalo aquí como publicado.</li>
            </ol>
            <button type="button" className="btn btn-sm" disabled={!selected.length || !!busy} onClick={markPublished}>
              {busy === 'pub' ? <span className="spinner" aria-hidden="true" /> : <CheckCheck size={16} aria-hidden="true" />}
              Marcar selección como publicada
            </button>
            <Notice tone="warn">
              Antes del primer uso, descarga la plantilla CSV desde tu cuenta de Metricool y comprueba que las columnas coinciden (Text,
              Date, Time, Draft, redes, Picture Url 1–10…). Si Metricool las ha cambiado, se ajustan en un solo archivo.
            </Notice>
          </section>
        </aside>
      </div>
      <Outlet context={{ basePath: '/exportar', workspaces: wsMap } satisfies ExplorerContext} />
    </div>
  );
}

function ExportRow({ c, ws, on, onToggle }: { c: ContentListItem; ws?: Workspace; on: boolean; onToggle: () => void }) {
  return (
    <tr>
      <td>
        <input type="checkbox" checked={on} onChange={onToggle} aria-label={`Incluir «${c.title}»`} />
      </td>
      <td data-label="Fecha" className="mono small nowrap">
        {dayAndTime(c.scheduled_date, c.scheduled_time)}
      </td>
      <td className="title-cell">
        <span className="row" style={{ gap: 6 }}>
          <FormatIcon format={c.format} size={15} />
          <Link to={`/exportar/c/${c.id}`}>{c.title}</Link>
        </span>
        <ClientTag workspace={ws} short />
        {!c.copy.trim() && <span className="badge badge-warn" style={{ marginLeft: 6 }}>Sin copy</span>}
      </td>
      <td data-label="Redes" className="small">
        {c.platforms.map((p) => PLATFORM_LABEL[p]).join(', ') || '—'}
      </td>
      <td data-label="Estado">
        <StatusBadge status={c.status} />
      </td>
      <td data-label="Material" className="mono small">
        {c.asset_count}
      </td>
    </tr>
  );
}
