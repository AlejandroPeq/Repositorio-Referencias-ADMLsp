// Agente de referencias (solo con sesión iniciada). Se apoya exclusivamente en los componentes
// web del SDK de ArcGIS: <arcgis-map> y <arcgis-assistant> con sus agentes de navegación,
// exploración de datos y ayuda (declarados en agent_map.html), que trabajan con el LLM de Esri
// sobre el mapa web indicado en config.json → agent.webmapId (el que tiene los embeddings).
// No se llama a ningún modelo externo.
//
// El asistente responde en la conversación y actúa sobre el mapa. Esta página, además:
//  · traduce cada respuesta en fichas de referencia (lo que el agente ha filtrado y lo que nombra),
//  · señala esas referencias con balizas animadas y atenúa el resto de puntos,
//  · las une con conexiones animadas y permite verlas con simbología de smart mapping
//    (valores únicos por un campo, mapa de calor, rejilla de celdas y clústeres); si la pregunta
//    pide una de esas vistas («enséñame la densidad…»), se aplica sola,
//  · y viste el asistente con piezas propias colocadas en sus ranuras (slots).
import { splitVer } from './techver.js';
import { boot, guard, loading, loaderMark, $, $$, esc, toast } from './app.js';
import { loadReferences, artFor } from './data.js';
import { Relief } from './relief.js';
import { peek } from './peek.js';

// Un solo indicador de carga, de la comprobación de sesión hasta que el mapa está listo.
const { config, session, loaded } = await boot({ gated: true, hold: true, wait: (c) => `Despertando a ${c.agent?.name || 'el agente'}`, prefetch: () => loadReferences().catch(() => {}) });
peek(); // las fichas se abren encima, sin salir de la página (js/peek.js)
const agent = config.agent || {};
$$('[data-agent]').forEach((n) => { n.textContent = agent.name || 'Agente'; });

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const defined = (tag, ms = 20000) => Promise.race([
  customElements.whenDefined(tag),
  new Promise((_, ko) => setTimeout(() => ko(new Error(`El SDK de ArcGIS no ha cargado el componente ${tag}`)), ms)),
]);
const MODES = ['solo', 'map', 'chat']; // solo: el mapa a pantalla completa, con la conversación plegada
const RESULTS_ID = 'atlas-results'; // capa en memoria con los resultados, para el smart mapping
// Campo por el que se agrupan los resultados en la vista de valores únicos (agent.results.groupBy)
const GROUPS = { sector: 'Por sector', client: 'Por cliente', city: 'Por municipio', year: 'Por año' };
const groupBy = agent.results?.groupBy in GROUPS ? agent.results.groupBy : 'sector';
const STYLES = [
  { key: 'pins', label: 'Referencias' },
  { key: 'type', label: GROUPS[groupBy], ask: groupBy === 'sector' ? /por sector|sectores/ : null },
  { key: 'heat', label: 'Densidad', ask: /densidad|mapa de calor|concentraci|hot ?spots?|puntos calientes/ },
  { key: 'bins', label: 'Rejilla', ask: /rejilla|celdas|malla|cuadricula/ },
  { key: 'cluster', label: 'Clústeres', ask: /agrupa|cluster|cumulos/ },
];
const SPREAD = new Set(['heat', 'bins', 'cluster']); // formas que solo tienen sentido con varios resultados
// Colores de serie y de contraste, leídos de css/style.css para que el mapa use los mismos
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const rgb = (hex) => { const h = hex.replace('#', ''); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)); };

if (session.demo) {
  // El agente necesita una sesión real de ArcGIS: en modo demo no hay con qué hablar.
  $('#gate').hidden = false;
  $('.gate__note').hidden = false;
  loaded();
} else if (guard(config, session)) {
  start().catch((e) => { loaded(); $('#app').classList.remove('is-booting'); toast(e.message, 'err'); });
} else {
  loaded();
}

async function start() {
  const root = $('#app'), host = $('#mapHost'), chat = $('#chatHost');
  if (!agent.webmapId) throw new Error('Falta agent.webmapId en config.json');

  // Pregunta que llega desde el lanzador de otra página: el mapa no llega a verse. Desde el primer momento
  // se muestran las curvas de nivel sobre un velo opaco, hasta que el agente responde.
  const queued = Boolean(sessionStorage.getItem('refs.agent.q'));
  if (queued) root.classList.add('is-thinking', 'is-queued');
  const unqueue = () => root.classList.remove('is-queued');

  // Arranque sin saltos: el modo guardado (ancho del panel) se aplica ya, sin transiciones, y el panel de
  // conversación espera fuera de la pantalla hasta que se retira el indicador de carga; entonces entra una
  // sola vez, ya con su ancho. Con una pregunta pendiente la conversación no se pliega: ahí llega la respuesta.
  let first = localStorage.getItem('refs.agent.mode');
  if (!MODES.includes(first)) first = 'map';
  if (queued && first === 'solo') { first = 'map'; localStorage.setItem('refs.agent.mode', first); }
  root.dataset.mode = first === 'solo' ? 'map' : first;
  root.classList.toggle('is-wide', first === 'solo');
  root.classList.add('is-booting');
  let opened = false;
  const open = () => {
    if (opened) return;
    opened = true;
    loaded();
    // El indicador tarda 0,3 s en fundirse: el panel empieza a entrar mientras se va
    setTimeout(() => root.classList.remove('is-booting'), 120);
  };

  // Curvas de nivel en movimiento: tras la conversación y, mientras el agente piensa, sobre el mapa.
  new Relief($('#reliefStage'), { cell: 28, levels: 10 });
  new Relief($('#reliefChat'), { cell: 24, levels: 8, speed: 0.8 });

  // --- Componentes web de ArcGIS, declarados en las plantillas de agent_map.html
  // El mapa web sale siempre de la configuración (agent.webmapId), con los embeddings ya generados.
  const map = $('#tplMap').content.firstElementChild.cloneNode(true);
  map.setAttribute('item-id', agent.webmapId);
  host.append(map);

  try {
    await Promise.all([defined('arcgis-map'), defined('arcgis-assistant')]);
  } catch (e) {
    open();
    host.insertAdjacentHTML('beforeend', `<p class="banner"><b>No se pudo iniciar el agente</b><span>${esc(e.message)}. Comprueba la conexión y que la versión del SDK en <code>config.json</code> incluya los componentes de IA.</span></p>`);
    throw e;
  }

  // <arcgis-assistant reference-element="#atlas-map"> con sus agentes y nuestras piezas en sus ranuras
  const assistant = $('#tplAssistant').content.firstElementChild.cloneNode(true);
  Object.assign(assistant, {
    heading: agent.name || 'Agente',
    description: agent.description || '',
    entryMessage: agent.entryMessage || '',
    suggestedPrompts: agent.suggestedPrompts || [],
  });
  // Agentes entre los que el asistente reparte cada pregunta (config.json → agent.allowedAgents, con los
  // identificadores del SDK: navigation, data-exploration, help). Los que no estén se retiran del marcado:
  // cuantos menos haya, menos margen tiene el reparto para equivocarse. Sin lista, se usan todos.
  const AGENT_TAGS = { navigation: 'arcgis-assistant-navigation-agent', 'data-exploration': 'arcgis-assistant-data-exploration-agent', help: 'arcgis-assistant-help-agent' };
  const allowed = Array.isArray(agent.allowedAgents) && agent.allowedAgents.length ? agent.allowedAgents.filter((id) => AGENT_TAGS[id]) : null;
  if (allowed?.length) {
    Object.entries(AGENT_TAGS).forEach(([id, tag]) => { if (!allowed.includes(id)) $(tag, assistant)?.remove(); });
    assistant.allowedAgentIds = allowed; // propiedad de la 5.2; en versiones anteriores no tiene efecto
  }
  // Registro del asistente (agent.log): añade al chat la acción que muestra qué agente y qué parámetros eligió
  if (agent.log) assistant.logEnabled = true;
  const send = $('[data-act="send"]', assistant), step = $('[data-step]', assistant);
  $('[data-mark]', assistant).outerHTML = loaderMark();
  const thinking = agent.thinking || 'Pensando';
  step.textContent = `${thinking}…`;
  // El asistente avisa con arcgisReady cuando él y sus agentes pueden recibir mensajes.
  const assistantReady = new Promise((ok) => assistant.addEventListener('arcgisReady', ok, { once: true }));
  chat.append(assistant);

  // Botón propio de enviar: delega en la caja de texto del asistente. Si una versión del
  // componente no la tuviera, se retira y vuelve a verse el botón original.
  const entry = () => assistant.shadowRoot?.querySelector('arcgis-assistant-chat-entry');
  send.addEventListener('click', () => entry()?.submitMessage?.());
  assistantReady.then(() => { if (typeof entry()?.submitMessage !== 'function') send.remove(); });
  // Antes de contestar, el asistente decide a qué agente pasa la pregunta solo con el nombre y la descripción de
  // cada uno: sin saber de qué va la capa, «¿qué referencias usan MCP?» no le parece una pregunta sobre datos y la
  // rechaza. config.json → agent.routingHint añade a la descripción del agente de datos de qué trata esta capa.
  // (El registro de agentes no es API pública: si cambia en otra versión del SDK, simplemente no se añade.)
  assistantReady.then(() => {
    try {
      const data = agent.routingHint && assistant.orchestrator?.agentRegistry?.get?.('dataExploration');
      const a = data?.agent ?? data;
      if (a && typeof a.description === 'string' && !a.description.includes(agent.routingHint)) a.description += `\n\n${agent.routingHint}`;
    } catch { /* sin registro accesible: se queda la descripción del SDK */ }
  });

  map.addEventListener('arcgisViewReadyChange', open, { once: true });
  setTimeout(open, 15000);

  // --- Conjunto de referencias sobre el que se reconocen las respuestas
  // Públicas (para enlazar su ficha) y, en cuanto el mapa está listo, todas las entidades del mapa web.
  const F = config.fields;
  const pub = await loadReferences().then((d) => d.items, () => []);
  const pool = new Map(); // título normalizado → referencia
  const put = (ref) => {
    if (!ref.title) return;
    const was = pool.get(norm(ref.title));
    pool.set(norm(ref.title), { ...was, ...ref, tags: [...new Set([...(was?.tags || []), ...(ref.tags || [])])], tech: [...new Set([...(was?.tech || []), ...(ref.tech || [])])] });
  };
  // Valores de categoría de una referencia (servicios, tecnologías, acciones de IA, capacidades, tipo,
  // sector, estado, palabras clave): con ellos se reconoce «**2 servicios de IA Boot Sprint**»
  const TAG_FIELDS = [...new Set([F.services, F.technologies, F.sector, F.status, 'servicios', 'tecnologias', 'acciones_ia', 'capacidades', 'tipo_proyecto', 'subsector', 'palabras_clave'].filter(Boolean).map((x) => String(x).toLowerCase()))];
  // ¿La referencia implica IA? (config.json → insights.ai.field). Sirve para no enseñar proyectos sin IA cuando
  // se pregunta por IA y la respuesta cita valores que también tienen otros (SAT, Consultoría…)
  const AI_FIELD = String(config.insights?.ai?.field || 'implica_ia').toLowerCase();
  const aiOf = (attrs = {}) => { const k = Object.keys(attrs).find((x) => x.toLowerCase() === AI_FIELD); return k ? /^s[ií]/i.test(String(attrs[k] ?? '').trim()) : null; };
  const tagsOf = (attrs = {}) => Object.entries(attrs).filter(([k, v]) => v && TAG_FIELDS.includes(k.toLowerCase()))
    .flatMap(([, v]) => String(v).split(/[,;]/)).map((t) => splitVer(t).name).filter(Boolean);
  // Tecnologías comparables: sin mayúsculas, tildes ni espacios («ArcGIS Survey 123» = «ArcGIS Survey123»)
  const techKey = (t) => norm(t).replace(/\s+/g, '');
  const techOf = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map((t) => splitVer(t).name).filter(Boolean);
  pub.forEach((r) => put({ tech: techOf(r.technologies), title: r.title, client: r.client, city: r.city, sector: r.sector, year: r.year, lon: r.lon, lat: r.lat, cover: r.images[0]?.url, href: `referencias.html#ref=${encodeURIComponent(r.id)}`, tags: tagsOf(r.rawAttrs || r.attrs), ai: aiOf(r.rawAttrs || r.attrs) }));
  const fromFeature = (layer) => (f) => {
    const a = f.attributes || {}, g = f.geometry;
    return { tech: techOf(a[F.technologies]), title: a[F.title], client: a[F.client], city: a[F.city], sector: a[F.sector], year: a[F.year], short: a.titulo_corto, gid: a[Object.keys(a).find((k) => /^globalid$/i.test(k))], code: a.codigo, lon: g?.longitude ?? g?.x, lat: g?.latitude ?? g?.y, geom: g?.type === 'point' ? g : null, oid: a[layer.objectIdField], layer, tags: tagsOf(a), ai: aiOf(a) };
  };
  // Las capas del mapa web (la nuestra de resultados no cuenta)
  const featureLayers = () => (map.view?.map?.allLayers?.toArray?.() ?? []).filter((l) => l.type === 'feature' && !String(l.id).startsWith(RESULTS_ID));
  const query = async (layer, q) => {
    q.outFields = ['*'];
    q.returnGeometry = true;
    q.outSpatialReference = { wkid: 4326 };
    return (await layer.queryFeatures(q)).features.filter((f) => f.attributes?.[F.title]).map(fromFeature(layer));
  };

  await map.componentOnReady?.();
  // --- Encuadre: el contexto es nacional. El agente de navegación acerca mucho el mapa cuando
  // encuentra algo; como eso ocurre bajo el velo de «pensando», al llegar la respuesta se vuelve
  // sin animación al encuadre de partida antes de descubrir el mapa: las balizas ya dicen dónde
  // está cada referencia. Si la pregunta solo pedía navegar (sin referencias), se respeta su salto.
  let home = null, go = null;
  const mapReady = (map.viewOnReady?.() ?? Promise.resolve()).then(async () => {
    const view = map.view;
    fit();
    home = { viewpoint: view.viewpoint.clone(), extent: view.extent.clone(), scale: view.scale };
    go = view.goTo.bind(view);
    for (const layer of featureLayers()) {
      try { (await query(layer, layer.createQuery())).forEach(put); } catch { /* capa sin los campos de referencias */ }
    }
  }).catch(() => {});

  // La conversación flota sobre el mapa: se reserva su ancho para que el centro y los controles
  // del mapa queden en la parte visible.
  function fit() {
    const view = map.view;
    if (!view || root.dataset.mode === 'chat') return;
    const right = matchMedia('(max-width: 820px)').matches ? 0 : chat.offsetWidth;
    // Con resultados, la tira de fichas tapa la parte baja del mapa: también se reserva
    const bottom = hits.hidden ? 0 : Math.round(hits.getBoundingClientRect().height);
    view.padding = { top: 0, left: 0, bottom, right };
  }
  addEventListener('resize', () => setTimeout(fit, 700));

  function frame() {
    if (!home || !go) return Promise.resolve();
    const pts = shown.map((r) => r.geom).filter(Boolean);
    if (!pts.length) return Promise.resolve();
    // Zoom a la extensión de los resultados, con margen para las balizas y sus nombres. Nunca más cerca
    // que la escala de «Situar» (provincia, no calle): con un solo resultado, se centra en él a esa escala.
    fit();
    const min = agent.situateScale || 1500000, opts = { duration: 1100 };
    if (pts.length === 1) return go({ center: pts[0], scale: min }, opts).catch(() => {});
    const view = map.view;
    // Las referencias llegan en grados; el mapa trabaja en Web Mercator y goTo no proyecta una extensión en grados
    const merc = view.spatialReference?.isWebMercator && pts[0].spatialReference?.isWGS84;
    const X = (p) => (merc ? p.x * 111319.49 : p.x), Y = (p) => (merc ? Math.log(Math.tan(Math.PI / 4 + (p.y * Math.PI) / 360)) * 6378137 : p.y);
    const xs = pts.map(X), ys = pts.map(Y);
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = Math.max(x1 - x0, y1 - y0) * 0.1 || 1;
    x0 -= pad; x1 += pad * 2.5; y0 -= pad; y1 += pad; // a la derecha, más: ahí van los nombres de las balizas
    // Centro y escala calculados aquí (goTo con una extensión sin tipar solo centra): la escala es la que
    // hace caber la extensión en la parte visible del mapa, descontando conversación y fichas
    const pd = view.padding || {}, w = Math.max(200, view.width - (pd.left || 0) - (pd.right || 0)), h = Math.max(160, view.height - (pd.top || 0) - (pd.bottom || 0));
    const scale = Math.max(min, Math.max((x1 - x0) / w, (y1 - y0) / h) * 96 * 39.37);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const center = merc ? [cx / 111319.49, (Math.atan(Math.sinh(cy / 6378137)) * 180) / Math.PI] : { type: 'point', x: cx, y: cy, spatialReference: pts[0].spatialReference };
    return go({ center, scale }, opts).catch(() => {});
  }

  // --- Modo: con mapa o solo conversación
  function setMode(mode) {
    const before = root.dataset.mode, view = mode === 'solo' ? 'map' : mode;
    root.dataset.mode = view;
    root.classList.toggle('is-wide', mode === 'solo');
    $('#chatHost').inert = mode === 'solo';
    $$('.viewtoggle [data-mode]', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    localStorage.setItem('refs.agent.mode', mode);
    // Al pasar de tira a cuadrícula (o al revés) las fichas vuelven a entrar escalonadas
    if (before !== view && shown.length) cards.innerHTML = cardsHtml();
    setTimeout(fit, 700);
  }
  $('.viewtoggle', root).addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });

  // --- De la respuesta del agente a fichas, balizas y símbolos
  const cards = $('#cards'), hits = $('#hits'), pins = $('#pins'), wires = $('#links'), legend = $('#legend'), clusters = $('#clusters');
  // Tira de fichas: cuando no caben, se recorre con flechas (como la galería de una ficha)
  const prevBtn = $('#hitsPrev'), nextBtn = $('#hitsNext');
  const rail = () => {
    const more = cards.scrollWidth - cards.clientWidth > 4;
    prevBtn.hidden = !more || cards.scrollLeft < 4;
    nextBtn.hidden = !more || cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 4;
  };
  const slide = (dir) => cards.scrollBy({ left: dir * Math.max(280, cards.clientWidth * 0.8), behavior: 'smooth' });
  prevBtn.addEventListener('click', () => slide(-1));
  nextBtn.addEventListener('click', () => slide(1));
  cards.addEventListener('scroll', rail, { passive: true });
  new ResizeObserver(rail).observe(cards);
  new MutationObserver(rail).observe(cards, { childList: true });
  let knots = []; // estado de cada referencia en la vista de clústeres
  const mine = new WeakMap(); // efecto que ponemos nosotros en cada vista de capa, para no confundirlo con el del agente
  let shown = [], edges = [];

  const cardsHtml = () => shown.map((r, k) => `
    <article class="hit" style="--k:${k}" data-k="${k}"${Number.isFinite(r.lon) ? ` data-go="${k}" tabindex="0" role="button" aria-pressed="false" aria-label="Situar en el mapa: ${esc(r.title)}"` : ''}>
      <div class="hit__img"><img src="${esc(r.cover || artFor(`hit-${r.title}`))}" alt="" loading="lazy"><b>${k + 1}</b></div>
      <div class="hit__body">
        <small class="mono">${esc([r.sector, r.year].filter(Boolean).join(' · '))}</small>
        <strong title="${esc(r.title)}">${esc(r.title)}</strong>
        <p title="${esc([r.client, r.city].filter(Boolean).join(' · '))}">${esc([r.client, r.city].filter(Boolean).join(' · '))}</p>
        <div class="hit__acts">
          ${r.href ? `<a class="mv__tool mono" href="${esc(r.href)}">Ver ficha →</a>` : '<span class="mono hit__tag">Interna</span>'}
        </div>
      </div>
    </article>`).join('');

  function render(list) {
    shown = list.slice(0, 12);
    fold(false); // con resultados nuevos, las fichas vuelven a verse
    hits.hidden = !shown.length;
    $('#atlasEmpty').hidden = shown.length > 0;
    $('#hitsN').textContent = shown.length;
    cards.innerHTML = cardsHtml();
    fit(); // la tira de fichas aparece o desaparece: el mapa ajusta su zona útil
    pins.innerHTML = shown.map((r, k) => (r.geom ? `<div class="pin" data-k="${k}" style="--k:${k}"><button type="button" aria-label="${esc(r.title)}">${k + 1}</button><span>${esc(r.short || r.title)}</span></div>` : '')).join('');
    // Clústeres: un círculo por referencia; los que quedan cerca viajan hasta fundirse en uno
    knots = shown.map((r, k) => (r.geom ? { k, own: r.geom, at: r.geom.clone(), goal: r.geom.clone(), tx: r.geom.x, ty: r.geom.y, size: 22, alpha: 1, count: 1, lead: true, members: [k] } : null)).filter(Boolean);
    clusters.innerHTML = knots.map((s) => `<button type="button" class="cl" data-k="${s.k}" aria-label="${esc(shown[s.k].title)}">${s.k + 1}</button>`).join('');
    connect();
    track();
    emphasize().catch(() => {});
    paint().catch(() => {});
  }

  // --- Conexiones: se unen las referencias que comparten tecnologías, con un trazo que fluye y un destello que lo
  // recorre. Para no llenar el mapa de líneas, cada una se une a las que más tecnologías comparte (árbol de expansión
  // máxima por tecnologías en común; a igualdad, la más cercana). Las que no comparten ninguna quedan sueltas.
  let linked = localStorage.getItem('refs.agent.links') !== null ? localStorage.getItem('refs.agent.links') === '1' : agent.results?.links !== false;
  function connect() {
    edges = [];
    const pts = shown.map((r, k) => ({ k, r })).filter((p) => p.r.geom);
    const dist = (a, b) => Math.hypot((a.r.lon - b.r.lon) * Math.cos((a.r.lat * Math.PI) / 180), a.r.lat - b.r.lat);
    if (linked && pts.length > 1) {
      const keys = new Map(pts.map((p) => [p.k, new Set((p.r.tech || []).map(techKey))]));
      const pairs = [];
      pts.forEach((a, i) => pts.slice(i + 1).forEach((b) => {
        const both = [...keys.get(a.k)].filter((t) => keys.get(b.k).has(t)).length, d = dist(a, b);
        if (both && d > 0.02) pairs.push({ a: a.k, b: b.k, both, d }); // dos referencias en el mismo sitio no se unen
      }));
      pairs.sort((x, y) => y.both - x.both || x.d - y.d);
      const up = new Map(pts.map((p) => [p.k, p.k]));
      const root = (k) => { while (up.get(k) !== k) k = up.get(k); return k; };
      pairs.forEach(({ a, b, both }) => { const ra = root(a), rb = root(b); if (ra !== rb) { up.set(ra, rb); edges.push([a, b, both]); } });
    }
    wires.innerHTML = edges.map((_, i) => `
      <path class="wire__base" data-e="${i}" style="--i:${i};--n:${Math.min(edges[i][2], 4)}"/>
      <path class="wire__flow" data-e="${i}" id="wire${i}" style="--i:${i}"/>
      <circle class="wire__spark" r="3.2" style="--i:${i}"><animateMotion dur="${(2.6 + (i % 3) * 0.5).toFixed(1)}s" begin="${(0.9 + i * 0.25).toFixed(2)}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="0.5 0 0.5 1"><mpath href="#wire${i}"/></animateMotion></circle>`).join('');
  }

  // Las balizas y las conexiones son HTML y SVG: se recolocan en cada fotograma mientras haya resultados.
  let raf = 0;
  function track() {
    cancelAnimationFrame(raf);
    const els = $$('.pin', pins), lines = $$('path', wires), dots = $$('.cl', clusters);
    if (!els.length) return;
    const at = new Map();
    const reach = agent.results?.clusterRadius || 90;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const view = map.view;
      if (!view?.ready || root.dataset.mode !== 'map') return;
      if (root.dataset.style === 'cluster') {
        // Se agrupan las referencias que en pantalla quedan a menos de `reach` píxeles. Cada una
        // se desplaza con suavidad hacia el centro de su grupo (o de vuelta a su sitio al acercar),
        // así que la fusión y la separación se ven como un movimiento, no como un salto.
        const scr = knots.map((s) => view.toScreen(s.own));
        const free = new Set(knots.keys());
        for (const i of knots.keys()) {
          if (!free.has(i) || !scr[i]) continue;
          const group = [...free].filter((j) => scr[j] && Math.hypot(scr[i].x - scr[j].x, scr[i].y - scr[j].y) < reach);
          group.forEach((j) => free.delete(j));
          const cx = group.reduce((t, j) => t + knots[j].own.x, 0) / group.length, cy = group.reduce((t, j) => t + knots[j].own.y, 0) / group.length;
          group.forEach((j, n) => Object.assign(knots[j], { tx: cx, ty: cy, count: group.length, lead: n === 0, members: group.map((g) => knots[g].k) }));
        }
        knots.forEach((s, i) => {
          s.at.x += (s.tx - s.at.x) * 0.12;
          s.at.y += (s.ty - s.at.y) * 0.12;
          s.goal.x = s.tx;
          s.goal.y = s.ty;
          const p = view.toScreen(s.at), goal = view.toScreen(s.goal) || p;
          if (!p) return;
          const arrived = Math.hypot(p.x - goal.x, p.y - goal.y) < 6;
          s.size += ((s.count > 1 ? (s.lead ? 30 + 9 * Math.sqrt(s.count) : 16) : 22) - s.size) * 0.14;
          s.alpha += ((s.lead || !arrived ? 1 : 0) - s.alpha) * 0.18;
          const el = dots[i], label = s.count > 1 ? (s.lead && arrived ? String(s.count) : '') : String(s.k + 1);
          el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
          el.style.setProperty('--s', `${s.size.toFixed(1)}px`);
          el.style.opacity = s.alpha.toFixed(2);
          el.style.pointerEvents = s.alpha > 0.5 ? '' : 'none';
          el.style.zIndex = s.lead ? 2 : 1;
          if (el.textContent !== label) el.textContent = label;
          el.classList.toggle('is-group', s.count > 1 && s.lead && arrived);
        });
        return;
      }
      els.forEach((el) => {
        const k = Number(el.dataset.k), p = view.toScreen(shown[k].geom);
        if (!p) return;
        at.set(k, p);
        el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      });
      lines.forEach((path) => {
        const [i, j] = edges[Number(path.dataset.e)], a = at.get(i), b = at.get(j);
        if (!a || !b) return;
        // Arco: el punto de control se separa de la recta en proporción a su longitud
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, bend = dx >= 0 ? -0.22 : 0.22;
        path.setAttribute('d', `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${(mx - dy * bend).toFixed(1)} ${(my + dx * bend).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      });
    };
    tick();
  }

  // El resto de puntos se atenúa y los encontrados brillan: simbología distinta sin tocar la capa.
  async function emphasize() {
    const view = map.view;
    if (!view) return;
    const byLayer = new Map();
    shown.forEach((r) => { if (r.layer && r.oid !== undefined) byLayer.set(r.layer, [...(byLayer.get(r.layer) || []), r.oid]); });
    for (const layer of featureLayers()) {
      const lv = await view.whenLayerView(layer).catch(() => null);
      if (!lv) continue;
      const ids = byLayer.get(layer);
      if (ids?.length) {
        lv.featureEffect = { filter: { objectIds: ids }, includedEffect: `drop-shadow(0px, 0px, 7px, ${css('--c-accent-2')}) brightness(1.25)`, excludedEffect: 'grayscale(100%) opacity(32%)' };
        mine.set(lv, lv.featureEffect);
      } else if (lv.featureEffect && lv.featureEffect === mine.get(lv)) {
        lv.featureEffect = null;
      }
    }
  }

  // Retira nuestro resaltado de las capas del mapa web (no toca el que haya puesto el agente)
  function clearOwnEffects() {
    for (const lv of map.view?.allLayerViews?.toArray?.() ?? []) {
      if (lv.featureEffect && lv.featureEffect === mine.get(lv)) lv.featureEffect = null;
      mine.delete(lv);
    }
  }

  // Términos en negrita de la respuesta (Markdown **así** o __así__), sin repetir
  const STOP = new Set(['a', 'al', 'de', 'del', 'el', 'la', 'las', 'los', 'en', 'y', 'e', 'o', 'da', 'do', 'das', 'dos', 'les', 'l', 'd']);
  const words = (s) => norm(s).split(/[^a-z0-9ñ]+/).filter((w) => w && !STOP.has(w));
  const boldTerms = (text) => [...new Set([...String(text || '').matchAll(/(\*\*|__)(.+?)\1/g)].map((m) => m[2].trim()).filter((t) => t.length > 2 && t.length < 80))];
  const namesRef = (term, r) => {
    const w = words(term);
    if (!w.length || w.every((x) => x.length < 4)) return false; // siglas cortas sueltas («SAT», «IA»): no identifican una referencia
    return [r.client, r.city, r.title, r.short].some((f) => { const have = new Set(words(f)); return have.size && w.every((x) => have.has(x)); });
  };
  // Valores de categoría que aparecen en un texto: todas las palabras del valor están en él («IA Boot Sprint»
  // en «2 servicios de IA Boot Sprint»). Las siglas de dos letras («IA») solo cuentan si son el texto entero, y de
  // los que se solapan se queda el más largo («Soluciones GeoIA» y no «GeoIA»).
  const tagsIn = (text, tags) => {
    const have = new Set(words(text)), whole = norm(text).replace(/[^a-z0-9ñ]+/g, ' ').trim();
    const hit = tags.filter((t) => {
      const w = words(t);
      if (!w.length) return false;
      if (w.every((x) => x.length < 4)) return whole === w.join(' ') || (w.join('').length >= 3 && w.every((x) => have.has(x)));
      return w.every((x) => have.has(x));
    });
    return hit.filter((t) => !hit.some((o) => o !== t && words(o).length > words(t).length && words(t).every((x) => words(o).includes(x))));
  };

  // Identificadores de entidad que el agente da en una tabla de su respuesta: a veces solo devuelve eso, sin
  // títulos ni códigos que reconocer. La columna puede llamarse OBJECTID, como el campo identificador de la capa,
  // como su alias, o «ID» / «Identificador» (el agente traduce la cabecera).
  function tableIds(text, layer) {
    const ids = new Set(), lines = String(text || '').split('\n').map((l) => l.trim());
    const cells = (l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const oid = layer.objectIdField, alias = layer.fields?.find((f) => f.name === oid)?.alias;
    const names = new Set(['objectid', 'oid', 'fid', 'id', 'identificador', 'identificadorobjeto', norm(oid).replace(/\W/g, ''), norm(alias).replace(/\W/g, '')].filter(Boolean));
    const key = { test: (h) => names.has(norm(h).replace(/\W/g, '')) };
    for (let i = 0; i < lines.length - 1; i++) {
      if (!lines[i].startsWith('|') || !/^\|?\s*:?-{2,}/.test(lines[i + 1])) continue;
      const col = cells(lines[i]).findIndex((h) => key.test(h.replace(/[*_`]/g, '')));
      if (col < 0) continue;
      for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
        const v = String(cells(lines[j])[col] ?? '').replace(/[*_`\s]/g, '');
        if (/^\d+$/.test(v) && Number(v) > 0) ids.add(Number(v)); // solo números enteros: un código «REF-2024-03» no es un identificador
      }
    }
    return [...ids];
  }

  // --- Smart mapping: los resultados se cargan en una capa en memoria y el SDK propone su
  // simbología (valores únicos por el campo configurado o mapa de calor); aquí solo se le ponen
  // los colores del sitio. La capa se retira mientras el agente trabaja para que solo vea las
  // capas del mapa web.
  let style = localStorage.getItem('refs.agent.style') || agent.results?.style || 'pins';
  if (!STYLES.some((s) => s.key === style)) style = 'pins';
  let mods = null, turn = 0;
  const smart = () => (mods ??= window.$arcgis.import([
    '@arcgis/core/layers/FeatureLayer.js', '@arcgis/core/Graphic.js',
    '@arcgis/core/smartMapping/renderers/type.js', '@arcgis/core/smartMapping/statistics/heatmapStatistics.js',
  ]).then(([FeatureLayer, Graphic, typeRenderer, heatStats]) => ({ FeatureLayer, Graphic, typeRenderer, heatStats })));
  const resultLayers = () => (map.view?.map?.layers?.toArray?.() ?? []).filter((l) => String(l.id).startsWith(RESULTS_ID));
  const dropLayer = () => resultLayers().forEach((l) => map.view.map.remove(l));
  // Las capas de resultados entran y salen fundiéndose, sin saltos
  const fade = (layer, to, ms = 500) => new Promise((ok) => {
    const from = layer.opacity, t0 = performance.now();
    const tick = (t) => { const k = Math.min(1, (t - t0) / ms); layer.opacity = from + (to - from) * k; if (k < 1) requestAnimationFrame(tick); else ok(); };
    requestAnimationFrame(tick);
  });
  const say = (html) => { legend.classList.remove('is-in'); legend.innerHTML = html; void legend.offsetWidth; legend.classList.add('is-in'); };

  async function paint() {
    const mineTurn = ++turn;
    // Con un solo resultado no hay nada que agrupar ni unir: densidad, rejilla, clústeres y conexiones se
    // ocultan y se ve como referencias, sin olvidar la forma elegida para la próxima consulta
    const one = shown.filter((r) => r.geom).length < 2;
    const use = one && SPREAD.has(style) ? 'pins' : style;
    $$('#styles [data-style]').forEach((b) => { b.hidden = one && SPREAD.has(b.dataset.style); });
    $('#linksToggle').hidden = one;
    $('.atlas__styles > i').hidden = one;
    root.classList.toggle('is-single', one);
    root.dataset.style = use;
    $$('#styles [data-style]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === use)));
    $('#linksToggle').setAttribute('aria-pressed', String(linked));
    const old = resultLayers();
    old.forEach((l) => fade(l, 0, 350).then(() => map.view?.map?.remove(l)));
    const view = map.view, pts = shown.map((r, k) => ({ r, k })).filter((p) => p.r.geom);
    if (!view || use === 'pins' || !pts.length) { say(''); return; }
    // Los clústeres se dibujan como elementos propios (track), para poder animar su fusión
    if (use === 'cluster') { say('<span>Se funden y se separan según te alejas o te acercas · pulsa un grupo para abrirlo</span>'); return; }
    try {
      const { FeatureLayer, Graphic, typeRenderer, heatStats } = await smart();
      if (mineTurn !== turn) return;
      const layer = new FeatureLayer({
        id: `${RESULTS_ID}-${mineTurn}`, title: 'Resultados', opacity: 0, listMode: 'hide', popupEnabled: false, legendEnabled: false,
        objectIdField: 'oid', geometryType: 'point', spatialReference: { wkid: 4326 },
        fields: [{ name: 'oid', type: 'oid' }, { name: 'titulo', type: 'string' }, { name: 'grupo', type: 'string' }],
        source: pts.map(({ r, k }) => new Graphic({ geometry: { type: 'point', longitude: r.lon, latitude: r.lat, spatialReference: { wkid: 4326 } }, attributes: { oid: k + 1, titulo: r.title, grupo: String(r[groupBy] ?? 'Sin dato') } })),
      });
      view.map.add(layer);
      await layer.when();
      await view.whenLayerView(layer);
      if (mineTurn !== turn) { view.map.remove(layer); return; }
      if (use === 'type') {
        const { renderer } = await typeRenderer.createRenderer({ layer, view, field: 'grupo', numTypes: 6, defaultSymbolEnabled: true });
        const series = ['--s1', '--s2', '--s3', '--s4', '--s5'].map((v) => rgb(css(v))), other = rgb(css('--s-other'));
        const halo = (c) => ({ type: 'simple-marker', size: 34, color: [...c, 0.3], outline: { color: [...c, 1], width: 2 } });
        renderer.uniqueValueInfos.forEach((u, i) => { u.symbol = halo(series[i] || other); });
        renderer.defaultSymbol = halo(other);
        layer.renderer = renderer;
        say(renderer.uniqueValueInfos.map((u, i) => `<span style="--i:${i}"><i style="--c:rgb(${(series[i] || other).join(' ')})"></i>${esc(u.label ?? u.value)}</span>`).join(''));
      } else if (use === 'bins') {
        // Rejilla: celdas geográficas coloreadas por cuántas referencias caen dentro
        const cold = rgb(css('--c-accent')), hot = rgb(css('--c-accent-2'));
        layer.renderer = { type: 'simple', symbol: { type: 'simple-marker', size: 6, color: [...hot, 1] } };
        layer.featureReduction = {
          type: 'binning', fixedBinLevel: agent.results?.binLevel || 3,
          fields: [{ name: 'total', statisticType: 'count', onStatisticField: 'oid' }],
          renderer: {
            type: 'simple', symbol: { type: 'simple-fill', color: [...cold, 0.4], outline: { color: [...cold, 0.9], width: 1 } },
            visualVariables: [{ type: 'color', field: 'total', stops: [{ value: 1, color: [...cold, 0.42] }, { value: Math.max(2, Math.ceil(pts.length / 2)), color: [...hot, 0.8] }] }],
          },
          labelingInfo: [{ deconflictionStrategy: 'none', labelExpressionInfo: { expression: 'Text($feature.total)' }, labelPlacement: 'always-horizontal', symbol: { type: 'text', color: [255, 255, 255], haloColor: [6, 10, 17], haloSize: 1.5, font: { size: 11, weight: 'bold' } } }],
        };
        say('<span class="is-ramp">1 <i></i> más referencias por celda</span>');
      } else {
        // Densidad que crece con la concentración. El mapa de calor automático toma como máximo el punto más
        // denso de la vista: con referencias separadas, cada una es «el máximo» y todas salen igual, con un halo.
        // Aquí se mide cuánto pesa una referencia sola y el máximo se fija en `heatSaturate` referencias juntas
        // (3 por defecto): una aislada queda en azul tenue y solo las zonas donde se agrupan llegan al cálido.
        // El radio va en la escala de la vista al crearla (referenceScale): es una distancia en el terreno, así
        // que al acercarse las referencias próximas se separan y al alejarse se suman.
        const R = agent.results?.heatRadius || 46, K = Math.max(2, agent.results?.heatSaturate || 3);
        const all = await heatStats({ layer, view, radius: R });
        const p0 = pts[0].r;
        const solo = new FeatureLayer({
          id: `${RESULTS_ID}-solo-${mineTurn}`, opacity: 0, listMode: 'hide', popupEnabled: false, legendEnabled: false,
          objectIdField: 'oid', geometryType: 'point', spatialReference: { wkid: 4326 }, fields: [{ name: 'oid', type: 'oid' }],
          source: [new Graphic({ geometry: { type: 'point', longitude: p0.lon, latitude: p0.lat, spatialReference: { wkid: 4326 } }, attributes: { oid: 1 } })],
        });
        view.map.add(solo);
        let one = null;
        try { await view.whenLayerView(solo); one = (await heatStats({ layer: solo, view, radius: R })).max; } finally { view.map.remove(solo); }
        if (mineTurn !== turn) { view.map.remove(layer); return; }
        const peak = one > 0 ? one : all.max / K;
        const cold = rgb(css('--c-accent')), hot = rgb(css('--c-accent-2'));
        layer.renderer = {
          type: 'heatmap', radius: R, referenceScale: view.scale, minDensity: 0, maxDensity: Math.max(all.max || 0, peak * K),
          colorStops: [
            { ratio: 0, color: [...cold, 0] }, { ratio: 0.06, color: [...cold, 0] }, { ratio: 0.16, color: [...cold, 0.28] },
            { ratio: 1 / K, color: [...cold, 0.72] }, { ratio: Math.min(0.75, 2 / K), color: [...hot, 0.85] }, { ratio: 1, color: [255, 244, 214, 0.97] },
          ],
        };
        say(`<span class="is-ramp">1 referencia <i></i> ${K} o más juntas</span>`);
      }
      if (mineTurn === turn) fade(layer, 1);
    } catch (e) {
      dropLayer();
      say('');
      toast(`No se pudo aplicar la simbología: ${e.message}`, 'err');
    }
  }

  $('#styles').innerHTML = STYLES.map((s) => `<button type="button" class="chip" data-style="${s.key}" aria-pressed="${s.key === style}">${esc(s.label)}</button>`).join('');
  $('#styles').addEventListener('click', (e) => {
    const b = e.target.closest('[data-style]');
    if (!b) return;
    style = b.dataset.style;
    localStorage.setItem('refs.agent.style', style);
    paint().catch(() => {});
  });
  $('#linksToggle').addEventListener('click', () => {
    linked = !linked;
    localStorage.setItem('refs.agent.links', linked ? '1' : '0');
    $('#linksToggle').setAttribute('aria-pressed', String(linked));
    connect();
    track();
  });

  // Consultas que el agente de datos ejecutó para responder, sacadas de su registro de pasos (message.log, que el
  // componente rellena aunque no se muestre): «LLM invoked queryFeatures tool with arguments: {targetLayer: {layerId,
  // where, …}, useCurrentExtent}». Es su resultado, no una interpretación de lo que escribe.
  function agentQueries(message) {
    const log = message?.log ?? [...(assistant.messages || [])].reverse().find((m) => m.role === 'assistant')?.log;
    const lines = log?.toArray?.() ?? (Array.isArray(log) ? log : []);
    const out = [];
    for (const line of lines) {
      const m = String(line).match(/invoked queryFeatures tool with arguments:\s*(\{[\s\S]*\})\s*$/);
      if (!m) continue;
      try {
        const args = JSON.parse(m[1]);
        [].concat(args.targetLayer ?? args.targetLayers ?? []).forEach((t) => t?.layerId && out.push({ ...t, extent: Boolean(args.useCurrentExtent) }));
      } catch { /* argumentos que no son JSON */ }
    }
    return out;
  }

  async function collect(message) {
    const found = new Map();
    const add = (r) => { const known = pool.get(norm(r.title)); found.set(norm(r.title), { ...known, ...r, cover: known?.cover, href: known?.href }); };

    // 0) Las entidades que devolvieron las consultas del propio agente: si consultó, eso es la respuesta (también
    //    cuando no encontró nada) y no se interpreta su texto
    const asked0 = agentQueries(message);
    let queried = false;
    for (const t of asked0) {
      const layer = map.view?.map?.allLayers?.find((l) => l.id === t.layerId);
      if (layer?.type !== 'feature') continue;
      try {
        const q = layer.createQuery();
        q.where = t.where || '1=1';
        if (Array.isArray(t.objectIds) && t.objectIds.length) q.objectIds = t.objectIds;
        if (t.extent && map.view?.extent) q.geometry = map.view.extent;
        (await query(layer, q)).forEach(add);
        queried = true;
      } catch { /* consulta que no se puede repetir: se sigue con lo demás */ }
    }

    // 1) Lo que el agente ha dejado filtrado o resaltado en el mapa
    for (const lv of map.view?.allLayerViews?.toArray?.() ?? []) {
      const fx = lv.featureEffect;
      const filter = lv.filter || (fx && fx !== mine.get(lv) ? fx.filter : null);
      if (lv.layer?.type !== 'feature' || String(lv.layer.id).startsWith(RESULTS_ID) || !filter) continue;
      try { (await query(lv.layer, filter.createQuery())).forEach(add); } catch { /* filtro no consultable */ }
    }
    // 2) Las entidades de las tablas de su respuesta que solo traen el identificador (OBJECTID)
    for (const layer of queried ? [] : featureLayers()) {
      const ids = tableIds(message?.content, layer);
      if (!ids.length) continue;
      try { const q = layer.createQuery(); q.objectIds = ids; (await query(layer, q)).forEach(add); } catch { /* sin acceso a esas entidades */ }
    }
    // 3–7) Solo si el agente no ha consultado (preguntas que responde sin buscar): lectura de su texto como respaldo
    // 3) Los proyectos que nombra en su respuesta, por título, título corto, código o identificador global
    const text = queried ? '' : norm(message?.content);
    if (text) {
      pool.forEach((r, key) => {
        const names = [key, norm(r.short), norm(r.gid).replace(/[{}]/g, ''), norm(r.code)].filter((n) => n.length > 5);
        if (names.some((n) => text.includes(n))) add(r);
      });
    }
    // 4) Las que destaca en negrita por su cliente o su lugar («**Fuenlabrada** — SAT»): cada palabra con
    //    sentido del término tiene que estar, entera, en el cliente, la ciudad o el título (así «SAT» no casa con
    //    «satélite» ni «A Coruña» se queda en la «a»)
    const bold = queried ? [] : boldTerms(message?.content);
    if (bold.length) pool.forEach((r) => { if (bold.some((w) => namesRef(w, r))) add(r); });
    // 5) Si no nombra proyectos sino una categoría en negrita («**2 servicios de IA Boot Sprint**»), las
    //    referencias que tienen ese valor (servicio, tecnología, acción de IA…)
    const allTags = [...new Set([...pool.values()].flatMap((r) => r.tags || []))];
    const byTag = (text) => {
      const want = tagsIn(text, allTags).map(norm);
      if (want.length) pool.forEach((r) => { if ((r.tags || []).some((t) => want.includes(norm(t)))) add(r); });
    };
    const named = found.size > 0;
    if (!found.size) bold.forEach(byTag);
    // 6) Y si aun así no hay nada pero la pregunta pedía verlas («muéstramelos en el mapa»), la categoría de la pregunta
    const question = [...(assistant.messages || [])].reverse().find((m) => m.role === 'user')?.content || '';
    if (!queried && !found.size && /mu[eé]str|ens[eé]ñ|mapa|localiza|d[oó]nde|ver(las|los)?\b|sit[uú]a/i.test(question)) byTag(question);
    // 7) Reconocidas por categoría y la pregunta va de IA: solo las referencias que implican IA
    if (!queried && !named && /\bIA\b|inteligencia artificial|geoia|ag[eé]ntic|\bmcp\b|asistente/i.test(question)) {
      for (const [k, r] of found) if (r.ai === false || (r.ai == null && pool.get(k)?.ai === false)) found.delete(k);
    }
    // Si la pregunta pedía una forma de verlo (densidad, rejilla, clústeres…), Atlas la aplica
    const asked = norm([...(assistant.messages || [])].reverse().find((m) => m.role === 'user')?.content);
    const wanted = found.size && asked ? STYLES.find((s) => s.ask?.test(asked)) : null;
    if (wanted) style = wanted.key;
    render([...found.values()]);
    await frame();
  }

  // Seleccionar una referencia (ficha, baliza y clúster a la vez). Pulsar la que ya está seleccionada la deselecciona:
  // devuelve false y el mapa vuelve a encuadrar todos los resultados.
  const focus = (k) => {
    const again = $(`.hit.is-on[data-k="${k}"], .pin.is-on[data-k="${k}"], .cl.is-on[data-k="${k}"]`, root);
    $$('.is-on', root).forEach((n) => n.classList.remove('is-on'));
    $$('.hit[aria-pressed]', cards).forEach((n) => n.setAttribute('aria-pressed', 'false'));
    if (again) { frame(); return false; }
    $$(`[data-k="${k}"]`, root).forEach((n) => n.classList.add('is-on'));
    $(`.hit[data-k="${k}"][data-go]`, cards)?.setAttribute('aria-pressed', 'true');
    return true;
  };
  // El velo se retira cuando las fichas, las balizas y el encuadre ya están en su sitio.
  const settle = () => root.classList.remove('is-thinking');
  assistant.addEventListener('arcgisResponse', (e) => { collect(e.detail).catch(() => {}).finally(settle); });
  assistant.addEventListener('arcgisError', (e) => { settle(); toast(e.detail?.message || 'El agente no ha podido responder', 'err'); });
  assistant.addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="new"]')) return;
    assistant.clearChatHistory?.();
    render([]);
  });
  $('#hitsClear').addEventListener('click', () => render([]));
  // Ocultar las fichas para ver solo el mapa (solo con mapa: en «Solo conversación» las fichas son el resultado)
  function fold(on) {
    root.classList.toggle('is-folded', on);
    const b = $('#hitsFold');
    b.textContent = on ? `Mostrar fichas` : 'Ocultar fichas';
    b.title = on ? 'Volver a ver las fichas de los resultados' : 'Ocultar las fichas para ver solo el mapa';
    b.setAttribute('aria-expanded', String(!on));
    setTimeout(fit, 50);
  }
  $('#hitsFold').addEventListener('click', () => fold(!root.classList.contains('is-folded')));
  // Pulsar una tarjeta (o Intro / espacio con el foco en ella) la sitúa en el mapa; «Ver ficha» sigue siendo un enlace aparte
  cards.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.hit[data-go]')) { e.preventDefault(); e.target.click(); }
  });
  cards.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const b = e.target.closest('[data-go]');
    if (!b) return;
    const k = Number(b.dataset.go), r = shown[k];
    if (!focus(k)) return;
    if (root.dataset.mode === 'chat') setMode('map');
    // Situar acerca hasta ver la provincia, no la calle: no se pierde el contexto
    (go || map.view.goTo.bind(map.view))({ center: [r.lon, r.lat], scale: agent.situateScale || 1500000 }, { duration: 1200 }).catch(() => {});
  });
  clusters.addEventListener('click', (e) => {
    const el = e.target.closest('.cl');
    const s = el && knots.find((x) => String(x.k) === el.dataset.k);
    if (!s) return;
    if (s.count > 1) {
      // Abrir un grupo: se encuadran sus referencias (sin pasar de la escala de «Situar»)
      const view = map.view, pts = s.members.map((k) => shown[k].geom);
      view.goTo(pts, { duration: 1100 }).then(() => { if (view.scale < (agent.situateScale || 1500000) / 3) return view.goTo({ scale: (agent.situateScale || 1500000) / 3 }, { duration: 500 }); }).catch(() => {});
    } else {
      if (focus(s.k)) $(`.hit[data-k="${s.k}"]`, cards)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  });
  pins.addEventListener('click', (e) => {
    const p = e.target.closest('.pin');
    if (!p) return;
    if (focus(p.dataset.k)) $(`.hit[data-k="${p.dataset.k}"]`, cards)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  });

  // Mientras llega la respuesta: velo y relieve sobre el mapa, y el paso que el agente va dando.
  let idle = 0;
  setInterval(() => {
    const on = Boolean(assistant.awaitingResponse);
    send.disabled = on;
    if (on) {
      idle = 0;
      // El agente trabaja solo con las capas del mapa web y sin nuestro resaltado: así, el efecto o filtro que
      // haya al responder es siempre suyo (si aplicara el mismo sobre el nuestro, no se distinguiría)
      if (!root.classList.contains('is-thinking') || root.classList.contains('is-queued')) { turn += 1; dropLayer(); clearOwnEffects(); }
      root.classList.add('is-thinking');
      unqueue();
      step.textContent = `${assistant.awaitingResponseStep || thinking}…`;
    } else if (root.classList.contains('is-thinking') && !root.classList.contains('is-queued')) {
      // Lo normal es que lo retire settle(); esto es la red por si no llega el evento de respuesta
      idle ||= Date.now();
      if (Date.now() - idle > 3000) settle();
    }
  }, 200);

  const saved = localStorage.getItem('refs.agent.mode');
  setMode(MODES.includes(saved) ? saved : 'map');
  await mapReady;

  // --- Pregunta que llega desde el lanzador de otra página
  // Se envía solo cuando el asistente, sus agentes y la vista del mapa están listos: antes de eso
  // el componente acepta el texto pero no lo procesa.
  const pending = sessionStorage.getItem('refs.agent.q');
  sessionStorage.removeItem('refs.agent.q');
  if (pending) {
    const wait = loading(chat, 'Preparando tu pregunta');
    try {
      await assistant.componentOnReady?.();
      await Promise.race([assistantReady, later(20000)]);
      await Promise.race([map.viewOnReady?.() ?? Promise.resolve(), later(20000)]);
      await Promise.all([...assistant.children].map((el) => el.componentOnReady?.()));
      wait();
      assistant.submitMessage(pending).catch((e) => { unqueue(); settle(); toast(e.message, 'err'); });
      // Red: si el asistente no llega a ponerse a trabajar, se retira el velo
      setTimeout(() => { if (root.classList.contains('is-queued')) { unqueue(); settle(); } }, 15000);
    } catch (e) {
      wait();
      unqueue();
      settle();
      toast(e.message, 'err');
    }
  }
}
