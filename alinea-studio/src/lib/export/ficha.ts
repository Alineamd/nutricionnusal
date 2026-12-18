import type { Asset, ContentItem, Workspace } from '../types';
import { FORMAT_LABEL, PLATFORM_LABEL, STATUS_LABEL } from '../constants';
import { dayAndTime } from '../dates';
import { formatHashtags, postText } from '../text';

/** Ficha completa en Markdown (para guardar o pasar a otra herramienta) */
export function fichaMarkdown(item: ContentItem, ws: Pick<Workspace, 'name'>, assets: Asset[] = []): string {
  const lines: string[] = [];
  lines.push(`# ${item.title}`, '');
  lines.push(`- **Cliente:** ${ws.name}`);
  lines.push(`- **Formato:** ${FORMAT_LABEL[item.format]}`);
  lines.push(`- **Estado:** ${STATUS_LABEL[item.status]}`);
  lines.push(`- **Fecha prevista:** ${dayAndTime(item.scheduled_date, item.scheduled_time)}`);
  if (item.platforms.length) lines.push(`- **Redes:** ${item.platforms.map((p) => PLATFORM_LABEL[p]).join(', ')}`);
  if (item.objective) lines.push(`- **Objetivo:** ${item.objective}`);
  lines.push('');
  if (item.description) lines.push('## Descripción', '', item.description, '');
  if (item.script) lines.push('## Guion', '', item.script, '');
  lines.push('## Copy', '', item.copy || '—', '');
  const tags = formatHashtags(item.hashtags);
  if (tags) lines.push('## Hashtags', '', tags, '');
  const links = assets.filter((a) => a.kind === 'link');
  const files = assets.filter((a) => a.kind === 'file');
  if (files.length) {
    lines.push('## Archivos', '');
    for (const f of files) lines.push(`- ${f.label || f.storage_path?.split('/').pop()}`);
    lines.push('');
  }
  if (links.length) {
    lines.push('## Enlaces', '');
    for (const l of links) lines.push(`- ${l.label ? `${l.label}: ` : ''}${l.url}`);
    lines.push('');
  }
  lines.push('---', '', '## Texto para publicar', '', postText(item.copy, item.hashtags), '');
  return lines.join('\n');
}
