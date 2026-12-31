import { prisma } from '../db.js';
import { logAudit } from '../services/audit.js';
import { buildShoppingList } from '../services/shoppingList.js';

function mealsToStructure(meals) {
  const days = {};
  for (const m of meals) {
    if (!days[m.dayName]) days[m.dayName] = {};
    days[m.dayName][m.mealType] = { name: m.mealName, cal: m.calories, ingredients: m.ingredients };
  }
  return { days };
}

export default async function shoppingRoutes(fastify) {
  // Guarda la cesta retocada por la profesional (sustituye a la anterior). items: null = volver a la de la dieta
  fastify.put('/patients/:id/shopping-list', {
    preHandler: [fastify.requireStaff],
    schema: { body: { type: 'object', required: ['items', 'dietId'], additionalProperties: false, properties: {
      dietId: { type: ['string', 'null'], maxLength: 60 },
      items: { type: ['array', 'null'], maxItems: 400, items: { type: 'object', required: ['n'], additionalProperties: false, properties: { n: { type: 'string', minLength: 1, maxLength: 200 }, cat: { type: 'string', maxLength: 40 } } } },
    } } },
  }, async (req, reply) => {
    const patientId = req.params.id;
    const { items, dietId } = req.body;
    const patient = await prisma.patient.findUnique({ where: { id: patientId }, select: { archivedAt: true } });
    if (!patient) return reply.code(404).send({ error: 'Paciente no encontrado.' });
    if (patient.archivedAt) return reply.code(409).send({ error: 'Este paciente está dado de baja.' });
    const actual = await prisma.patientDietAssignment.findFirst({ where: { patientId, isCurrent: true }, orderBy: { startDate: 'desc' }, select: { weeklyDietId: true } });
    const vigente = actual?.weeklyDietId || null;
    if (vigente !== (dietId || null)) return reply.code(409).send({ error: 'La dieta del paciente ha cambiado. Vuelve a abrir su ficha.' });
    await prisma.$transaction([
      prisma.shoppingList.deleteMany({ where: { patientId } }),
      ...(items ? [prisma.shoppingList.create({ data: { patientId, weeklyDietId: vigente, items: { create: items.map((i) => ({ name: i.n, category: i.cat || 'Otros' })) } } })] : []),
    ]);
    await logAudit(req, 'editar_cesta', { targetType: 'patient', targetId: patientId });
    return { ok: true };
  });

  // Genera (y guarda) la lista de la compra de un paciente a partir de su dieta actual
  fastify.get('/patients/:id/shopping-list', { preHandler: [fastify.authenticate] }, async (req, reply) => {
    // Solo el propio paciente o el personal clínico
    const patient = await prisma.patient.findUnique({ where: { id: req.params.id } });
    if (!patient) return reply.code(404).send({ error: 'Paciente no encontrado.' });
    if (!['admin','medico'].includes(req.user.role) && patient.userId !== req.user.id) {
      return reply.code(403).send({ error: 'No autorizado.' });
    }
    const assignment = await prisma.patientDietAssignment.findFirst({
      where: { patientId: req.params.id, isCurrent: true },
      include: { weeklyDiet: { include: { meals: true } } },
    });
    if (!assignment) return { items: [], message: 'El paciente no tiene dieta asignada.' };

    const diet = mealsToStructure(assignment.weeklyDiet.meals);
    const items = buildShoppingList(diet, []);
    return { dietName: assignment.weeklyDiet.name, items };
  });
}
