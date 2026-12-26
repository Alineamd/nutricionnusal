import { prisma } from '../db.js';
import { logAudit } from '../services/audit.js';
import { hitLimit } from '../plugins/security.js';
import { createMailer, mailReady, sendEmail } from '../services/notifications.js';
import { saveMailPassword, vaultMail } from '../services/mailSettings.js';

const TEST_HTML = '<p>Este es un correo de prueba de NUSAL.</p><p>Si lo estás leyendo, la app ya puede enviar los códigos de recuperación y los avisos.</p>';

// Correo que envía la app: solo la cuenta de administración, y la contraseña nunca se devuelve
export default async function mailRoutes(fastify) {
  const me = (req) => prisma.user.findUnique({ where: { id: req.user.id }, select: { email: true } });

  fastify.get('/admin/correo', { preHandler: [fastify.requireAdmin] }, async (req) => ({
    remitente: process.env.SMTP_USER || null, editable: vaultMail(), configurado: await mailReady(), prueba: (await me(req))?.email || null,
  }));

  fastify.put('/admin/correo', {
    preHandler: [fastify.requireAdmin],
    schema: { body: { type: 'object', required: ['password'], additionalProperties: false, properties: { password: { type: 'string', minLength: 1, maxLength: 200 } } } },
  }, async (req, reply) => {
    if (!vaultMail()) return reply.code(409).send({ error: 'El correo se configura en el servidor.' });
    if (await hitLimit('correo:' + req.user.id, 6, 15 * 60 * 1000)) return reply.code(429).send({ error: 'Demasiados intentos. Espera 15 minutos.' });
    // Solo se guarda si el servidor de correo la acepta
    try { await createMailer(req.body.password).verify(); }
    catch (e) {
      fastify.log.warn('Correo: no se pudo comprobar el buzón (' + (e.code || 'sin código') + ' ' + (e.responseCode || '') + ')');
      return e.code === 'EAUTH'
        ? reply.code(400).send({ error: 'El servidor de correo no acepta esa contraseña para ' + process.env.SMTP_USER + '.' })
        : reply.code(502).send({ error: 'No se pudo conectar con el servidor de correo. Inténtalo de nuevo en unos minutos.' });
    }
    await saveMailPassword(req.body.password);
    await logAudit(req, 'correo_configurado');
    const to = (await me(req))?.email;
    return { ok: true, prueba: to, enviado: await sendEmail(to, 'Correo de prueba de NUSAL', TEST_HTML) };
  });
}
