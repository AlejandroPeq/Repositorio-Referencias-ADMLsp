// Insights (privado: grupo de Insights de la organización o persona propietaria del servicio): indicadores y gráficos
// calculados en el navegador sobre todos los campos útiles de la capa de referencias.
// La página se organiza en pestañas: Tecnología, Visión IA y Calidad de los Datos.
import { boot, guard, $, $$, esc, fmt, toast } from './app.js';
import { loadReferences, useEditableLayer, aiLinesOf } from './data.js';
import { flexPanels } from './layout.js';
import { cap } from './cap.js';
import { terms as termCloud, stacked, pack, radial, network, worlds, aiHero } from './charts.js';
import { ParticleField } from './particles.js';
import { exportable } from './export.js';
import { peek } from './peek.js';
import { kpi, share as pk } from './kpi.js';

// Fondo: corrientes de viento, como en el resto del sitio
function wind() {
  const c = document.createElement('canvas');
  c.className = 'field field--dim';
  c.setAttribute('aria-hidden', 'true');
  document.body.prepend(c);
  new ParticleField(c, { mode: 'flow', max: 260, density: 0.00022 });
}

useEditableLayer();

const { config, session, loaded } = await boot({ gated: true, wait: 'Calculando los insights', hold: true, prefetch: () => loadReferences().catch(() => {}) });
peek(); // las fichas se abren encima, sin salir de la página (js/peek.js)
if (guard(config, session, { insights: true })) { wind(); start().catch((e) => toast(e.message, 'err')); }
else loaded();

// Campos de la capa que no forman parte del modelo lógico (config.json → fields) y que aquí se explotan.
// Si la capa no tiene datos en alguno, el gráfico que lo usa se oculta solo.
const F = {
  start: 'fecha_inicio', end: 'fecha_fin',
  skills: 'capacidades', keywords: 'palabras_clave', short: 'titulo_corto',
};
const SYSTEM = /^(objectid|globalid|shape|creationdate|creator|editdate|editor)/i;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const at = (r, key) => r.attrs?.[F[key]] ?? null;
const num = (r, key) => { const v = at(r, key); return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
const words = (r, key) => String(at(r, key) ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean);
const short = (r) => at(r, 'short') || r.title;
const countBy = (items, pick) => {
  const m = new Map();
  items.forEach((it) => [pick(it)].flat().filter(Boolean).forEach((k) => m.set(k, (m.get(k) || 0) + 1)));
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || String(a.label).localeCompare(String(b.label)));
};
const sum = (items, pick) => items.reduce((s, it) => s + (pick(it) || 0), 0);
const avg = (list) => { const v = list.filter((x) => x !== null && x !== undefined && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const day = (t) => new Date(t).toLocaleDateString(config.site.locale, { day: 'numeric', month: 'short', year: 'numeric' });
const one = (n) => fmt(n, { maximumFractionDigits: 1 });
const show = (id, on) => { $(`#${id}`).hidden = !on; return on; };


// Selector de opción con chips: devuelve la opción elegida y avisa al cambiar.
function chips(box, options, onPick) {
  let current = options[0];
  const draw = () => { box.innerHTML = options.map((d) => `<button type="button" class="chip" data-dim="${d.key}" aria-pressed="${d === current}">${esc(d.label)}</button>`).join(''); };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dim]');
    if (!b) return;
    current = options.find((d) => d.key === b.dataset.dim);
    draw();
    onPick(current);
  });
  draw();
  return {
    get value() { return current; },
    /** Limita las opciones disponibles (p. ej. sin fechas no tiene sentido el detalle mensual). */
    only(keys) { options = options.filter((d) => keys.includes(d.key)); if (!options.includes(current)) current = options[0]; draw(); },
  };
}

// --- Pestañas: una sección por concepto, con la marca deslizante y entrada escalonada
function tabs(onShow) {
  const bar = $('#tabs'), ink = $('.tabs__ink', bar), btns = $$('[data-tab]', bar);
  const place = () => {
    const b = $('[aria-selected="true"]', bar);
    if (!b) return;
    ink.style.width = `${b.offsetWidth}px`;
    ink.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  };
  const stagger = (pane) => $$('.kpi, .panel:not([hidden])', pane).forEach((n, i) => n.style.setProperty('--i', Math.min(i, 12)));
  const select = (id, animate = true) => {
    const btn = btns.find((b) => b.dataset.tab === id) || btns[0];
    btns.forEach((b) => { b.setAttribute('aria-selected', String(b === btn)); b.tabIndex = b === btn ? 0 : -1; });
    $$('.tabpane').forEach((p) => {
      const on = p.dataset.pane === btn.dataset.tab;
      p.hidden = !on;
      p.classList.remove('is-in');
      if (on) { stagger(p); if (animate) { void p.offsetWidth; p.classList.add('is-in'); } }
    });
    place();
    history.replaceState(null, '', `#tab=${btn.dataset.tab}`);
    onShow?.(btn.dataset.tab);
  };
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { select(b.dataset.tab); scrollTo({ top: 0, behavior: 'smooth' }); } });
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const k = btns.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    const next = btns[(k + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
    select(next.dataset.tab);
    next.focus();
  });
  addEventListener('resize', place);
  document.fonts?.ready.then(place);
  return { select, place, start: () => select((location.hash.match(/tab=([\w-]+)/) || [])[1]) };
}

async function start() {
  const app = $('#app');
  app.hidden = true;
  let data;
  try { data = await loadReferences(); } finally { loaded(); app.hidden = false; }
  const { items: all, source, layer } = data;
  $('#demo').hidden = source !== 'demo';

  // Criterio temporal único de Insights: cada referencia cuenta en la fecha en que empieza. Su año es el de
  // la fecha de inicio; solo si no la tiene se usa el campo Año guardado.
  all.forEach((r) => { const s = num(r, 'start'); if (s !== null) r.year = new Date(s).getFullYear(); });
  const years = all.map((r) => r.year).filter(Boolean);
  const minY = Math.min(...years), maxY = Math.max(...years);
  const fSector = $('#fSector'), fFrom = $('#fFrom'), fTo = $('#fTo');
  fSector.insertAdjacentHTML('beforeend', countBy(all, (r) => r.sector).map((s) => `<option>${esc(s.label)}</option>`).join(''));
  // Estado del proyecto: en el orden del dominio de la capa si lo tiene
  const fState = $('#fState');
  const stDomain = (layer.all || []).find((f) => f.name.toLowerCase() === String(config.fields.status).toLowerCase())?.domain?.codedValues?.map((c) => c.name) || [];
  const stSeen = countBy(all, (r) => r.status).map((s) => s.label);
  fState.insertAdjacentHTML('beforeend', [...stDomain.filter((n) => stSeen.includes(n)), ...stSeen.filter((n) => !stDomain.includes(n))].map((n) => `<option>${esc(n)}</option>`).join(''));
  // «Desde» mira la fecha de inicio y «Hasta» la de fin: por defecto, del año más antiguo de inicio al último de fin
  const endYear = (r) => { const e = num(r, 'end'); return e !== null ? new Date(e).getFullYear() : r.year || null; };
  const lastY = Math.max(maxY, ...all.map(endYear).filter(Boolean));
  const pickYears = years.length ? Array.from({ length: lastY - minY + 1 }, (_, k) => minY + k) : [];
  fFrom.innerHTML = fTo.innerHTML = pickYears.map((y) => `<option>${y}</option>`).join('');
  fFrom.value = String(minY);
  fTo.value = String(lastY);

  // --- Filtro global por referencia: una o varias, con buscador. Se suma al de sector y años y vale para todas las pestañas.
  const picked = new Set();
  const fRefs = $('#fRefs'), refList = document.createElement('div');
  refList.className = 'sel__list pick';
  refList.popover = 'auto';
  refList.setAttribute('role', 'listbox');
  refList.setAttribute('aria-multiselectable', 'true');
  refList.setAttribute('aria-label', 'Referencias');
  refList.innerHTML = `<input class="input pick__q" type="search" placeholder="Buscar referencia o cliente" aria-label="Buscar referencia o cliente">
    <button type="button" class="sel__opt pick__all" data-all>Todas las referencias</button>
    ${[...all].sort((a, b) => short(a).localeCompare(short(b))).map((r) => `<button type="button" role="option" class="sel__opt pick__o" data-id="${esc(r.id)}" data-find="${esc(norm(`${r.title} ${short(r)} ${r.client || ''}`))}" aria-selected="false"><span><b>${esc(short(r))}</b><small>${esc(r.client || '')}</small></span></button>`).join('')}
    <p class="pick__none" hidden>Ninguna coincide.</p>`;
  document.body.append(refList);
  fRefs.popoverTargetElement = refList;
  const refSync = () => {
    const one = picked.size === 1 ? all.find((r) => picked.has(String(r.id))) : null;
    fRefs.firstElementChild.textContent = !picked.size ? 'Todas' : one ? short(one) : `${fmt(picked.size)} referencias`;
    fRefs.classList.toggle('is-on', picked.size > 0);
    $$('.pick__o', refList).forEach((o) => o.setAttribute('aria-selected', String(picked.has(o.dataset.id))));
    $('.pick__all', refList).setAttribute('aria-selected', String(!picked.size));
  };
  const refFind = () => {
    const q = norm($('.pick__q', refList).value).trim(), opts = $$('.pick__o', refList);
    opts.forEach((o) => { o.hidden = Boolean(q) && !o.dataset.find.includes(q); });
    $('.pick__none', refList).hidden = opts.some((o) => !o.hidden);
  };
  const refPlace = () => {
    const r = fRefs.getBoundingClientRect(), cs = getComputedStyle(fRefs);
    Object.assign(refList.style, { font: cs.font, letterSpacing: cs.letterSpacing, textTransform: cs.textTransform, minWidth: `${Math.max(300, r.width)}px`, maxHeight: `${Math.max(160, Math.min(440, innerHeight - r.bottom - 18))}px` });
    refList.style.left = `${Math.max(8, Math.min(r.left, innerWidth - refList.offsetWidth - 8))}px`;
    refList.style.top = `${r.bottom + 6}px`;
  };
  refList.addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    fRefs.setAttribute('aria-expanded', String(open));
    if (!open) return;
    $('.pick__q', refList).value = '';
    refFind();
    refPlace();
    refPlace();
    $('.pick__q', refList).focus({ preventScroll: true });
  });
  $('.pick__q', refList).addEventListener('input', refFind);
  refList.addEventListener('click', (e) => {
    const o = e.target.closest('.sel__opt');
    if (!o) return;
    if (o.dataset.all !== undefined) picked.clear();
    else if (picked.has(o.dataset.id)) picked.delete(o.dataset.id); else picked.add(o.dataset.id);
    refSync();
    render();
  });
  refList.addEventListener('keydown', (e) => {
    const opts = [$('.pick__q', refList), ...$$('.sel__opt', refList).filter((o) => !o.hidden)], k = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opts[Math.min(opts.length - 1, k + 1)]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opts[Math.max(0, k - 1)]?.focus(); }
  });
  refSync();

  // --- IA: se lee tal cual de los campos de la capa (config.json → insights.ai), sin interpretar textos.
  //   field   → Sí/No: el proyecto implica IA
  //   actions → lista de lo que se ha hecho con IA (más los servicios prestados que son una línea de IA: data.js → aiLinesOf)
  //   worlds  → un campo Sí/No por mundo (IA en el GIS, GIS en la IA)
  const AIC = config.insights?.ai || {};
  const WORLDS = AIC.worlds || [];
  const raw = (r, name) => { const o = r.rawAttrs || {}, k = Object.keys(o).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? o[k] : null; };
  const yes = (v) => /^s[ií]/i.test(String(v ?? '').trim());
  all.forEach((r) => {
    const is = yes(raw(r, AIC.field));
    r._ai = {
      is,
      lines: new Set(is ? aiLinesOf(r, AIC) : []),
      worlds: new Set(is ? WORLDS.filter((w) => yes(raw(r, w.field))).map((w) => w.key) : []),
    };
  });

  // --- Fecha de cada proyecto para el ritmo: la de inicio (la de fin solo si no tiene inicio)
  const dateOf = (r) => num(r, 'start') ?? num(r, 'end');
  const hasDates = all.some((r) => dateOf(r) !== null);
  const PERIODS = [
    { key: 'year', label: 'Año', size: 1, name: (i) => String(i) },
    { key: 'term', label: 'Cuatrimestre', size: 3, name: (i) => `C${(i % 3) + 1} ${String(Math.floor(i / 3)).slice(-2)}` },
    { key: 'quarter', label: 'Trimestre', size: 4, name: (i) => `T${(i % 4) + 1} ${String(Math.floor(i / 4)).slice(-2)}` },
    { key: 'month', label: 'Mes', size: 12, name: (i) => `${MONTHS[i % 12]} ${String(Math.floor(i / 12)).slice(-2)}` },
  ];
  // basis: 'start' cuenta cada proyecto cuando empieza; 'end', cuando está previsto que termine
  const periodIndex = (r, p, basis = 'start') => {
    const t = basis === 'end' ? num(r, 'end') : dateOf(r);
    if (t === null) return basis !== 'end' && p.key === 'year' && r.year ? r.year : null;
    const d = new Date(t);
    return d.getFullYear() * p.size + Math.floor((d.getMonth() * p.size) / 12);
  };

  let items = all;
  // IA en el tiempo: mismas opciones de fecha y detalle, y las variables propias de la IA
  let drawAiTime = null;
  const aiBasis = chips($('#aiBasis'), [{ key: 'start', label: 'Fecha de inicio' }, { key: 'end', label: 'Fin previsto' }], () => drawAiTime?.());
  const aiPeriod = chips($('#aiPeriod'), PERIODS, () => drawAiTime?.());
  if (!hasDates) aiPeriod.only(['year']);
  const aiGroup = chips($('#aiGroup'), [
    { key: 'world', label: 'Mundo' },
    { key: 'line', label: 'Línea de IA', unit: 'líneas anotadas', pick: (r) => [...r._ai.lines] },
  ], () => drawAiTime?.());
  // Nube de términos (Tecnología): palabras clave por defecto; cada término cuenta una vez por referencia,
  // sin distinguir mayúsculas ni tildes
  let drawCloud = () => {};
  const CLOUD = [{ key: 'keywords', label: 'Palabras clave', pick: (r) => words(r, 'keywords') }, { key: 'skills', label: 'Capacidades', pick: (r) => words(r, 'skills') }]
    .filter((d) => all.some((r) => d.pick(r).length));
  const cloudDim = chips($('#cloudDim'), CLOUD.length ? CLOUD : [{ key: 'keywords', label: 'Palabras clave', pick: () => [] }], () => drawCloud());
  // --- IA: filtro de la lista al pulsar una línea
  let aiLine = null, drawAiList = () => {};
  const pickLine = (e) => {
    const n = e.target.closest('[data-line]');
    if (!n || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    aiLine = aiLine === n.dataset.line ? null : n.dataset.line;
    drawAiList();
    if (aiLine) { pickAi('list'); $('#pAiList').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  };
  ['click', 'keydown'].forEach((t) => $('[data-pane="ia"]').addEventListener(t, pickLine));
  $('#aiFilterOff').addEventListener('click', () => { aiLine = null; drawAiList(); });

  const nav = tabs();

  // Vistas en pestañas dentro del panel, como en Mis referencias: la barra se coloca en la cabecera del panel
  // visible (su título queda solo para lectores de pantalla) con la marca deslizante bajo la pestaña elegida.
  const placeTabInk = (bar) => {
    const b = $('[aria-selected="true"]', bar), ink = $('.tabs__ink', bar);
    if (!b || !ink || !b.offsetWidth) return;
    ink.style.width = `${b.offsetWidth}px`;
    ink.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
  };
  const dock = (bar, pane) => {
    const head = $$('.panel', pane).find((p) => !p.hidden && !p.classList.contains('is-off'))?.querySelector('.panel__head');
    if (!head) return;
    if (bar.parentElement !== head) {
      bar.parentElement?.classList.remove('has-tabs');
      head.prepend(bar);
      head.classList.add('has-tabs');
    }
    placeTabInk(bar);
  };
  const inkWatch = new ResizeObserver((list) => list.forEach((e) => placeTabInk(e.target)));

  // Pestañas de vistas (botones data-sub, paneles data-subpane dentro de scope): una vista cada vez, con
  // flechas del teclado; onPick se llama al elegir. Devuelve la función para elegir desde el código.
  const subTabs = (bar, scope, first, onPick = () => {}) => {
    inkWatch.observe(bar);
    const pick = (k) => {
      $$('[data-sub]', bar).forEach((b) => { const on = b.dataset.sub === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
      $$('[data-subpane]', scope).forEach((p) => { const on = p.dataset.subpane === k; p.hidden = !on; p.classList.remove('is-in'); if (on) { void p.offsetWidth; p.classList.add('is-in'); } });
      dock(bar, $(`[data-subpane="${k}"]`, scope));
      onPick(k);
    };
    pick(first);
    bar.addEventListener('click', (e) => { const b = e.target.closest('[data-sub]'); if (b) pick(b.dataset.sub); });
    bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const btns = $$('[data-sub]', bar), k = btns.findIndex((b) => b.getAttribute('aria-selected') === 'true');
      const next = btns[(k + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
      pick(next.dataset.sub); next.focus();
    });
    return pick;
  };
  // Calidad de los datos: «Por bloque» y «Cada referencia» (las dos crecen con las referencias)
  subTabs($('#dataTabs'), $('[data-pane="dato"]'), 'blocks', (k) => { if (k === 'records') capRecs(); });
  // Visión IA: «Referencias con IA» (por defecto) y «La IA en el tiempo»
  const pickAi = subTabs($('#aiTabs'), $('#aiViews'), 'list', (k) => { if (k === 'time') drawAiTime?.(); });

  // Cada gráfico se puede guardar como imagen PNG transparente (js/export.js)
  exportable($('#app'));
  // Paneles flexibles: ancho, contraer, ocultar y ampliar bajo la navegación y la barra de filtros
  // Al ampliar, la página sube hasta dejar la barra de pestañas pegada a la navegación: el título no resta sitio.
  flexPanels($('#app'), {
    key: 'refs.insights.layout',
    top: () => $('.ibar').getBoundingClientRect().bottom + 12,
    before: () => {
      const bar = $('.ibar'), stuck = parseFloat(getComputedStyle(bar).top) || $('.nav').getBoundingClientRect().bottom + 12;
      const gap = bar.getBoundingClientRect().top - stuck;
      if (gap > 1) scrollBy({ top: gap, behavior: 'instant' });
    },
  });
  // Dato: la tabla de cada referencia se filtra con la barra global de Insights; aquí solo se acota a diez filas
  const capRecs = () => cap($('#chRecords'), '.recs__row');

  function render() {
    const from = Number(fFrom.value) || -Infinity, to = Number(fTo.value) || Infinity;
    items = all.filter((r) => (!picked.size || picked.has(String(r.id))) && (!fSector.value || r.sector === fSector.value) && (!fState.value || r.status === fState.value)
      && (!r.year || r.year >= from) && (!endYear(r) || endYear(r) <= to));
    $('#scope').textContent = `${items.length} de ${all.length} referencias`;

    // ===== Tecnología =====
    // Indicadores con el formato de Mis referencias (cifras, icono y barra repartida con su leyenda):
    //   Amplitud    → tecnologías por referencia (media y la más amplia) y referencias con hasta 3, de 4 a 6 o 7 o más
    //   Despliegue  → en la nube (ArcGIS Online), en la organización (ArcGIS Enterprise) o híbrido (los dos)
    //   Desarrollo  → referencias con desarrollo a medida (SDK, API, Notebooks…) frente a solo configuración
    // Qué tecnología es cada cosa: config.json → insights.tech (sin distinguir mayúsculas, tildes ni espacios)
    const n = items.length, TK = config.insights?.tech || {}, tkey = (t) => norm(t).replace(/\s+/g, '');
    const uses = (r, name) => Boolean(name) && r.technologies.some((t) => tkey(t) === tkey(name));
    const techAll = countBy(items, (r) => r.technologies);
    const sizes = items.map((r) => r.technologies.length), widest = Math.max(0, ...sizes);
    const small = sizes.filter((k) => k <= 3).length, medium = sizes.filter((k) => k >= 4 && k <= 6).length, large = sizes.filter((k) => k >= 7).length;
    const perRef = n ? sum(items, (r) => r.technologies.length) / n : 0;
    const onCloud = items.filter((r) => uses(r, TK.cloud)), onPrem = items.filter((r) => uses(r, TK.onPremise));
    const both = onCloud.filter((r) => onPrem.includes(r)).length, onlyC = onCloud.length - both, onlyP = onPrem.length - both, none = n - onlyC - onlyP - both;
    const devSet = new Set((TK.dev || []).map(tkey)), devRefs = items.filter((r) => r.technologies.some((t) => devSet.has(tkey(t)))).length;
    const devTop = countBy(items, (r) => r.technologies.filter((t) => devSet.has(tkey(t))))[0];
    const withAi = items.filter((r) => r._ai.is).length;
    $('#kpisTech').innerHTML = [
      kpi([{ n: one(perRef), label: 'Tecnologías por referencia, de media' }, { n: fmt(widest), label: 'En la más amplia' }],
        { ico: 'chip', split: [{ v: small, t: 'a', key: pk(small, n, 'hasta 3', '≤3') }, { v: medium, key: pk(medium, n, 'de 4 a 6', '4–6') }, { v: large, t: 'c', key: pk(large, n, '7 o más', '7+') }] }),
      TK.cloud || TK.onPremise ? kpi([{ n: fmt(onCloud.length), label: `Con ${esc(TK.cloud || '')}` }, { n: fmt(onPrem.length), label: `Con ${esc(TK.onPremise || '')}` }, { n: fmt(both), label: both === 1 ? 'Híbrida, con las dos' : 'Híbridas, con las dos' }],
        { ico: 'cloud', split: [{ v: onlyC, t: 'a', key: pk(onlyC, n, 'solo Online', 'Online') }, { v: both, key: pk(both, n, 'híbrido', 'híbr.') }, { v: onlyP, t: 'c', key: pk(onlyP, n, 'solo Enterprise', 'Ent.') }, ...(none ? [{ v: none, t: 'c', key: pk(none, n, 'ninguna', 'ning.') }] : [])] }) : '',
      devSet.size ? kpi([{ n: fmt(devRefs), label: devRefs === 1 ? 'Referencia con desarrollo a medida' : 'Referencias con desarrollo a medida', note: devTop ? `Sobre todo con ${esc(devTop.label.replace(/^ArcGIS Maps SDK for /i, 'SDK '))}` : '' }],
        { ico: 'code', split: [{ v: devRefs, t: 'a', key: pk(devRefs, n, 'a medida', 'sí') }, { v: n - devRefs, key: pk(n - devRefs, n, 'configuración', 'no') }] }) : '',
      kpi([{ n: fmt(withAi), label: withAi === 1 ? 'Referencia con IA' : 'Referencias con IA' }],
        { ai: true, ico: 'spark', split: [{ v: withAi, t: 'a', key: pk(withAi, n, 'con IA') }, { v: n - withAi, key: pk(n - withAi, n, 'sin IA') }] }),
    ].join('');
    if (show('pPack', techAll.length > 0)) pack($('#chPack'), techAll);
    const services = countBy(items, (r) => r.services);
    if (show('pServ', services.length > 0)) radial($('#chServ'), services);
    // Tecnologías que trabajan juntas: solo las diez más usadas, en un grafo compacto
    const tech = techAll.slice(0, 10);
    const index = new Map(tech.map((t, i) => [t.label, i]));
    const pairs = new Map();
    items.forEach((r) => {
      const ids = r.technologies.map((t) => index.get(t)).filter((i) => i !== undefined).sort((a, b) => a - b);
      ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => pairs.set(`${a}-${b}`, (pairs.get(`${a}-${b}`) || 0) + 1)));
    });
    const links = [...pairs].map(([k, value]) => { const [a, b] = k.split('-').map(Number); return { a, b, value }; });
    if (show('pNet', links.length > 0)) network($('#chNet'), tech, links);
    drawCloud = () => {
      const seen = new Map();
      items.forEach((r) => new Map(cloudDim.value.pick(r).map((w) => [norm(w).trim(), w])).forEach((label, k) => {
        const o = seen.get(k) || { label, value: 0 };
        o.value++;
        seen.set(k, o);
      }));
      termCloud($('#chCloud'), [...seen.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)), { unit: 'referencias' });
    };
    if (show('pCloud', CLOUD.length > 0)) drawCloud();

    // ===== IA =====
    // Dos mundos (campos Sí/No de la capa): la IA dentro del GIS y el GIS dentro de la IA. Las líneas
    // son las acciones de IA anotadas en cada proyecto; un proyecto puede tener varias y estar en los dos mundos.
    const ai = items.filter((r) => r._ai.is);
    $('#aiCount').textContent = ai.length ? ai.length : '';
    show('pAiNone', ai.length === 0);
    ['pAiHero', 'pAiWorlds', 'pAiLines', 'pAiTime', 'pAiList', 'aiViews'].forEach((id) => show(id, ai.length > 0));
    if (ai.length) {
      aiHero($('#chAiHero'), items.map((r) => ({ ref: r, ai: r._ai })), { table: false });

      const pair = WORLDS.slice(0, 2);
      const inWorld = (w) => ai.filter((r) => r._ai.worlds.has(w.key));
      const inLine = (name) => ai.filter((r) => r._ai.lines.has(name));
      const loose = ai.filter((r) => !r._ai.lines.size);
      // Qué acción va en cada mundo lo dice la configuración (insights.ai.worlds → actions); el resto son
      // acciones globales (insights.ai.global), más las que alguien haya añadido a mano en el Editor.
      const GLOBAL = AIC.global || {};
      const known = new Set(WORLDS.flatMap((w) => w.actions || []).map(norm));
      const globals = [...new Set([...(GLOBAL.actions || []), ...countBy(ai, (r) => [...r._ai.lines]).map((d) => d.label).filter((n) => !known.has(norm(n)))])];
      const asLine = (name) => { const li = inLine(name); return { name, value: li.length, tip: `${name}|${fmt(li.length)} proyectos${listed(li)}` }; };
      const listed = (l) => (l.length ? `|${l.slice(0, 6).map(short).join(' · ')}${l.length > 6 ? ` · +${l.length - 6}` : ''}` : '');
      if (show('pAiWorlds', pair.length === 2)) {
        const both = ai.filter((r) => pair.every((w) => r._ai.worlds.has(w.key)));
        worlds($('#chAiWorlds'), pair.map((w) => ({
          name: w.name, claim: w.claim, total: inWorld(w).length,
          lines: (w.actions || []).map(asLine),
        })), { both: both.length, bothTip: `En los dos mundos|${fmt(both.length)} proyectos${listed(both)}`,
          base: { name: GLOBAL.name || 'Acciones globales', note: GLOBAL.note || '', items: globals.map(asLine) }, table: false });
        $('#aiLoose').textContent = loose.length ? `${loose.length} con IA sin acciones anotadas · pulsa una línea para ver sus referencias` : 'Pulsa una línea para ver sus referencias';
      }

      // Línea a línea: cuánto pesa, cuándo y en qué sectores (la tecnología va en «Con qué la hacemos»)
      const allLines = [...pair.flatMap((w, k) => (w.actions || []).map((name) => ({ name, world: w.name, k }))),
        ...globals.map((name) => ({ name, world: GLOBAL.name || 'Acciones globales', k: 2 }))];
      if (show('pAiLines', allLines.length > 0)) {
        const lanes = [...pair.map((w, k) => ({ name: w.name, k, lines: w.actions || [] })), { name: GLOBAL.name || 'Acciones globales', k: 2, lines: globals }].filter((g) => g.lines.length);
        $('#chAiLines').innerHTML = lanes.map((g, gi) => {
          const rows = g.lines.map((name) => ({ name, li: inLine(name) })).sort((x, y) => y.li.length - x.li.length || x.name.localeCompare(y.name));
          const on = rows.filter((x) => x.li.length), off = rows.filter((x) => !x.li.length), refs = new Set(on.flatMap((x) => x.li));
          return `<section class="lane${g.k === 1 ? ' is-b' : g.k === 2 ? ' is-g' : ''}" style="--k:${gi}">
            <header class="lane__head"><small class="mono">${esc(g.name)}</small><b>${fmt(on.length)}<em>de ${fmt(rows.length)} líneas en uso</em></b><span class="mono">${fmt(refs.size)} ${refs.size === 1 ? 'referencia' : 'referencias'}</span></header>
            ${on.length ? `<div class="lane__rows">${on.map((x, i) => {
              const sec = countBy(x.li, (r) => r.sector).slice(0, 2).map((d) => d.label).join(', ');
              return `<div class="lane__row" role="button" tabindex="0" data-line="${esc(x.name)}" style="--i:${i};--v:${(x.li.length / ai.length).toFixed(3)}" data-tip="${esc(`${x.name}|${fmt(x.li.length)} ${x.li.length === 1 ? 'proyecto' : 'proyectos'} · ${Math.round((x.li.length / ai.length) * 100)} % de la IA${sec ? `|${sec}` : ''}${listed(x.li)}`)}">
                <span class="lane__name">${esc(x.name)}</span><span class="lane__n">${fmt(x.li.length)}<small>${Math.round((x.li.length / ai.length) * 100)} %</small></span><span class="lane__bar"><i></i></span></div>`;
            }).join('')}</div>` : '<p class="lane__none mono">Ninguna línea con referencias todavía.</p>'}
            ${off.length ? `<div class="lane__off"><small class="mono">Sin referencias aún · ${fmt(off.length)}</small><ul>${off.map((x) => `<li>${esc(x.name)}</li>`).join('')}</ul></div>` : ''}
          </section>`;
        }).join('');
      }

      // En el tiempo: por fecha de inicio o de fin prevista, con el detalle y la variable de IA que se elijan
      drawAiTime = () => {
        const p = aiPeriod.value, basis = aiBasis.value.key, g = aiGroup.value;
        const pool = g.key === 'world' ? items : ai; // por mundo se compara con el resto; por las demás variables, solo los proyectos con IA
        const placed = pool.map((r) => ({ r, i: periodIndex(r, p, basis) })).filter((x) => x.i !== null);
        const missing = pool.length - placed.length;
        $('#aiTimeNote').textContent = [g.key === 'world' ? 'Todos los proyectos, por mundo' : `Solo proyectos con IA, por ${g.label[0].toLowerCase()}${g.label.slice(1)}`,
          basis === 'end' ? 'según el fin previsto' : 'según la fecha de inicio', missing ? `${fmt(missing)} sin fecha fuera` : ''].filter(Boolean).join(' · ');
        if (!placed.length) { $('#chAiTime').innerHTML = '<p class="mono">Ningún proyecto tiene esa fecha.</p>'; return; }
        const idx = placed.map((x) => x.i), from = Math.max(Math.min(...idx), Math.max(...idx) - 23);
        const ids = Array.from({ length: Math.max(...idx) - from + 1 }, (_, k) => from + k);
        const count = (test) => ids.map((i) => placed.filter((x) => x.i === i && test(x.r)).length);
        const series = [];
        if (g.key === 'world') {
          const TONES = ['color-mix(in srgb, var(--c-accent) 72%, var(--c-bg-2))', 'color-mix(in srgb, var(--c-accent-2) 80%, var(--c-bg-2))'];
          // Grupos que no se solapan: cada proyecto cuenta una sola vez (los de los dos mundos, aparte)
          const inBoth = (r) => pair.length === 2 && pair.every((w) => r._ai.worlds.has(w.key));
          pair.forEach((w, k) => series.push({ label: pair.length === 2 ? `Solo ${w.name}` : w.name, color: TONES[k], values: count((r) => r._ai.worlds.has(w.key) && !inBoth(r)) }));
          if (ai.some(inBoth)) series.push({ label: 'En los dos mundos', color: `linear-gradient(180deg, ${TONES[1]}, ${TONES[0]})`, values: count(inBoth) });
          const loose = (r) => r._ai.is && (!pair.length || !r._ai.worlds.size);
          if (ai.some(loose)) series.push({ label: pair.length ? 'IA sin mundo indicado' : 'Con IA', color: 'color-mix(in srgb, var(--c-glass-tint) 55%, var(--c-bg-2))', values: count(loose) });
          series.push({ label: 'Sin IA', color: 'color-mix(in srgb, var(--c-ink-3) 50%, var(--c-bg-2))', values: count((r) => !r._ai.is) });
        } else {
          const of = (r) => { const v = [g.pick(r)].flat().filter(Boolean); return v.length ? v : ['Sin dato']; };
          const cats = countBy(placed.map((x) => x.r), of), head = cats.slice(0, 5).map((c) => c.label);
          head.forEach((label) => series.push({ label, values: count((r) => of(r).includes(label)) }));
          if (cats.length > 5) series.push({ label: 'Otros', other: true, values: count((r) => of(r).some((v) => !head.includes(v))) });
        }
        stacked($('#chAiTime'), ids.map(p.name), series, { unit: g.unit || 'proyectos' });
      };
      drawAiTime();

      // Las referencias, con sus líneas; se filtran al pulsar una línea
      drawAiList = () => {
        if (aiLine && !allLines.some((l) => l.name === aiLine)) aiLine = null;
        $$('[data-line]', $('[data-pane="ia"]')).forEach((n) => n.classList.toggle('is-on', n.dataset.line === aiLine));
        $('#aiFilter').hidden = !aiLine;
        $('#aiFilter span').textContent = aiLine || '';
        const kOf = new Map(allLines.map((l) => [l.name, l.k]));
        const list = (aiLine ? inLine(aiLine) : ai).sort((a, b) => (b.year || 0) - (a.year || 0)).slice(0, 12);
        $('#chAiList').innerHTML = list.length ? list.map((r, k) => `
          <article class="hit" style="--k:${k}">
            <div class="hit__body">
              <small class="mono">${esc([r.sector, r.year].filter(Boolean).join(' · '))}</small>
              <strong>${esc(r.title)}</strong>
              <p>${esc([r.client, r.city].filter(Boolean).join(' · '))}</p>
              ${r._ai.lines.size ? `<ul class="tags">${[...r._ai.lines].map((t) => `<li class="${kOf.get(t) ? '' : 'is-a'}">${esc(t)}</li>`).join('')}</ul>` : ''}
              <div class="hit__acts"><a class="mv__tool mono" href="referencias.html#ref=${encodeURIComponent(r.id)}">Ver ficha →</a></div>
            </div>
          </article>`).join('') : '<p class="mono">Aún no hay referencias en esta línea.</p>';
      };
      drawAiList();
    }

    // ===== Calidad de los Datos =====
    // Cómo está cada referencia: campos rellenos sobre los editables de la capa, adjuntos, ubicación y feedback
    const FBS = config.feedback?.status || {};
    const fbField = (layer.all || []).find((f) => f.name.toLowerCase() === String(FBS.field || 'estado_feedback_cliente').toLowerCase());
    const fbKind = (v) => (/recibido/i.test(v || '') ? 'done' : /recibir/i.test(v || '') ? 'wait' : v ? 'todo' : 'none');
    // Los opcionales (config.json → insights.quality.optional) no cuentan: puede ser correcto dejarlos vacíos
    const OPTIONAL = new Set((config.insights?.quality?.optional || []).map((n) => String(n).toLowerCase()));
    const dataFields = layer.all?.length ? layer.all.filter((f) => !SYSTEM.test(f.name) && f.editable !== false && !OPTIONAL.has(f.name.toLowerCase())) : [];
    const filledIn = (r, f) => r.attrs[f.name] !== null && r.attrs[f.name] !== undefined && r.attrs[f.name] !== '';
    // Un campo que depende de otro (config.json → insights.quality.when) solo se pide cuando se cumple: las
    // acciones de IA si implica IA, la cita y la nota si el feedback se ha recibido… Así no penaliza lo que no aplica.
    const fieldBy = (name) => (layer.all || []).find((x) => x.name.toLowerCase() === String(name).toLowerCase());
    const WHEN = Object.entries(config.insights?.quality?.when || {}).map(([f, [c, p]]) => ({ f: f.toLowerCase(), c: fieldBy(c), re: new RegExp(p, 'i') }));
    const applies = (r, f) => {
      const w = WHEN.find((x) => x.f === f.name.toLowerCase());
      return !w || (Boolean(w.c) && (w.re.test(String(r.attrs[w.c.name] ?? '')) || w.re.test(String(r.rawAttrs?.[w.c.name] ?? ''))));
    };
    const aliasOf = (key) => { const f = dataFields.find((x) => x.name.toLowerCase() === key); return f?.alias || f?.name || key; };
    // Tener alguna imagen o vídeo propio cuenta como un campo más
    const ownMedia = (r) => r.media.some((m) => !m.generated), MEDIA = 'Imágenes o vídeos';
    const recs = items.map((r) => {
      const need = dataFields.filter((f) => applies(r, f));
      const missing = need.filter((f) => !filledIn(r, f));
      const pic = ownMedia(r), total = need.length + 1, done = need.length - missing.length + Number(pic);
      return { r, need: total, done, pc: done / total, missing: [...missing.map((f) => f.alias || f.name), ...(pic ? [] : [MEDIA])],
        needF: new Set(need.map((f) => f.name.toLowerCase())), missF: new Set(missing.map((f) => f.name.toLowerCase())), fb: fbField ? r.attrs[fbField.name] : null };
    }).sort((a, b) => a.pc - b.pc || a.r.title.localeCompare(b.r.title));
    const pcMean = recs.length ? recs.reduce((t, x) => t + x.pc, 0) / recs.length : 0;
    const empties = recs.reduce((t, x) => t + x.need - x.done, 0);
    const grade = (v) => (v >= 0.9 ? 'Excelente' : v >= 0.75 ? 'Bueno' : v >= 0.5 ? 'Mejorable' : 'Insuficiente');
    // Cada campo: de las referencias a las que se pide, cuántas lo tienen (para las cifras del grado general)
    const rates = dataFields.map((f) => {
      const ap = items.filter((r) => applies(r, f)), d = ap.filter((r) => filledIn(r, f)).length;
      return { key: f.name.toLowerCase(), label: f.alias || f.name, n: ap.length, d, v: ap.length ? d / ap.length : null };
    }).concat(items.length ? [{ key: '', label: MEDIA, n: items.length, d: items.filter(ownMedia).length, v: items.filter(ownMedia).length / items.length }] : []).filter((x) => x.n > 0);
    const zeroF = rates.filter((x) => x.v === 0).length, fullF = rates.filter((x) => x.v === 1).length;
    // Bloques: las secciones del Editor (config.json → editor.sections); la ubicación cuenta también el punto y
    // el bloque de imágenes y vídeos, si tiene alguno propio
    const known = new Set(dataFields.map((f) => f.name.toLowerCase()));
    const BLOCKS = (config.editor?.sections || []).map((sec) => ({ name: sec.name, kind: sec.kind || '', names: (sec.fields || []).map((x) => String(x).toLowerCase()).filter((x) => known.has(x)) }));
    const placedF = new Set(BLOCKS.flatMap((b) => b.names)), looseF = [...known].filter((x) => !placedF.has(x));
    if (looseF.length) { const at = BLOCKS.findIndex((b) => b.kind === 'media'); BLOCKS.splice(at < 0 ? BLOCKS.length : at, 0, { name: 'Otros datos', kind: '', names: looseF }); }
    const blocks = BLOCKS.filter((b) => b.names.length || b.kind === 'media' || b.kind === 'location');
    const blockOf = (x, b) => {
      const need = b.names.filter((k) => x.needF.has(k)), miss = need.filter((k) => x.missF.has(k)).map(aliasOf);
      let total = need.length, done = need.length - miss.length;
      if (b.kind === 'location') { total++; if (Number.isFinite(x.r.lon)) done++; else miss.push('Punto en el mapa'); }
      if (b.kind === 'media') { total++; if (ownMedia(x.r)) done++; else miss.push(MEDIA); }
      return { n: total, d: done, v: total ? done / total : null, miss };
    };
    const refLink = (r) => (document.body.classList.contains('is-editor') ? `editor.html#ref=${encodeURIComponent(r.id)}` : `referencias.html#ref=${encodeURIComponent(r.id)}`);
    const BANDS = [
      { name: 'Completas', range: '90 – 100 %', k: 3, test: (v) => v >= 0.9 },
      { name: 'Casi completas', range: '75 – 89 %', k: 2, test: (v) => v >= 0.75 && v < 0.9 },
      { name: 'A medias', range: '50 – 74 %', k: 1, test: (v) => v >= 0.5 && v < 0.75 },
      { name: 'Por completar', range: '0 – 49 %', k: 0, test: (v) => v < 0.5 },
    ].map((b) => ({ ...b, list: recs.filter((x) => b.test(x.pc)) }));
    // Indicadores del dato (en el panel del grado general): proporciones sobre las referencias filtradas
    const nLoc = items.filter((r) => Number.isFinite(r.lon)).length, nMedia = items.filter(ownMedia).length;
    const nFull = recs.filter((x) => x.pc >= 0.8).length, nFb = fbField ? items.filter((r) => fbKind(r.attrs[fbField.name]) === 'done').length : 0;
    if (show('pQScore', recs.length > 0 && dataFields.length > 0)) {
      const of = (n) => `<b>${fmt(n)}</b><small>de ${fmt(items.length)}</small>`;
      const IND = [
        { label: 'Campos que cuentan', n: `<b>${fmt(dataFields.length + 1)}</b>` },
        { label: 'Campos vacíos', n: `<b>${fmt(empties)}</b>` },
        { label: 'Campos completos en todas', n: `<b>${fmt(fullF)}</b><small>de ${fmt(rates.length)}</small>`, v: fullF / Math.max(1, rates.length) },
        { label: 'Campos sin ningún dato', n: `<b>${fmt(zeroF)}</b><small>de ${fmt(rates.length)}</small>`, v: zeroF / Math.max(1, rates.length), warn: true },
        { label: 'Referencias al 80 % o más', n: of(nFull), v: nFull / Math.max(1, items.length) },
        { label: 'Con imágenes o vídeo', n: of(nMedia), v: nMedia / Math.max(1, items.length) },
        { label: 'Situadas en el mapa', n: of(nLoc), v: nLoc / Math.max(1, items.length) },
        fbField ? { label: 'Feedback recibido', n: of(nFb), v: nFb / Math.max(1, items.length), gold: true } : null,
      ].filter(Boolean);
      const C = 2 * Math.PI * 62;
      $('#qScoreNote').textContent = `${fmt(recs.length)} ${recs.length === 1 ? 'referencia' : 'referencias'} · ${fmt(rates.length)} campos`;
      $('#chQScore').innerHTML = `
        <div class="qscore">
          <svg class="ring qring" viewBox="0 0 160 160" role="img" aria-label="Grado general: ${Math.round(pcMean * 100)} %, ${grade(pcMean)}">
            <circle class="ring__t" cx="80" cy="80" r="62"/>
            <circle class="ring__v" cx="80" cy="80" r="62" transform="rotate(-90 80 80)" stroke-dasharray="${(C * pcMean).toFixed(1)} 9999"/>
            <text class="ring__n" x="80" y="86" text-anchor="middle">${Math.round(pcMean * 100)} %</text>
            <text class="ring__l" x="80" y="106" text-anchor="middle">${grade(pcMean)}</text>
          </svg>
          <div class="qscore__side">
            <div class="qbands" role="img" aria-label="Referencias por grado de cumplimentación">${BANDS.filter((b) => b.list.length).map((b) => `<i data-k="${b.k}" style="flex:${b.list.length}" tabindex="0" data-tip="${esc(`${b.name} (${b.range})|${fmt(b.list.length)} ${b.list.length === 1 ? 'referencia' : 'referencias'}|${b.list.slice(0, 6).map((x) => short(x.r)).join(' · ')}${b.list.length > 6 ? ` · +${b.list.length - 6}` : ''}`)}"></i>`).join('')}</div>
            <ul class="qbands__l">${BANDS.map((b) => `<li data-k="${b.k}"${b.list.length ? '' : ' class="is-zero"'}><i></i><b>${fmt(b.list.length)}</b><span>${b.name}<small class="mono">${b.range}</small></span></li>`).join('')}</ul>
          </div>
        <dl class="qind">${IND.map((x, k) => `<div class="qind__i${x.gold ? ' is-gold' : ''}${x.warn ? ' is-warn' : ''}" style="--k:${k}${x.v !== undefined ? `;--v:${x.v.toFixed(3)}` : ''}"><dt class="mono">${x.label}</dt><dd>${x.n}</dd>${x.v !== undefined ? '<span class="qind__m"><i></i></span>' : ''}</div>`).join('')}</dl>
        </div>`;
    }
    if (show('pQBlocks', recs.length > 0 && blocks.length > 0)) {
      const rows = recs.map((x) => ({ x, cells: blocks.map((b) => blockOf(x, b)) }));
      const avgB = blocks.map((_, j) => avg(rows.map((rw) => rw.cells[j].v)));
      const num0 = (v) => (v === null ? '—' : String(Math.round(v * 100)));
      const tipOf = (x, b, c) => `${short(x.r)} · ${b.name}|${c.n ? `${c.d} de ${c.n}` : 'No aplica'}${c.miss.length ? `|Faltan: ${c.miss.slice(0, 8).join(', ')}${c.miss.length > 8 ? ` y ${c.miss.length - 8} más` : ''}` : c.n ? '|Completo' : ''}`;
      $('#chQBlocks').innerHTML = `
        <div class="qgrid" style="--cols:${blocks.length}">
          <div class="qgrid__row is-head"><span></span>${blocks.map((b) => `<span class="qgrid__h mono" title="${esc(b.name)}">${esc(b.name)}</span>`).join('')}<span class="qgrid__h mono">Total</span></div>
          ${rows.map(({ x, cells }, i) => `
          <div class="qgrid__row" style="--i:${Math.min(i, 14)}">
            <a class="qgrid__n" href="${refLink(x.r)}"><b>${esc(short(x.r))}</b><small>${esc(x.r.client || '')}</small></a>
            ${cells.map((c, j) => `<span class="qgrid__c${c.v === 1 ? ' is-full' : ''}${c.v === null ? ' is-na' : ''}" style="--v:${(c.v ?? 0).toFixed(3)}" tabindex="0" data-tip="${esc(tipOf(x, blocks[j], c))}">${num0(c.v)}</span>`).join('')}
            <span class="qgrid__c is-total" style="--v:${x.pc.toFixed(3)}">${num0(x.pc)}</span>
          </div>`).join('')}
          <div class="qgrid__row is-foot"><span class="qgrid__n"><b>Media</b></span>${avgB.map((v) => `<span class="qgrid__c is-avg" style="--v:${(v ?? 0).toFixed(3)}">${num0(v)}</span>`).join('')}<span class="qgrid__c is-avg is-total" style="--v:${pcMean.toFixed(3)}">${num0(pcMean)}</span></div>
        </div>
        <p class="heat__legend mono">Porcentaje de campos rellenos en cada bloque · cuanto más intenso, más completo</p>`;
      cap($('#chQBlocks'), '.qgrid__row:not(.is-head):not(.is-foot)');
    }
    if (show('pRecords', recs.length > 0 && dataFields.length > 0)) {
      const yn = (ok, yes, no) => `<span class="recs__tag${ok ? ' is-ok' : ' is-no'}">${ok ? yes : no}</span>`;
      $('#chRecords').innerHTML = recs.map((x, i) => `
        <a class="recs__row" href="${document.body.classList.contains('is-editor') ? `editor.html#ref=${encodeURIComponent(x.r.id)}&paso=feedback` : `referencias.html#ref=${encodeURIComponent(x.r.id)}`}" style="--k:${Math.min(i, 14)}" data-tip="${esc(`${x.r.title}|${x.done} de ${x.need} campos${x.missing.length ? `|Faltan: ${x.missing.slice(0, 8).join(', ')}${x.missing.length > 8 ? ` y ${x.missing.length - 8} más` : ''}` : '|Completa'}`)}">
          <span class="recs__name"><b>${esc(short(x.r))}</b><small>${esc([x.r.client, x.r.year].filter(Boolean).join(' · '))}</small></span>
          <span class="recs__bar" style="--v:${x.pc.toFixed(3)}"><i></i></span>
          <span class="recs__pc">${Math.round(x.pc * 100)}<small>%</small></span>
          <span class="recs__n mono">${x.done}/${x.need} campos</span>
          <span class="recs__tags mono">
            ${yn(Number.isFinite(x.r.lon), 'Situada', 'Sin situar')}
            ${yn(x.r.images.length > 0, `${x.r.images.length} img`, 'Sin imágenes')}
            ${yn(x.r.videos.length > 0, `${x.r.videos.length} vídeo${x.r.videos.length > 1 ? 's' : ''}`, 'Sin vídeo')}
            ${fbField ? `<span class="recs__tag is-fb" data-k="${fbKind(x.fb)}">${esc(x.fb || 'Feedback sin estado')}</span>` : ''}
          </span>
        </a>`).join('');
      capRecs();
    }

    nav.place();
  }

  [fSector, fState, fFrom, fTo].forEach((s) => s.addEventListener('change', render));
  render();
  nav.start();
}
