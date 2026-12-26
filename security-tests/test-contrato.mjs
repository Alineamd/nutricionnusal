// Prueba del contrato de encargo (firma, orden, permisos y conservación).
// Necesita una base de datos VACÍA y local: borra la tabla Contrato y crea cuentas de prueba.
// Uso: DATABASE_URL=postgresql://…@localhost:5432/pruebas npm run test:contrato
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) { console.error('Solo se ejecuta contra una base de datos local de pruebas.'); process.exit(1); }
process.env.JWT_SECRET ||= 'secreto-de-pruebas-de-mas-de-24-caracteres';
process.env.FIELD_ENCRYPTION_KEY ||= 'clave-de-pruebas-de-mas-de-24-caracteres';
const { buildApp } = await import('../src/app.js');
const { prisma, closeDb } = await import('../src/db.js');
const { encJson, decJson } = await import('../src/services/fieldCrypto.js');
const app = await buildApp({ serverless: true });

await prisma.contrato.deleteMany();
const token = {};
for (const role of ['admin', 'medico', 'patient']) {
  const email = `contrato-${role}@pruebas.local`; const passwordHash = await bcrypt.hash('clave-' + role, 4);
  const u = await prisma.user.upsert({ where: { email }, create: { email, passwordHash, role, fullName: role }, update: { passwordHash } });
  token[role] = app.jwt.sign({ id: u.id, role });
}
const call = async (role, method, url, payload) => {
  const r = await app.inject({ method, url: '/contrato' + url, payload, headers: role ? { authorization: 'Bearer ' + token[role] } : {} });
  return { code: r.statusCode, ...r.json() };
};
const firmar = (role, huella, extra = {}) => call(role, 'POST', '/firmar', { password: 'clave-' + role, huella, acepta: true, trazo: [[10, 20, 30, 40]], ...extra });
const persona = (n) => ({ titular: n, nif: 'X0000000X', domicilio: 'Calle de prueba 1', email: 'a@b.es', representante: 'Persona ' + n, representanteNif: '00000000T', cargo: 'Administración' });
let n = 0; const ok = (t) => { n++; console.log('✅ ' + t); };

for (const [m, u, b] of [['GET', ''], ['PUT', '/datos', { consulta: {} }], ['POST', '/firmar', { password: 'x', huella: 'a'.repeat(64), acepta: true, trazo: [] }], ['POST', '/retirar-firma', {}], ['POST', '/nuevo', {}]]) {
  assert.equal((await call(null, m, u, b)).code, 401);
  assert.equal((await call('patient', m, u, b)).code, 403);
}
assert.equal(await prisma.contrato.count(), 0); ok('Sin sesión o como paciente no se lee ni se cambia nada');

let c = await call('medico', 'GET', '');
assert.equal(c.estado, 'borrador'); assert.equal(c.faltan.length, 14);
assert.equal((await call('medico', 'PUT', '/datos', { agencia: persona('Z') })).code, 403);
assert.equal((await call('medico', 'PUT', '/datos', { consulta: persona('NUSAL') })).code, 200);
assert.equal((await firmar('admin', (await call('admin', 'GET', '')).huella)).code, 409); ok('Con datos pendientes no se puede firmar');
c = await call('admin', 'PUT', '/datos', { agencia: persona('ALINEA') });
assert.equal(c.faltan.length, 0); assert.equal(c.datos.consulta.titular, 'NUSAL');
assert.equal((await firmar('medico', c.huella)).code, 409); ok('La consulta no puede firmar antes que ALINEA');
assert.equal((await firmar('admin', 'a'.repeat(64))).code, 409); ok('No se puede firmar un texto distinto del mostrado');
assert.equal((await firmar('admin', c.huella, { password: 'otra' })).code, 403);
assert.equal((await firmar('admin', c.huella, { acepta: false })).code, 400); ok('Hace falta la contraseña correcta y aceptar');
c = await firmar('admin', c.huella); assert.equal(c.estado, 'pendiente_consulta');
assert.equal((await call('admin', 'PUT', '/datos', { consulta: { titular: 'Otra' } })).code, 409); ok('Con una firma, los datos quedan bloqueados');
assert.equal((await call('medico', 'POST', '/retirar-firma', {})).code, 403);
assert.equal((await call('admin', 'POST', '/retirar-firma', {})).estado, 'borrador');
c = await firmar('admin', c.huella); assert.equal(c.code, 200); ok('ALINEA puede retirar su firma y volver a firmar');

let fila = await prisma.contrato.findFirst(); const bueno = fila.texto; const alterado = decJson(bueno); alterado.secciones[1].p[0] += ' (cambiado)';
await prisma.contrato.update({ where: { id: fila.id }, data: { texto: encJson(alterado) } });
assert.equal((await call('medico', 'GET', '')).integro, false); assert.equal((await firmar('medico', c.huella)).code, 409);
await prisma.contrato.update({ where: { id: fila.id }, data: { texto: bueno } }); ok('Se detecta un texto alterado en la base de datos');

const dos = await Promise.all([firmar('medico', c.huella), firmar('medico', c.huella)]);
assert.deepEqual(dos.map((r) => r.code).sort(), [200, 409]);
c = await call('medico', 'GET', ''); assert.equal(c.estado, 'firmado'); assert.equal(c.integro, true);
assert.equal(c.firmas.consulta.nombre, 'Persona NUSAL'); assert.equal(c.firmas.consulta.huella, c.huella); assert.ok(c.firmas.consulta.fecha && c.firmas.consulta.cuenta);
fila = await prisma.contrato.findFirst(); assert.ok(!JSON.stringify(fila).includes('NUSAL')); ok('Firma de la consulta: una sola, con sus pruebas y cifrada');
assert.equal((await call('admin', 'POST', '/retirar-firma', {})).code, 409);
const nuevo = await call('admin', 'POST', '/nuevo', {}); assert.equal(nuevo.numero, 2); assert.equal(nuevo.estado, 'borrador');
c = await call('medico', 'GET', ''); assert.equal(c.anteriores.length, 1);
const viejo = await call('medico', 'GET', '/' + c.anteriores[0].id); assert.equal(viejo.estado, 'firmado'); assert.equal(viejo.integro, true); ok('El contrato firmado se conserva al preparar otro');

for (let i = 0; i < 6; i++) await firmar('admin', nuevo.huella, { password: 'mal' });
assert.equal((await firmar('admin', nuevo.huella)).code, 429); ok('Los intentos repetidos de contraseña se bloquean');
await prisma.contrato.deleteMany(); await prisma.user.deleteMany({ where: { email: { endsWith: '@pruebas.local' } } });
await app.close(); await closeDb(); console.log(`\n${n} comprobaciones correctas.`);
