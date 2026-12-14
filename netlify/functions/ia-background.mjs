// ================================================================
// NUSAL · Tareas de IA que tardan (función en segundo plano):
//   buscar una receta en internet y adaptarla · detallar la preparación paso a paso ·
//   generar una dieta semanal · interpretar una dieta importada de un documento
// Netlify la ejecuta hasta 15 minutos (el sufijo "-background" lo indica) y
// responde 202 al momento. La lanza la API con una firma;
// el resultado se guarda en Netlify Blobs y la app lo consulta en /api/ai/job/:id.
// ================================================================
export default async (req) => {
  process.env.NUSAL_SERVERLESS = '1';
  const { validSignature, JOB_RUNNERS, getJob } = await import('../../src/services/aiJobs.js');
  let body = null;
  try { body = await req.json(); } catch { return; }
  const jobId = body && typeof body.jobId === 'string' ? body.jobId : '';
  if (!/^[0-9a-f-]{36}$/.test(jobId) || !validSignature(jobId, req.headers.get('x-nusal-firma'))) return;
  const job = await getJob(jobId);
  if (!job || job.status !== 'buscando') return; // solo se ejecuta una vez por tarea
  const run = JOB_RUNNERS[job.kind || 'buscar'];
  if (!run) return;
  const db = await import('../../src/db.js');
  db.refreshIfIdle();
  try { await run(jobId, body.input || {}); }
  finally { await db.closeDb(); }
};
