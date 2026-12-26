// ================================================================
// CONTRASEÑA DEL BUZÓN DE CORREO (solo en Supabase)
// La escribe la cuenta de administración en Gestión > Correo y se guarda cifrada en
// Supabase Vault. Nunca se devuelve a la app ni se escribe en los registros.
// ================================================================
import { prisma } from '../db.js';

const NAME = 'nusal_smtp_pass';
const TTL_MS = 30 * 1000; // otras instancias ven un cambio como mucho en 30 segundos
let cache = { at: 0, pass: '' };

export const vaultMail = () => process.env.NUSAL_RUNTIME === 'supabase' && !!process.env.SMTP_HOST && !!process.env.SMTP_USER && !process.env.SMTP_PASS;

export async function readMailPassword() {
  if (Date.now() - cache.at < TTL_MS) return cache.pass;
  const rows = await prisma.$queryRaw`select decrypted_secret as v from vault.decrypted_secrets where name = ${NAME}`;
  cache = { at: Date.now(), pass: rows[0]?.v || '' };
  return cache.pass;
}

export async function saveMailPassword(pass) {
  const rows = await prisma.$queryRaw`select id::text as id from vault.secrets where name = ${NAME}`;
  if (rows.length) await prisma.$queryRaw`select vault.update_secret(${rows[0].id}::uuid, ${pass}::text)::text as r`;
  else await prisma.$queryRaw`select vault.create_secret(${pass}::text, ${NAME}::text, 'NUSAL: contraseña del buzón que envía los correos')::text as r`;
  cache = { at: Date.now(), pass };
}
