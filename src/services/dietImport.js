// Deja solo días/comidas válidos y tipos seguros de una dieta importada (la IA nunca escribe fuera del esquema)
const IMP_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const IMP_MEALS = ['Desayuno', 'Media mañana', 'Comida', 'Merienda', 'Cena'];
export function normalizeImportedDiet(raw) {
  const weeks = Array.isArray(raw?.weeks) ? raw.weeks.slice(0, 8) : [];
  const out = weeks.map((w) => {
    const days = {};
    IMP_DAYS.forEach((d) => {
      days[d] = {};
      IMP_MEALS.forEach((m) => {
        const x = w && w[d] && w[d][m];
        if (!x || typeof x.name !== 'string' || !x.name.trim()) return;
        const cal = Number.isFinite(Number(x.cal)) && Number(x.cal) > 0 && Number(x.cal) < 3000 ? Math.round(Number(x.cal)) : 0;
        const ingredients = Array.isArray(x.ingredients) ? x.ingredients.filter((i) => typeof i === 'string').map((i) => i.trim().slice(0, 60)).filter(Boolean).slice(0, 12) : [];
        days[d][m] = { name: x.name.trim().slice(0, 200), cal, ingredients };
      });
    });
    return days;
  }).filter((w) => Object.values(w).some((d) => Object.keys(d).length));
  return { name: typeof raw?.name === 'string' ? raw.name.trim().slice(0, 120) : '', weeks: out };
}

