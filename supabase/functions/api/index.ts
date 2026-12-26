// ================================================================
// NUSAL — función «api»: el servidor de la app dentro de Supabase.
// ----------------------------------------------------------------
// Supabase solo deja importar código de unos pocos sitios al desplegar, así que el
// servidor (ya empaquetado) se descarga de la web de NUSAL al arrancar cada instancia
// y el motor de la base de datos (Prisma, WebAssembly) del CDN público jsDelivr.
// Antes de usarlos se comprueba su huella SHA-256: si alguien los cambiara, la API no
// arrancaría. Los paquetes npm los pone Supabase (deno.json, versiones fijas).
// ================================================================
import * as m_fastify from "fastify";
import * as m_cors from "@fastify/cors";
import * as m_jwt from "@fastify/jwt";
import * as m_bcrypt from "bcryptjs";
import * as m_pg from "pg";
import * as m_adapter from "@prisma/adapter-pg";
import * as m_mailer from "nodemailer";
import * as m_push from "web-push";
import * as n_buffer from "node:buffer";
import * as n_crypto from "node:crypto";
import * as n_dns from "node:dns";
import * as n_fs from "node:fs";
import * as n_http from "node:http";
import * as n_https from "node:https";
import * as n_net from "node:net";
import * as n_path from "node:path";
import * as n_timers from "node:timers";
import * as n_zlib from "node:zlib";

const WEB = "https://app-nusal.netlify.app/_srv/0wCK1VvQCVbw8um_Ab_xdI6H/"; // carpeta privada del servidor dentro de la web de NUSAL
const ORIGEN_WEB = "https://app-nusal.netlify.app"; // única web que puede llamar a la API desde el navegador
const SERVIDOR = { fichero: "server.6fa0ff982bf4.js", sha256: "6fa0ff982bf4fe217483f47027817818407082bd2697a61987702371916f0946", importaciones: 34 };
const MOTOR = {
  sha256: "b8c2cab13e50491cec4ca2d16a20cd549f09449736ab2361ad53c0254a08bf91",
  cdn: "https://cdn.jsdelivr.net/npm/@prisma/client@5.22.0/runtime/query_engine_bg.postgresql.wasm",
  respaldo: "engine.eb4b85913352.js", // el mismo motor en la web de NUSAL (base64 + gzip)
};

const MODULOS: Record<string, any> = {
  "fastify": m_fastify, "@fastify/cors": m_cors, "@fastify/jwt": m_jwt, "bcryptjs": m_bcrypt, "pg": m_pg,
  "@prisma/adapter-pg": m_adapter, "nodemailer": m_mailer, "web-push": m_push,
  "node:buffer": n_buffer, "node:crypto": n_crypto, "node:dns": n_dns, "node:fs": n_fs, "node:http": n_http,
  "node:https": n_https, "node:net": n_net, "node:path": n_path, "node:timers": n_timers, "node:zlib": n_zlib,
};

// Ajustes de esta instalación, antes de cargar el servidor
const g = globalThis as any;
if (!g.__nusalEnv) {
  let base: Record<string, string> = {};
  try { base = Deno.env.toObject(); } catch { base = {}; }
  g.__nusalEnv = { ...base };
}
if (!g.__nusalEnv.CORS_ORIGIN) g.__nusalEnv.CORS_ORIGIN = ORIGEN_WEB;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (d: Uint8Array) => hex(await crypto.subtle.digest("SHA-256", d));

function porDefecto(nombre: string) {
  const m = MODULOS[nombre];
  if (!m) throw new Error("Módulo no previsto: " + nombre);
  return m.default ?? m;
}
function conNombres(nombre: string) {
  const m = MODULOS[nombre];
  if (!m) throw new Error("Módulo no previsto: " + nombre);
  return Object.assign({}, m.default ?? {}, m);
}

// El paquete es un módulo ES: sus «import … from "x"» pasan a declaraciones con los módulos
// ya cargados aquí, y su «export { … as handle }» a una asignación.
export function adaptar(codigo: string) {
  const decl: string[] = [];
  let n = 0;
  const re = /(?<![\w$.])import\s*([A-Za-z_$][\w$]*)?\s*,?\s*(\{[^}]*\})?\s*from\s*"([^"]+)"\s*;?/g;
  let cuerpo = codigo.replace(re, (todo: string, def: string | undefined, llaves: string | undefined, mod: string) => {
    const motor = mod.startsWith("./engine.");
    if (!motor && !(mod in MODULOS)) return todo;
    n++;
    if (motor) { if (def) decl.push(`var ${def}="";`); return ""; }
    if (def) decl.push(`var ${def}=__porDefecto(${JSON.stringify(mod)});`);
    if (llaves) decl.push(`var ${llaves.replace(/\s+as\s+/g, ":")}=__conNombres(${JSON.stringify(mod)});`);
    return "";
  });
  let exportes = 0;
  cuerpo = cuerpo.replace(/export\s*\{\s*([A-Za-z_$][\w$]*)\s+as\s+handle\s*\}\s*;?\s*$/, (_t: string, id: string) => { exportes++; return `__exports.handle=${id};`; });
  return { codigo: '"use strict";' + decl.join("") + cuerpo, importaciones: n, exportes };
}

// Arreglo de seguridad (26 dic 2026): los tres controles de sesión respondían 401 sin «return»
// y la ruta se ejecutaba igualmente. Si no aparecen los tres, el servidor no arranca.
export function cerrarSesiones(codigo: string) {
  const partes = codigo.split("catch{t.code(401)");
  if (partes.length !== 4) throw new Error("No se pudo aplicar el arreglo de seguridad de las sesiones.");
  return partes.join("catch{return t.code(401)");
}

async function motorDeBaseDeDatos(): Promise<[Uint8Array, string]> {
  try {
    const r = await fetch(MOTOR.cdn);
    if (r.ok) {
      const b = new Uint8Array(await r.arrayBuffer());
      if (await sha256(b) === MOTOR.sha256) return [b, "jsDelivr"];
    }
  } catch { /* se usa el respaldo */ }
  const r = await fetch(WEB + MOTOR.respaldo);
  if (!r.ok) throw new Error("No se pudo descargar el motor de la base de datos (" + r.status + ").");
  const t = await r.text();
  const gz = n_buffer.Buffer.from(t.slice(t.indexOf('"') + 1, t.lastIndexOf('"')), "base64");
  const raw = n_zlib.gunzipSync(gz);
  const b = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (await sha256(b) !== MOTOR.sha256) throw new Error("El motor de la base de datos no es el esperado.");
  return [b, "web"];
}

// Claves de los avisos push (Web Push / VAPID): si no están como secretos de la función,
// se leen de Supabase Vault (nusal_vapid_public, nusal_vapid_private, nusal_vapid_subject).
function conexionPg(url: string) {
  const u = new URL(url);
  const modo = u.searchParams.get("sslmode");
  for (const k of ["schema", "pgbouncer", "connection_limit", "sslmode", "sslaccept", "pool_timeout", "connect_timeout", "statement_cache_size"]) u.searchParams.delete(k);
  const ssl = (modo && modo !== "disable") || /\.supabase\.(co|com)$/i.test(u.hostname) ? { rejectUnauthorized: false } : undefined;
  return { connectionString: u.toString(), ssl, connectionTimeoutMillis: 10000 };
}
async function clavesDeAvisos() {
  const env = g.__nusalEnv;
  if ((env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) || !env.SUPABASE_DB_URL) return;
  const pg = m_pg.default ?? m_pg;
  const c = new pg.Client(conexionPg(String(env.SUPABASE_DB_URL)));
  try {
    await c.connect();
    const r = await c.query("select name, decrypted_secret as v from vault.decrypted_secrets where name = any($1::text[])", [["nusal_vapid_public", "nusal_vapid_private", "nusal_vapid_subject"]]);
    const v: Record<string, string> = {};
    for (const f of r.rows) v[f.name] = f.v;
    if (v.nusal_vapid_public && v.nusal_vapid_private) {
      env.VAPID_PUBLIC_KEY = v.nusal_vapid_public;
      env.VAPID_PRIVATE_KEY = v.nusal_vapid_private;
      if (v.nusal_vapid_subject && !env.VAPID_SUBJECT) env.VAPID_SUBJECT = v.nusal_vapid_subject;
    }
  } catch (e) {
    console.warn("NUSAL: no se pudieron leer las claves de avisos:", (e as Error).message);
  } finally {
    try { await c.end(); } catch { /* nada */ }
  }
}

async function cargar(): Promise<(req: Request) => Promise<Response>> {
  const [[wasm, origen]] = await Promise.all([motorDeBaseDeDatos(), clavesDeAvisos()]);
  g.__nusalPrismaWasm = await WebAssembly.compile(wasm);
  const r = await fetch(WEB + SERVIDOR.fichero);
  if (!r.ok) throw new Error("No se pudo descargar el servidor (" + r.status + ").");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (await sha256(bytes) !== SERVIDOR.sha256) throw new Error("El servidor descargado no es el esperado.");
  const a = adaptar(cerrarSesiones(new TextDecoder().decode(bytes)));
  if (a.importaciones !== SERVIDOR.importaciones || a.exportes !== 1) throw new Error("El servidor no tiene el formato esperado.");
  const exp: Record<string, any> = {};
  new Function("__porDefecto", "__conNombres", "__exports", a.codigo)(porDefecto, conNombres, exp);
  if (typeof exp.handle !== "function") throw new Error("El servidor no tiene punto de entrada.");
  console.log(`NUSAL: servidor ${SERVIDOR.fichero} cargado (motor desde ${origen}).`);
  return exp.handle;
}

// La app se ha mudado (26 dic 2026): quien intenta entrar en la antigua ve la dirección nueva.
// Las tareas programadas y las sesiones ya abiertas siguen funcionando.
const MUDANZA = "NUSAL ha cambiado de dirección. Entra en nusal-consulta.netlify.app con tu mismo correo y contraseña.";
function avisoDeMudanza(req: Request) {
  if (req.method !== "POST" || !new URL(req.url).pathname.endsWith("/auth/login")) return null;
  return new Response(JSON.stringify({ error: MUDANZA }), {
    status: 403,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": ORIGEN_WEB, "vary": "Origin" },
  });
}

let listo: Promise<(req: Request) => Promise<Response>> | null = null;

Deno.serve(async (req: Request) => {
  const aviso = avisoDeMudanza(req);
  if (aviso) return aviso;
  try {
    if (!listo) listo = cargar();
    const handle = await listo;
    return await handle(req);
  } catch (e) {
    listo = null;
    console.error("NUSAL: no se pudo arrancar el servidor:", e);
    const h: Record<string, string> = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
    const o = req.headers.get("origin");
    if (o && String(g.__nusalEnv.CORS_ORIGIN).split(",").map((x) => x.trim()).includes(o)) { h["access-control-allow-origin"] = o; h["vary"] = "Origin"; }
    return new Response(JSON.stringify({ error: "El servidor está arrancando. Inténtalo de nuevo en unos segundos." }), { status: 503, headers: h });
  }
});
