import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../db.js';
import { logAudit } from '../services/audit.js';
import { encJson, decJson } from '../services/fieldCrypto.js';
import { hitLimit } from '../plugins/security.js';
import { CAMPOS, limpiar, faltan, redactar, textoPlano } from '../data/contrato.data.js';

// ================================================================
// CONTRATO DE ENCARGO DE TRATAMIENTO (Gestión > Contrato)
//   borrador ──firma ALINEA (admin)──▶ pendiente_consulta ──firma la consulta (medico)──▶ firmado
// Con la primera firma se congela el texto. Un contrato firmado no se modifica: si algo
// cambia se prepara uno nuevo y el anterior se conserva.
// ================================================================
const PARTE = { admin: 'agencia', medico: 'consulta' };
const huellaDe = (texto) => crypto.createHash('sha256').update(textoPlano(texto), 'utf8').digest('hex');
const VACIO = { consulta: limpiar('consulta'), agencia: limpiar('agencia') };

const datosSchema = (parte) => ({
  type: 'object', additionalProperties: false,
  properties: Object.fromEntries(CAMPOS[parte].map((c) => [c.k, { type: 'string', maxLength: 200 }])),
});
// Firma dibujada: trazos [x,y,x,y…] en un recuadro de 600 × 200. Sin trazos = nombre escrito.
const trazoSchema = {
  type: 'array', maxItems: 60,
  items: { type: 'array', minItems: 2, maxItems: 1200, items: { type: 'integer', minimum: 0, maximum: 600 } },
};

function vista(row, role) {
  const datos = row ? decJson(row.datos) : VACIO;
  const estado = row?.estado || 'borrador';
  const texto = row?.texto ? decJson(row.texto) : redactar(datos);
  const huella = huellaDe(texto);
  return {
    id: row?.id || null, numero: row?.numero || 1, estado, parte: PARTE[role], campos: CAMPOS, datos, texto, huella,
    faltan: estado === 'borrador' ? faltan(datos) : [],
    integro: estado === 'borrador' || huella === row.huella, // el texto guardado sigue siendo el que se firmó
    firmas: { agencia: row?.firmaAgencia ? decJson(row.firmaAgencia) : null, consulta: row?.firmaConsulta ? decJson(row.firmaConsulta) : null },
    firmadoEl: row?.firmadoEl || null,
  };
}

const ultimo = () => prisma.contrato.findFirst({ orderBy: { numero: 'desc' } });
const CAMBIADO = { error: 'El contrato ha cambiado mientras lo tenías abierto. Vuelve a leerlo antes de seguir.', cambiado: true };

async function crear(numero, datos) {
  try { return await prisma.contrato.create({ data: { numero, datos: encJson(datos) } }); }
  catch (e) { if (e.code === 'P2002') return null; throw e; } // otra sesión lo creó a la vez
}

export default async function contratoRoutes(fastify) {
  const staff = { preHandler: [fastify.requireStaff] };
  const admin = { preHandler: [fastify.requireAdmin] };

  fastify.get('/contrato', staff, async (req) => {
    const filas = await prisma.contrato.findMany({ orderBy: { numero: 'desc' }, select: { id: true, numero: true, estado: true, firmadoEl: true } });
    const row = await ultimo();
    return { ...vista(row, req.user.role), anteriores: filas.filter((f) => f.id !== row?.id && f.estado === 'firmado') };
  });

  fastify.get('/contrato/:id', staff, async (req, reply) => {
    const row = await prisma.contrato.findUnique({ where: { id: req.params.id } });
    if (!row) return reply.code(404).send({ error: 'Contrato no encontrado.' });
    return vista(row, req.user.role);
  });

  // Datos de las partes. La doctora solo cambia los de la consulta.
  fastify.put('/contrato/datos', {
    ...staff,
    schema: { body: { type: 'object', additionalProperties: false, minProperties: 1, properties: { consulta: datosSchema('consulta'), agencia: datosSchema('agencia') } } },
  }, async (req, reply) => {
    if (req.body.agencia && req.user.role !== 'admin') return reply.code(403).send({ error: 'Los datos de ALINEA los rellena la administración.' });
    let row = await ultimo();
    if (!row) row = await crear(1, VACIO);
    if (!row) return reply.code(409).send(CAMBIADO);
    if (row.estado !== 'borrador') return reply.code(409).send({ error: 'El contrato ya tiene una firma y sus datos no se pueden cambiar.' });
    const datos = decJson(row.datos);
    for (const parte of ['consulta', 'agencia']) if (req.body[parte]) datos[parte] = limpiar(parte, { ...datos[parte], ...req.body[parte] });
    const r = await prisma.contrato.updateMany({ where: { id: row.id, estado: 'borrador', updatedAt: row.updatedAt }, data: { datos: encJson(datos) } });
    if (!r.count) return reply.code(409).send(CAMBIADO);
    await logAudit(req, 'contrato_datos', { targetType: 'contrato', targetId: row.id });
    return vista(await ultimo(), req.user.role);
  });

  fastify.post('/contrato/firmar', {
    ...staff,
    schema: { body: { type: 'object', additionalProperties: false, required: ['password', 'huella', 'acepta', 'trazo'], properties: {
      password: { type: 'string', minLength: 1, maxLength: 128 }, huella: { type: 'string', pattern: '^[0-9a-f]{64}$' }, acepta: { const: true }, trazo: trazoSchema,
    } } },
  }, async (req, reply) => {
    const parte = PARTE[req.user.role];
    const row = await ultimo();
    const v = vista(row, req.user.role);
    if (v.estado === 'firmado') return reply.code(409).send({ error: 'Este contrato ya está firmado.' });
    if (parte === 'agencia' && v.estado !== 'borrador') return reply.code(409).send({ error: 'ALINEA ya ha firmado. Falta la firma de la consulta.' });
    if (parte === 'consulta' && v.estado !== 'pendiente_consulta') return reply.code(409).send({ error: 'Todavía no se puede firmar: primero firma ALINEA.' });
    if (v.faltan.length) return reply.code(409).send({ error: 'Faltan datos en el contrato: ' + v.faltan.map((f) => f.nombre).join(', ') + '.' });
    if (!v.integro) return reply.code(409).send({ error: 'El texto guardado no coincide con el firmado. No firmes y avisa a ALINEA.' });
    if (req.body.huella !== v.huella) return reply.code(409).send(CAMBIADO); // solo se firma lo que se ha visto

    if (await hitLimit('contrato:' + req.user.id, 5, 15 * 60 * 1000)) return reply.code(429).send({ error: 'Demasiados intentos. Espera 15 minutos.' });
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!(await bcrypt.compare(req.body.password, user.passwordHash))) {
      await logAudit(req, 'contrato_firma_rechazada', { targetType: 'contrato', targetId: row.id });
      return reply.code(403).send({ error: 'La contraseña no es correcta.' });
    }

    const ahora = new Date();
    const d = v.datos[parte];
    const firma = encJson({
      nombre: d.representante, nif: d.representanteNif, cargo: d.cargo, trazo: req.body.trazo,
      cuenta: user.email, fecha: ahora.toISOString(), ip: req.ip || null,
      navegador: String(req.headers['user-agent'] || '').slice(0, 300), huella: v.huella,
    });
    const r = parte === 'agencia'
      ? await prisma.contrato.updateMany({ where: { id: row.id, estado: 'borrador', updatedAt: row.updatedAt }, data: { estado: 'pendiente_consulta', texto: encJson(v.texto), huella: v.huella, firmaAgencia: firma } })
      : await prisma.contrato.updateMany({ where: { id: row.id, estado: 'pendiente_consulta', updatedAt: row.updatedAt }, data: { estado: 'firmado', firmaConsulta: firma, firmadoEl: ahora } });
    if (!r.count) return reply.code(409).send(CAMBIADO);
    await logAudit(req, 'contrato_firmado_' + parte, { targetType: 'contrato', targetId: row.id, detail: 'SHA-256 ' + v.huella });
    return vista(await ultimo(), req.user.role);
  });

  // ALINEA retira su firma para corregir algo, solo si la consulta aún no ha firmado
  fastify.post('/contrato/retirar-firma', admin, async (req, reply) => {
    const row = await ultimo();
    const r = row ? await prisma.contrato.updateMany({ where: { id: row.id, estado: 'pendiente_consulta' }, data: { estado: 'borrador', texto: null, huella: null, firmaAgencia: null } }) : { count: 0 };
    if (!r.count) return reply.code(409).send({ error: 'No hay ninguna firma de ALINEA que se pueda retirar.' });
    await logAudit(req, 'contrato_firma_retirada', { targetType: 'contrato', targetId: row.id, detail: 'SHA-256 ' + row.huella });
    return vista(await ultimo(), req.user.role);
  });

  // Contrato nuevo cuando cambia algo (datos, proveedores, texto). El firmado se conserva.
  fastify.post('/contrato/nuevo', admin, async (req, reply) => {
    const row = await ultimo();
    if (row?.estado !== 'firmado') return reply.code(409).send({ error: 'Ya hay un contrato en preparación.' });
    const n = await crear(row.numero + 1, decJson(row.datos));
    if (!n) return reply.code(409).send(CAMBIADO);
    await logAudit(req, 'contrato_nuevo', { targetType: 'contrato', targetId: n.id });
    return vista(n, req.user.role);
  });
}
