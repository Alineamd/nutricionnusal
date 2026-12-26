// ================================================================
// NUSAL — función «api-v2»: el servidor de la app dentro de Supabase.
// ----------------------------------------------------------------
// El servidor ya empaquetado (src/scripts/build-edge.mjs) se descarga de la web de NUSAL al
// arrancar, y el motor de la base de datos (Prisma, WebAssembly) del CDN público jsDelivr.
// Antes de usarlos se comprueba su huella SHA-256: si alguien los cambiara, la API no arrancaría.
// Los paquetes npm los pone Supabase (deno.json, versiones fijas).
// ================================================================
import fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import bcrypt from "bcryptjs";
import pg from "pg";
import * as adapter from "@prisma/adapter-pg";
import nodemailer from "nodemailer";
import webpush from "web-push";
import buffer from "node:buffer";
import crypto_ from "node:crypto";
import dns from "node:dns";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import process_ from "node:process";
import timers from "node:timers";
import zlib from "node:zlib";

const ORIGEN_WEB = "https://nusal-consulta.netlify.app"; // única web que puede llamar a la API desde el navegador
const CARPETA = ORIGEN_WEB + "/_srv/Jw3nTq8ZkXv5LhR2bYc7/";
const SERVIDOR = { fichero: "server.1557528eac13.js", sha256: "1557528eac135e4e8950b67dd2ad452662a583cde8790d26f2190f609d6849b1" };
const MOTOR = {
  url: "https://cdn.jsdelivr.net/npm/@prisma/client@5.22.0/runtime/query_engine_bg.postgresql.wasm",
  sha256: "b8c2cab13e50491cec4ca2d16a20cd549f09449736ab2361ad53c0254a08bf91",
};

// deno-lint-ignore no-explicit-any
const MODULOS: Record<string, any> = {
  "fastify": fastify, "@fastify/cors": cors, "@fastify/jwt": jwt, "bcryptjs": bcrypt, "pg": pg,
  "@prisma/adapter-pg": adapter, "nodemailer": nodemailer, "web-push": webpush,
  "node:buffer": buffer, "node:crypto": crypto_, "node:dns": dns, "node:fs": fs, "node:http": http,
  "node:https": https, "node:net": net, "node:path": path, "node:process": process_, "node:zlib": zlib,
};

// deno-lint-ignore no-explicit-any
const g = globalThis as any;
// Buzón que envía los correos. Su contraseña no va aquí: se guarda desde la app (Gestión > Correo) en Supabase Vault.
// Supabase bloquea los puertos 25 y 587: hay que usar el 465, cifrado desde el principio.
const CORREO = { SMTP_HOST: "smtp.buzondecorreo.com", SMTP_PORT: "465", SMTP_SECURE: "true", SMTP_USER: "nusal@nutricionnusal.es", MAIL_FROM: "NUSAL <nusal@nutricionnusal.es>" };
g.__nusalEnv = { ...CORREO, ...Deno.env.toObject(), CORS_ORIGIN: ORIGEN_WEB };
delete g.__nusalEnv.SMTP_PASS; // solo cuenta la contraseña guardada desde la app, que se comprueba antes de guardarla
// Opcionales: sin ellos no hay IA. Solo se anotan los nombres, nunca los valores.
const sinPoner = ["GEMINI_API_KEY", "ANTHROPIC_API_KEY"].filter((n) => !g.__nusalEnv[n]);
if (sinPoner.length) console.warn("NUSAL: ajustes opcionales sin poner: " + sinPoner.join(", "));

async function descargar(url: string, huella: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`No se pudo descargar ${url.split("/").pop()} (${r.status}).`);
  const b = new Uint8Array(await r.arrayBuffer());
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (h !== huella) throw new Error(`${url.split("/").pop()} no es el fichero esperado.`);
  return b;
}

type Manejador = (req: Request) => Promise<Response>;
async function cargar(): Promise<Manejador> {
  const [motor, codigo] = await Promise.all([descargar(MOTOR.url, MOTOR.sha256), descargar(CARPETA + SERVIDOR.fichero, SERVIDOR.sha256)]);
  g.__nusalPrismaWasm = await WebAssembly.compile(motor);
  const modulo = { exports: {} as { handle?: Manejador } };
  const require = (n: string) => {
    if (!(n in MODULOS)) throw new Error("Módulo no previsto: " + n);
    return MODULOS[n];
  };
  new Function("module", "exports", "require", "process", "Buffer", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate",
    new TextDecoder().decode(codigo))(modulo, modulo.exports, require, process_, buffer.Buffer,
    timers.setTimeout, timers.clearTimeout, timers.setInterval, timers.clearInterval, timers.setImmediate, timers.clearImmediate);
  if (typeof modulo.exports.handle !== "function") throw new Error("El servidor no tiene punto de entrada.");
  console.log(`NUSAL: servidor ${SERVIDOR.fichero} cargado.`);
  return modulo.exports.handle;
}

let listo: Promise<Manejador> | null = null;

Deno.serve(async (req: Request) => {
  try {
    listo ??= cargar();
    return await (await listo)(req);
  } catch (e) {
    listo = null;
    console.error("NUSAL: no se pudo arrancar el servidor:", e);
    const h: Record<string, string> = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
    if (req.headers.get("origin") === ORIGEN_WEB) { h["access-control-allow-origin"] = ORIGEN_WEB; h["vary"] = "Origin"; }
    return new Response(JSON.stringify({ error: "El servidor está arrancando. Inténtalo de nuevo en unos segundos." }), { status: 503, headers: h });
  }
});
