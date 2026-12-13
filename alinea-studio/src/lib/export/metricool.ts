import type { ContentFormat, ContentItem, Platform } from '../types';
import { hhmm } from '../dates';
import { postText } from '../text';
import { toCsv } from './csv';

/**
 * CSV para la importación masiva de Metricool (Planificación → Importar CSV).
 *
 * IMPORTANTE: Metricool cambia su plantilla de vez en cuando. Antes del primer uso,
 * descarga la plantilla desde tu cuenta (Planificación → ⋯ → Importar CSV →
 * Descargar plantilla) y comprueba que las cabeceras coinciden con METRICOOL_COLUMNS.
 * Si no, cambia los nombres aquí: es el único sitio donde se definen.
 *
 * Todo se exporta como BORRADOR (Draft = true): ALINEA Studio no publica nada.
 */
export const METRICOOL_COLUMNS = {
  text: 'Text',
  date: 'Date',
  time: 'Time',
  draft: 'Draft',
  networks: {
    facebook: 'Facebook',
    x: 'Twitter',
    linkedin: 'LinkedIn',
    gbp: 'GBP',
    instagram: 'Instagram',
    pinterest: 'Pinterest',
    tiktok: 'TikTok',
    youtube: 'Youtube',
    threads: 'Threads',
  } satisfies Record<Platform, string>,
  pictures: Array.from({ length: 10 }, (_, i) => `Picture Url ${i + 1}`),
  instagramPostType: 'Instagram Post Type',
  instagramReelOnFeed: 'Instagram Show Reel On Feed',
} as const;

export const METRICOOL_DATE_FORMAT = 'yyyy-MM-dd';
export const METRICOOL_TIME_FORMAT = 'HH:mm';

const INSTAGRAM_TYPE: Record<ContentFormat, string> = {
  reel: 'REEL',
  historia: 'STORY',
  carrusel: 'POST',
  publicacion: 'POST',
};

export interface MetricoolRowInput {
  item: Pick<ContentItem, 'copy' | 'hashtags' | 'scheduled_date' | 'scheduled_time' | 'platforms' | 'format'>;
  /** URLs (temporales) de imágenes o vídeos, en orden */
  mediaUrls: string[];
}

export function metricoolHeader(): string[] {
  const c = METRICOOL_COLUMNS;
  return [
    c.text,
    c.date,
    c.time,
    c.draft,
    ...Object.values(c.networks),
    ...c.pictures,
    c.instagramPostType,
    c.instagramReelOnFeed,
  ];
}

export function metricoolRow({ item, mediaUrls }: MetricoolRowInput, defaultTime = '10:00'): string[] {
  const nets = METRICOOL_COLUMNS.networks;
  const platforms = new Set(item.platforms);
  return [
    postText(item.copy, item.hashtags),
    item.scheduled_date ?? '',
    item.scheduled_date ? hhmm(item.scheduled_time) || defaultTime : '',
    'true',
    ...(Object.keys(nets) as Platform[]).map((p) => (platforms.has(p) ? 'true' : 'false')),
    ...METRICOOL_COLUMNS.pictures.map((_, i) => mediaUrls[i] ?? ''),
    platforms.has('instagram') ? INSTAGRAM_TYPE[item.format] : '',
    platforms.has('instagram') && item.format === 'reel' ? 'true' : '',
  ];
}

export function metricoolCsv(rows: MetricoolRowInput[], defaultTime?: string): string {
  return toCsv(metricoolHeader(), rows.map((r) => metricoolRow(r, defaultTime)));
}
