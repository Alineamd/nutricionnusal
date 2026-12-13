import { format, formatDistanceToNowStrict, isValid, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

export const TZ = 'Europe/Madrid';

/** Fecha 'yyyy-MM-dd' → Date local (sin desfases de zona) */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toDay(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function todayDay(): string {
  return toDay(new Date());
}

/** "mar 15 dic" */
export function shortDay(day: string | null): string {
  if (!day) return 'Sin fecha';
  return format(parseDay(day), 'EEE d MMM', { locale: es }).replace('.', '');
}

/** "martes, 15 de diciembre de 2026" */
export function longDay(day: string): string {
  return format(parseDay(day), "EEEE, d 'de' MMMM 'de' yyyy", { locale: es });
}

export function monthTitle(date: Date): string {
  const s = format(date, 'MMMM yyyy', { locale: es });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function hhmm(time: string | null): string {
  return time ? time.slice(0, 5) : '';
}

export function dayAndTime(day: string | null, time: string | null): string {
  if (!day) return 'Sin fecha';
  return time ? `${shortDay(day)} · ${hhmm(time)}` : shortDay(day);
}

export function relative(iso: string): string {
  const d = parseISO(iso);
  if (!isValid(d)) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 45_000) return 'ahora mismo';
  return `hace ${formatDistanceToNowStrict(d, { locale: es })}`;
}

export function dateTime(iso: string): string {
  const d = parseISO(iso);
  if (!isValid(d)) return '';
  return format(d, "d MMM yyyy, HH:mm", { locale: es });
}

/** ISO 1 = lunes … 7 = domingo */
export function isoWeekday(day: string): number {
  const wd = parseDay(day).getDay();
  return wd === 0 ? 7 : wd;
}

export function isPast(day: string | null): boolean {
  return !!day && day < todayDay();
}
