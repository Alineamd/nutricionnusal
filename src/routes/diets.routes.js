import { prisma } from '../db.js';
import { logAudit } from '../services/audit.js';
import { sendPushToUser } from '../services/notifications.js';

// Convierte las filas de comidas en la estructura { days: { Lunes: { COMIDA: {...} } } }
function mealsToStructure(meals) {
  // Agrupa por semana (weekNumber) -> array de {dia:{tipo:comida}}
  const byWeek = {};
  for (const m of meals) {
    const w = m.weekNumber || 1;
    if (!byWeek[w]) byWeek[w] = {};
    if (!byWeek[w][m.dayName]) byWeek[w][m.dayName] = {};
    byWeek[w][m.dayName][m.mealType] = { name: m.mealName, cal: m.calories, ingredients: m.ingredients };
  }
  const nums = Object.keys(byWeek).map(Number).sort((a, b) => a - b);
  const weeks = nums.map((n) => byWeek[n]);
  return { weeks: weeks.length ? weeks : [{}], days: weeks[0] || {} };
}

export default async function dietsRoutes(fastify) {
  // Listar dietas con sus comidas y asignaciones
  // El personal ve todas; un paciente SOLO la dieta que tiene asignada (nunca las de otros pacientes)
  fastify.get('/diets', { preHandler: [fastify.authenticate] }, async (req) => {
    const staff = ['admin', 'medico'].includes(req.user.role);
    let where = { isActive: true };
    // Personal: dietas vigentes y preparadas en borrador. Paciente: SOLO la vigente (nunca un borrador)
    let asgWhere = { OR: [{ isCurrent: true }, { status: 'borrador' }] };
    if (!staff) {
      const me = await prisma.patient.findFirst({ where: { userId: req.user.id }, select: { id: true } });
      if (!me) return [];
      asgWhere = { isCurrent: true, patientId: me.id };
      where = { isActive: true, assignments: { some: asgWhere } };
    }
    const diets = await prisma.weeklyDiet.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { meals: true, assignments: { where: asgWhere } },
    });
    return diets.map((d) => ({
      id: d.id,
      name: d.name,
      desc: d.description,
      targetKcal: d.targetKcal,
      source: d.source,
      ...mealsToStructure(d.meals),
      numWeeks: (mealsToStructure(d.meals).weeks || [{}]).length,
      assignedTo: d.assignments.filter((a) => a.isCurrent && a.status !== 'borrador').map((a) => a.patientId),
      ...(staff ? { draftFor: d.assignments.filter((a) => a.status === 'borrador').map((a) => a.patientId) } : {}),
    }));
  });

  // Crear o actualizar una dieta completa (con sus comidas)
  fastify.post('/diets', { preHandler: [fastify.requireStaff], schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: { id: {}, name: { type: 'string', minLength: 1, maxLength: 150 }, desc: { type: ['string', 'null'], maxLength: 1000 }, targetKcal: { type: ['number', 'null'], minimum: 0, maximum: 6000 }, source: { type: ['string', 'null'], maxLength: 40 }, days: { type: ['object', 'null'] }, weeks: { type: ['array', 'null'], maxItems: 12 } } } } }, async (req, reply) => {
    const { id, name, desc, targetKcal, source, days, weeks } = req.body || {};
    if (!name) return reply.code(400).send({ error: 'name requerido.' });

    // Semanas: usa weeks[] si viene; si no, days como semana 1
    const weekList = (Array.isArray(weeks) && weeks.length) ? weeks : [days || {}];
    const mealRows = [];
    weekList.forEach((wk, wi) => {
      for (const [dayName, dayMeals] of Object.entries(wk || {})) {
        for (const [mealType, meal] of Object.entries(dayMeals)) {
          mealRows.push({
            weekNumber: wi + 1,
            dayName, mealType,
            mealName: meal.name,
            calories: meal.cal || 0,
            ingredients: meal.ingredients || [],
          });
        }
      }
    });

    let diet;
    if (id) {
      // Actualizar: borra comidas antiguas y reinserta
      await prisma.weeklyDietMeal.deleteMany({ where: { weeklyDietId: id } });
      diet = await prisma.weeklyDiet.update({
        where: { id },
        data: {
          name, description: desc, targetKcal: targetKcal || null, source: source || 'manual',
          meals: { create: mealRows },
        },
        include: { meals: true },
      });
    } else {
      diet = await prisma.weeklyDiet.create({
        data: {
          name, description: desc, targetKcal: targetKcal || null, source: source || 'manual',
          clinicId: req.body.clinicId || null,
          meals: { create: mealRows },
        },
        include: { meals: true },
      });
    }

    return { id: diet.id, name: diet.name, desc: diet.description, ...mealsToStructure(diet.meals) };
  });

  // Borrar
  fastify.delete('/diets/:id', { preHandler: [fastify.requireStaff] }, async (req) => {
    await prisma.weeklyDiet.update({ where: { id: req.params.id }, data: { isActive: false } });
    return { ok: true };
  });

  // Asignar dieta a paciente.
  //   draft: true  → se guarda PREPARADA (borrador): el paciente sigue viendo su dieta anterior
  //                  hasta que la profesional la envíe (POST /patients/:patientId/diet/send).
  //   draft: false → se envía ya (comportamiento de siempre).
  // Cada paciente tiene como mucho una dieta en borrador: preparar otra sustituye a la anterior.
  fastify.post('/diets/:id/assign', { preHandler: [fastify.requireStaff], schema: { body: { type: 'object', required: ['patientId'], additionalProperties: false, properties: { patientId: { type: 'string', maxLength: 60 }, draft: { type: 'boolean' } } } } }, async (req, reply) => {
    const { patientId, draft } = req.body || {};
    if (!patientId) return reply.code(400).send({ error: 'patientId requerido.' });
    const diet = await prisma.weeklyDiet.findFirst({ where: { id: req.params.id, isActive: true }, select: { id: true } });
    if (!diet) return reply.code(404).send({ error: 'Dieta no encontrada.' });
    const patient = await prisma.patient.findUnique({ where: { id: patientId }, select: { id: true } });
    if (!patient) return reply.code(404).send({ error: 'Paciente no encontrado.' });

    await prisma.$transaction(async (tx) => {
      // Un borrador anterior de este paciente deja de tener sentido (se prepara o se envía otra)
      await tx.patientDietAssignment.deleteMany({ where: { patientId, status: 'borrador' } });
      if (draft) {
        await tx.patientDietAssignment.create({
          data: { patientId, weeklyDietId: diet.id, isCurrent: false, status: 'borrador' },
        });
      } else {
        await tx.patientDietAssignment.updateMany({ where: { patientId, isCurrent: true }, data: { isCurrent: false } });
        await tx.shoppingList.deleteMany({ where: { patientId } }); // dieta nueva, cesta nueva
        await tx.patientDietAssignment.create({
          data: { patientId, weeklyDietId: diet.id, isCurrent: true, status: 'enviada', sentAt: new Date() },
        });
      }
    });
    await logAudit(req, draft ? 'preparar_dieta' : 'enviar_dieta', { targetType: 'patient', targetId: patientId, detail: 'dieta ' + diet.id });
    return { ok: true, draft: !!draft };
  });

  // Enviar al paciente la dieta que tenía preparada: desde este momento la ve (y deja de ver la anterior)
  fastify.post('/patients/:patientId/diet/send', { preHandler: [fastify.requireStaff] }, async (req, reply) => {
    const { patientId } = req.params;
    const pending = await prisma.patientDietAssignment.findFirst({
      where: { patientId, status: 'borrador', weeklyDiet: { isActive: true } },
      orderBy: { startDate: 'desc' },
    });
    if (!pending) return reply.code(404).send({ error: 'Este paciente no tiene ninguna dieta preparada para enviar.' });
    const now = new Date();
    await prisma.$transaction([
      prisma.patientDietAssignment.updateMany({ where: { patientId, isCurrent: true }, data: { isCurrent: false } }),
      prisma.shoppingList.deleteMany({ where: { patientId } }), // dieta nueva, cesta nueva
      prisma.patientDietAssignment.update({ where: { id: pending.id }, data: { isCurrent: true, status: 'enviada', startDate: now, sentAt: now } }),
      prisma.patientDietAssignment.deleteMany({ where: { patientId, status: 'borrador', id: { not: pending.id } } }),
    ]);
    await logAudit(req, 'enviar_dieta', { targetType: 'patient', targetId: patientId, detail: 'dieta ' + pending.weeklyDietId });
    // Aviso en el móvil del paciente (si lo tiene activado). Si falla, la dieta ya está enviada igualmente.
    try {
      const p = await prisma.patient.findUnique({ where: { id: patientId }, select: { userId: true } });
      if (p?.userId) await sendPushToUser(p.userId, { title: 'Tu nueva dieta ya está lista', body: 'Tu nutricionista te ha enviado tu nueva dieta. Ábrela en la app.', tag: 'dieta-' + patientId, url: '/' });
    } catch (e) { /* el aviso es opcional */ }
    return { ok: true, dietId: pending.weeklyDietId };
  });

  // Descartar la dieta preparada (el paciente no llega a verla; la dieta sigue en la biblioteca)
  fastify.delete('/patients/:patientId/diet/draft', { preHandler: [fastify.requireStaff] }, async (req) => {
    await prisma.patientDietAssignment.deleteMany({ where: { patientId: req.params.patientId, status: 'borrador' } });
    return { ok: true };
  });
}
