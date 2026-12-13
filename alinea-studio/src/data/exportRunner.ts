import { api } from './index';
import type { Asset, ContentItem, Workspace } from '@/lib/types';
import { metricoolCsv } from '@/lib/export/metricool';
import { buildPackage } from '@/lib/export/package';

export interface ExportEntry {
  item: ContentItem;
  workspace: Workspace;
}

/** Materiales de cada contenido y enlaces temporales para Metricool */
async function prepare(entries: ExportEntry[], ttl: number) {
  const assets = await api.listAssetsFor(entries.map((e) => e.item.id));
  const byContent = new Map<string, Asset[]>();
  for (const a of assets) byContent.set(a.content_id, [...(byContent.get(a.content_id) ?? []), a]);
  const visualPaths = assets
    .filter((a) => a.kind === 'file' && /^(image|video)\//.test(a.mime_type ?? '') && a.storage_path)
    .map((a) => a.storage_path!);
  const urls = await api.signedUrls(visualPaths, ttl);
  const rows = entries.map((e) => ({
    item: e.item,
    mediaUrls: (byContent.get(e.item.id) ?? [])
      .filter((a) => a.storage_path && urls[a.storage_path])
      .sort((a, b) => a.position - b.position)
      .map((a) => urls[a.storage_path!]),
  }));
  return { byContent, urls, rows };
}

export async function exportMetricoolCsv(entries: ExportEntry[], ttl: number, defaultTime: string) {
  const { rows } = await prepare(entries, ttl);
  return metricoolCsv(rows, defaultTime);
}

export async function exportPackage(
  entries: ExportEntry[],
  opts: { ttl: number; defaultTime: string; onProgress?: (done: number, total: number) => void },
) {
  const { byContent, urls, rows } = await prepare(entries, opts.ttl);
  return buildPackage(
    entries.map((e) => ({ ...e, assets: byContent.get(e.item.id) ?? [] })),
    {
      metricoolCsv: metricoolCsv(rows, opts.defaultTime),
      onProgress: opts.onProgress,
      fetchFile: async (asset) => {
        const url = (asset.storage_path && urls[asset.storage_path]) || (await api.signedUrl(asset.storage_path!, 600));
        const res = await fetch(url);
        if (!res.ok) throw new Error(`No se pudo descargar (${res.status})`);
        return new Uint8Array(await res.arrayBuffer());
      },
    },
  );
}
