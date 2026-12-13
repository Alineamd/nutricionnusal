import { strToU8, zipSync, type Zippable } from 'fflate';
import type { Asset, ContentItem, Workspace } from '../types';
import { FORMAT_LABEL, PLATFORM_LABEL, STATUS_LABEL } from '../constants';
import { hhmm } from '../dates';
import { formatHashtags, postText, safeFileName, slugify } from '../text';
import { toCsv } from './csv';
import { fichaMarkdown } from './ficha';

export interface PackageEntry {
  item: ContentItem;
  workspace: Workspace;
  assets: Asset[];
}

export function folderName(e: PackageEntry): string {
  const date = e.item.scheduled_date ?? 'sin-fecha';
  return `${date}_${e.workspace.slug}_${slugify(e.item.title, 40) || 'contenido'}_${e.item.id.slice(0, 4)}`;
}

export function summaryCsv(entries: PackageEntry[]): string {
  return toCsv(
    ['Cliente', 'Título', 'Formato', 'Estado', 'Fecha', 'Hora', 'Redes', 'Objetivo', 'Copy', 'Hashtags', 'Archivos', 'Enlaces', 'Carpeta'],
    entries.map((e) => [
      e.workspace.name,
      e.item.title,
      FORMAT_LABEL[e.item.format],
      STATUS_LABEL[e.item.status],
      e.item.scheduled_date ?? '',
      hhmm(e.item.scheduled_time),
      e.item.platforms.map((p) => PLATFORM_LABEL[p]).join(' / '),
      e.item.objective,
      e.item.copy,
      formatHashtags(e.item.hashtags),
      e.assets.filter((a) => a.kind === 'file').length,
      e.assets.filter((a) => a.kind === 'link').map((a) => a.url).join(' '),
      folderName(e),
    ]),
  );
}

const README = `ALINEA Studio · Paquete de contenidos
====================================

Contenido del paquete
· metricool.csv  → para Planificación → Importar CSV en Metricool. Todo entra como BORRADOR.
                   Las imágenes y vídeos van como enlaces temporales: impórtalo antes de que caduquen.
· resumen.csv    → listado para revisar en Excel o Google Sheets.
· Una carpeta por contenido con:
    texto-para-publicar.txt   copy + hashtags, listo para pegar
    ficha.md                  ficha completa (objetivo, guion, copy, enlaces…)
    guion.txt                 si lo tiene
    enlaces.txt               si tiene enlaces externos
    01-…, 02-…                archivos en el orden del carrusel

Si Metricool rechaza el CSV, descarga su plantilla actual y comprueba que las
cabeceras coinciden (se ajustan en src/lib/export/metricool.ts).
`;

export interface BuildOptions {
  metricoolCsv?: string;
  /** Descarga los bytes de un archivo (con enlace temporal). Si falla, se anota y se sigue. */
  fetchFile: (asset: Asset) => Promise<Uint8Array>;
  onProgress?: (done: number, total: number) => void;
}

export async function buildPackage(entries: PackageEntry[], opts: BuildOptions): Promise<{ blob: Blob; failed: string[] }> {
  const files: Zippable = {};
  const failed: string[] = [];
  files['LEEME.txt'] = strToU8(README);
  files['resumen.csv'] = strToU8(summaryCsv(entries));
  if (opts.metricoolCsv) files['metricool.csv'] = strToU8(opts.metricoolCsv);

  const total = entries.reduce((n, e) => n + e.assets.filter((a) => a.kind === 'file').length, 0);
  let done = 0;
  opts.onProgress?.(0, total);

  for (const e of entries) {
    const dir = folderName(e);
    const folder: Zippable = {};
    folder['texto-para-publicar.txt'] = strToU8(postText(e.item.copy, e.item.hashtags));
    folder['ficha.md'] = strToU8(fichaMarkdown(e.item, e.workspace, e.assets));
    if (e.item.script.trim()) folder['guion.txt'] = strToU8(e.item.script);
    const links = e.assets.filter((a) => a.kind === 'link');
    if (links.length) folder['enlaces.txt'] = strToU8(links.map((l) => `${l.label ? `${l.label}: ` : ''}${l.url}`).join('\n') + '\n');

    const fileAssets = e.assets.filter((a) => a.kind === 'file').sort((a, b) => a.position - b.position);
    for (const [i, asset] of fileAssets.entries()) {
      const original = asset.storage_path?.split('/').pop() ?? 'archivo';
      const name = `${String(i + 1).padStart(2, '0')}-${safeFileName(original.replace(/^[0-9a-f]{8}-/, ''))}`;
      try {
        const bytes = await opts.fetchFile(asset);
        // Imágenes y vídeos ya vienen comprimidos: se guardan sin recomprimir
        folder[name] = [bytes, { level: 0 }];
      } catch {
        failed.push(`${e.item.title} · ${asset.label || original}`);
      }
      done++;
      opts.onProgress?.(done, total);
    }
    files[dir] = folder;
  }

  const zipped = zipSync(files, { level: 6 });
  return { blob: new Blob([zipped as BlobPart], { type: 'application/zip' }), failed };
}
