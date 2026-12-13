/** Normaliza hashtags: separa por espacios, comas o saltos, añade # y quita duplicados */
export function parseHashtags(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const clean = part.trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!clean) continue;
    const key = clean.toLocaleLowerCase('es');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${clean}`);
  }
  return out;
}

export function formatHashtags(raw: string): string {
  return parseHashtags(raw).join(' ');
}

/** Texto listo para pegar en la red social: copy + hashtags */
export function postText(copy: string, hashtags: string): string {
  const tags = formatHashtags(hashtags);
  const body = copy.trim();
  if (!tags) return body;
  if (!body) return tags;
  return `${body}\n\n${tags}`;
}

export function slugify(input: string, max = 60): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** Nombre de archivo seguro para Storage y ZIP */
export function safeFileName(input: string): string {
  const name = input.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : '';
  const cleanBase = slugify(base, 80) || 'archivo';
  return ext ? `${cleanBase}.${ext}` : cleanBase;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] ?? '';
  return (first + second).toUpperCase();
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('es-ES', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;
}

/** Color de texto legible sobre un fondo dado (#RRGGBB) */
export function readableOn(hex: string): '#15171C' | '#FFFFFF' {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#FFFFFF';
  const n = parseInt(m[1], 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  return L > 0.4 ? '#15171C' : '#FFFFFF';
}
