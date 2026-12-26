// ================================================================
// Almacén privado de Supabase Storage con la misma interfaz que Netlify Blobs
// (solo lo que NUSAL usa). Se usa cuando el servidor corre como función de Supabase:
//   · nusal-copias/            → copias de seguridad cifradas
//   · nusal-copias/ia/<tarea>  → estado de las tareas de IA que tardan
// El almacén es privado: solo se llega a él con la clave de servicio, que pone Supabase.
// ================================================================
const BUCKET = 'nusal-copias';

export const onSupabase = () => process.env.NUSAL_RUNTIME === 'supabase';

function serviceKey() {
  try {
    const keys = JSON.parse(process.env.SUPABASE_SECRET_KEYS || '{}');
    const k = keys.default || Object.values(keys)[0];
    if (k) return String(k);
  } catch {}
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
}

async function call(path, init = {}) {
  const base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = serviceKey();
  if (!base || !key) throw new Error('Faltan SUPABASE_URL o la clave de servicio para usar el almacén.');
  // Las claves nuevas (sb_…) van solo en "apikey"; las antiguas, también como Bearer
  const headers = { apikey: key, ...(key.startsWith('sb_') ? {} : { authorization: 'Bearer ' + key }), ...(init.headers || {}) };
  return fetch(`${base}/storage/v1/${path}`, { ...init, headers });
}
async function check(r, what) {
  if (r.ok) return r;
  await r.body?.cancel();
  throw new Error(`No se pudo ${what} (${r.status}).`);
}

export function getStore({ prefix = '' } = {}) {
  const at = (k) => `${BUCKET}/${prefix}${encodeURIComponent(k)}`;
  const put = async (key, body, type, upsert) => {
    const r = await call('object/' + at(key), { method: 'POST', headers: { 'content-type': type, 'x-upsert': String(upsert) }, body });
    await (await check(r, 'guardar en el almacén')).body?.cancel();
  };
  return {
    async list() {
      const r = await check(await call('object/list/' + BUCKET, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prefix: prefix.replace(/\/$/, ''), limit: 1000, offset: 0, sortBy: { column: 'name', order: 'desc' } }),
      }), 'consultar el almacén');
      const items = await r.json();
      // Las carpetas llegan sin id
      return { blobs: items.filter((f) => f.id).map((f) => ({ key: f.name, metadata: { size: f.metadata?.size, createdAt: f.updated_at || f.created_at } })) };
    },
    async get(key, { type = 'text' } = {}) {
      const r = await call('object/' + at(key));
      if (r.status === 400 || r.status === 404) { await r.body?.cancel(); return null; }
      await check(r, 'leer del almacén');
      return type === 'json' ? r.json() : type === 'arrayBuffer' ? r.arrayBuffer() : r.text();
    },
    set: (key, data) => put(key, data, 'application/octet-stream', false),
    setJSON: (key, val) => put(key, JSON.stringify(val), 'application/json', true),
    async delete(key) { await (await check(await call('object/' + at(key), { method: 'DELETE' }), 'borrar del almacén')).body?.cancel(); },
  };
}
