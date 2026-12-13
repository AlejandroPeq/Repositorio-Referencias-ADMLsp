// Referencias parecidas: puntuación entre dos referencias por lo que comparten (sector, tecnologías, servicios,
// IA, cliente, palabras clave y su posición en la matriz innovación × complejidad), con el motivo en texto.
// La usan el pie de la ficha (js/references.js) y las sugerencias de las colecciones (js/collection.js).
// Pesos en config.json → references.similar.weights.

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const keyOf = (t) => fold(t).replace(/^arcgis\s*/, '').replace(/[^a-z0-9]/g, '');
const rawOf = (r, name) => { const o = r.rawAttrs || r.attrs || {}, k = Object.keys(o).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? o[k] : null; };
const listOf = (v) => String(v ?? '').split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);
const yes = (v) => /^(s[ií]|true|1|yes)$/i.test(String(v ?? '').trim());

const W = { sector: 3, tech: 2, service: 1.5, ai: 2, client: 1.5, keyword: 1, matrix: 1 };

/** Rasgos de una referencia para compararla (se calculan una vez). */
function traits(r, cfg) {
  if (r._sim) return r._sim;
  const [X, Y] = cfg.references?.scores?.items || [{ field: 'innovacion' }, { field: 'complejidad' }];
  const n = (f) => { const v = Number(rawOf(r, f)); return v > 0 ? v : null; };
  r._sim = {
    sector: fold(r.sector), client: fold(r.client),
    tech: new Set((r.technologies || []).map(keyOf).filter(Boolean)),
    service: new Set((r.services || []).map(keyOf).filter(Boolean)),
    keyword: new Set(listOf(rawOf(r, 'palabras_clave')).map(keyOf).filter(Boolean)),
    ai: yes(rawOf(r, cfg.insights?.ai?.field || 'implica_ia')),
    x: X ? n(X.field) : null, y: Y ? n(Y.field) : null,
  };
  return r._sim;
}
const shared = (a, b) => [...a].filter((x) => b.has(x)).length;

/** Puntuación y motivos de b respecto a a: { score, why: ['Mismo sector', '3 tecnologías en común', …] }. */
export function likeness(a, b, cfg = {}) {
  const w = { ...W, ...(cfg.references?.similar?.weights || {}) };
  const A = traits(a, cfg), B = traits(b, cfg), why = [];
  let score = 0;
  if (A.sector && A.sector === B.sector) { score += w.sector; why.push('Mismo sector'); }
  const t = shared(A.tech, B.tech);
  if (t) { score += w.tech * Math.min(t, 4); why.push(`${t} ${t === 1 ? 'tecnología' : 'tecnologías'} en común`); }
  const s = shared(A.service, B.service);
  if (s) { score += w.service * Math.min(s, 3); why.push(`${s} ${s === 1 ? 'servicio' : 'servicios'} en común`); }
  if (A.ai && B.ai) { score += w.ai; why.push('Con IA'); }
  if (A.client && A.client === B.client) { score += w.client; why.push('Mismo cliente'); }
  const k = shared(A.keyword, B.keyword);
  if (k) { score += w.keyword * Math.min(k, 3); why.push(`${k} ${k === 1 ? 'palabra clave' : 'palabras clave'}`); }
  if (A.x && A.y && B.x && B.y && Math.abs(A.x - B.x) <= 1 && Math.abs(A.y - B.y) <= 1) { score += w.matrix; why.push('Innovación y complejidad parecidas'); }
  return { score, why };
}

/** Las n referencias más parecidas a r (sin ella misma), de más a menos: [{ r, score, why }]. min: puntuación mínima. */
export function similar(r, all, cfg = {}, { n = 4, min = 3, skip = new Set() } = {}) {
  return all.filter((o) => o !== r && String(o.id) !== String(r.id) && !skip.has(String(o.id)))
    .map((o) => ({ r: o, ...likeness(r, o, cfg) }))
    .filter((x) => x.score >= min)
    .sort((a, b) => b.score - a.score || (b.r.year || 0) - (a.r.year || 0))
    .slice(0, n);
}

/** Lo más parecido a un conjunto (para sugerir qué más añadir a una colección): suma de parecidos con cada una. */
export function similarToSet(set, all, cfg = {}, { n = 6, min = 4 } = {}) {
  const ids = new Set(set.map((r) => String(r.id)));
  return all.filter((o) => !ids.has(String(o.id)))
    .map((o) => {
      const each = set.map((r) => likeness(r, o, cfg)), score = each.reduce((s, x) => s + x.score, 0) / Math.max(1, set.length);
      const best = each.reduce((b, x) => (x.score > b.score ? x : b), { score: 0, why: [] });
      return { r: o, score, why: best.why };
    })
    .filter((x) => x.score >= min / 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}
