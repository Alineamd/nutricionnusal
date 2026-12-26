// ================================================================
// Tareas de IA que tardan más de lo que deja una petición normal
// (buscar recetas, detallarlas o generar/importar dietas puede llevar 20-90 s y
// las funciones normales de Netlify cortan a los 10 s).
// · En Netlify: el estado se guarda en Netlify Blobs (UE) y el trabajo lo hace
//   una función en segundo plano (netlify/functions/ia-background.mjs).
// · En Supabase: el estado va a Supabase Storage y el trabajo sigue en la misma función tras responder.
// · En un servidor propio: el trabajo corre en el mismo proceso y el estado en memoria.
// ================================================================
import crypto from 'node:crypto';
import { onSupabase, getStore as supabaseStore } from './supabaseStorage.js';

const useBlobs = () => process.env.NUSAL_SERVERLESS === '1';
const mem = new Map();
const TTL_MS = 2 * 3600 * 1000;

async function store() {
  if (onSupabase()) return supabaseStore({ prefix: 'ia/' });
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: 'nusal-ia', region: process.env.BACKUP_BLOBS_REGION || 'eu-central-1', consistency: 'strong' });
}

export function newJobId() { return crypto.randomUUID(); }

// Firma para que solo nuestra API pueda lanzar la función en segundo plano
export function jobSignature(jobId) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET || 'solo-desarrollo-local').update('receta-ia:' + jobId).digest('hex');
}
export function validSignature(jobId, sig) {
  const a = Buffer.from(jobSignature(jobId)); const b = Buffer.from(String(sig || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function saveJob(id, data) {
  const val = { ...data, updatedAt: Date.now() };
  if (useBlobs()) { await (await store()).setJSON(id, val); return; }
  mem.set(id, val);
  for (const [k, v] of mem) if (Date.now() - v.updatedAt > TTL_MS) mem.delete(k);
}

export async function getJob(id) {
  if (useBlobs()) return (await (await store()).get(id, { type: 'json' })) || null;
  return mem.get(id) || null;
}

export async function deleteJob(id) {
  if (useBlobs()) { await (await store()).delete(id).catch(() => {}); return; }
  mem.delete(id);
}

// En Supabase, borra los resultados que ya nadie va a recoger (en memoria se limpian solos)
export async function cleanupJobs() {
  if (!onSupabase()) return 0;
  const s = await store();
  const old = (await s.list()).blobs.filter((b) => Date.now() - new Date(b.metadata.createdAt).getTime() > TTL_MS);
  for (const b of old) await s.delete(b.key);
  return old.length;
}

// ── El trabajo en sí: buscar recetas reales, adaptar una y pasarla por el Tribunal ──
export async function runRecipeSearchJob(jobId, input) {
  // Con GEMINI_API_KEY la búsqueda va por Gemini (gratis, solo criterios genéricos); si no, por Claude
  const gemini = !!process.env.GEMINI_API_KEY;
  const search = gemini ? (await import('./gemini.js')).searchRecipeWithGemini : (await import('./claude.js')).searchRecipeWithAI;
  const { tribunalRecipe, tribunalSteps } = await import('./guardrails.js');
  const { logAiUsage } = await import('./costs.js');
  const t0 = Date.now();
  const job = (await getJob(jobId)) || {};
  try {
    const { recipe, usage, model } = await search(input);
    const v1 = tribunalRecipe(recipe, { patient: input.patient });
    const v2 = tribunalSteps(recipe.steps, { patient: input.patient });
    const approved = v1.approved && v2.approved;
    const costUsd = await logAiUsage({ endpoint: '/ai/recipe/search', model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, latencyMs: Date.now() - t0, approved, webSearches: gemini ? 0 : usage.web_search_requests });
    if (!approved) {
      await saveJob(jobId, { ...job, status: 'error', error: 'La receta encontrada no pasó la revisión automática (' + [...v1.violations, ...v2.violations].join('; ') + '). Prueba otra vez o cambia la búsqueda.' });
      return;
    }
    await saveJob(jobId, { ...job, status: 'lista', recipe, _meta: { costeUsd: Math.round(costUsd * 10000) / 10000, busquedas: usage.web_search_requests, ia: gemini ? 'gemini' : 'claude' } });
  } catch (err) {
    console.error('NUSAL: búsqueda de receta', err);
    await logAiUsage({ endpoint: '/ai/recipe/search', model: 'error', inputTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, approved: false });
    const cupo = /cupo gratuito/.test(err?.message || '');
    await saveJob(jobId, { ...job, status: 'error', error: cupo ? err.message : 'La IA no pudo buscar la receta. Prueba otra vez.' });
  }
}

// ── Detallar la preparación paso a paso de una receta (20-40 s con la IA) ──
export async function runStepsJob(jobId, input) {
  const { detailRecipeStepsWithAI } = await import('./claude.js');
  const { tribunalSteps } = await import('./guardrails.js');
  const { logAiUsage } = await import('./costs.js');
  const { normalizeSteps } = await import('../routes/recipes.routes.js');
  const t0 = Date.now();
  const job = (await getJob(jobId)) || {};
  try {
    const { steps, usage, model } = await detailRecipeStepsWithAI(input);
    const clean = normalizeSteps(steps).map((x) => (typeof x === 'string' ? { texto: x } : x));
    const verdict = tribunalSteps(clean);
    const costUsd = await logAiUsage({ endpoint: '/ai/recipe/steps', model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, latencyMs: Date.now() - t0, approved: verdict.approved });
    if (!verdict.approved) { await saveJob(jobId, { ...job, status: 'error', error: 'La preparación generada no pasó la revisión automática. Prueba otra vez.' }); return; }
    await saveJob(jobId, { ...job, status: 'lista', steps: clean, _meta: { costeUsd: Math.round(costUsd * 10000) / 10000 } });
  } catch (err) {
    console.error('NUSAL: detallar receta', err);
    await logAiUsage({ endpoint: '/ai/recipe/steps', model: 'error', inputTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, approved: false });
    await saveJob(jobId, { ...job, status: 'error', error: 'La IA no pudo detallar la receta. Prueba otra vez.' });
  }
}

function ageFrom(birthDate) {
  if (!birthDate) return 40;
  return Math.floor((Date.now() - new Date(birthDate).getTime()) / (365.25 * 24 * 3600 * 1000));
}

// ── Dieta semanal con IA: Tribunal + coste + 1 reintento si es condenada ──
export async function runDietJob(jobId, input) {
  const { prisma } = await import('../db.js');
  const { calcTargetKcal } = await import('./dietEngine.js');
  const { generateDietWithAI } = await import('./claude.js');
  const { tribunalDiet } = await import('./guardrails.js');
  const { logAiUsage } = await import('./costs.js');
  const job = (await getJob(jobId)) || {};
  const fail = (error, extra = {}) => saveJob(jobId, { ...job, status: 'error', error, ...extra });
  try {
    const { patientId, targetKcal } = input || {};
    const patient = patientId ? await prisma.patient.findUnique({ where: { id: patientId } }) : null;
    const mealBank = await prisma.mealBank.findMany();
    let kcal = targetKcal;
    if (!kcal && patient?.currentWeight && patient?.heightCm) {
      kcal = calcTargetKcal({ sex: patient.sex || 'F', weightKg: patient.currentWeight, heightCm: patient.heightCm, age: ageFrom(patient.birthDate), activityLevel: patient.activityLevel || 1.2, goal: patient.goal || 'perder' });
    }
    kcal = kcal || 2000;
    let lastVerdict = null;
    for (let i = 1; i <= 2; i++) {
      const t0 = Date.now();
      try {
        const { diet, usage, model } = await generateDietWithAI({ patient: patient || {}, targetKcal: kcal, mealBank });
        const verdict = tribunalDiet(diet, { targetKcal: kcal, patient });
        const costUsd = await logAiUsage({ endpoint: '/ai/diet/generate', model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, latencyMs: Date.now() - t0, approved: verdict.approved });
        if (verdict.approved) {
          await saveJob(jobId, { ...job, status: 'lista', diet: { targetKcal: kcal, ...diet, _meta: { costeUsd: Math.round(costUsd * 10000) / 10000, intento: i, tribunal: 'aprobada' } } });
          return;
        }
        lastVerdict = verdict;
        console.warn('NUSAL: el Tribunal condenó la dieta (intento ' + i + ')', JSON.stringify(verdict));
      } catch (err) {
        console.error('NUSAL: dieta con IA', err);
        await logAiUsage({ endpoint: '/ai/diet/generate', model: 'error', inputTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, approved: false });
        if (i === 2) { await fail('La IA no pudo generar la dieta.'); return; }
      }
    }
    await fail('El Tribunal de Guardrails rechazó la dieta generada.', { violaciones: lastVerdict?.violations || [] });
  } catch (err) {
    console.error('NUSAL: dieta con IA', err);
    await fail('La IA no pudo generar la dieta.');
  }
}

// ── Interpretar con IA el texto de una dieta importada (PDF / Word / Excel) ──
export async function runDietImportJob(jobId, input) {
  const { extractDietFromTextWithAI } = await import('./claude.js');
  const { normalizeImportedDiet } = await import('./dietImport.js');
  const { logAiUsage } = await import('./costs.js');
  const job = (await getJob(jobId)) || {};
  const t0 = Date.now();
  try {
    const { diet, usage, model } = await extractDietFromTextWithAI({ text: input.text, fileName: input.fileName || '' });
    const clean = normalizeImportedDiet(diet);
    const costUsd = await logAiUsage({ endpoint: '/ai/diet/import', model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, latencyMs: Date.now() - t0 });
    if (!clean.weeks.length) { await saveJob(jobId, { ...job, status: 'error', error: 'No se encontró ninguna dieta en el documento.' }); return; }
    await saveJob(jobId, { ...job, status: 'lista', diet: { ...clean, _meta: { costeUsd: Math.round(costUsd * 10000) / 10000, motor: 'ia' } } });
  } catch (err) {
    console.error('NUSAL: importar dieta con IA', err);
    await saveJob(jobId, { ...job, status: 'error', error: 'La IA no pudo interpretar el documento.' });
  }
}

export const JOB_RUNNERS = { buscar: runRecipeSearchJob, pasos: runStepsJob, dieta: runDietJob, importar: runDietImportJob };
