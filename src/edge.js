// ================================================================
// NUSAL · La API como función de Supabase (Edge Function "api-v2").
// Es la misma aplicación Fastify de siempre (src/app.js). Se empaqueta con
// src/scripts/build-edge.mjs y la carga supabase/functions/api-v2/index.ts.
// ----------------------------------------------------------------
// Las claves no se escriben en ningún sitio: la conexión la pone Supabase y la clave
// maestra está en Supabase Vault. De ella salen, siempre iguales, la de las sesiones,
// la de la historia clínica y la de las copias (las mismas que usa la función "api").
// ================================================================
import crypto from 'node:crypto';
import http from 'node:http';
import pg from 'pg';
import { buildDatabaseUrl, runtimePoolConfig } from './config/database-url.js';

const FUNCTION_NAME = 'api-v2';
const DERIVED = { JWT_SECRET: 'sesiones-v1', FIELD_ENCRYPTION_KEY: 'historia-clinica-v1', BACKUP_KEY: 'copias-v1' };
const VAULT = {
  nusal_clave_maestra: 'NUSAL_CLAVE_MAESTRA', nusal_tareas: 'NUSAL_TAREAS',
  nusal_vapid_public: 'VAPID_PUBLIC_KEY', nusal_vapid_private: 'VAPID_PRIVATE_KEY', nusal_vapid_subject: 'VAPID_SUBJECT',
};

// Deno no define este campo interno de Node que usa Fastify al simular peticiones (app.inject)
const resProto = http.ServerResponse?.prototype;
if (resProto && !Object.getOwnPropertyDescriptor(resProto, '_hasBody')) {
  Object.defineProperty(resProto, '_hasBody', { configurable: true, get() { return this.__nusalHasBody ?? true; }, set(v) { this.__nusalHasBody = v; } });
}

export function deriveKeys(env) {
  const master = String(env.NUSAL_CLAVE_MAESTRA || '');
  if (master.length < 32) return;
  for (const [name, info] of Object.entries(DERIVED)) {
    if (!env[name]) env[name] = Buffer.from(crypto.hkdfSync('sha256', master, 'nusal', info, 32)).toString('hex');
  }
}

async function readVault(env) {
  const { pool } = runtimePoolConfig(buildDatabaseUrl(env), { serverless: true });
  const c = new pg.Client({ connectionString: pool.connectionString, ssl: pool.ssl, connectionTimeoutMillis: 10000 });
  await c.connect();
  try {
    const { rows } = await c.query('select name, decrypted_secret as v from vault.decrypted_secrets where name = any($1::text[])', [Object.keys(VAULT)]);
    const found = Object.fromEntries(rows.map((r) => [VAULT[r.name], r.v]));
    // Las dos claves de los avisos van juntas: nunca se mezclan de dos sitios distintos
    if (env.VAPID_PUBLIC_KEY || env.VAPID_PRIVATE_KEY) { delete found.VAPID_PUBLIC_KEY; delete found.VAPID_PRIVATE_KEY; }
    for (const [k, v] of Object.entries(found)) if (!env[k] && v) env[k] = v;
  } finally { await c.end().catch(() => {}); }
}

class ConfigError extends Error { constructor(faltan) { super('config'); this.faltan = faltan; } }

let configured = null;
function configure() {
  configured ||= (async () => {
    const env = process.env;
    env.NUSAL_SERVERLESS = '1';
    env.NUSAL_RUNTIME = 'supabase';
    env.NODE_ENV ||= 'production';
    env.DATABASE_URL ||= env.SUPABASE_DB_URL || '';
    env.API_BASE_PATH = '/functions/v1/' + FUNCTION_NAME;
    env.PUBLIC_API_URL = String(env.SUPABASE_URL || '').replace(/\/+$/, '') + env.API_BASE_PATH;
    if (!env.DATABASE_URL) throw new ConfigError(['SUPABASE_DB_URL']);
    await readVault(env);
    deriveKeys(env);
    const { configProblems } = await import('./app.js');
    const faltan = configProblems();
    if (faltan.length) throw new ConfigError(faltan);
  })().catch((e) => { configured = null; throw e; });
  return configured;
}

let appPromise = null;
async function getApp() {
  const { buildApp } = await import('./app.js');
  appPromise ||= buildApp({ serverless: true }).catch((e) => { appPromise = null; throw e; });
  return appPromise;
}

function json(status, body, req) {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  const origin = req.headers.get('origin');
  if (origin && String(process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).includes(origin)) {
    headers['access-control-allow-origin'] = origin; headers.vary = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

// Tareas programadas (las llama pg_cron con la clave nusal_tareas de Vault)
async function runTask(name, req) {
  const given = Buffer.from(String(req.headers.get('x-nusal-tarea') || ''));
  const expected = Buffer.from(String(process.env.NUSAL_TAREAS || ''));
  const ok = expected.length > 0 && given.length === expected.length && crypto.timingSafeEqual(given, expected);
  if (!ok || req.method !== 'POST' || !['recordatorios', 'mantenimiento'].includes(name)) return json(404, { error: 'No encontrado.' }, req);
  if (name === 'recordatorios') {
    const { sendDueReminders } = await import('./services/reminders.js');
    return json(200, { ok: true, enviados: await sendDueReminders(console) }, req);
  }
  const { runMaintenance } = await import('./services/backup.js');
  const r = await runMaintenance(console);
  return json(200, { ok: !r.error, ...r }, req);
}

export async function handle(req) {
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(new RegExp(`^/${FUNCTION_NAME}(?=/|$)`), '') || '/';
    await configure();
    (await import('./db.js')).refreshIfIdle();
    if (path.startsWith('/tareas/')) return await runTask(path.slice(8), req);

    const app = await getApp();
    const method = req.method.toUpperCase();
    const payload = method === 'GET' || method === 'HEAD' ? undefined : Buffer.from(await req.arrayBuffer());
    const headers = {};
    req.headers.forEach((v, k) => { headers[k] = v; });
    // IP real que pone la plataforma, nunca x-forwarded-for (se puede falsear)
    const ip = (req.headers.get('sb-forwarded-for') || req.headers.get('cf-connecting-ip') || '').split(',')[0].trim() || '0.0.0.0';
    const res = await app.inject({ method, url: path + url.search, headers, payload, remoteAddress: ip });

    const out = new Headers();
    for (const [k, v] of Object.entries(res.headers)) {
      if (v == null || ['content-length', 'transfer-encoding', 'connection', 'keep-alive'].includes(k)) continue;
      if (Array.isArray(v)) v.forEach((x) => out.append(k, String(x))); else out.set(k, String(v));
    }
    const noBody = method === 'HEAD' || res.statusCode === 204 || res.statusCode === 304;
    return new Response(noBody ? null : res.rawPayload, { status: res.statusCode, headers: out });
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error('NUSAL: configuración incompleta. Falta: ' + e.faltan.join(', '));
      return json(503, { status: 'error', error: 'El servidor no está configurado todavía.', faltan: e.faltan }, req);
    }
    console.error(e);
    return json(500, { error: 'Error interno.' }, req);
  }
}
