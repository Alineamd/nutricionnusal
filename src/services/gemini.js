// ================================================================
// BÚSQUEDA DE RECETAS EN INTERNET CON GOOGLE GEMINI (capa gratuita)
// Solo se usa para "Buscar una receta en internet y adaptarla".
// En la capa gratuita Google puede usar lo que se le envía para mejorar
// sus productos, así que aquí NUNCA llegan datos de la paciente: solo
// el plato buscado y criterios genéricos (alergias, gustos, tipo de dieta,
// objetivo, kcal). La parte clínica sigue con Claude.
// La clave vive en process.env.GEMINI_API_KEY (NUNCA en el frontend).
// ================================================================

import { recipeSearchPrompt, extractJson } from './claude.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/';
// Alias que Google mantiene apuntando al Flash más reciente; se puede fijar otro con GEMINI_MODEL
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

// Las fuentes de Gemini llegan como enlaces de redirección de Google: se sigue uno para tener la URL real
async function realUrl(redirect) {
  try {
    const r = await fetch(redirect, { method: 'GET', redirect: 'manual' });
    const loc = r.headers.get('location');
    return loc && /^https?:\/\//.test(loc) ? loc : null;
  } catch { return null; }
}

export async function searchRecipeWithGemini({ query, needs = '', patient = null, targetKcal = null }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('Falta GEMINI_API_KEY en las variables de entorno.');
  const { system, user } = recipeSearchPrompt({ query, needs, patient, targetKcal });

  const res = await fetch(GEMINI_URL + encodeURIComponent(GEMINI_MODEL) + ':generateContent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 8192 },
    }),
  });
  if (res.status === 429) throw new Error('Se ha agotado el cupo gratuito de Gemini por hoy. Prueba más tarde.');
  if (!res.ok) throw new Error(`Error de la API de Gemini (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const cand = (data.candidates || [])[0];
  if (!cand) throw new Error('Gemini no devolvió respuesta' + (data.promptFeedback?.blockReason ? ' (' + data.promptFeedback.blockReason + ')' : '') + '.');
  const text = (cand.content?.parts || []).map((p) => p.text || '').join('\n');
  const recipe = extractJson(text);

  // Webs que Gemini consultó de verdad: { dominio, enlace }
  const chunks = (cand.groundingMetadata?.groundingChunks || []).map((c) => c.web).filter((w) => w && w.uri);
  const domains = chunks.map((w) => ({ host: (w.title || hostOf(w.uri)).replace(/^www\./, '').toLowerCase(), uri: w.uri }));

  // La web citada tiene que ser una de las consultadas; si no, se toma la real de la primera que encaje
  const url = recipe?.fuente?.url;
  const host = url ? hostOf(url) : '';
  const match = host && domains.find((d) => d.host === host || host.endsWith('.' + d.host) || d.host.endsWith('.' + host));
  if (!match) {
    const first = domains[0];
    const resolved = first ? await realUrl(first.uri) : null;
    recipe.fuente = resolved ? { nombre: recipe?.fuente?.nombre || first.host, url: resolved } : null;
  }
  if (recipe && !recipe.fuente?.url) recipe.fuente = null;

  const u = data.usageMetadata || {};
  const usage = {
    input_tokens: u.promptTokenCount || 0,
    output_tokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0),
    web_search_requests: (cand.groundingMetadata?.webSearchQueries || []).length,
  };
  return { recipe, usage, model: GEMINI_MODEL, sources: domains.map((d) => d.host).slice(0, 10) };
}
