// ================================================================
// NUSAL · Buscar una receta en internet y adaptarla (función en segundo plano)
// Netlify la ejecuta hasta 15 minutos (el sufijo "-background" lo indica) y
// responde 202 al momento. La lanza la API (/api/ai/recipe/search) con una firma;
// el resultado se guarda en Netlify Blobs y la app lo consulta en /api/ai/recipe/job/:id.
// ================================================================
export default async (req) => {
  process.env.NUSAL_SERVERLESS = '1';
  const { validSignature, runRecipeSearchJob, getJob } = await import('../../src/services/aiJobs.js');
  let body = null;
  try { body = await req.json(); } catch { return; }
  const jobId = body && typeof body.jobId === 'string' ? body.jobId : '';
  if (!/^[0-9a-f-]{36}$/.test(jobId) || !validSignature(jobId, req.headers.get('x-nusal-firma'))) return;
  const job = await getJob(jobId);
  if (!job || job.status !== 'buscando') return; // solo se ejecuta una vez por búsqueda
  const db = await import('../../src/db.js');
  db.refreshIfIdle();
  try { await runRecipeSearchJob(jobId, body.input || {}); }
  finally { await db.closeDb(); }
};
