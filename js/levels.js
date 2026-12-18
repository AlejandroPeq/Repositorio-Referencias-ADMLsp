// Niveles de contribución (Mis referencias): cada persona suma puntos por las referencias que ha dado de
// alta y por cómo están (completas, con imágenes, con IA, valoradas por el cliente; destacar no suma), y escala de
// Bronce a Platino, cada nivel en tres fases. Editar no suma por sí mismo: los puntos salen del estado de
// cada referencia, así que guardar muchas veces no da más. Los retos (logros) suben de meta con el nivel.
// Con una persona: medalla, camino de niveles y dos ventanas (sus puntos y cómo subir; sus logros); con todo el equipo, la
// clasificación. Ajustes: config.json → levels.
import { esc, fmt, countUp } from './app.js';
import { ICONS } from './icons.js';

// complete: en proporción a los campos rellenos; full: extra por cada ficha al 100 % (todos sus campos)
export const POINTS = { created: 100, complete: 120, full: 80, media: 10, mediaMax: 5, ai: 40, feedback: 50, happy: 30 };
// Puntos extra por cada meta de reto conseguida, según el nivel de la meta (Bronce, Plata, Oro, Platino)
const BONUS = [30, 100, 250, 600];
export const TIERS = [
  { key: 'bronze', name: 'Bronce', from: 0 },
  { key: 'silver', name: 'Plata', from: 700 },
  { key: 'gold', name: 'Oro', from: 2500 },
  { key: 'platinum', name: 'Platino', from: 6000 },
];
// Retos: una meta por nivel (Bronce, Plata, Oro, Platino); el reto activo es el del nivel de la persona
export const GOALS = { builder: [2, 5, 15, 30], full: [1, 3, 8, 15], rigor: [60, 75, 85, 95], gallery: [5, 20, 50, 100], ai: [1, 2, 5, 10], voice: [1, 3, 6, 12], happy: [1, 2, 4, 8], clients: [2, 4, 8, 15] };
const PHASE = ['I', 'II', 'III'];

/** Nivel para unos puntos: nivel, siguiente, avance dentro del nivel (0–1), fase (1–3) y puntos que faltan. */
export function tierOf(points, tiers = TIERS) {
  let i = 0;
  tiers.forEach((t, k) => { if (points >= t.from) i = k; });
  const t = tiers[i], next = tiers[i + 1] || null;
  const into = next ? Math.max(0, Math.min(1, (points - t.from) / (next.from - t.from))) : 1;
  return { i, t, next, into, phase: next ? Math.min(3, 1 + Math.floor(into * 3)) : 3, toNext: next ? next.from - points : 0 };
}

/**
 * Puntos de una persona: solo las referencias que ha creado (role 'made').
 * items: [{role, fill (0–1, campos rellenos), media (adjuntos), ai, fb (valoración recibida), rating}]
 */
const climbSize = new WeakMap(); // tarjeta → observador del tamaño de su escalada
const num0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
function score(items, P = POINTS, goals = GOALS) {
  const made = items.filter((x) => x.role === 'made').map((x) => ({ ...x, fill: Math.max(0, Math.min(1, num0(x.fill))), media: Math.max(0, num0(x.media)) }));
  const sum = (f) => made.reduce((s, x) => s + f(x), 0);
  const count = (f) => made.filter(f).length;
  const happy = (x) => x.rating !== null && x.rating !== undefined && x.rating >= 8;
  const isFull = (x) => x.fill >= 0.95; // ficha al 100 % (con margen por campos que no se pueden rellenar)
  const parts = [
    { key: 'created', label: 'Altas', ico: 'layers', pts: made.length * P.created, say: `${fmt(made.length)} ${made.length === 1 ? 'referencia dada' : 'referencias dadas'} de alta` },
    { key: 'complete', label: 'Fichas completas', ico: 'target', pts: Math.round(sum((x) => x.fill * P.complete)) + count(isFull) * (P.full || 0), say: `${Math.round((sum((x) => x.fill) / Math.max(1, made.length)) * 100)} % de campos rellenos de media · ${fmt(count(isFull))} al 100 %` },
    { key: 'media', label: 'Multimedia', ico: 'image', pts: sum((x) => Math.min(x.media, P.mediaMax) * P.media), say: `${fmt(sum((x) => x.media))} imágenes y vídeos` },
    { key: 'ai', label: 'Con IA', ico: 'spark', pts: count((x) => x.ai) * P.ai, say: `${fmt(count((x) => x.ai))} ${count((x) => x.ai) === 1 ? 'referencia' : 'referencias'} con IA` },
    { key: 'feedback', label: 'Voz del cliente', ico: 'quote', pts: count((x) => x.fb) * P.feedback + count(happy) * P.happy, say: `${fmt(count((x) => x.fb))} ${count((x) => x.fb) === 1 ? 'valoración' : 'valoraciones'} · ${fmt(count(happy))} de 8 o más` },
  ];
  const stats = {
    builder: made.length, full: count(isFull), rigor: made.length ? Math.round((sum((x) => x.fill) / made.length) * 100) : 0,
    gallery: sum((x) => x.media), ai: count((x) => x.ai), voice: count((x) => x.fb), happy: count(happy),
    // clientes distintos de sus altas: depende del creador, que no cambia (el último editor sí, y no sirve para un reto)
    clients: new Set(made.map((x) => String(x.client || '').trim().toLowerCase()).filter(Boolean)).size,
  };
  // Retos: cada meta conseguida (de cualquier nivel) suma su bonificación, una sola vez
  const B = P.bonus || BONUS;
  let metas = 0, bonus = 0;
  BADGES.forEach((b) => (goals[b.key] || GOALS[b.key]).forEach((g, k) => { if (meets(b.key, k, stats, goals)) { metas += 1; bonus += B[k] || 0; } }));
  parts.push({ key: 'bonus', label: 'Retos', ico: 'trophy', pts: bonus, say: `${fmt(metas)} ${metas === 1 ? 'meta conseguida' : 'metas conseguidas'}` });
  const points = parts.reduce((s, p) => s + p.pts, 0);
  // Próximos pasos: lo que más puntos daría con lo que ya tiene, más dar de alta una referencia nueva
  const halfEmpty = count((x) => !isFull(x)), gapFill = Math.round(sum((x) => (1 - x.fill) * P.complete)) + halfEmpty * (P.full || 0);
  const gapMedia = sum((x) => Math.max(0, P.mediaMax - x.media) * P.media), thin = count((x) => x.media < P.mediaMax);
  const noFb = count((x) => !x.fb), noAi = count((x) => !x.ai);
  const steps = [
    halfEmpty && gapFill > 0 ? { ico: 'target', pts: gapFill, text: `Completa los campos vacíos de ${halfEmpty === 1 ? 'una de tus referencias' : `${fmt(halfEmpty)} de tus referencias`}`, more: `+${fmt(P.full || 0)} extra por cada ficha al 100 %` } : null,
    noFb ? { ico: 'quote', pts: noFb * P.feedback, text: `Consigue la valoración del cliente en ${noFb === 1 ? 'una referencia' : `${fmt(noFb)} referencias`}`, more: `+${fmt(P.happy)} si es de 8 o más` } : null,
    thin && gapMedia > 0 ? { ico: 'image', pts: gapMedia, text: `Añade imágenes o vídeos (hasta ${fmt(P.mediaMax)} por referencia)` } : null,
    { ico: 'layers', pts: P.created, text: 'Da de alta una referencia nueva', each: true },
    noAi ? { ico: 'spark', pts: P.ai, text: 'Documenta el uso de IA si el proyecto la incluye', each: true } : null,
  ].filter(Boolean).sort((a, b) => b.pts - a.pts);
  return { points, parts, stats, steps, made: made.length };
}

// ¿Cumple la meta k del reto? Rigor (media de campos rellenos) pide además tantas referencias como la meta de
// Constructor del mismo nivel: si no, una sola ficha perfecta cumpliría las cuatro metas de golpe.
const minRefs = (k, goals) => (goals.builder || GOALS.builder)[k] || 0;
function meets(key, k, stats, goals) {
  const g = goals[key] || GOALS[key];
  if (k >= g.length || (stats[key] || 0) < g[k]) return false;
  return key !== 'rigor' || (stats.builder || 0) >= minRefs(k, goals);
}

// Retos: cada uno con una meta por nivel. La medalla del reto es la del nivel más alto cuya meta se cumple.
// do(r, need, v): qué falta para la meta (r = lo que queda)
const more = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
const BADGES = [
  { key: 'builder', name: 'Constructor', ico: 'layers', say: (n) => `${fmt(n)} ${n === 1 ? 'referencia dada' : 'referencias dadas'} de alta`,
    do: (r) => `Da de alta ${more(r, 'referencia más', 'referencias más')} en el Editor.` },
  { key: 'full', name: 'Ficha impecable', ico: 'target', say: (n) => `${fmt(n)} ${n === 1 ? 'referencia' : 'referencias'} con todos sus campos`,
    do: (r) => `Rellena todos los campos de ${more(r, 'ficha más', 'fichas más')}.` },
  { key: 'rigor', name: 'Rigor', ico: 'gauge', say: (n) => `${fmt(n)} % de campos rellenos de media`, unit: ' %',
    do: (r, need, v, refs, made) => (v >= need ? `Mantén la media del ${fmt(need)} % y llega a ${fmt(refs)} referencias (tienes ${fmt(made)}).` : `Sube la media de campos rellenos de tus fichas hasta el ${fmt(need)} %${refs > 1 ? `, con al menos ${fmt(refs)} referencias` : ''}.`) },
  { key: 'gallery', name: 'Galería', ico: 'image', say: (n) => `${fmt(n)} imágenes o vídeos en tus referencias`,
    do: (r) => `Añade ${more(r, 'imagen o vídeo más', 'imágenes o vídeos más')} a tus referencias.` },
  { key: 'ai', name: 'Pionero IA', ico: 'spark', say: (n) => `${fmt(n)} ${n === 1 ? 'referencia' : 'referencias'} con IA`,
    do: (r) => `Documenta el uso de IA en ${more(r, 'referencia más', 'referencias más')}.` },
  { key: 'voice', name: 'Voz del cliente', ico: 'quote', say: (n) => `${fmt(n)} ${n === 1 ? 'valoración' : 'valoraciones'} de clientes`,
    do: (r) => `Consigue ${more(r, 'valoración más', 'valoraciones más')} de tus clientes con el formulario de opinión.` },
  { key: 'happy', name: 'Cliente feliz', ico: 'pin', say: (n) => `${fmt(n)} ${n === 1 ? 'valoración' : 'valoraciones'} de 8 o más`,
    do: (r) => `Consigue ${more(r, 'valoración más', 'valoraciones más')} de 8 o más.` },
  { key: 'clients', name: 'Cartera', ico: 'case', say: (n) => `${fmt(n)} ${n === 1 ? 'cliente distinto' : 'clientes distintos'} en tus altas`,
    do: (r) => (r === 1 ? 'Da de alta una referencia de un cliente nuevo.' : `Da de alta referencias de ${fmt(r)} clientes nuevos.`) },
];

const STAR = '<path class="d" pathLength="1" d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>';
const TROPHY = '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M9 20h6M10 17h4"/>';
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${k === 'star' ? STAR : k === 'trophy' ? TROPHY : ICONS[k] || ''}</svg>`;
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="10.5" width="12" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
// Anillo de avance con la forma del hexágono del reto: empieza arriba y avanza en el sentido de las agujas del reloj (ach__run: destello que recorre el borde, solo animado en la ventana de Logros)
const HEX_D = 'M25 3.2 L46.6 15.6 L46.6 40.4 L25 52.8 L3.4 40.4 L3.4 15.6 Z';
const RING = `<svg class="ach__ring" viewBox="0 0 50 56" aria-hidden="true"><path class="ach__track" d="${HEX_D}"/><path class="ach__prog" d="${HEX_D}" pathLength="1"/><path class="ach__run" d="${HEX_D}" pathLength="1"/></svg>`;
const HELP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/></svg>';
const initials = (name) => String(name).split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const pts = (n) => `${fmt(Math.round(num0(n)))} pts`;

// Medalla hexagonal con el metal del nivel; dentro, la foto, las iniciales o una cifra
const medal = (tier, { name, thumb, size = 'l', glyph } = {}) => `
  <span class="medal medal--${size} tier-${tier.key}" aria-hidden="true">
    <span class="medal__rim"></span><span class="medal__face">${thumb ? `<img src="${esc(thumb)}" alt="">` : `<b>${esc(glyph ?? initials(name || ''))}</b>`}</span><span class="medal__shine"></span>
  </span>`;

// Retos de una persona en su nivel: meta activa (la de su nivel), avance y medalla ganada
function challenges(stats, lv, tiers, goals) {
  return BADGES.map((b) => {
    const g = goals[b.key] || GOALS[b.key], v = stats[b.key] || 0;
    const step = Math.min(lv.i, g.length - 1);
    let rank = 0; // metas cumplidas, seguidas desde la de Bronce
    while (rank < g.length && meets(b.key, rank, stats, goals)) rank += 1;
    const refs = b.key === 'rigor' ? minRefs(step, goals) : 0;
    return { ...b, v, need: g[step], step, rank, refs, ok: meets(b.key, step, stats, goals), won: rank ? tiers[Math.min(rank, tiers.length) - 1] : null, goals: g };
  });
}

// --- Ventana de ayuda «Cómo seguir subiendo»: una sola para la página, se rellena al abrirse
let dlg;
function helpDialog() {
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.className = 'lvh';
  dlg.setAttribute('aria-labelledby', 'lvhTitle');
  document.body.appendChild(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  return dlg;
}
// Pestañas de las ventanas (botones data-t, paneles data-tp): la marca se coloca bajo la elegida
function dlgTabs(d, first) {
  const bar = d.querySelector('.lvh__tabs');
  if (!bar) return;
  const pick = (k) => {
    bar.querySelectorAll('[data-t]').forEach((b) => { const on = b.dataset.t === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    d.querySelectorAll('[data-tp]').forEach((p) => { p.hidden = p.dataset.tp !== k; });
    const b = bar.querySelector('[aria-selected="true"]'), ink = bar.querySelector('.tabs__ink');
    if (b && ink) { ink.style.width = `${b.offsetWidth}px`; ink.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`; }
  };
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) pick(b.dataset.t); });
  pick(first);
}

function openHelp({ sc, lv, name, self, P, tiers, goals, tab = 'pts' }) {
  const d = helpDialog();
  const rules = [
    ['layers', 'Alta de una referencia', '', `+${fmt(P.created)}`],
    ['target', 'Campos rellenos', 'en proporción, por referencia', `hasta +${fmt(P.complete)}`],
    ['target', 'Ficha al 100 %', 'todos sus campos rellenos', `+${fmt(P.full || 0)}`],
    ['image', 'Imagen o vídeo', `hasta ${fmt(P.mediaMax)} por referencia`, `+${fmt(P.media)}`],
    ['spark', 'Referencia con IA', '', `+${fmt(P.ai)}`],
    ['quote', 'Valoración del cliente', '', `+${fmt(P.feedback)}`],
    ['pin', 'Valoración de 8 o más', 'además de la anterior', `+${fmt(P.happy)}`],
    ['trophy', 'Meta de reto', tiers.map((t) => t.name).join(' · '), (P.bonus || BONUS).map(fmt).join(' / ')],
  ];
  const row = (i, t, sub, v) => `<li><span class="lvl__pi">${icon(i)}</span><span class="lvh__t">${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><b class="mono">${v}</b></li>`;
  const top = Math.max(1, ...sc.parts.map((x) => x.pts));
  // «Tus puntos»: de dónde sale el total, apartado por apartado
  const mine = `
      <div class="lvh__pane" data-tp="pts">
        <p class="lvh__total"><b>${fmt(sc.points)}</b><span class="mono">puntos en total</span></p>
        <ul class="lvl__parts lvh__parts" aria-label="De dónde salen ${self ? 'tus' : 'sus'} puntos">${sc.parts.map((x, k) => `
          <li class="${x.pts ? '' : 'is-zero'}" style="--k:${k};--v:${(x.pts / top).toFixed(3)}">
            <span class="lvl__pi">${icon(x.ico)}</span><span class="lvl__pl">${esc(x.label)}<small>${esc(x.say)}</small></span><span class="lvl__pb"><i></i></span><b class="mono">${fmt(x.pts)}</b>
          </li>`).join('')}</ul>
        <p class="lvh__note">Los puntos salen de cómo están ${self ? 'tus' : 'sus'} referencias, no de cuántas veces se guardan: cada apartado suma una sola vez por referencia.</p>
      </div>`;
  // «Cómo conseguir más»: lo que más sube ahora, qué da puntos y los niveles, en listas como las de «Tus puntos».
  const more = `
      <div class="lvh__pane" data-tp="more">
      <section>
        <h3 class="lvl__h mono">Lo que más ${self ? 'te' : 'le'} sube ahora</h3>
        <ol class="lvh__list lvh__list--top">${sc.steps.slice(0, 4).map((x) => row(x.ico, x.text, x.more, `+${fmt(x.pts)}${x.each ? ' c/u' : ''}`)).join('')}</ol>
      </section>
      <section>
        <h3 class="lvl__h mono">Qué da puntos</h3>
        <ul class="lvh__list lvh__list--two">${rules.map(([i, t, sub, v]) => row(i, t, sub, v)).join('')}</ul>
      </section>
      <section>
        <h3 class="lvl__h mono">Niveles</h3>
        <ol class="lvh__lv">${tiers.map((t, k) => `
          <li class="tier-${t.key}${k === lv.i ? ' is-now' : ''}${k < lv.i ? ' is-past' : ''}">${medal(t, { size: 's', glyph: String(k + 1) })}<span class="lvh__t"><b class="tier-txt tier-${t.key}">${esc(t.name)}</b><small class="mono">${k === lv.i ? (self ? 'Estás aquí' : 'Está aquí') : t.from ? `desde ${pts(t.from)}` : 'inicio'}</small></span></li>`).join('')}</ol>
        <p class="lvh__note">Cada nivel tiene tres fases. Al subir, las metas de los retos suben con él: las tienes en Logros.</p>
      </section>
      </div>`;
  d.innerHTML = `
    <div class="lvh__box tier-${lv.t.key}">
      <header class="lvh__head">
        <span class="lvh__ico">${HELP}</span>
        <div><h2 id="lvhTitle">Cómo seguir subiendo</h2>
        <p>${`${self ? 'Estás' : `${esc(name)} está`} en <b class="tier-txt tier-${lv.t.key}">${esc(lv.t.name)} · fase ${PHASE[lv.phase - 1]}</b>${lv.next ? ` y ${self ? 'te' : 'le'} faltan <b>${pts(lv.toNext)}</b> para <b class="tier-txt tier-${lv.next.key}">${esc(lv.next.name)}</b>.` : '. Nivel máximo.'}`}</p></div>
        <button type="button" class="lvh__x" data-close aria-label="Cerrar">×</button>
      </header>
      <nav class="tabs lvh__tabs" role="tablist" aria-label="Puntos"><i class="tabs__ink" aria-hidden="true"></i>
        <button type="button" role="tab" data-t="pts">${self ? 'Tus puntos' : 'Sus puntos'}</button>
        <button type="button" role="tab" data-t="more">Cómo conseguir más</button></nav>
      ${mine}${more}
    </div>`;
  d.showModal();
  dlgTabs(d, tab);
}

// --- Ventana de Logros: cada reto en su propio hexágono, con su avance hacia la meta del nivel
// y las metas de todos los niveles (las conseguidas, marcadas)
function openAch({ sc, lv, name, self, P, tiers, goals }) {
  const d = helpDialog();
  const ch = challenges(sc.stats, lv, tiers, goals), B = P.bonus || BONUS;
  const okN = ch.filter((b) => b.ok).length;
  const ratio = (b) => b.v / Math.max(1, b.need);
  const pend = ch.filter((b) => !b.ok);
  const feat = pend.length ? pend.reduce((a, c) => (ratio(c) > ratio(a) ? c : a)) : null;
  const order = [...ch].sort((a, b) => (b === feat) - (a === feat) || a.ok - b.ok || ratio(b) - ratio(a));
  // Puntos de los retos en esta fase: lo ya sumado y lo que queda por sumar
  const each = B[Math.min(lv.i, B.length - 1)] || 0, won = okN * each, left = (ch.length - okN) * each;
  d.innerHTML = `
    <div class="lvh__box tier-${lv.t.key}">
      <header class="lvh__head">
        <span class="lvh__ico">${icon('trophy')}</span>
        <div><h2 id="lvhTitle">Logros</h2>
        <p>${self ? 'Tus' : `${esc(name)}:`} retos de <b class="tier-txt tier-${lv.t.key}">${esc(lv.t.name)}</b> · <b>${fmt(okN)} de ${fmt(ch.length)}</b> superados. Cada reto superado suma <b>+${fmt(each)} pts</b>.</p></div>
        <button type="button" class="lvh__x" data-close aria-label="Cerrar">×</button>
      </header>
      <div class="achs" role="group" aria-label="Puntos de los retos en ${esc(lv.t.name)}">
        <p class="achs__n is-won"><small class="mono">Conseguido en ${esc(lv.t.name)}</small><b>+<span data-n="${won}">0</span><em class="mono">pts</em></b></p>
        <div class="achs__bar" aria-label="${fmt(okN)} de ${fmt(ch.length)} retos superados">
          <span class="achs__seg">${ch.map((b, k) => `<i class="${k < okN ? 'is-on' : ''}" style="--k:${k}"></i>`).join('')}</span>
          <small class="mono">${fmt(won)} de ${fmt(won + left)} pts posibles en esta fase</small>
        </div>
        <p class="achs__n is-left"><small class="mono">${left ? 'Por conseguir' : 'Fase completa'}</small><b>${left ? `+<span data-n="${left}">0</span><em class="mono">pts</em>` : '<span>✓</span>'}</b></p>
      </div>
      <ul class="achg">${order.map((b, j) => {
        const v = Math.min(1, b.v / b.need), r = Math.max(0, b.need - b.v);
        return `
        <li class="achg__c tier-${b.ok ? b.won.key : lv.t.key}${b.ok ? ' is-ok' : ''}${b === feat ? ' is-next' : ''}" style="--k:${j}">
          <span class="achg__pts mono" title="${b.ok ? `Sumados: +${fmt(each)} pts` : `Suma +${fmt(each)} pts al superarlo`}">+${fmt(each)}</span>
          <span class="nx__ring" style="--v:${v.toFixed(3)}">${RING}${icon(b.ico)}</span>
          <p class="achg__k mono">${b.ok ? `Superado · ${esc(b.won.name)}` : b === feat ? (self ? 'Tu próximo reto' : 'Su próximo reto') : 'En curso'}</p>
          <h3>${esc(b.name)}</h3>
          <p class="achg__v"><b><span data-n="${Math.min(b.v, b.need)}">0</span>${b.unit || ''}</b><span class="mono"> de ${fmt(b.need)}${b.unit || ''}</span></p>
          <p class="achg__do">${b.ok ? (b.goals[b.rank] !== undefined ? `Siguiente meta (${esc(tiers[b.rank]?.name || '')}): ${esc(b.say(b.goals[b.rank]))}.` : 'Ha llegado a la meta más alta.') : esc(b.do(r, b.need, b.v, b.refs, sc.stats.builder))}</p>
          <ol class="achg__lv" aria-label="Metas por nivel">${b.goals.map((g, k) => `<li class="tier-${tiers[k]?.key || ''}${b.rank > k ? ' is-ok' : ''}${k === lv.i ? ' is-now' : ''}" title="${esc(`${tiers[k]?.name || ''}: ${fmt(g)}${b.unit || ''}`)}"><i></i><span class="mono">${fmt(g)}${b.unit || ''}</span></li>`).join('')}</ol>
        </li>`; }).join('')}</ul>
    </div>`;
  d.showModal();
  d.querySelectorAll('[data-n]').forEach((n, k) => setTimeout(() => countUp(n, Number(n.dataset.n), 1100), 150 + k * 60));
}

/**
 * Vista de una persona: medalla, nivel, puntos y camino de niveles. El detalle de los puntos y cómo subir
 * está en la ventana «Cómo seguir subiendo» (dos pestañas) y los retos en la ventana «Logros».
 * p: {name, thumb, self, items} · opts: {points, tiers, goals}
 */
export function levelCard(el, p, { points: P = POINTS, tiers = TIERS, goals = GOALS } = {}) {
  const sc = score(p.items, P, goals), lv = tierOf(sc.points, tiers);
  const pos = (k) => (k / (tiers.length - 1)) * 100;
  const fill = lv.next ? pos(lv.i) + (pos(lv.i + 1) - pos(lv.i)) * lv.into : 100;
  const ch = challenges(sc.stats, lv, tiers, goals);
  const okN = ch.filter((b) => b.ok).length;
  el.className = `lvl tier-${lv.t.key}`;
  el.innerHTML = `
    <div class="lvl__me">
      ${medal(lv.t, { name: p.name, thumb: p.thumb })}
      <div class="lvl__id">
        <p class="eyebrow">${esc(p.name)}</p>
        <h2 class="lvl__tier">${esc(lv.t.name)}<span class="mono">${lv.next ? `Fase ${PHASE[lv.phase - 1]}` : 'Nivel máximo'}</span></h2>
        <p class="lvl__pts"><b data-count="${sc.points}">0</b><span class="mono">puntos</span><span class="lvl__pips" aria-label="Fase ${lv.phase} de 3">${[1, 2, 3].map((k) => `<i class="${k < lv.phase || !lv.next ? 'is-on' : k === lv.phase ? 'is-now' : ''}"></i>`).join('')}</span></p>
        <span class="lvl__acts"><button type="button" class="lvl__help chip" data-help>${HELP}Cómo seguir subiendo</button><button type="button" class="lvl__help chip" data-ach>${icon('trophy')}Logros <b class="mono">${fmt(okN)}/${fmt(ch.length)}</b></button>${p.rank ? `<button type="button" class="lvl__rank chip" data-rank title="Ver la clasificación"><b>${fmt(p.rank.pos)}.º</b> de ${fmt(p.rank.of)}</button>` : ''}</span>
      </div>
    </div>

    <div class="lvl__road">
      <div class="road" style="--fill:${fill.toFixed(2)}%;--fillnum:${Math.max(1, fill).toFixed(2)}">
        <span class="road__rail"><i class="road__fill"></i><i class="road__head"></i></span>
        ${lv.next ? [1, 2].map((k) => `<i class="road__tick" style="left:${(pos(lv.i) + (pos(lv.i + 1) - pos(lv.i)) * (k / 3)).toFixed(2)}%"></i>`).join('') : ''}
        ${tiers.map((t, k) => `
          <span class="road__stop${k < lv.i ? ' is-past' : k === lv.i ? ' is-now' : ' is-locked'}" style="left:${pos(k)}%">
            ${k > lv.i ? `<span class="road__lockm">${medal(t, { size: 's', glyph: '' })}<span class="road__lock">${LOCK}</span></span>` : medal(t, { size: 's', glyph: String(k + 1) })}
            <b>${esc(t.name)}</b><small class="mono">${t.from ? pts(t.from) : 'inicio'}</small>
          </span>`).join('')}
        <p class="road__gap${lv.next ? '' : ' is-max'}" style="left:${(lv.next ? (pos(lv.i) + pos(lv.i + 1)) / 2 : 50).toFixed(2)}%;--seg:${(lv.next ? pos(lv.i + 1) - pos(lv.i) : 100).toFixed(2)}%">${lv.next
          ? `<span>Faltan <b>${pts(lv.toNext)}</b> para <b class="tier-txt tier-${lv.next.key}">${esc(lv.next.name)}</b></span><small class="mono">${Math.round(lv.into * 100)} % de ${esc(lv.t.name)}</small>`
          : `<span><b class="tier-txt tier-${lv.t.key}">${esc(lv.t.name)}</b>: lo más alto. Sigue sumando para mantenerte.</span>`}</p>
      </div>
    </div>

    </div>`;
  const n = el.querySelector('[data-count]');
  if (n) countUp(n, sc.points);
  el.querySelector('[data-help]').onclick = () => openHelp({ sc, lv, name: p.name, self: p.self, P, tiers, goals });
  el.querySelector('[data-ach]').onclick = () => openAch({ sc, lv, name: p.name, self: p.self, P, tiers, goals });
  return { ...sc, level: lv };
}

/** Clasificación: puntos y nivel de cada persona, de más a menos. people: [{name, items}] */
export function rankPeople(people, { points: P = POINTS, tiers = TIERS, goals = GOALS } = {}) {
  return people.map((p) => { const sc = score(p.items, P, goals); return { ...p, sc, lv: tierOf(sc.points, tiers) }; })
    .sort((a, b) => b.sc.points - a.sc.points || a.name.localeCompare(b.name, 'es'));
}

/**
 * Clasificación del equipo: cabecera con las cifras del equipo; a la izquierda, «La escalada» (una pared con los
 * niveles y cada persona a la altura de sus puntos); a la derecha, el podio de las tres primeras personas y el
 * listado completo hasta `limit` (puesto, nivel, referencias, avance hacia el siguiente nivel y puntos). Si quien
 * mira (isMe) queda fuera, su fila se añade al final con su puesto. Pulsar a alguien abre su vista (onPick).
 * ranked: resultado de rankPeople · opts: {tiers, limit, isMe, onPick, flat}
 */
/**
 * La escalada se adapta a cuánta gente hay y al sitio disponible:
 * - Los niveles sin nadie se pliegan en una franja; el resto se reparte la altura según las personas de cada uno.
 * - Dentro de su nivel, la altura de cada persona es proporcional a lo avanzado hacia el siguiente.
 * - Cada medalla va a su altura exacta, lo más cerca posible de la diagonal (de menos a más puntos) y sin pisar
 *   a otra. Si no caben, medallas más pequeñas; y si mucha gente empata a puntos, se apartan en vertical.
 */
const ROPES = 10; // hasta cuántas personas se dibuja la cuerda de cada una
const SLIM = 46; // alto de un nivel vacío, en píxeles
const MEDAL_MIN = 16;
function layoutClimb(wall, pins, tiers) {
  const area = wall.querySelector('.climb__area');
  const W = area.clientWidth, H = area.clientHeight, n = pins.length;
  if (!W || !H) return; // pestaña oculta: se coloca al mostrarse
  const count = tiers.map((_, i) => pins.filter((x) => x.lv.i === i).length);
  const share = count.map((c) => (n ? (c ? 1 + (1.6 * c) / n : 0) : 1));
  const sum = share.reduce((a, b) => a + b, 0);
  const free = H - SLIM * share.filter((s) => !s).length;
  let at = 0;
  const bands = share.map((s) => { const b = { at, h: s ? (free * s) / sum : SLIM }; at += b.h; return b; });
  wall.querySelectorAll('.climb__band').forEach((el, i) => { el.style.bottom = `${bands[i].at}px`; el.style.height = `${bands[i].h}px`; });

  const into = ({ lv, sc }) => (lv.next ? lv.into : Math.min(0.92, (sc.points - lv.t.from) / Math.max(1, lv.t.from)));
  const apart = n > ROPES ? 0 : 14; // con cuerdas, dos no comparten vertical
  const place = (s, slack, last) => {
    const hh = s * 1.1547, gapX = s + 2, gapY = hh + 3, edge = Math.max(20, hh / 2 + 4);
    const lo = s / 2 + 4, hi = W - s / 2 - 6, put = [];
    for (let k = 0; k < n; k++) {
      const b = bands[pins[k].lv.i];
      const y0 = Math.min(H - edge, Math.max(edge, b.at + into(pins[k]) * b.h));
      const want = lo + (hi - lo) * (n > 1 ? k / (n - 1) : 0.5);
      const fits = (x, y) => x >= lo && x <= hi && put.every((q) => Math.abs(q.x - x) >= gapX || (Math.abs(q.y - y) >= gapY && Math.abs(q.x - x) >= apart));
      let hit = null;
      // Si a su altura no cabe, se aparta en vertical lo que permita slack, sin salir de su nivel
      for (let dy = 0; dy <= slack && !hit; dy += 4) for (const y of dy ? [y0 + dy, y0 - dy] : [y0]) {
        if (hit || y < edge || y > H - edge || (dy && (y < b.at || y > b.at + b.h))) continue;
        for (let d = 0; d <= hi - lo && !hit; d += 3) hit = fits(want + d, y) ? { x: want + d, y } : fits(want - d, y) ? { x: want - d, y } : null;
      }
      if (!hit && !last) return null;
      put.push(hit || { x: want, y: y0 });
    }
    return put;
  };
  const top = n <= 10 ? 44 : n <= 18 ? 38 : n <= 36 ? 32 : 26;
  let size = top, put = null;
  for (const [min, slack] of [[22, 8], [22, 32], [MEDAL_MIN, 64]]) {
    for (size = top; size >= min && !put; size -= 2) put = place(size, slack);
    if (put) { size += 2; break; }
  }
  if (!put) { size = MEDAL_MIN; put = place(size, 64, true); }

  area.style.setProperty('--sz', `${size}px`);
  const els = area.querySelectorAll('.climb__pin'), ropes = area.querySelectorAll('.climb__rope');
  put.forEach(({ x, y }, k) => {
    const right = x > W / 2, room = n > 2 ? (right ? x + area.offsetLeft : W - x) : W / 2;
    for (const el of [els[k], ropes[k]]) if (el) { el.style.setProperty('--x', `${x.toFixed(1)}px`); el.style.setProperty('--y', `${y.toFixed(1)}px`); }
    els[k].style.setProperty('--room', `${Math.round(room - size / 2 - 14)}px`);
    els[k].classList.toggle('is-flip', right);
  });
}

export function board(el, ranked, { tiers = TIERS, limit = 10, isMe = () => false, onPick, flat = false } = {}) {
  const total = ranked.reduce((s, x) => s + x.sc.points, 0);
  const refs = ranked.reduce((s, x) => s + x.sc.made, 0);
  const avg = ranked.length ? Math.round(total / ranked.length) : 0;
  const mine = ranked.findIndex((x) => isMe(x.name));
  const podium = ranked.slice(0, 3).map((x, k) => ({ x, k }));
  const list = ranked.slice(0, limit).map((x, k) => ({ x, k }));
  const pinned = mine >= limit ? { x: ranked[mine], k: mine } : null;
  const attrs = (x) => `data-person="${esc(x.name)}"${onPick ? ` title="Ver el nivel de ${esc(x.name)}"` : ' tabindex="-1"'}`;
  const you = (x) => (isMe(x.name) ? ' <em class="mono">tú</em>' : '');
  const lvl = (x) => `<span class="tier-txt tier-${x.lv.t.key}">${esc(x.lv.t.name)} ${PHASE[x.lv.phase - 1]}</span>`;

  // Listado: puesto, persona y nivel, referencias, avance dentro de su nivel hacia el siguiente y puntos
  const row = ({ x, k }, i) => `
      <li style="--k:${i}" class="${isMe(x.name) ? 'is-me' : ''}${k < 3 ? ` is-top is-top${k + 1}` : ''}">
        <button type="button" class="lb__row tier-${x.lv.t.key}" ${attrs(x)}>
          <span class="lb__pos mono">${k + 1}</span>
          ${medal(x.lv.t, { name: x.name, thumb: x.thumb, size: 's' })}
          <span class="lb__who"><b>${esc(x.name)}${you(x)}</b><small class="mono">${lvl(x)}</small></span>
          <span class="lb__refs mono">${fmt(x.sc.made)}</span>
          <span class="lb__go"><span class="lb__bar" style="--v:${x.lv.into.toFixed(4)}"><i class="lb__fill"></i>${[1, 2].map((p) => `<i class="lb__mark" style="left:${((p / 3) * 100).toFixed(2)}%"></i>`).join('')}</span>
            <small class="mono">${x.lv.next ? `Faltan ${pts(x.lv.toNext)} para <span class="tier-txt tier-${x.lv.next.key}">${esc(x.lv.next.name)}</span>` : 'Nivel máximo'}</small></span>
          <b class="lb__pts mono">${fmt(x.sc.points)}</b>
        </button>
      </li>`;
  const pod = ({ x, k }) => `
      <button type="button" class="pod pod--${k + 1} tier-${x.lv.t.key}${isMe(x.name) ? ' is-me' : ''}" ${attrs(x)} style="--k:${k}">
        <span class="pod__top">${medal(x.lv.t, { name: x.name, thumb: x.thumb, size: 'm' })}<i class="pod__n mono">${k + 1}</i></span>
        <b class="pod__name">${esc(x.name)}${you(x)}</b>
        <small class="mono">${lvl(x)}</small>
        <span class="pod__base"><b class="mono">${fmt(x.sc.points)}</b><small class="mono">puntos · ${fmt(x.sc.made)} ${x.sc.made === 1 ? 'ref.' : 'refs.'}</small></span>
      </button>`;

  // La escalada: una pared con los cuatro niveles (cada uno con sus tres fases) y cada persona a la altura de
  // sus puntos. Aquí solo el marcado: layoutClimb mide la pared y coloca niveles y medallas.
  const pins = [...ranked].reverse();
  const climb = `
    <figure class="climb" aria-label="La escalada: nivel de cada persona">
      <figcaption><span class="eyebrow">La escalada</span><small class="mono">Cada medalla es una persona, a la altura de sus puntos</small></figcaption>
      <div class="climb__wall${pins.length > 2 ? ' is-dense' : ''}${pins.length > ROPES ? ' is-crowd' : ''}" style="--step:${Math.min(140, Math.round(1000 / Math.max(1, pins.length)))}ms">
        ${tiers.map((t, i) => { const n = ranked.filter((x) => x.lv.i === i).length; return `
        <div class="climb__band tier-${t.key}${n ? '' : ' is-zero'}${n || !ranked.length ? '' : ' is-slim'}">
          <span class="climb__lab"><b>${esc(t.name)}</b><small class="mono">${t.from ? `desde ${fmt(t.from)}` : 'desde 0'}</small><small class="mono">${n ? `${fmt(n)} ${n === 1 ? 'persona' : 'personas'}` : 'nadie aún'}</small></span>
          ${i < tiers.length - 1 ? '<i class="climb__ph" style="--p:1"></i><i class="climb__ph" style="--p:2"></i>' : ''}
        </div>`; }).join('')}
        <div class="climb__area">
          ${pins.map((x, k) => `
          ${pins.length > ROPES ? '' : `<span class="climb__rope tier-${x.lv.t.key}" style="--k:${k}"></span>`}
          <button type="button" class="climb__pin tier-${x.lv.t.key}${isMe(x.name) ? ' is-me' : ''}" data-person="${esc(x.name)}"${onPick ? '' : ' tabindex="-1"'} style="--k:${k}" aria-label="${esc(x.name)}: ${fmt(x.sc.points)} puntos, ${esc(x.lv.t.name)} ${PHASE[x.lv.phase - 1]}">
            ${medal(x.lv.t, { name: x.name, thumb: x.thumb, size: 's' })}
            <span class="climb__tag"><b>${pins.length - k}.º ${esc(x.name)}${isMe(x.name) ? ' · tú' : ''}</b><small class="mono">${fmt(x.sc.points)} pts</small></span>
          </button>`).join('')}
        </div>
      </div>
    </figure>`;

  el.className = `lvl lvl--team rk${flat ? ' lvl--flat' : ''}`;
  el.innerHTML = `
    <header class="rk__head">
      ${medal({ key: 'team' }, { glyph: '∑' })}
      <div class="rk__id">
        <p class="eyebrow">Equipo</p>
        <h2 class="lvl__tier rk__title">Clasificación</h2>
      </div>
      <dl class="rk__kpis">
        <div><dt class="mono">Puntos entre todos</dt><dd data-count="${total}">0</dd></div>
        <div><dt class="mono">Personas</dt><dd>${fmt(ranked.length)}</dd></div>
        <div><dt class="mono">Referencias</dt><dd>${fmt(refs)}</dd></div>
        <div><dt class="mono">Media por persona</dt><dd>${fmt(avg)}</dd></div>
      </dl>
    </header>
    <div class="rk__body">
      ${climb}
      <div class="lb__wrap">
        <div class="podium" data-n="${podium.length}">${podium.map(pod).join('')}</div>
        <div class="lb__th mono" aria-hidden="true"><span>#</span><span></span><span>Persona</span><span>Refs.</span><span>Hacia el siguiente nivel</span><span>Puntos</span></div>
        <ol class="lb">${list.map(row).join('')}${pinned ? `<li class="lb__gap" aria-hidden="true">···</li>${row(pinned, list.length)}` : ''}</ol>
        ${ranked.length > limit ? `<p class="lb__more mono">Las ${fmt(limit)} primeras de ${fmt(ranked.length)} personas</p>` : ''}
      </div>
    </div>`;
  const wall = el.querySelector('.climb__wall');
  const layout = () => layoutClimb(wall, pins, tiers);
  layout();
  climbSize.get(el)?.disconnect();
  const ro = new ResizeObserver(layout);
  ro.observe(wall);
  climbSize.set(el, ro);
  const n = el.querySelector('[data-count]');
  if (n) countUp(n, total);
  el.onclick = (e) => {
    const b = e.target.closest('[data-person]');
    if (b && onPick) onPick(b.dataset.person);
  };
  return ranked;
}

/** Resumen guardable de un nivel (para el distintivo de la barra y para detectar subidas) */
export const levelSummary = (lv, points) => ({ key: lv.t.key, name: lv.t.name, i: lv.i, phase: lv.phase, max: !lv.next, points, at: Date.now() });

/**
 * ¿Ha subido? Compara el nivel actual con el guardado: 'tier' (nuevo nivel), 'phase' (nueva fase) o null.
 * La primera vez (sin nada guardado) solo se celebra si ya está por encima de Bronce I.
 */
export function levelUp(prev, lv) {
  if (!prev) return lv.i > 0 ? 'tier' : lv.phase > 1 ? 'phase' : null;
  if (lv.i > prev.i) return 'tier';
  if (lv.i === prev.i && lv.phase > prev.phase) return 'phase';
  return null;
}

/**
 * Celebración al subir de nivel o de fase: escena a pantalla con rayos de luz del metal, la medalla nueva que
 * entra girando entre destellos y hexágonos, el nombre del nivel en metal con un brillo que lo recorre, las
 * fases, tres cifras (puntos, puesto y retos superados), la barra hacia el siguiente nivel y dos acciones.
 * opts: {name, thumb, lv, points, kind: 'tier' | 'phase', sc, rank: {pos, of}, tiers, goals, onMine, onHelp}
 */
export function celebrate({ name, thumb, lv, points, kind = 'tier', sc, rank, tiers = TIERS, goals = GOALS, onMine, onHelp }) {
  points = Number.isFinite(Number(points)) ? Number(points) : num0(sc?.points);
  const d = document.createElement('dialog');
  d.className = `lvc tier-${lv.t.key}${kind === 'tier' ? ' is-tier' : ' is-phase'}`;
  d.setAttribute('aria-labelledby', 'lvcTitle');
  const bits = Array.from({ length: 26 }, (_, k) => {
    const a = (k / 26) * Math.PI * 2 + (k % 2 ? 0.12 : 0), r = 150 + (k % 4) * 42;
    return `<i style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r * 0.8)}px;--d:${(k % 6) * 60}ms;--s:${0.45 + (k % 4) * 0.2};--r:${(k % 2 ? 1 : -1) * (90 + k * 9)}deg"></i>`;
  }).join('');
  const sparks = Array.from({ length: 10 }, (_, k) => `<em style="--x:${[-120, 110, -80, 140, -150, 60, -30, 160, -170, 90][k]}px;--y:${[-70, -90, 60, 30, -10, 95, -120, -40, 80, -115][k]}px;--d:${1.1 + k * 0.23}s"></em>`).join('');
  const first = String(name || '').split(/\s+/)[0];
  const ch = sc ? challenges(sc.stats, lv, tiers, goals) : [];
  const okN = ch.filter((b) => b.ok).length;
  const ph = (k) => `<i class="${k < lv.phase || !lv.next ? 'is-on' : k === lv.phase ? 'is-new' : ''}"><b>${PHASE[k - 1]}</b></i>`;
  d.innerHTML = `
    <div class="lvc__box">
      <div class="lvc__stage" aria-hidden="true">
        <span class="lvc__rays"></span><span class="lvc__glow"></span><span class="lvc__burst">${bits}</span><span class="lvc__sparks">${sparks}</span>
        <span class="lvc__ring"></span>${medal(lv.t, { name, thumb })}
      </div>
      <p class="lvc__kicker mono">${kind === 'tier' ? 'Nuevo nivel desbloqueado' : 'Nueva fase conseguida'}</p>
      <h2 id="lvcTitle" class="lvc__title"><span class="lvc__metal">${esc(lv.t.name)}</span>${kind === 'phase' || lv.next ? `<span class="lvc__ph mono">fase ${PHASE[lv.phase - 1]}</span>` : ''}</h2>
      <p class="lvc__say">${kind === 'tier' ? `¡Enhorabuena, ${esc(first)}! Tus referencias te han llevado a ${esc(lv.t.name)}.` : `¡Sigue así, ${esc(first)}! Avanzas dentro de ${esc(lv.t.name)}.`}</p>
      <div class="lvc__phases" aria-label="Fase ${lv.phase} de 3">${[1, 2, 3].map(ph).join('<s></s>')}</div>
      <dl class="lvc__stats">
        <div><dt class="mono">Puntos</dt><dd data-count="${points}">0</dd></div>
        ${rank ? `<div><dt class="mono">Puesto</dt><dd>${fmt(rank.pos)}.º<small> de ${fmt(rank.of)}</small></dd></div>` : ''}
        ${ch.length ? `<div><dt class="mono">Retos de ${esc(lv.t.name)}</dt><dd>${fmt(okN)}<small> de ${fmt(ch.length)}</small></dd></div>` : ''}
      </dl>
      ${lv.next ? `<div class="lvc__next">
        <span class="lvc__bar" style="--v:${lv.into.toFixed(3)}"><i></i></span>
        <p><span class="tier-txt">${esc(lv.t.name)}</span><span>Faltan <b>${pts(lv.toNext)}</b> para <b class="tier-txt tier-${lv.next.key}">${esc(lv.next.name)}</b></span><span class="tier-txt tier-${lv.next.key}">${esc(lv.next.name)}</span></p>
      </div>` : '<p class="lvc__say"><b>Lo más alto del portal de referencias.</b></p>'}
      <div class="lvc__acts">
        <button type="button" class="btn btn--accent" data-act="mine">Ver mi nivel</button>
        ${onHelp ? '<button type="button" class="btn btn--ghost" data-act="help">Cómo seguir subiendo</button>' : ''}
      </div>
      <button type="button" class="lvc__x" data-close aria-label="Cerrar">×</button>
    </div>`;
  document.body.appendChild(d);
  d.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (e.target === d || e.target.closest('[data-close]') || act) d.close();
    if (act === 'mine') onMine?.();
    if (act === 'help') setTimeout(() => onHelp?.(), 250);
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  d.scrollTop = 0; // al abrirse, el foco va al botón: con poca altura dejaría la medalla fuera de la vista
  const n = d.querySelector('[data-count]');
  if (n) setTimeout(() => countUp(n, points, 1600), 700);
}
