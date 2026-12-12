// Ideas de consulta para Atlas (config.json → agent.ideas). Dos fuentes:
//  · list: preguntas escritas en la configuración. Con "needs", solo se proponen si alguna referencia tiene
//    ese valor (en tecnologías, servicios o acciones de IA), para no sugerir preguntas sin respuesta.
//  · auto: preguntas generadas con los valores más frecuentes de cada criterio de las referencias reales.
// Cada vez se eligen al azar: primero aiCount preguntas de IA y el resto de los demás criterios, sin repetir criterio.

const AUTO = {
  sector: ['Sector', (r) => [r.sector], (v) => `¿Qué referencias tenemos en ${v}?`],
  technologies: ['Tecnología', (r) => r.technologies || [], (v) => `¿Qué proyectos usan ${v}?`],
  services: ['Servicio', (r) => r.services || [], (v) => `¿En qué proyectos hemos hecho ${v}?`],
  region: ['Lugar', (r) => [r.region], (v) => `Enséñame los proyectos en ${v}`],
  client: ['Cliente', (r) => [r.client], (v) => `¿Qué hemos hecho para ${v}?`],
  year: ['Año', (r) => [r.year ? String(r.year) : ''], (v) => `¿Qué proyectos hicimos en ${v}?`],
  status: ['Estado', (r) => [r.status], (v) => `¿Qué proyectos están «${v}»?`],
};

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const split = (v) => String(v ?? '').split(/[,;]/).map((t) => t.trim()).filter(Boolean);

// Valores de categoría de una referencia: tecnologías, servicios y acciones de IA
function valuesOf(r, aiField) {
  const raw = r.rawAttrs || r.attrs || {};
  const k = Object.keys(raw).find((x) => x.toLowerCase() === String(aiField || 'acciones_ia').toLowerCase());
  return [...(r.technologies || []), ...(r.services || []), ...(k ? split(raw[k]) : [])].map(plain);
}

/**
 * Ideas para el lanzador y los avisos de Atlas.
 * @param {object[]} items  Referencias.
 * @param {object} config   Configuración del sitio (agent.ideas, insights.ai.actions).
 * @param {number} [n]      Cuántas (por defecto, agent.ideas.count).
 * @returns {{kind: string, q: string, ai: boolean}[]}
 */
export function askIdeas(items = [], config = {}, n) {
  const cfg = config.agent?.ideas || {};
  const count = n ?? cfg.count ?? 4;
  const have = new Set(items.flatMap((r) => valuesOf(r, config.insights?.ai?.actions)));
  const written = (cfg.list || []).filter((x) => x.q && (!x.needs || have.has(plain(x.needs))))
    .map((x) => ({ kind: x.kind || 'Pregunta', q: x.q, ai: /^ia$/i.test(x.kind || '') }));
  // Lo que ya preguntan las ideas escritas (IA Boot Sprint, GeoIA…) no se repite como pregunta automática
  const taken = new Set((cfg.list || []).map((x) => plain(x.needs)).filter(Boolean));
  const auto = (cfg.auto || Object.keys(AUTO)).map((key) => AUTO[key]).filter(Boolean).map(([kind, values, say]) => {
    const freq = new Map();
    items.forEach((r) => values(r).map((v) => String(v ?? '').trim()).filter((v) => v && !taken.has(plain(v))).forEach((v) => freq.set(v, (freq.get(v) || 0) + 1)));
    const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([v]) => v);
    return top.length ? { kind, q: say(shuffle(top)[0]), ai: false } : null;
  }).filter(Boolean);

  const ai = shuffle(written.filter((x) => x.ai)).slice(0, Math.min(cfg.aiCount ?? 2, count));
  const out = [...ai];
  for (const x of shuffle([...written.filter((w) => !w.ai), ...auto])) {
    if (out.length >= count) break;
    if (!out.some((o) => o.kind === x.kind)) out.push(x);
  }
  return out;
}
