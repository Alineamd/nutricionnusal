const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

const looksReal = (v: string | undefined) => !!v && !v.includes('TU-PROYECTO') && !v.startsWith('tu-clave');

export const SUPABASE_URL = url ?? '';
export const SUPABASE_ANON_KEY = key ?? '';
/** Sin Supabase configurado, la app funciona en modo demostración (datos locales) */
export const DEMO_MODE = !(looksReal(url) && looksReal(key));
export const MEDIA_BUCKET = 'content-media';
export const MAX_UPLOAD_MB = 50;
export const ACCEPTED_MEDIA = 'image/*,video/*,audio/*,application/pdf';
