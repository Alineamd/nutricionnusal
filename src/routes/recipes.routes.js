import { prisma } from '../db.js';

// Un paso de la preparación puede ser:
//  · texto simple (recetas antiguas): "Precalienta el horno a 200 °C."
//  · paso detallado: { texto, minutos?, consejo? }  → la paciente ve el tiempo y el consejo de cada paso
const STEP_SCHEMA = {
  anyOf: [
    { type: 'string', maxLength: 2000 },
    { type: 'object', additionalProperties: false, required: ['texto'], properties: {
      texto: { type: 'string', minLength: 1, maxLength: 2000 },
      minutos: { type: ['number', 'null'], minimum: 0, maximum: 1440 },
      consejo: { type: ['string', 'null'], maxLength: 500 },
    } },
  ],
};

const RECIPE_PROPS = {
  name: { type: 'string', minLength: 1, maxLength: 150 },
  calories: { type: ['number', 'string', 'null'] },
  prepTime: { type: ['string', 'number', 'null'] },
  servings: { type: ['number', 'string', 'null'] },
  ingredients: { type: 'array', maxItems: 80, items: { type: 'string', maxLength: 300 } },
  steps: { type: 'array', maxItems: 60, items: STEP_SCHEMA },
  source: { type: ['string', 'null'], maxLength: 500 },
  tags: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 40 } },
};

// Guarda siempre pasos limpios: sin vacíos, texto recortado, minutos enteros
export function normalizeSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.map((s) => {
    if (typeof s === 'string') return s.trim();
    if (!s || typeof s.texto !== 'string' || !s.texto.trim()) return null;
    const out = { texto: s.texto.trim() };
    const min = Number(s.minutos);
    if (Number.isFinite(min) && min > 0) out.minutos = Math.round(min);
    if (typeof s.consejo === 'string' && s.consejo.trim()) out.consejo = s.consejo.trim();
    return out;
  }).filter((s) => s && (typeof s === 'string' ? s : s.texto)).slice(0, 60);
}

export default async function recipesRoutes(fastify) {
  fastify.get('/recipes', { preHandler: [fastify.authenticate] }, async () => {
    return prisma.recipe.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' } });
  });

  fastify.post('/recipes', { preHandler: [fastify.requireStaff], schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: RECIPE_PROPS } } }, async (req, reply) => {
    const { name, calories, prepTime, servings, ingredients, steps, source, tags } = req.body || {};
    if (!name) return reply.code(400).send({ error: 'name requerido.' });
    return prisma.recipe.create({
      data: {
        name,
        calories: parseInt(calories, 10) || 0,
        prepTime: prepTime ? String(prepTime) : null,
        servings: parseInt(servings, 10) || 2,
        ingredients: ingredients || [],
        steps: normalizeSteps(steps),
        tags: tags || [],
        source: source || 'manual',
        clinicId: req.body.clinicId || null,
      },
    });
  });

  // Modificar una receta (antes los cambios solo se veían en pantalla y se perdían al recargar)
  fastify.put('/recipes/:id', { preHandler: [fastify.requireStaff], schema: {
    params: { type: 'object', required: ['id'], properties: { id: { type: 'string', maxLength: 64 } } },
    body: { type: 'object', additionalProperties: false, properties: RECIPE_PROPS },
  } }, async (req, reply) => {
    const current = await prisma.recipe.findUnique({ where: { id: req.params.id } });
    if (!current || !current.isActive) return reply.code(404).send({ error: 'Receta no encontrada.' });
    const b = req.body || {};
    const data = {};
    if (b.name !== undefined) data.name = b.name;
    if (b.calories !== undefined) data.calories = parseInt(b.calories, 10) || 0;
    if (b.prepTime !== undefined) data.prepTime = b.prepTime ? String(b.prepTime) : null;
    if (b.servings !== undefined) data.servings = parseInt(b.servings, 10) || 2;
    if (b.ingredients !== undefined) data.ingredients = b.ingredients;
    if (b.steps !== undefined) data.steps = normalizeSteps(b.steps);
    if (b.tags !== undefined) data.tags = b.tags;
    if (b.source !== undefined && b.source) data.source = b.source;
    return prisma.recipe.update({ where: { id: req.params.id }, data });
  });

  fastify.delete('/recipes/:id', { preHandler: [fastify.requireStaff] }, async (req) => {
    await prisma.recipe.update({ where: { id: req.params.id }, data: { isActive: false } });
    return { ok: true };
  });
}
