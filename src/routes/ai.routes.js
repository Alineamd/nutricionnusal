import { prisma } from '../db.js';
import { calcTargetKcal, generateWeeklyDiet } from '../services/dietEngine.js';
import { generateRecipeWithAI } from '../services/claude.js';
import { tribunalRecipe } from '../services/guardrails.js';
import { newJobId, saveJob, getJob, jobSignature, JOB_RUNNERS } from '../services/aiJobs.js';
import { logAiUsage } from '../services/costs.js';
import { onSupabase } from '../services/supabaseStorage.js';

function ageFrom(birthDate) {
  if (!birthDate) return 40;
  return Math.floor((Date.now() - new Date(birthDate).getTime()) / (365.25 * 24 * 3600 * 1000));
}


// Sin clave de IA no se intenta nada (la app usa entonces su motor propio); así no se registran errores como coste
async function requireAI(req, reply) {
  if (!process.env.ANTHROPIC_API_KEY) return reply.code(503).send({ error: 'La IA no está configurada en el servidor.', ia: false });
}
// Buscar recetas en internet funciona con Gemini (gratis) o con Claude
async function requireSearchAI(req, reply) {
  if (!process.env.GEMINI_API_KEY && !process.env.ANTHROPIC_API_KEY) return reply.code(503).send({ error: 'La IA no está configurada en el servidor.', ia: false });
}

// Lanza una tarea larga de IA: en Netlify, en la función en segundo plano; en un servidor propio, en el mismo proceso
async function startJob(fastify, req, reply, kind, input) {
  const jobId = newJobId();
  await saveJob(jobId, { kind, status: 'buscando', userId: req.user.id, createdAt: Date.now() });
  if (onSupabase()) {
    // La función responde ya y Supabase la mantiene viva hasta que termine la tarea
    globalThis.EdgeRuntime.waitUntil(JOB_RUNNERS[kind](jobId, input));
  } else if (process.env.NUSAL_SERVERLESS === '1') {
    const base = process.env.URL || process.env.DEPLOY_PRIME_URL;
    try {
      const r = await fetch(base + '/.netlify/functions/ia-background', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-nusal-firma': jobSignature(jobId) },
        body: JSON.stringify({ jobId, input }),
      });
      if (r.status !== 202 && !r.ok) throw new Error('HTTP ' + r.status);
    } catch (err) {
      fastify.log.error(err);
      await saveJob(jobId, { kind, status: 'error', userId: req.user.id, error: 'No se pudo iniciar la tarea.' });
      return reply.code(502).send({ error: 'No se pudo iniciar la IA. Prueba otra vez.' });
    }
  } else {
    JOB_RUNNERS[kind](jobId, input); // sin esperar
  }
  return reply.code(202).send({ jobId });
}

export default async function aiRoutes(fastify) {
  // ── Motor por reglas (sin coste de IA) ──
  fastify.post('/ai/diet/rules', {
    preHandler: [fastify.requireStaff],
    schema: { body: { type: 'object', properties: {
      patientId: { type: 'string', maxLength: 64 },
      targetKcal: { type: 'integer', minimum: 800, maximum: 5000 },
    }, additionalProperties: false } },
  }, async (req) => {
    const { patientId, targetKcal } = req.body || {};
    const patient = patientId ? await prisma.patient.findUnique({ where: { id: patientId } }) : null;
    let kcal = targetKcal;
    if (!kcal && patient?.currentWeight && patient?.heightCm) {
      kcal = calcTargetKcal({ sex: patient.sex || 'F', weightKg: patient.currentWeight, heightCm: patient.heightCm, age: ageFrom(patient.birthDate), activityLevel: patient.activityLevel || 1.2, goal: patient.goal || 'perder' });
    }
    kcal = kcal || 2000;
    const mealBank = await prisma.mealBank.findMany();
    return generateWeeklyDiet({ mealBank, patient: { allergies: patient?.allergies || [], dislikes: patient?.dislikes || [] }, targetKcal: kcal });
  });

  // ── Dieta con IA (tarda: en segundo plano → { jobId }). Tribunal + coste + 1 reintento en aiJobs.js ──
  fastify.post('/ai/diet/generate', {
    preHandler: [fastify.requireStaff, requireAI],
    schema: { body: { type: 'object', properties: {
      patientId: { type: 'string', maxLength: 64 },
      targetKcal: { type: 'integer', minimum: 800, maximum: 5000 },
    }, additionalProperties: false } },
  }, async (req, reply) => startJob(fastify, req, reply, 'dieta', { patientId: req.body?.patientId || null, targetKcal: req.body?.targetKcal || null }));

  // ── Receta con IA: Tribunal + coste ──
  fastify.post('/ai/recipe/generate', {
    preHandler: [fastify.requireStaff, requireAI],
    schema: { body: { type: 'object', required: ['query'], properties: {
      query: { type: 'string', minLength: 2, maxLength: 120 },
      patientId: { type: 'string', maxLength: 64 },
    }, additionalProperties: false } },
  }, async (req, reply) => {
    const { query, patientId } = req.body;
    const patient = patientId ? await prisma.patient.findUnique({ where: { id: patientId } }) : null;
    const t0 = Date.now();
    try {
      const { recipe, usage, model } = await generateRecipeWithAI({ query, patient });
      const verdict = tribunalRecipe(recipe, { patient });
      const costUsd = await logAiUsage({ endpoint: '/ai/recipe/generate', model, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, latencyMs: Date.now() - t0, approved: verdict.approved });
      if (!verdict.approved) {
        return reply.code(422).send({ error: 'El Tribunal rechazó la receta.', violaciones: verdict.violations });
      }
      return { ...recipe, _meta: { costeUsd: Math.round(costUsd * 10000) / 10000, tribunal: 'aprobada' } };
    } catch (err) {
      fastify.log.error(err);
      return reply.code(502).send({ error: 'La IA no pudo generar la receta.', detail: err.message });
    }
  });

  // ── Buscar recetas reales en internet y adaptar una (tarda: se hace en segundo plano) ──
  // 1) POST /ai/recipe/search → { jobId }   2) GET /ai/recipe/job/:id hasta que status = lista | error
  fastify.post('/ai/recipe/search', {
    preHandler: [fastify.requireStaff, requireSearchAI],
    schema: { body: { type: 'object', required: ['query'], additionalProperties: false, properties: {
      query: { type: 'string', minLength: 2, maxLength: 120 },
      needs: { type: 'string', maxLength: 400 },
      patientId: { type: 'string', maxLength: 64 },
      targetKcal: { type: 'integer', minimum: 100, maximum: 2000 },
    } } },
  }, async (req, reply) => {
    const { query, needs, patientId, targetKcal } = req.body;
    const p = patientId ? await prisma.patient.findUnique({ where: { id: patientId } }) : null;
    // A la IA solo le llegan las restricciones, nunca datos que identifiquen a la paciente
    const patient = p ? { allergies: p.allergies || [], dislikes: p.dislikes || [], dietType: p.dietType || null, goal: p.goal || null } : null;
    const input = { query, needs: needs || '', patient, targetKcal: targetKcal || null };
    return startJob(fastify, req, reply, 'buscar', input);
  });

  const jobRoute = {
    preHandler: [fastify.requireStaff],
    schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[0-9a-f-]{36}$' } } } },
    handler: async (req, reply) => {
    const job = await getJob(req.params.id);
    if (!job || job.userId !== req.user.id) return reply.code(404).send({ error: 'Tarea no encontrada.' });
    const { userId, ...rest } = job;
    return rest;
    },
  };
  // Estado de una tarea de IA en segundo plano (solo la ve quien la lanzó)
  fastify.get('/ai/job/:id', jobRoute);
  fastify.get('/ai/recipe/job/:id', jobRoute);

  // ── Detallar la preparación paso a paso (la médico la revisa antes de guardar). Tarea en segundo plano: → { jobId } ──
  fastify.post('/ai/recipe/steps', {
    preHandler: [fastify.requireStaff, requireAI],
    schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: {
      name: { type: 'string', minLength: 2, maxLength: 150 },
      ingredients: { type: 'array', maxItems: 80, items: { type: 'string', maxLength: 300 } },
      servings: { type: ['number', 'string', 'null'] },
      time: { type: ['string', 'null'], maxLength: 40 },
      steps: { type: 'array', maxItems: 60, items: { anyOf: [{ type: 'string', maxLength: 2000 }, { type: 'object' }] } },
    } } },
  }, async (req, reply) => startJob(fastify, req, reply, 'pasos', req.body));

  // ── Importar una dieta desde el texto de un PDF / Word / Excel (en segundo plano → { jobId }) ──
  fastify.post('/ai/diet/import', {
    preHandler: [fastify.requireStaff, requireAI],
    schema: { body: { type: 'object', required: ['text'], properties: {
      text: { type: 'string', minLength: 20, maxLength: 60000 },
      fileName: { type: 'string', maxLength: 200 },
    }, additionalProperties: false } },
  }, async (req, reply) => startJob(fastify, req, reply, 'importar', { text: req.body.text, fileName: req.body.fileName || '' }));
}
