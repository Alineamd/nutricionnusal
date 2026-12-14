// ================================================================
// Integración con la API de Claude (Anthropic).
// La clave vive en process.env.ANTHROPIC_API_KEY (NUNCA en el frontend).
// ================================================================

const API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

async function callClaude(systemPrompt, userPrompt, maxTokens = 4000) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Falta ANTHROPIC_API_KEY en las variables de entorno.');

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Error de la API de Claude (${res.status}): ${detail}`);
  }
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  const usage = data.usage || { input_tokens: 0, output_tokens: 0 };
  return { text, usage };
}

// Extrae el primer bloque JSON de una respuesta (por si viene con texto alrededor)
export function extractJson(text) {
  const clean = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('La IA no devolvió JSON válido.');
  return JSON.parse(clean.slice(start, end + 1));
}

// Genera una dieta semanal con IA respetando restricciones
export async function generateDietWithAI({ patient, targetKcal, mealBank = [] }) {
  const system = `Eres una nutricionista clínica. Generas dietas semanales equilibradas en español.
Respondes SIEMPRE y ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown.`;

  const bankHint = mealBank.length
    ? `Puedes inspirarte en estas comidas del banco: ${mealBank.slice(0, 30).map((m) => m.name).join('; ')}.`
    : '';

  const user = `Crea una dieta semanal (Lunes a Domingo) con 5 comidas al día: DESAYUNO, MEDIA_MANANA, COMIDA, MERIENDA, CENA.
Calorías objetivo diarias: ${targetKcal} kcal.
Restricciones/alergias: ${JSON.stringify(patient.allergies || [])}.
No le gustan: ${JSON.stringify(patient.dislikes || [])}.
Tipo de dieta: ${patient.dietType || 'equilibrada'}.
${bankHint}

Devuelve este JSON exacto:
{
  "days": {
    "Lunes": {
      "DESAYUNO": { "name": "...", "cal": 320, "ingredients": [{"nombre":"avena","cantidad":50,"unidad":"g"}] },
      "MEDIA_MANANA": { ... }, "COMIDA": { ... }, "MERIENDA": { ... }, "CENA": { ... }
    },
    "Martes": { ... }, "...": {}, "Domingo": { ... }
  }
}`;

  const { text, usage } = await callClaude(system, user, 6000);
  return { diet: extractJson(text), usage, model: MODEL };
}

// Cómo tiene que estar escrita la preparación (lo pidió la médico: paso a paso, que cualquiera pueda cocinarla)
const STEP_RULES = `Reglas para la preparación ("steps"):
- Entre 5 y 14 pasos, en el orden real de trabajo, escritos en segunda persona ("Lava", "Corta", "Añade").
- Cada paso es UNA acción concreta y dice cómo hacerla: cantidades y medidas de corte (dados de 1 cm, juliana, rodajas finas), utensilio (sartén, cazo, horno, bandeja), temperatura o nivel de fuego (fuego medio, horno a 200 °C arriba y abajo), tiempo y la señal para saber que está listo (dorado, transparente, al pinchar sale limpio).
- Empieza por la preparación previa (lavar, pelar, cortar, precalentar) y termina con el emplatado y cómo conservar las sobras si procede.
- Usa solo los ingredientes de la receta, más agua, sal, pimienta y especias sin calorías. Cocina saludable: poco aceite (indica las cucharadas), plancha, horno, vapor o hervido; nada de fritos ni rebozados.
- "minutos": tiempo aproximado de ese paso (número) o null si es inmediato.
- "consejo": un truco útil y breve para ese paso, o null. No en todos los pasos: solo donde ayude de verdad.`;

const STEP_JSON = '"steps": [{"texto":"Precalienta el horno a 200 °C con calor arriba y abajo.","minutos":10,"consejo":null}]';

// Genera/adapta una receta con IA
export async function generateRecipeWithAI({ query, patient }) {
  const system = `Eres una chef nutricionista. Creas recetas saludables en español, explicadas paso a paso para que una paciente sin experiencia en la cocina pueda hacerlas.
Respondes SIEMPRE y ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown.`;

  const restr = patient
    ? `Ten en cuenta alergias: ${JSON.stringify(patient.allergies || [])} y que no le gustan: ${JSON.stringify(patient.dislikes || [])}.`
    : '';

  const user = `Crea una receta saludable sobre: "${query}". ${restr}
${STEP_RULES}
Devuelve este JSON exacto:
{
  "name": "...",
  "cal": 450,
  "time": "25 min",
  "servings": 2,
  "ingredients": [{"nombre":"salmón","cantidad":200,"unidad":"g"}],
  ${STEP_JSON}
}`;

  const { text, usage } = await callClaude(system, user, 3000);
  return { recipe: extractJson(text), usage, model: MODEL };
}

// ── Buscar recetas reales en internet y adaptar una a lo que necesita la paciente ──
// Usa la búsqueda web de Claude. Devuelve la receta adaptada y la web de la que sale.
const WEB_SEARCH_TOOL = {
  type: 'web_search_20260318',
  name: 'web_search',
  max_uses: 5,
  user_location: { type: 'approximate', country: 'ES', timezone: 'Europe/Madrid' },
};

// Instrucciones para buscar y adaptar una receta real. Las usan Claude y Gemini.
// Solo llevan criterios genéricos (alergias, gustos, tipo de dieta, objetivo), nunca quién es la paciente.
export function recipeSearchPrompt({ query, needs = '', patient = null, targetKcal = null }) {
  const system = `Eres una chef nutricionista de una consulta de nutrición en España.
Buscas en internet recetas REALES publicadas en webs de cocina fiables (preferentemente en español) y adaptas la que mejor encaje a lo que necesita la paciente.
No inventas la receta desde cero: partes de una receta concreta que hayas encontrado y dices cuál es.
Al terminar, respondes ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown.`;
  const restr = [];
  if (patient) {
    if ((patient.allergies || []).length) restr.push('Alergias/intolerancias (prohibido usarlas): ' + JSON.stringify(patient.allergies));
    if ((patient.dislikes || []).length) restr.push('No le gustan (evítalos): ' + JSON.stringify(patient.dislikes));
    if (patient.dietType) restr.push('Tipo de dieta: ' + patient.dietType);
    if (patient.goal) restr.push('Objetivo: ' + patient.goal + ' peso');
  }
  if (targetKcal) restr.push(`Calorías objetivo por ración: unas ${targetKcal} kcal`);
  if (needs) restr.push('Necesidades indicadas por la médico: ' + needs);
  const user = `Busca en internet recetas de: "${query}".
${restr.length ? 'Tiene que ajustarse a esto:\n- ' + restr.join('\n- ') : 'Tiene que ser una receta saludable.'}

Compara 2 o 3 recetas reales, elige la que mejor se ajuste y adáptala: cambia o quita ingredientes que no encajen, ajusta cantidades a las calorías y cocina de forma saludable.
Ingredientes con cantidad y unidad. Calorías por ración estimadas.
${STEP_RULES}
Devuelve este JSON exacto:
{
  "name": "...",
  "cal": 450,
  "time": "25 min",
  "servings": 2,
  "ingredients": [{"nombre":"salmón","cantidad":200,"unidad":"g"}],
  ${STEP_JSON},
  "fuente": {"nombre": "nombre de la web", "url": "https://... (la página de la receta original que usaste)"},
  "adaptaciones": ["qué has cambiado respecto a la original y por qué, en frases cortas"]
}`;

  return { system, user };
}

export async function searchRecipeWithAI({ query, needs = '', patient = null, targetKcal = null }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('Falta ANTHROPIC_API_KEY en las variables de entorno.');
  const { system, user } = recipeSearchPrompt({ query, needs, patient, targetKcal });
  const messages = [{ role: 'user', content: user }];
  const usage = { input_tokens: 0, output_tokens: 0, web_search_requests: 0 };
  const found = new Map();
  let data = null;
  for (let i = 0; i < 5; i++) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 16000, system, messages, tools: [WEB_SEARCH_TOOL] }),
    });
    if (!res.ok) throw new Error(`Error de la API de Claude (${res.status}): ${await res.text()}`);
    data = await res.json();
    const u = data.usage || {};
    usage.input_tokens += u.input_tokens || 0;
    usage.output_tokens += u.output_tokens || 0;
    usage.web_search_requests += (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
    for (const b of data.content || []) {
      // Un error de la búsqueda llega como objeto; los resultados, como lista
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
        for (const r of b.content) if (r && r.url) found.set(r.url, r.title || '');
      }
    }
    // La búsqueda puede pausar el turno: se reenvía tal cual para que continúe
    if (data.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: data.content }); continue; }
    break;
  }
  if (data?.stop_reason === 'refusal') throw new Error('La IA no quiso hacer esta búsqueda.');
  const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  const recipe = extractJson(text);
  // La web citada tiene que ser una de las que ha encontrado de verdad
  const url = recipe?.fuente?.url;
  if (url && !found.has(url)) {
    const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const host = hostOf(url);
    const alt = host && [...found.keys()].find((u) => hostOf(u) === host);
    recipe.fuente = alt ? { nombre: recipe.fuente.nombre, url: alt } : null;
  }
  if (recipe && !recipe.fuente?.url) recipe.fuente = null;
  return { recipe, usage, model: MODEL, sources: [...found.keys()].slice(0, 10) };
}

// Reescribe la preparación de una receta YA existente con detalle paso a paso.
// No cambia la receta: mismos ingredientes, mismas raciones. Solo explica cómo se hace.
export async function detailRecipeStepsWithAI({ name, ingredients = [], servings, time, steps = [] }) {
  const system = `Eres una chef nutricionista de una consulta de nutrición. Explicas recetas paso a paso, con detalle, para pacientes sin experiencia en la cocina.
No cambias la receta: respetas sus ingredientes y raciones; solo explicas cómo se prepara.
Respondes SIEMPRE y ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown.`;
  const prev = (steps || []).map((s) => (typeof s === 'string' ? s : s?.texto || '')).filter(Boolean);
  const user = `Receta: "${name}"
Raciones: ${servings || 'sin indicar'}. Tiempo total orientativo: ${time || 'sin indicar'}.
Ingredientes: ${JSON.stringify(ingredients)}
${prev.length ? 'Preparación actual (resumida, respétala y desarróllala): ' + JSON.stringify(prev) : 'No tiene preparación escrita: escríbela entera.'}
${STEP_RULES}
Devuelve este JSON exacto:
{ ${STEP_JSON} }`;
  const { text, usage } = await callClaude(system, user, 3000);
  return { steps: extractJson(text).steps, usage, model: MODEL };
}

// ── Catálogo de supermercados: mapea ingredientes → producto real por cadena ──
export async function generateStoreCatalogWithAI({ ingredients, stores }) {
  const system = `Eres un experto en supermercados españoles. Para cada ingrediente genérico, indica el nombre del producto equivalente más común (marca blanca preferente) en cada supermercado indicado.
Reglas:
- Usa la marca blanca del supermercado cuando exista (Mercadona→Hacendado, DÍA→DÍA, Carrefour→Carrefour, Lidl→marcas propias como Milbona/Cien, Alcampo→Auchan/Alcampo).
- Nombre corto y realista, como aparecería en la lista de la compra.
- Devuelve SOLO JSON válido, sin texto extra.
Formato exacto:
{"items":[{"ingredient":"leche","products":{"Mercadona":"Leche entera Hacendado","DÍA":"Leche entera DÍA"}}]}`;
  const user = `Ingredientes: ${JSON.stringify(ingredients)}
Supermercados: ${JSON.stringify(stores)}`;
  const { text, usage } = await callClaude(system, user, 4000);
  return { catalog: extractJson(text), usage, model: MODEL };
}


// ── Importación: convierte el texto de un PDF/Word/Excel en una dieta estructurada ──
// Regla de oro: TRANSCRIBIR, no inventar. Si el documento no trae calorías, cal = null.
export async function extractDietFromTextWithAI({ text, fileName = '' }) {
  const system = `Eres una asistente que TRANSCRIBE dietas escritas por nutricionistas a un formato estructurado.
No inventas platos, cantidades ni calorías: si un dato no aparece en el documento, lo dejas vacío.
Respondes SIEMPRE y ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown.`;
  const user = `Documento importado${fileName ? ' ("' + fileName + '")' : ''}. Extrae la dieta con esta estructura exacta:
{"name":"título si aparece","weeks":[{"Lunes":{"Desayuno":{"name":"texto del plato tal cual","cal":número o null,"ingredients":["alimento",...]},"Media mañana":{...},"Comida":{...},"Merienda":{...},"Cena":{...}},"Martes":{...}}]}
Reglas:
- Días válidos: Lunes, Martes, Miércoles, Jueves, Viernes, Sábado, Domingo.
- Comidas válidas: Desayuno, Media mañana, Comida, Merienda, Cena. ("Almuerzo" = Comida, salvo que el documento tenga también "Comida"; entonces "Almuerzo" = Media mañana. "Recena" se añade a Cena.)
- Omite las comidas que no aparezcan. Si el documento da un único menú sin días, repítelo en los 7 días.
- Si hay varias semanas ("Semana 1", "Semana 2"...), crea un objeto por semana en "weeks".
- "ingredients": los alimentos principales mencionados en el plato (máximo 8), en singular y en español.

DOCUMENTO:
"""
${text}
"""`;
  const { text: out, usage } = await callClaude(system, user, 8000);
  return { diet: extractJson(out), usage, model: MODEL };
}
