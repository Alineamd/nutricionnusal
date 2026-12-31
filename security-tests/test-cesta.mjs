// Prueba de la cesta de la compra: se guarda, la ve su paciente, permisos y cambio de dieta.
// Necesita una base de datos local de pruebas.
// Uso: DATABASE_URL=postgresql://…@localhost:5432/pruebas npm run test:cesta
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) { console.error('Solo se ejecuta contra una base de datos local de pruebas.'); process.exit(1); }
process.env.JWT_SECRET ||= 'secreto-de-pruebas-de-mas-de-24-caracteres';
process.env.FIELD_ENCRYPTION_KEY ||= 'clave-de-pruebas-de-mas-de-24-caracteres';
const { buildApp } = await import('../src/app.js');
const { prisma, closeDb } = await import('../src/db.js');
const app = await buildApp({ serverless: true });
const ok = (t) => console.log('✅ ' + t);

const token = {}; const pid = {};
for (const k of ['medico', 'ana', 'luis']) {
  const email = `cesta-${k}@pruebas.local`; const role = k === 'medico' ? 'medico' : 'patient';
  await prisma.user.deleteMany({ where: { email } });
  const u = await prisma.user.create({ data: { email, passwordHash: await bcrypt.hash('x', 4), role, fullName: k, ...(role === 'patient' ? { patient: { create: {} } } : {}) }, include: { patient: true } });
  token[k] = app.jwt.sign({ id: u.id, role }); pid[k] = u.patient?.id;
}
const call = async (k, method, url, payload) => { const r = await app.inject({ method, url, payload, headers: k ? { authorization: 'Bearer ' + token[k] } : {} }); return { code: r.statusCode, body: r.json() }; };
const nombres = async (k, p = pid.ana) => (await call(k, 'GET', '/patients/' + p)).body.shoppingList?.map((i) => i.n) ?? null;
const url = `/patients/${pid.ana}/shopping-list`;
const dieta = async (name) => (await call('medico', 'POST', '/diets', { name, days: { Lunes: { COMIDA: { name: 'Arroz', cal: 1, ingredients: ['arroz'] } } } })).body.id;
const [a, b] = [await dieta('Cesta A'), await dieta('Cesta B')];
await call('medico', 'POST', `/diets/${a}/assign`, { patientId: pid.ana });

assert.equal(await nombres('ana'), null); ok('Sin retoques, la cesta sale de la dieta');
const items = [{ n: 'Tomate', cat: 'Verduras' }, { n: 'Pan', cat: 'Cereales' }];
assert.equal((await call(null, 'PUT', url, { dietId: a, items })).code, 401);
assert.equal((await call('ana', 'PUT', url, { dietId: a, items })).code, 403);
assert.equal(await prisma.shoppingList.count({ where: { patientId: pid.ana } }), 0); ok('Sin sesión o como paciente no se puede cambiar');
assert.equal((await call('medico', 'PUT', url, { dietId: a, items })).code, 200);
assert.deepEqual(await nombres('ana'), ['Pan', 'Tomate']); assert.deepEqual(await nombres('medico'), ['Pan', 'Tomate']);
assert.deepEqual((await call('medico', 'GET', '/patients')).body.find((p) => p.id === pid.ana).shoppingList.map((i) => i.cat), ['Cereales', 'Verduras']);
ok('Lo que guarda la profesional lo ve el paciente');
assert.equal((await call('luis', 'GET', '/patients/' + pid.ana)).code, 403); assert.equal(await nombres('luis', pid.luis), null); ok('Otro paciente no la ve');
await call('medico', 'PUT', url, { dietId: a, items: [] }); assert.deepEqual(await nombres('ana'), []);
assert.equal(await prisma.shoppingList.count({ where: { patientId: pid.ana } }), 1); ok('Una cesta vacía se respeta y solo queda una por paciente');
await call('medico', 'PUT', url, { dietId: a, items: null }); assert.equal(await nombres('ana'), null); ok('Regenerar vuelve a la cesta de la dieta');
await call('medico', 'PUT', url, { dietId: a, items });
await call('medico', 'POST', `/diets/${b}/assign`, { patientId: pid.ana, draft: true }); assert.deepEqual(await nombres('ana'), ['Pan', 'Tomate']); ok('Preparar otra dieta no toca la cesta actual');
await call('medico', 'POST', `/patients/${pid.ana}/diet/send`); assert.equal(await nombres('ana'), null);
assert.equal((await call('medico', 'PUT', url, { dietId: a, items })).code, 409); ok('Al enviar otra dieta, la cesta es la nueva y no se mezcla con la anterior');
await prisma.weeklyDiet.deleteMany({ where: { id: { in: [a, b] } } });
await prisma.user.deleteMany({ where: { email: { startsWith: 'cesta-' } } });
await app.close(); await closeDb(); console.log('Cesta: todo correcto'); process.exit(0);
