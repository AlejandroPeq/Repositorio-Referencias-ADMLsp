// Visita guiada con Atlas. Recorre la interfaz sección a sección: un foco animado se desplaza de una
// pieza a otra mientras Atlas explica qué hace cada una. El índice marca las secciones vistas (se
// guardan en el navegador) y permite empezar por cualquiera; si la sección está en otra página, la
// visita viaja a ella y continúa allí. Solo aparecen las secciones a las que la persona tiene acceso.
import { $, $$, esc, go, presenting } from './app.js';
import { tourArt } from './tourart.js';

const SEEN = 'refs.tour.seen';
const RUN = 'refs.tour.run'; // sección en curso (sessionStorage), para continuar tras cambiar de página
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.9 5.6 3.9 8.6 10.5 10.5-6.6 1.9-9.6 4.9-10.5 10.5C11.1 16.9 8.1 13.9 1.5 12 8.1 10.1 11.1 7.1 12 1.5z"/></svg>';
const ICON = {
  inicio: 'M3 11.5 12 4l9 7.5V20h-6v-6H9v6H3z',
  referencias: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  agente: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z',
  mios: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  insights: 'M5 20v-8M12 20V4M19 20v-5',
  editor: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  colecciones: 'M4 7.5h16v12H4zM7 4.5h10M9.5 11.5l2 2 3.5-3.5',
  cuenta: 'M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7zM8 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
};

// Secciones y pasos. sel: dónde se pone el foco (el primero que se vea); click: pestaña que se abre antes;
// tags: piezas que se enseñan como fichas; art: ilustración animada (js/tourart.js). Un paso cuyo elemento no se ve se salta.
const SECTIONS = [
  { key: 'inicio', page: 'inicio', href: 'index.html', name: 'La portada', say: 'El punto de partida y el menú', steps: [
    { art: 'menu', sel: '.nav__links', title: 'El menú', text: (s) => (s.editor || s.insights ? 'Desde aquí llegas a todo. Ves las páginas que te da tu grupo en ArcGIS.' : 'Desde aquí llegas a las <b>Referencias</b> y a <b>Atlas</b>.'),
      tags: (s) => ['Referencias', s.editor && 'Mis referencias', s.insights && 'Insights', s.editor && 'Editor', 'Atlas'].filter(Boolean) },
    { art: 'explore', sel: '#explore', title: 'Explorar referencias', text: 'Entra en la galería con todos los proyectos del equipo.' },
    { art: 'latest', sel: '#latest-open', title: 'Lo último', text: 'Despliega las referencias más recientes sin salir de la portada.' },
    { art: 'stats', sel: '#stats', title: 'Las cifras', text: 'Un vistazo rápido al volumen de trabajo: referencias, clientes, sectores y tecnologías.' },
    { art: 'ask', sel: '.ask', title: 'Atlas, siempre a mano', text: 'En cualquier página, pulsa aquí y pregunta. Te propongo consultas para buscar por <b>sector, tecnología, lugar, cliente o año</b>.' },
  ] },
  { key: 'referencias', page: 'referencias', href: 'referencias.html', name: 'Referencias', say: 'Buscar, filtrar y abrir fichas', steps: [
    { art: 'search', sel: '#q', title: 'Busca lo que quieras', text: 'Escribe un cliente, una ciudad, una tecnología o un servicio: la galería se filtra al momento.' },
    { art: 'chips', sel: '#sectors', title: 'Filtra por sector', text: 'Puedes marcar <b>varios sectores a la vez</b>. «Todos» quita el filtro.' },
    { art: 'sort', sel: '#sort', title: 'Año y orden', text: 'Acota por año y elige cómo se ordenan. Las destacadas van siempre primero.' },
    { art: 'toggle', sel: '.viewtoggle', title: 'Franjas o lista', text: 'Cambia entre la galería visual y una lista compacta.' },
    { art: 'deck', sel: '#deck', title: 'Cada lámina, un proyecto', text: 'Pasa por encima para abrirla y pulsa para ver su ficha completa.', tags: ['Imágenes y vídeos', 'Huella', 'Herramientas', 'Ver proyecto'] },
  ] },
  { key: 'colecciones', page: 'referencias', href: 'referencias.html', name: 'Colecciones', say: 'Seleccionar referencias y presentarlas', access: (s) => s.signedIn && !s.demo,
    leave: () => window.refsCols?.open(false), steps: [
    { art: 'colpick', sel: '.slat.is-open .colbtn, .colbtn', act: () => window.refsCols?.open(false), title: 'Elige con el +', text: 'Pasa por una lámina y pulsa su <b>+</b> para añadirla; se marca con ✓. En la ficha tienes el botón <b>Colección</b>, y en la lista, el mismo + al final de cada fila.' },
    { art: 'coltray', sel: '.coltray', act: () => window.refsCols?.open(false), title: 'Tu colección', text: 'Aquí se acumula lo elegido. Pulsa para abrir el panel; se queda guardada aunque cambies de página.' },
    { art: 'colsteps', sel: '.colp__steps', act: () => window.refsCols?.open(true), title: 'Te guío paso a paso', text: 'Elige, ordena, da contexto y presenta o comparte: el paso en curso se ilumina.' },
    { art: 'colsort', sel: '.colp__list, .colp__empty', act: () => window.refsCols?.open(true), title: 'Ordénalas a tu gusto', text: 'Arrastra cada referencia al orden en que la vas a contar, o usa <b>Alt + ↑/↓</b>. La × la quita.' },
    { art: 'colsug', sel: '.colp__sug, .colp__bulk, .colp__ctx', act: () => window.refsCols?.open(true), title: 'Sugerencias y atajos', text: 'Te propongo lo más parecido a lo que ya tienes. Filtra la página y añade de golpe lo que se ve. Pon nombre, cliente y un texto: salen en la portada.' },
    { art: 'colshare', sel: '.colp__foot', act: () => window.refsCols?.open(true), title: 'Presenta o comparte', text: '<b>Presentar</b> la abre ya. <b>Copiar enlace</b> la lleva dentro (no se guarda en el servicio): quien lo abra entra con su cuenta y llega directo a la presentación. <b>Guardar</b> la deja en este navegador.' },
    { art: 'colshow', sel: '.colp__foot [data-c="play"]', act: () => window.refsCols?.open(true), title: 'Cómo se navega', text: 'Empieza en una <b>portada</b> con el índice. <b>← →</b> pasan de ficha (antes de la primera y tras la última, la portada). <b>Avance automático</b> pasa solo y se para al mover el cursor; <b>Espacio</b> lo pausa; <b>Esc</b> o «Portada ✕» vuelven a la portada.', tags: ['← →', 'Espacio', 'Esc', 'Portada'] },
  ] },
  { key: 'agente', page: 'agente', href: 'agent_map.html', name: 'Atlas', say: 'Preguntar y ver la respuesta en el mapa', steps: [
    { art: 'chat', sel: '#chatHost', title: 'Pregúntame en tu idioma', text: 'Escribe como hablarías: «¿qué hemos hecho en Galicia con Experience Builder?». Busco en las referencias y te respondo.' },
    { art: 'map', sel: '#mapHost', title: 'La respuesta, en el mapa', text: 'Las referencias que encuentro se encienden como balizas y aparecen en tarjetas. Pulsa una para situarla.' },
    { art: 'styles', sel: '#styles', title: 'Cambia la vista', text: 'Ve los resultados como balizas, por tipo, densidad, rejilla o agrupados.' },
    { art: 'modes', sel: '.viewtoggle', title: 'Mapa, conversación o ambos', text: 'Dale todo el espacio al mapa, a la conversación o repártelo.' },
  ] },
  { key: 'mios', page: 'mios', href: 'mis-referencias.html', name: 'Mis referencias', say: 'Tu trabajo, tu nivel y la clasificación', access: (s) => s.editor, steps: [
    { art: 'level', sel: '#mineCard', title: 'Tu nivel', text: 'Cada referencia suma puntos. Sube de fase y desbloquea <b>logros</b> que dan puntos extra.' },
    { art: 'kpis', sel: '#kpisMine', title: 'Tus cifras', text: 'Cuántas referencias llevas, en qué estado están y qué falta por completar.' },
    { art: 'tabs', sel: '#mineTabs', title: 'Cuatro vistas', text: 'Cambia de vista para ver tu trabajo de otra forma.', tags: ['Referencias', 'Calendario', 'Visión IA', 'Clasificación'] },
    { art: 'rows', sel: '#chMineList', click: '#mineTabs [data-view="list"]', title: 'El seguimiento', text: 'Agrupa por cliente o por estado; pulsa el chip activo para verlas todas sin agrupar. Cada fila abre la referencia.' },
    { art: 'preview', sel: '#mineBar', title: 'Ver como otra persona', text: 'Como propietaria del servicio, puedes ver la página tal como la ve cada miembro del equipo.' },
  ] },
  { key: 'insights', page: 'insights', href: 'insights.html', name: 'Insights', say: 'Análisis de todo el trabajo del equipo', access: (s) => s.insights, steps: [
    { art: 'tabs:3', sel: '#tabs', title: 'Tres miradas', text: 'Analiza las referencias desde tres ángulos.', tags: ['Tecnología', 'Visión IA', 'Calidad de los datos'] },
    { art: 'filterbar', sel: '.ibar', title: 'Un filtro para todo', text: 'Referencias, sector, estado y años: el filtro se aplica a todas las pestañas a la vez.' },
    { art: 'kpis', sel: '#kpisTech', title: 'Indicadores', text: 'Las cifras clave del conjunto filtrado, siempre arriba.' },
    { art: 'charts', sel: '#pPack', title: 'Gráficos que responden', text: 'Pasa por encima para ver el detalle y pulsa para filtrar por lo que te interesa.' },
  ] },
  { key: 'editor', page: 'editor', href: 'editor.html', name: 'Editor', say: 'Dar de alta y mantener referencias', access: (s) => s.editor, steps: [
    { art: 'elist', sel: '#elist', title: 'Todas las referencias', text: 'Elige una para editarla o búscala por nombre o cliente.' },
    { art: 'new', sel: '#new', title: 'Nueva referencia', text: 'Empieza una referencia desde cero.' },
    { art: 'auto', sel: '#auto', title: 'Atlas te la rellena', text: 'Describe el proyecto en una frase o usa una plantilla y relleno lo que pueda. Tú revisas.' },
    { art: 'stepper', sel: '#steps', title: 'Paso a paso', text: 'El formulario va por pasos; cada uno muestra cuánto falta. Las imágenes se optimizan solas al subirlas.' },
    { art: 'save', sel: '.form__foot', title: 'Nada se guarda sin ti', text: 'Los cambios no llegan al servicio hasta que pulsas <b>Guardar</b>. «Descartar» los deshace.' },
  ] },
  { key: 'cuenta', page: null, name: 'Tu cuenta', say: 'Tu menú y esta visita', steps: [
    { art: 'account', sel: '[data-auth]', title: 'Tu menú', text: (s) => (s.editor || s.insights || s.owner
      ? 'Aquí tienes la <b>visita guiada</b> cuando quieras, el <b>modo presentación</b> para enseñar la experiencia a un cliente sin Editar ni páginas internas, y cerrar sesión.'
      : 'Aquí tienes la <b>visita guiada</b> cuando quieras y cerrar sesión.') },
  ] },
];

let session = {};
const page = () => document.body.dataset.page;
// La visita solo existe con sesión iniciada; cada sección, solo para quien tiene acceso a su página
const allowed = () => Boolean(session.signedIn && !session.demo);
const sections = () => (allowed() ? SECTIONS.filter((s) => (!s.access || s.access(session)) && !(s.access && presenting())) : []);
const val = (v) => (typeof v === 'function' ? v(session) : v);
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
const markSeen = (key) => { const s = seen(); s.add(key); localStorage.setItem(SEEN, JSON.stringify([...s])); };
export const tourProgress = () => { const all = sections(), s = seen(); return { done: all.filter((x) => s.has(x.key)).length, total: all.length }; };
export const tourAllowed = () => allowed();
const nextPending = (after) => { const all = sections(), s = seen(), k = all.findIndex((x) => x.key === after); return [...all.slice(k + 1), ...all.slice(0, k + 1)].find((x) => !s.has(x.key) && x.key !== after); };
const here = (sec) => !sec.page || sec.page === page();
const visible = (el) => Boolean(el) && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const find = (step) => step.sel.split(',').map((s) => $(s.trim())).find(visible) || null;
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Índice
export function tourIndex() {
  $('#tourix')?.remove();
  if (!sections().length) return;
  const all = sections(), s = seen(), { done, total } = tourProgress(), next = all.find((x) => !s.has(x.key)) || all[0];
  const dlg = document.createElement('dialog');
  dlg.id = 'tourix';
  dlg.className = 'tourix';
  dlg.setAttribute('aria-label', 'Visita guiada');
  const C = 2 * Math.PI * 26;
  const state = (x) => (s.has(x.key) ? 'seen' : x === next ? 'next' : 'todo');
  const label = { seen: '✓ Vista', next: 'Siguiente', todo: 'Pendiente' };
  dlg.innerHTML = `
    <header class="tourix__head">
      <svg class="tourix__topo" viewBox="0 0 760 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${[40, 70, 100, 130, 160, 190].map((r, k) =>
        `<ellipse cx="120" cy="40" rx="${r * 1.7}" ry="${r}" style="--k:${k}"/>`).join('')}</svg>
      <span class="tourix__av"><i class="tourix__orbit"></i>${STAR}</span>
      <div><p class="eyebrow">Atlas · Visita guiada</p><h2>Te enseño <span class="hl">la experiencia</span></h2>
        <p>Elige una sección y te llevo por ella paso a paso, con animaciones de cada pieza. Marco las que ya has visto.</p></div>
      <span class="tourix__ring" title="${done} de ${total} secciones vistas"><svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26"/><circle cx="30" cy="30" r="26" style="--c:${C};--to:${C * (1 - done / total)}"/></svg><b class="mono">${done}</b><small class="mono">de ${total}</small></span>
      <button type="button" class="tourix__x" data-close aria-label="Cerrar">×</button>
    </header>
    <div class="tourix__route" aria-hidden="true">
      <span class="tourix__track"><b style="--p:${(done / total) * 100}%"></b><i class="tourix__comet"></i></span>
      ${all.map((x, k) => `<span class="tourix__node is-${state(x)}" data-node="${x.key}" style="--k:${k}"><i></i><small class="mono">${esc(x.name)}</small></span>`).join('')}
    </div>
    <ol class="tourix__list">
      ${all.map((x, k) => `<li style="--k:${k}"><button type="button" class="tourix__item is-${state(x)}" data-sec="${x.key}">
        <span class="tourix__n mono">${String(k + 1).padStart(2, '0')}</span>
        <span class="tourix__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[x.key]}" pathLength="1"/></svg></span>
        <span class="tourix__txt"><b>${esc(x.name)}</b><small>${esc(x.say)} · ${x.steps.length} ${x.steps.length === 1 ? 'paso' : 'pasos'}</small></span>
        <em class="tourix__st mono">${label[state(x)]}</em></button></li>`).join('')}
    </ol>
    <footer class="tourix__foot">
      <button type="button" class="btn btn--accent" data-sec="${next.key}">${done === total ? 'Repasar' : done ? 'Seguir por' : 'Empezar por'} «${esc(next.name)}» <span>→</span></button>
      ${done ? '<button type="button" class="btn btn--ghost btn--small" data-reset>Empezar de cero</button>' : ''}
      <small class="tourix__keys mono">← → para avanzar · Esc para salir</small>
    </footer>`;
  // Pasar por una sección enciende su punto en el recorrido
  dlg.addEventListener('pointerover', (e) => {
    const key = e.target.closest('[data-sec]')?.dataset.sec;
    $$('.tourix__node', dlg).forEach((n) => n.classList.toggle('is-hover', n.dataset.node === key));
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    if (e.target.closest('[data-reset]')) { localStorage.removeItem(SEEN); dlg.close(); tourIndex(); return; }
    const b = e.target.closest('[data-sec]');
    if (b) { dlg.close(); start(b.dataset.sec); }
  });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// --- Recorrido
let run = null; // { sec, steps, i }
let ui = null;

function build() {
  const el = document.createElement('div');
  el.className = 'tour';
  el.innerHTML = `
    <div class="tour__catch"></div>
    <div class="tour__spot"><i class="tour__star">${STAR}</i></div>
    <section class="tour__card" role="dialog" aria-live="polite" aria-label="Visita guiada">
      <header class="tour__head"><span class="tour__av">${STAR}</span><p class="tour__eb mono"></p><button type="button" class="tour__x" data-act="exit" aria-label="Salir de la visita">×</button></header>
      <div class="tour__body"></div>
      <footer class="tour__foot"></footer>
    </section>`;
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (e.target.classList.contains('tour__catch')) { $('.tour__card', el).animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 300 }); return; }
    if (a === 'exit') stop();
    if (a === 'next') step(run.i + 1);
    if (a === 'prev') step(run.i - 1);
    if (a === 'index') { stop(); tourIndex(); }
    if (a === 'sec') { const id = e.target.closest('[data-key]').dataset.key; stop(); start(id); }
  });
  document.body.append(el);
  addEventListener('keydown', keys);
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true, capture: true });
  return el;
}
function keys(e) {
  if (!run || $('#tourix')) return;
  if (e.key === 'Escape') stop();
  else if (e.key === 'ArrowRight' && run.i < run.steps.length) step(run.i + 1);
  else if (e.key === 'ArrowLeft' && run.i > 0) step(run.i - 1);
}

/** Empieza una sección: aquí mismo o, si está en otra página, viaja a ella y sigue allí. */
export function start(key) {
  const sec = sections().find((s) => s.key === key);
  if (!sec) return;
  if (!here(sec)) { sessionStorage.setItem(RUN, key); go(sec.href, { remember: false }); return; }
  sessionStorage.removeItem(RUN);
  begin(sec);
}

async function begin(sec) {
  // Espera a que la página esté pintada (sin indicador de carga y con alguna pieza visible)
  for (let t = 0; t < 80; t++) {
    if (!$('.loader--page') && sec.steps.some((s) => find(s))) break;
    await later(150);
  }
  const steps = sec.steps.filter((s) => s.click || s.act || find(s));
  run = { sec, steps, i: 0 };
  ui = ui || build();
  document.body.classList.add('is-touring');
  requestAnimationFrame(() => ui.classList.add('is-on'));
  step(0);
}

function stop() {
  run?.sec.leave?.();
  run = null;
  sessionStorage.removeItem(RUN);
  document.body.classList.remove('is-touring');
  if (!ui) return;
  const el = ui;
  ui = null;
  removeEventListener('keydown', keys);
  removeEventListener('resize', place);
  removeEventListener('scroll', place, { capture: true });
  el.classList.remove('is-on');
  setTimeout(() => el.remove(), 400);
}

async function step(i) {
  if (!run) return;
  const { sec, steps } = run;
  run.i = Math.max(0, Math.min(i, steps.length));
  const card = $('.tour__card', ui), body = $('.tour__body', ui), foot = $('.tour__foot', ui);
  card.classList.add('is-swap');
  const s = steps[run.i];
  if (s?.click) { $(s.click)?.click(); await later(250); }
  if (s?.act) { s.act(); await later(320); }
  const target = s ? find(s) : null;
  if (target) {
    const r = target.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight - 40) {
      target.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center', behavior: reduced() ? 'auto' : 'smooth' });
      await later(reduced() ? 50 : 480);
    }
  }
  run.target = target;
  if (!run) return;
  const n = steps.length;
  $('.tour__eb', ui).textContent = `Visita guiada · ${sec.name}`;
  if (s) {
    const tags = val(s.tags);
    body.innerHTML = `${tourArt(s.art)}<h3 class="tour__t">${esc(s.title)}</h3><p class="tour__p">${val(s.text)}</p>
      ${tags ? `<p class="tour__tags">${tags.map((t, k) => `<span class="mono" style="--k:${k}">${esc(t)}</span>`).join('')}</p>` : ''}`;
    foot.innerHTML = `<span class="tour__dots">${steps.map((_, k) => `<i class="${k < run.i ? 'is-done' : k === run.i ? 'is-on' : ''}"></i>`).join('')}</span>
      <span class="tour__n mono">${run.i + 1} / ${n}</span>
      ${run.i ? '<button type="button" class="btn btn--small btn--ghost" data-act="prev" aria-label="Paso anterior">←</button>' : ''}
      <button type="button" class="btn btn--small btn--accent" data-act="next">${run.i === n - 1 ? 'Terminar' : 'Siguiente'} <span>→</span></button>`;
  } else {
    // Final de la sección: se marca como vista y se propone la siguiente
    markSeen(sec.key);
    const nx = nextPending(sec.key), { done, total } = tourProgress();
    body.innerHTML = `<p class="tour__done"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23"/><path d="M15 27l7 7 15-16"/></svg></p>
      <h3 class="tour__t">Has visto «${esc(sec.name)}»</h3>
      <p class="tour__p">${done === total ? 'Ya conoces toda la experiencia. Puedes repasar cualquier sección desde el índice cuando quieras.' : `Llevas <b>${done} de ${total}</b> secciones.${nx ? ` La siguiente es <b>${esc(nx.name)}</b>: ${esc(nx.say.toLowerCase())}.` : ''}`}</p>`;
    foot.innerHTML = `<button type="button" class="btn btn--small btn--ghost" data-act="index">Índice</button>
      ${nx ? `<button type="button" class="btn btn--small btn--accent" data-act="sec" data-key="${nx.key}">${esc(nx.name)} <span>→</span></button>` : '<button type="button" class="btn btn--small btn--accent" data-act="exit">Cerrar</button>'}`;
  }
  place();
  requestAnimationFrame(() => card.classList.remove('is-swap'));
  $('[data-act="next"], [data-act="sec"], [data-act="exit"]', foot)?.focus({ preventScroll: true });
}

// Coloca el foco sobre la pieza y la tarjeta junto a ella (debajo, encima o, si no cabe, a un lado)
function place() {
  if (!run || !ui) return;
  const spot = $('.tour__spot', ui), card = $('.tour__card', ui);
  const t = run.target && run.i < run.steps.length ? run.target.getBoundingClientRect() : null;
  const P = 8, G = 18, M = 16, W = card.offsetWidth, H = card.offsetHeight;
  if (!t) {
    Object.assign(spot.style, { left: `${innerWidth / 2}px`, top: `${innerHeight / 2}px`, width: '0px', height: '0px' });
    spot.classList.add('is-none');
    Object.assign(card.style, { left: `${(innerWidth - W) / 2}px`, top: `${(innerHeight - H) / 2}px` });
    return;
  }
  spot.classList.remove('is-none');
  const r = { left: Math.max(4, t.left - P), top: Math.max(4, t.top - P), right: Math.min(innerWidth - 4, t.right + P), bottom: Math.min(innerHeight - 4, t.bottom + P) };
  Object.assign(spot.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
  let top, left = Math.min(Math.max(M, r.left), innerWidth - W - M);
  if (r.bottom + G + H < innerHeight - M) top = r.bottom + G;
  else if (r.top - G - H > M) top = r.top - G - H;
  else {
    top = Math.min(Math.max(M, r.top), innerHeight - H - M);
    left = r.right + G + W < innerWidth - M ? r.right + G : r.left - G - W > M ? r.left - G - W : innerWidth - W - M;
  }
  Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
}

/** Arranque en cada página: retoma una visita que viene de otra página. */
export function tourBoot(s) {
  session = s || {};
  if (!allowed()) { sessionStorage.removeItem(RUN); return; }
  const key = sessionStorage.getItem(RUN);
  const sec = key && sections().find((x) => x.key === key);
  if (sec && here(sec)) start(key);
  else if (key) sessionStorage.removeItem(RUN);
}
