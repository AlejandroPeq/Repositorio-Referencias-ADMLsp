// Insights (privado: grupo de Insights de la organización o persona propietaria del servicio): indicadores y gráficos
// calculados en el navegador sobre todos los campos útiles de la capa de referencias.
// La página se organiza en pestañas por concepto (Resumen, Seguimiento, Proyectos, Tecnología, IA, Negocio, Dato).
import { boot, guard, $, $$, esc, fmt, money, toast } from './app.js';
import { loadReferences, useEditableLayer } from './data.js';
import { flexPanels } from './layout.js';
import { tracking, workload } from './tracking.js';
import { trend, yearRace, mix as moneyMix, aiSplit, contracts } from './business.js';
import { cap } from './cap.js';
import { columns, hbars, heat, dataTable, gantt, bubbles, radar, diverging, treemap, cloud, bullets, ribbons, pack, radial, network, timeline, spider, worlds, hours as hoursChart, people as peopleChart } from './charts.js';
import { ParticleField } from './particles.js';
import { exportable } from './export.js';

// Fondo: corrientes de viento, como en el resto del sitio
function wind() {
  const c = document.createElement('canvas');
  c.className = 'field field--dim';
  c.setAttribute('aria-hidden', 'true');
  document.body.prepend(c);
  new ParticleField(c, { mode: 'flow', max: 260, density: 0.00022 });
}

useEditableLayer();

const { config, session, loaded } = await boot({ gated: true, wait: 'Calculando los insights', hold: true });
if (guard(config, session, { insights: true })) { wind(); start().catch((e) => toast(e.message, 'err')); }
else loaded();

// Campos de la capa que no forman parte del modelo lógico (config.json → fields) y que aquí se explotan.
// Si la capa no tiene datos en alguno, el gráfico que lo usa se oculta solo.
const F = {
  start: 'fecha_inicio', end: 'fecha_fin', type: 'tipo_proyecto', subsector: 'subsector', deploy: 'despliegue',
  scope: 'ambito', contract: 'tipo_contrato', route: 'via_contratacion', visibility: 'visibilidad', quote: 'cita_autorizada',
  complexity: 'complejidad', innovation: 'innovacion', satisfaction: 'satisfaccion', reusable: 'reutilizable',
  hoursPlan: 'horas_estimadas', hoursReal: 'horas_reales', bids: 'usos_ofertas', wins: 'ofertas_ganadas',
  skills: 'capacidades', keywords: 'palabras_clave', short: 'titulo_corto', crew: 'equipo', lead: 'responsable',
  progress: config.insights?.tracking?.progress || 'progreso',
};
const SYSTEM = /^(objectid|globalid|shape|creationdate|creator|editdate|editor)/i;
const CREATED = /^(creationdate|created_date|fecha_alta)$/i;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DAY = 864e5;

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
const mean = (items, key) => avg(items.map((r) => num(r, key)));
const share = (items, test) => (items.length ? items.filter(test).length / items.length : null);
const day = (t) => new Date(t).toLocaleDateString(config.site.locale, { day: 'numeric', month: 'short', year: 'numeric' });
// "282,1 mil €" → cifra grande y unidad pequeña
// Importe de un indicador: completo hasta 999.999 € (107.400 €, sin decimales que se confundan con miles);
// desde el millón, abreviado (1,25 M €) para que quepa en la tarjeta. La cifra exacta queda al pasar el cursor.
const kpiMoney = (n) => {
  const sym = money(0).replace(/[\d\s.,]/g, ''), v = Math.abs(n);
  const short = v >= 1e6 ? [fmt(n / 1e6, { maximumFractionDigits: 2 }), `M ${sym}`]  : [fmt(n, { maximumFractionDigits: 0 }), sym];
  return `<span title="${esc(money(n))}">${short[0]}<small>${esc(short[1])}</small></span>`;
};
// Ninguna cifra de indicador se sale de su hueco: si no cabe, se reduce lo justo
const fitKpis = (root = document) => root.querySelectorAll('.kpi__n').forEach((n) => {
  n.style.fontSize = '';
  const room = n.clientWidth;
  if (room && n.scrollWidth > room) n.style.fontSize = `${Math.max(16, parseFloat(getComputedStyle(n).fontSize) * (room / n.scrollWidth) * 0.98)}px`;
});
const kpiWatch = new ResizeObserver((list) => list.forEach((e) => fitKpis(e.target)));
const one = (n) => fmt(n, { maximumFractionDigits: 1 });
const show = (id, on) => { $(`#${id}`).hidden = !on; return on; };

// Iconos de los indicadores (trazo, 24×24). «d» se dibuja al entrar; el resto de clases dan un gesto suave en bucle.
const P = (d, cls = 'd') => `<path class="${cls}" pathLength="1" d="${d}"/>`;
const ICONS = {
  layers: `<g class="ico-float">${P('M12 3l9 5-9 5-9-5z')}</g>${P('M3 12.500l9 5 9-5')}${P('M3 17l9 5 9-5')}`,
  cal: `<rect class="d" pathLength="1" x="3.500" y="5" width="17" height="15.500" rx="2.500"/>${P('M3.500 10h17M8 3v4M16 3v4')}<circle class="ico-blink ico-dot" cx="15.500" cy="15" r="1.700"/>`,
  users: `<circle class="d" pathLength="1" cx="9" cy="8" r="3.500"/>${P('M2.500 20c.600-3.800 3.100-6 6.500-6s5.900 2.200 6.500 6')}<g class="ico-float"><circle class="d" pathLength="1" cx="17.500" cy="9" r="2.500"/>${P('M17 14.200c2.600.200 4.200 2 4.600 4.800')}</g>`,
  pin: `<ellipse class="ico-ripple" cx="12" cy="20.500" rx="5" ry="1.600"/><g class="ico-float">${P('M12 20.500s-6.500-5.800-6.500-10.700a6.500 6.500 0 0 1 13 0c0 4.900-6.500 10.700-6.500 10.700z')}<circle class="d" pathLength="1" cx="12" cy="9.800" r="2.300"/></g>`,
  spark: `<g class="ico-twinkle">${P('M12 2.500c.800 5 3.500 7.700 9.500 9.500-6 1.800-8.700 4.500-9.500 9.500-.800-5-3.500-7.700-9.500-9.500 6-1.800 8.700-4.500 9.500-9.500z')}</g><circle class="ico-blink ico-dot" cx="20" cy="4.500" r="1.300"/>`,
  coin: `<g class="ico-flip"><circle class="d" pathLength="1" cx="12" cy="12" r="8.500"/>${P('M15 8.600a4.200 4.200 0 1 0 0 6.800M7.500 10.800h5.500M7.500 13.200h5.500')}</g>`,
  clock: `<circle class="d" pathLength="1" cx="12" cy="12" r="8.500"/><path class="ico-hand" d="M12 12V6.800"/><path d="M12 12l3.200 1.800"/>`,
  gauge: `${P('M4 17a8.500 8.500 0 1 1 16 0')}<path class="ico-needle" d="M12 17l3.800-6.200"/><circle class="ico-dot" cx="12" cy="17" r="1.300"/>`,
  target: `<circle class="d" pathLength="1" cx="12" cy="12" r="8.500"/><circle class="d" pathLength="1" cx="12" cy="12" r="4.600"/><circle class="ico-blink ico-dot" cx="12" cy="12" r="1.600"/>`,
  quote: `${P('M4 5.500h16v11h-9l-4.500 3.500v-3.500H4z')}<path class="ico-blink ico-dots" d="M8.500 11h.010M12 11h.010M15.500 11h.010"/>`,
  image: `<rect class="d" pathLength="1" x="3" y="4.500" width="18" height="15" rx="2.500"/>${P('M3.500 16.500l5-5 4 4 2.500-2.500 5.500 5')}<circle class="ico-blink" cx="15.500" cy="9" r="1.500"/>`,
  chip: `<rect class="d" pathLength="1" x="6.500" y="6.500" width="11" height="11" rx="2"/><g class="ico-blink">${P('M9.500 3v3.500M14.500 3v3.500M9.500 17.500V21M14.500 17.500V21M3 9.500h3.500M3 14.500h3.500M17.500 9.500H21M17.500 14.500H21')}</g>`,
  case: `<rect class="d" pathLength="1" x="3" y="7.500" width="18" height="12" rx="2.500"/>${P('M9 7.500V5.500A1.500 1.500 0 0 1 10.500 4h3A1.500 1.500 0 0 1 15 5.500v2M3 13h18')}<circle class="ico-blink ico-dot" cx="12" cy="13" r="1.400"/>`,
};
Object.keys(ICONS).forEach((k) => { ICONS[k] = ICONS[k].replace(/(\.\d)00\b/g, '$1').replace(/\.010/g, '.01'); });

/**
 * Indicadores: fichas de ancho variable que se reparten cada fila sin dejar huecos.
 * list: [{ico, gold?, hero?, items: [{n, label, delta?} | null], meter? (0–1), spark?: [{label, value}], sparkTip?: (valor) => texto}]
 */
function tiles(el, list) {
  el.innerHTML = list.map((t) => {
    const its = t.items.filter(Boolean);
    if (!its.length) return '';
    const top = Math.max(1, ...(t.spark || []).map((d) => d.value));
    return `<div class="kpi${its.length > 1 ? ' kpi--duo' : ''}${t.hero ? ' kpi--hero' : ''}${t.gold ? ' is-gold' : ''}">
      <span class="kpi__ico" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[t.ico] || ''}</svg></span>
      <div class="kpi__row">${its.map((k) => `<div><span class="kpi__n">${k.n}</span><span class="kpi__l mono">${k.label}</span>${k.delta || ''}</div>`).join('')}</div>
      ${t.spark?.length > 1 ? `<span class="kpi__sp">${t.spark.map((d, i) => `<i tabindex="0" style="--v:${d.value / top};--k:${i}" data-tip="${esc(d.label)}|${esc(t.sparkTip ? t.sparkTip(d.value) : `${fmt(d.value)} ${d.value === 1 ? 'proyecto' : 'proyectos'}`)}"></i>`).join('')}</span>` : ''}
      ${Number.isFinite(t.meter) ? `<span class="kpi__m" style="--v:${Math.max(0, Math.min(1, t.meter))}"><i></i></span>` : ''}
    </div>`;
  }).join('');
  [...el.children].forEach((n, i) => n.style.setProperty('--i', Math.min(i, 12)));
  kpiWatch.observe(el);
  fitKpis(el);
}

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
  const range = years.length ? Array.from({ length: maxY - minY + 1 }, (_, k) => minY + k) : [];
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

  // --- Qué es «reciente»: altas en los últimos días (fecha de creación del registro en la capa);
  // si la capa no la guarda, las referencias del último año.
  const cKey = layer.all?.map((f) => f.name).find((n) => CREATED.test(n));
  const dated = cKey && all.some((r) => Number(r.attrs?.[cKey]));
  const days = config.insights?.recentDays ?? 30;
  const isRecent = dated ? (r) => Number(r.attrs?.[cKey]) >= Date.now() - days * DAY : (r) => r.year === maxY;
  const recentLabel = dated ? `${days} días` : `en ${maxY}`;

  // --- IA: se lee tal cual de los campos de la capa (config.json → insights.ai), sin interpretar textos.
  //   field   → Sí/No: el proyecto implica IA
  //   actions → lista de lo que se ha hecho con IA
  //   worlds  → un campo Sí/No por mundo (IA en el GIS, GIS en la IA)
  const AIC = config.insights?.ai || {};
  const WORLDS = AIC.worlds || [];
  const raw = (r, name) => { const o = r.rawAttrs || {}, k = Object.keys(o).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? o[k] : null; };
  const yes = (v) => /^s[ií]/i.test(String(v ?? '').trim());
  all.forEach((r) => {
    const is = yes(raw(r, AIC.field));
    r._ai = {
      is,
      lines: new Set(is ? String(raw(r, AIC.actions) ?? '').split(/[,;]/).map((x) => x.trim()).filter(Boolean) : []),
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
  const ranking = (el, source = () => items) => (d) => hbars(el, countBy(source(), d.pick), { name: 'Referencias', limit: 12 });
  const dimPicker = (panel, el, dims, source) => { const draw = ranking(el, source); const c = chips($('.panel__dims', panel), dims, draw); return () => draw(c.value); };

  // Subsector del cliente: solo se ofrece como opción cuando alguna referencia lo tiene
  const SUB = all.some((r) => at(r, 'subsector')) ? [{ key: 'subsector', label: 'Subsector', pick: (r) => at(r, 'subsector') }] : [];
  const mix = dimPicker($('#pMix'), $('#chMix'), [
    { key: 'type', label: 'Tipo de proyecto', pick: (r) => at(r, 'type') },
    ...SUB,
    { key: 'deploy', label: 'Despliegue', pick: (r) => at(r, 'deploy') },
    { key: 'scope', label: 'Ámbito', pick: (r) => at(r, 'scope') },
    { key: 'status', label: 'Estado', pick: (r) => r.status },
    { key: 'contract', label: 'Contrato', pick: (r) => at(r, 'contract') },
    { key: 'route', label: 'Vía de contratación', pick: (r) => at(r, 'route') },
    { key: 'visibility', label: 'Visibilidad', pick: (r) => at(r, 'visibility') },
  ]);
  const geo = dimPicker($('#pGeo'), $('#chGeo'), [
    { key: 'region', label: 'Región', pick: (r) => r.region },
    { key: 'city', label: 'Municipio', pick: (r) => r.city },
    { key: 'client', label: 'Cliente', pick: (r) => r.client },
  ]);

  // --- Ritmo de proyectos: cintas por categoría y periodo
  const ribPeriod = chips($('#ribPeriod'), PERIODS, () => rhythm());
  if (!hasDates) ribPeriod.only(['year']);
  const ribBasis = chips($('#ribBasis'), [{ key: 'start', label: 'Fecha de inicio' }, { key: 'end', label: 'Fin previsto' }], () => rhythm());
  const ribGroup = chips($('#ribGroup'), [
    { key: 'sector', label: 'Sector', pick: (r) => r.sector },
    ...SUB,
    { key: 'type', label: 'Tipo de proyecto', pick: (r) => at(r, 'type') },
    { key: 'status', label: 'Estado', pick: (r) => r.status },
    { key: 'none', label: 'Sin separar', pick: () => 'Proyectos' },
  ], () => rhythm());
  // IA en el tiempo: mismas opciones de fecha y detalle, y las variables propias de la IA
  let drawAiTime = null;
  const aiBasis = chips($('#aiBasis'), [{ key: 'start', label: 'Fecha de inicio' }, { key: 'end', label: 'Fin previsto' }], () => drawAiTime?.());
  const aiPeriod = chips($('#aiPeriod'), PERIODS, () => drawAiTime?.());
  if (!hasDates) aiPeriod.only(['year']);
  const aiGroup = chips($('#aiGroup'), [
    { key: 'world', label: 'Mundo' },
    { key: 'line', label: 'Línea de IA', unit: 'líneas anotadas', pick: (r) => [...r._ai.lines] },
  ], () => drawAiTime?.());
  function rhythm() {
    const p = ribPeriod.value, g = ribGroup.value;
    const basis = ribBasis.value.key;
    const placed = items.map((r) => ({ r, i: periodIndex(r, p, basis) })).filter((x) => x.i !== null);
    const missing = items.length - placed.length;
    $('#ribNote').textContent = missing ? `${missing} sin fecha ${basis === 'end' ? 'de fin ' : ''}no aparecen en este detalle` : basis === 'end' ? 'Proyectos según cuándo está previsto que terminen' : 'Proyectos según cuándo empiezan';
    if (!show('pRibbon', items.length > 0)) return;
    const idx = placed.map((x) => x.i);
    const from = Math.max(Math.min(...idx), Math.max(...idx) - 23); // como mucho, los 24 últimos periodos
    const ids = placed.length ? Array.from({ length: Math.max(...idx) - from + 1 }, (_, k) => from + k) : [];
    const cats = countBy(placed.map((x) => x.r), (r) => g.pick(r) || 'Sin dato');
    const head = cats.slice(0, 5).map((c) => c.label), rest = cats.length > 5;
    const series = head.map((label) => ({ label, values: ids.map((i) => placed.filter((x) => x.i === i && (g.pick(x.r) || 'Sin dato') === label).length) }));
    if (rest) series.push({ label: 'Otros', other: true, values: ids.map((i) => placed.filter((x) => x.i === i && !head.includes(g.pick(x.r) || 'Sin dato')).length) });
    ribbons($('#chRibbon'), ids.map(p.name), series, { unit: 'proyectos' });
  }

  // --- Mapa de calor y radar: el campo se elige en un desplegable
  const DIMS = [
    { key: 'sector', label: 'Sector', pick: (r) => r.sector },
    { key: 'tech', label: 'Tecnología', pick: (r) => r.technologies },
    { key: 'serv', label: 'Servicio', pick: (r) => r.services },
    { key: 'region', label: 'Región', pick: (r) => r.region },
    { key: 'client', label: 'Cliente', pick: (r) => r.client },
    { key: 'type', label: 'Tipo de proyecto', pick: (r) => at(r, 'type') },
    { key: 'subsector', label: 'Subsector', pick: (r) => at(r, 'subsector') },
    { key: 'skills', label: 'Capacidades', pick: (r) => words(r, 'skills') },
    { key: 'status', label: 'Estado', pick: (r) => r.status },
  ].filter((d) => all.some((r) => [d.pick(r)].flat().some(Boolean)));
  const fill = (sel, opts, value) => { sel.innerHTML = opts.map((d) => `<option value="${d.key}">${esc(d.label)}</option>`).join(''); sel.value = opts.some((d) => d.key === value) ? value : opts[0]?.key; };
  const has = (r, d, v) => [d.pick(r)].flat().includes(v);
  const hRows = $('#heatRows'), hCols = $('#heatCols'), spField = $('#spField'), spMeasure = $('#spMeasure');
  fill(hRows, DIMS, 'serv');
  fill(hCols, [{ key: 'year', label: 'Año' }, ...DIMS], 'tech');
  // El radar solo ofrece campos de pocos valores (con clientes o tecnologías acabaría siendo ilegible)
  const SPIDER = [...DIMS.filter((d) => ['sector', 'subsector', 'type', 'region', 'status', 'serv'].includes(d.key)),
    { key: 'deploy', label: 'Despliegue', pick: (r) => at(r, 'deploy') }, { key: 'scope', label: 'Ámbito', pick: (r) => at(r, 'scope') }]
    .filter((d) => all.some((r) => [d.pick(r)].flat().some(Boolean)));
  fill(spField, SPIDER, 'sector');
  const MEASURES = [{ key: 'count', label: 'Proyectos' }, ...(all.some((r) => r.budget) ? [{ key: 'budget', label: 'Importe' }] : [])];
  fill(spMeasure, MEASURES, 'count');
  $('#spMeasureBox').hidden = MEASURES.length < 2;
  let span = range;
  function heatmap() {
    const rd = DIMS.find((d) => d.key === hRows.value), cd = DIMS.find((d) => d.key === hCols.value);
    if (!show('pHeat', Boolean(rd))) return;
    const rows = countBy(items, rd.pick).slice(0, 12).map((d) => d.label);
    const cols = cd ? countBy(items, cd.pick).slice(0, 10).map((d) => d.label) : span;
    const match = cd ? (r, c) => has(r, cd, c) : (r, c) => r.year === c;
    $('#heatNote').textContent = `${rd.label} × ${cd ? cd.label.toLowerCase() : 'año'}`;
    heat($('#chHeat'), rows, cols, (a, c) => items.filter((r) => has(r, rd, a) && match(r, c)).length, { unit: 'referencias', years: !cd });
  }
  function spiderChart() {
    const d = SPIDER.find((x) => x.key === spField.value), byMoney = spMeasure.value === 'budget';
    if (!show('pSpider', Boolean(d))) return;
    let data = countBy(items, d.pick);
    if (byMoney) data = data.map((x) => ({ label: x.label, value: sum(items.filter((r) => has(r, d, x.label)), (r) => r.budget) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    spider($('#chSpider'), data.slice(0, 10), { format: byMoney ? money : fmt, unit: byMoney ? '' : 'referencias', name: d.label, more: Math.max(0, data.length - 10) });
  }
  [hRows, hCols].forEach((s) => s.addEventListener('change', heatmap));
  [spField, spMeasure].forEach((s) => s.addEventListener('change', spiderChart));

  // --- IA: columnas del mapa de calor por línea y filtro de la lista al pulsar una línea
  let aiLine = null, drawAiWhere = () => {}, drawAiList = () => {};
  fill($('#aiCols'), [...DIMS.filter((d) => ['sector', 'subsector', 'region', 'client', 'type'].includes(d.key)), { key: 'year', label: 'Año' }], 'sector');
  $('#aiCols').addEventListener('change', () => drawAiWhere());
  const pickLine = (e) => {
    const n = e.target.closest('[data-line]');
    if (!n || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    aiLine = aiLine === n.dataset.line ? null : n.dataset.line;
    drawAiList();
    if (aiLine) $('#pAiList').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  ['click', 'keydown'].forEach((t) => $('[data-pane="ia"]').addEventListener(t, pickLine));
  $('#aiFilterOff').addEventListener('click', () => { aiLine = null; drawAiList(); });

  const nav = tabs();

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
  let trackPeople = [];
  // Negocio: controles de los gráficos económicos (se crean una vez; drawBiz los vuelve a pintar con el filtro vigente)
  let drawBiz = () => {};
  const bizGran = chips($('#bizGran'), [{ key: 'year', label: 'Año' }, { key: 'quarter', label: 'Trimestre' }, { key: 'month', label: 'Mes' }], () => drawBiz());
  const bizMode = chips($('#bizMode'), [{ key: 'period', label: 'Por periodo' }, { key: 'cum', label: 'Acumulado' }], () => drawBiz());
  const bizDim = chips($('#bizDim'), [
    { key: 'sector', label: 'Sector', of: (r) => [r.sector] },
    ...SUB.map((d) => ({ ...d, of: (r) => [d.pick(r)] })),
    { key: 'service', label: 'Servicio', of: (r) => [r.services].flat(), split: true },
    { key: 'type', label: 'Tipo de proyecto', of: (r) => [at(r, 'type')] },
    { key: 'route', label: 'Vía de contratación', of: (r) => [at(r, 'route')] },
  ], () => drawBiz());
  const bizPick = chips($('#bizPick'), [{ key: 'all', label: 'Todas' }, { key: 'ai', label: 'Con IA' }, { key: 'rest', label: 'Sin IA' }], () => drawBiz());
  // Dato: el buscador deja a la vista las referencias cuyo título, cliente, año o estado de feedback contiene lo escrito
  const findRecs = () => {
    const q = norm($('#recFind').value).trim(), rows = $$('#chRecords .recs__row');
    rows.forEach((n) => { n.hidden = Boolean(q) && !n.dataset.find.includes(q); });
    const shown = rows.filter((n) => !n.hidden).length;
    $('#recFound').textContent = q ? `${fmt(shown)} de ${fmt(rows.length)} referencias` : `${fmt(rows.length)} ${rows.length === 1 ? 'referencia' : 'referencias'}`;
    $('#recNone').hidden = shown > 0 || !rows.length;
    cap($('#chRecords'), '.recs__row');
  };
  // Listas que crecen con cada referencia: por defecto, las diez primeras, con botones para ver más o todas
  const capLists = () => {
    cap($('#chHoursRef'), '.hrs__row');
    cap($('#chGantt'), '.gantt__r:not(.gantt__r--axis)');
    cap($('#chGanttTrack'), '.gantt__r:not(.gantt__r--axis)');
    cap($('#chBizDeals'), '.deal__row');
  };
  $('#recFind').addEventListener('input', findRecs);

  function render() {
    const from = Number(fFrom.value) || -Infinity, to = Number(fTo.value) || Infinity;
    items = all.filter((r) => (!picked.size || picked.has(String(r.id))) && (!fSector.value || r.sector === fSector.value) && (!fState.value || r.status === fState.value)
      && (!r.year || r.year >= from) && (!endYear(r) || endYear(r) <= to));
    $('#scope').textContent = `${items.length} de ${all.length} referencias`;
    span = range.filter((y) => y >= from && y <= to);
    const old = items.filter((r) => !isRecent(r));

    // --- Indicadores, cada uno con lo que ha variado en el periodo reciente
    const budgets = items.filter((r) => r.budget);
    const sat = mean(items, 'satisfaction');
    const bidsN = sum(items, (r) => num(r, 'bids')), winsN = sum(items, (r) => num(r, 'wins'));
    const publishableOf = (list) => share(list.filter((r) => at(r, 'visibility')), (r) => at(r, 'visibility') === 'Pública' && at(r, 'quote') === 'Sí');
    const publishable = publishableOf(items);
    const distinct = (pick) => (list) => countBy(list, pick).length;
    const pct = (v) => (v === null ? null : v * 100);
    const pctText = (v) => `${Math.round(v)}<small>%</small>`, pp = (v) => `${Math.round(v)} pp`;
    const thisYear = new Date().getFullYear();
    const delta = (k, now) => {
      const before = k.calc(old);
      // Las medias solo se comparan si antes del periodo ya había datos
      if (k.kind === 'mean' && (before === null || !old.length)) return '';
      const d = now - (before ?? 0), plain = k.plain || fmt;
      if (Math.abs(d) < 1e-9) return `<span class="kpi__d">= sin cambios <em>· ${recentLabel}</em></span>`;
      return `<span class="kpi__d ${d > 0 ? 'is-up' : 'is-down'}">${d > 0 ? '▲ +' : '▼ −'}${plain(Math.abs(d))} <em>· ${recentLabel}</em></span>`;
    };
    // Un indicador: etiqueta, cálculo sobre una lista y formato; null si no hay dato
    const kp = (label, calc, { text = fmt, plain, kind = 'count' } = {}) => {
      const k = { calc, plain, kind }, now = calc(items);
      return now === null ? null : { n: text(now), label, delta: delta(k, now), value: now };
    };
    const kAi = kp('Con IA', (l) => l.filter((r) => r._ai.is).length);
    const kSat = kp('Satisfacción media', (l) => mean(l, 'satisfaction'), { text: (v) => `${one(v)}<small>/ 10</small>`, plain: one, kind: 'mean' });
    const kWins = kp('Ofertas ganadas con referencia', (l) => { const b = sum(l, (r) => num(r, 'bids')); return b ? (sum(l, (r) => num(r, 'wins')) / b) * 100 : null; }, { text: pctText, plain: pp, kind: 'mean' });
    const kPub = kp('Publicables con cita', (l) => pct(publishableOf(l)), { text: pctText, plain: pp, kind: 'mean' });
    const kMedia = kp('Con imágenes o vídeo', (l) => (l.length ? (l.filter((r) => r.media.some((m) => !m.generated)).length / l.length) * 100 : null), { text: pctText, plain: pp, kind: 'mean' });
    const perYearAll = [...span.map((y) => ({ label: String(y), value: items.filter((r) => r.year === y).length })),
      ...(items.some((r) => !r.year) ? [{ label: 'Sin año', value: items.filter((r) => !r.year).length }] : [])];
    tiles($('#kpis'), [
      { ico: 'layers', hero: true, items: [kp('Referencias', (l) => l.length)], spark: perYearAll },
      { ico: 'cal', items: [kp(`Proyectos en ${thisYear}`, (l) => l.filter((r) => r.year === thisYear).length)] },
      { ico: 'users', items: [kp('Clientes', distinct((r) => r.client)), kp('Sectores', distinct((r) => r.sector))] },
      { ico: 'pin', items: [kp('Regiones', distinct((r) => r.region)), kp('Municipios', distinct((r) => r.city))] },
      { ico: 'spark', gold: true, items: [kAi], meter: items.length ? kAi.value / items.length : 0 },
      { ico: 'coin', items: [kp('Importe total', (l) => (l.some((r) => r.budget) ? sum(l, (r) => r.budget) : null), { text: kpiMoney, plain: money }),
        kp('Importe medio', (l) => avg(l.map((r) => r.budget || null)), { text: kpiMoney, plain: money, kind: 'mean' })] },
      { ico: 'clock', items: [kp('Duración media', (l) => avg(l.map((r) => r.duration || null)), { text: (v) => `${one(v)}<small>meses</small>`, plain: one, kind: 'mean' })] },
      { ico: 'gauge', items: [kSat], meter: kSat ? kSat.value / 10 : NaN },
      { ico: 'target', items: [kWins], meter: kWins ? kWins.value / 100 : NaN },
      { ico: 'quote', items: [kPub], meter: kPub ? kPub.value / 100 : NaN },
      { ico: 'image', items: [kMedia], meter: kMedia ? kMedia.value / 100 : NaN },
    ]);
    // Tecnología: la misma lectura rápida antes de los gráficos
    const perRef = (pick) => (l) => (l.length ? sum(l, (r) => [pick(r)].flat().filter(Boolean).length) / l.length : null);
    tiles($('#kpisTech'), [
      { ico: 'chip', hero: true, items: [kp('Tecnologías distintas', distinct((r) => r.technologies)), kp('Por proyecto, de media', perRef((r) => r.technologies), { text: one, plain: one, kind: 'mean' })] },
      { ico: 'case', items: [kp('Servicios distintos', distinct((r) => r.services)), kp('Por proyecto, de media', perRef((r) => r.services), { text: one, plain: one, kind: 'mean' })] },
      { ico: 'target', items: [kp('Capacidades y palabras clave', distinct((r) => [...words(r, 'skills'), ...words(r, 'keywords')]))] },
      { ico: 'spark', gold: true, items: [kAi], meter: items.length ? kAi.value / items.length : 0 },
    ]);

    // ===== Resumen =====
    // Línea de tiempo: los proyectos de cada año, de los más recientes del filtro a los más antiguos
    const byYear = span.map((y) => ({
      year: y,
      items: items.filter((r) => r.year === y).sort((a, b) => (num(a, 'start') || 0) - (num(b, 'start') || 0) || a.title.localeCompare(b.title))
        .map((r) => ({ title: short(r), sub: [r.client, r.sector].filter(Boolean).join(' · '), tip: `${r.title}|${[r.client, r.city].filter(Boolean).join(' · ')}`, href: `referencias.html#ref=${encodeURIComponent(r.id)}` })),
    }));
    if (show('pTime', byYear.some((y) => y.items.length))) timeline($('#chTime'), byYear);
    rhythm();
    // Cronograma: cuándo empieza y acaba cada proyecto
    const timed = items.map((r) => {
      let s = num(r, 'start'), e = num(r, 'end');
      if (s === null && r.year) s = Date.UTC(r.year, 0, 1);
      if (e === null && s !== null) e = s + (r.duration || 1) * 30.44 * DAY;
      return s !== null && e > s ? { label: short(r), start: s, end: e, tip: `${r.title}|${day(s)} → ${day(e)}|${r.client}` } : null;
    }).filter(Boolean).sort((a, b) => b.start - a.start).slice(0, 30);
    if (show('pGantt', timed.length > 0)) gantt($('#chGantt'), timed);
    if (show('pGanttTrack', timed.length > 0)) gantt($('#chGanttTrack'), timed);

    // ===== Proyectos =====
    mix();
    geo();
    const sectors = countBy(items, (r) => r.sector).map((s) => s.label);
    heatmap();
    spiderChart();

    // Perfil medio
    const cx = mean(items, 'complexity'), inn = mean(items, 'innovation');
    const reuse = share(items.filter((r) => at(r, 'reusable')), (r) => at(r, 'reusable') === 'Sí');
    const pc = (v) => (v === null ? '' : `${Math.round(v * 100)} %`);
    const profile = [
      { label: 'Complejidad', value: cx === null ? null : cx / 5, text: cx === null ? '' : `${one(cx)} de 5` },
      { label: 'Innovación', value: inn === null ? null : inn / 5, text: inn === null ? '' : `${one(inn)} de 5` },
      { label: 'Satisfacción', value: sat === null ? null : sat / 10, text: sat === null ? '' : `${one(sat)} de 10` },
      { label: 'Reutilizable', value: reuse, text: pc(reuse) },
      { label: 'Publicable', value: publishable, text: pc(publishable) },
      { label: 'Éxito en ofertas', value: bidsN > 0 ? winsN / bidsN : null, text: bidsN > 0 ? pc(winsN / bidsN) : '' },
    ];
    if (show('pRadar', profile.filter((p) => p.value !== null).length >= 3)) radar($('#chRadar'), profile);

    // Valoración de los clientes (0 a 10): el conjunto en Resumen y proyecto a proyecto en Proyectos
    const satField = (layer.all || []).some((f) => f.name.toLowerCase() === String(F.satisfaction).toLowerCase());
    const rated = items.map((r) => ({ r, v: num(r, 'satisfaction') })).filter((x) => x.v !== null).sort((a, b) => b.v - a.v || a.r.title.localeCompare(b.r.title));
    const unrated = items.filter((r) => num(r, 'satisfaction') === null);
    const refUrl = (r) => `referencias.html#ref=${encodeURIComponent(r.id)}`;
    if (show('pSat', satField && items.length > 0)) {
      $('#satNote').textContent = `${fmt(rated.length)} de ${fmt(items.length)} referencias valoradas`;
      if (!rated.length) {
        $('#chSat').innerHTML = '<p class="sat__none mono">Todavía no hay ninguna valoración. Llegan al consolidar el feedback del cliente desde el Editor.</p>';
      } else {
        const bins = Array.from({ length: 11 }, (_, n) => rated.filter((x) => Math.min(10, Math.max(0, Math.round(x.v))) === n));
        const top = Math.max(...bins.map((b) => b.length));
        const groups = [
          { name: 'Muy satisfechos', range: '9 – 10', list: rated.filter((x) => x.v >= 9), k: 'hi' },
          { name: 'Satisfechos', range: '7 – 8', list: rated.filter((x) => x.v >= 7 && x.v < 9), k: 'mid' },
          { name: 'A mejorar', range: '0 – 6', list: rated.filter((x) => x.v < 7), k: 'low' },
        ];
        const names = (list) => list.slice(0, 6).map((x) => short(x.r)).join(', ') + (list.length > 6 ? ` y ${list.length - 6} más` : '');
        $('#chSat').innerHTML = `
          <div class="sat">
            <div class="sat__hero"><b>${one(sat)}</b><span>de 10<small class="mono">Nota media</small></span></div>
            <div class="sat__hist" role="img" aria-label="Reparto de las notas de 0 a 10">${bins.map((b, n) => `
              <span class="sat__col${b.length ? '' : ' is-zero'}" style="--v:${top ? (b.length / top).toFixed(3) : 0};--k:${n}" tabindex="0" data-tip="${esc(`Nota ${n}|${b.length ? `${fmt(b.length)} referencia${b.length > 1 ? 's' : ''}|${names(b)}` : 'Ninguna referencia'}`)}">
                <em class="mono">${b.length || ''}</em><i></i><small class="mono">${n}</small></span>`).join('')}</div>
            <div class="sat__groups">${groups.map((g) => `
              <span class="sat__g" data-k="${g.k}" data-tip="${esc(`${g.name} (${g.range})|${g.list.length ? names(g.list) : 'Ninguna referencia'}`)}"><b>${fmt(g.list.length)}</b><span>${g.name}<small class="mono">${g.range} · ${Math.round((g.list.length / rated.length) * 100)} %</small></span></span>`).join('')}</div>
          </div>`;
      }
    }
    // Horas estimadas frente a reales, referencia a referencia
    const hasField = (name) => (layer.all || []).some((f) => f.name.toLowerCase() === String(name).toLowerCase());
    const editUrl = (r) => (document.body.classList.contains('is-editor') ? `editor.html#ref=${encodeURIComponent(r.id)}` : refUrl(r));
    if (show('pHoursRef', items.length > 0 && (hasField(F.hoursPlan) || hasField(F.hoursReal)))) {
      hoursChart($('#chHoursRef'), items.map((r) => ({ label: short(r), sub: [r.client, r.year].filter(Boolean).join(' · '), plan: num(r, 'hoursPlan'), real: num(r, 'hoursReal'), href: editUrl(r) })));
    }
    // Personas y proyectos: quién dirige y quién está en cada equipo
    if (show('pPeople', items.length > 0 && (hasField(F.crew) || hasField(F.lead)))) {
      const names = (v) => String(v ?? '').split(/[,;\n]|\s+y\s+/).map((t) => t.trim()).filter(Boolean);
      peopleChart($('#chPeople'), items.map((r) => ({ label: short(r), title: r.title, href: refUrl(r), lead: String(at(r, 'lead') ?? '').trim(), team: names(at(r, 'crew')), size: r.team || 0 })));
    }

    // Importe frente a duración (el tamaño es el equipo)
    const pts = items.filter((r) => r.budget && r.duration).map((r) => ({
      x: r.duration, y: r.budget, r: r.team, label: short(r),
      tip: `${r.title}|${money(r.budget)} · ${r.duration} meses${r.team ? ` · ${r.team} personas` : ''}`,
    }));
    if (show('pBubble', pts.length > 0)) bubbles($('#chBubble'), pts, { xName: 'Duración (meses)', yName: `Importe (${config.site.currency})`, fy: money });

    // Peso por sector y cliente (por importe si existe; si no, por nº de proyectos)
    const weigh = budgets.length ? (r) => r.budget || 0 : () => 1;
    const groups = sectors.map((s) => {
      const own = items.filter((r) => r.sector === s);
      const kids = [...new Set(own.map((r) => r.client || 'Sin cliente'))]
        .map((c) => ({ label: c, value: sum(own.filter((r) => (r.client || 'Sin cliente') === c), weigh) }))
        .filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
      return { label: s, value: sum(kids, (k) => k.value), children: kids };
    }).filter((g) => g.value > 0).sort((a, b) => b.value - a.value);
    $('#treeUnit').textContent = budgets.length ? `Por importe (${config.site.currency})` : 'Por nº de proyectos';
    if (show('pTree', groups.length > 0)) treemap($('#chTree'), groups, { format: budgets.length ? money : fmt, unit: budgets.length ? '' : 'proyectos' });

    // ===== Tecnología =====
    const techAll = countBy(items, (r) => r.technologies);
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
    const terms = countBy(items, (r) => [...words(r, 'skills'), ...words(r, 'keywords')]);
    if (show('pCloud', terms.length > 0)) cloud($('#chCloud'), terms);

    // ===== IA =====
    // Dos mundos (campos Sí/No de la capa): la IA dentro del GIS y el GIS dentro de la IA. Las líneas
    // son las acciones de IA anotadas en cada proyecto; un proyecto puede tener varias y estar en los dos mundos.
    const ai = items.filter((r) => r._ai.is), rest = items.filter((r) => !r._ai.is);
    $('#aiCount').textContent = ai.length ? ai.length : '';
    show('pAiNone', ai.length === 0);
    ['pAiHero', 'pAiWorlds', 'pAiLines', 'pAiTime', 'pAiWhat', 'pAiWhere', 'pAiList'].forEach((id) => show(id, ai.length > 0));
    if (ai.length) {
      const part = ai.length / items.length, C = 2 * Math.PI * 62;
      const aiBudget = sum(ai, (r) => r.budget), first = Math.min(...ai.map((r) => r.year || Infinity));
      const acts = countBy(ai, (r) => [...r._ai.lines]);
      const dual = ai.filter((r) => WORLDS.length > 1 && WORLDS.every((w) => r._ai.worlds.has(w.key)));
      $('#chAiHero').innerHTML = `
        <div class="aihero__top">
          <svg class="ring" viewBox="0 0 160 160" role="img" aria-label="${Math.round(part * 100)} % de las referencias usan IA">
            <circle class="ring__t" cx="80" cy="80" r="62"/>
            <circle class="ring__v" cx="80" cy="80" r="62" transform="rotate(-90 80 80)" stroke-dasharray="${(C * part).toFixed(1)} 9999"/>
            <text class="ring__n" x="80" y="86" text-anchor="middle">${Math.round(part * 100)} %</text>
            <text class="ring__l" x="80" y="104" text-anchor="middle">del total</text>
          </svg>
          <dl>
            <div><dt>Proyectos con IA</dt><dd>${fmt(ai.length)}<small>de ${fmt(items.length)}</small></dd></div>
            <div><dt>Clientes</dt><dd>${fmt(countBy(ai, (r) => r.client).length)}</dd></div>
            <div><dt>Acciones distintas</dt><dd>${fmt(acts.length)}</dd></div>
            ${aiBudget ? `<div><dt>Importe</dt><dd>${money(aiBudget)}</dd></div>` : Number.isFinite(first) ? `<div><dt>Desde</dt><dd>${first}</dd></div>` : ''}
          </dl>
        </div>
        <section><h3 class="mono">Por mundo</h3><div id="aiByWorld"></div></section>
        <section><h3 class="mono">Acciones más frecuentes</h3><div id="aiTopActs"></div></section>
        <section><h3 class="mono">Clientes</h3><ul class="tags">${countBy(ai, (r) => r.client).slice(0, 8).map((d) => `<li>${esc(d.label)}</li>`).join('')}</ul></section>`;
      hbars($('#aiByWorld'), [...WORLDS.map((w) => ({ label: w.name, value: ai.filter((r) => r._ai.worlds.has(w.key)).length })),
        ...(WORLDS.length > 1 ? [{ label: 'En los dos', value: dual.length }] : []),
        { label: 'Sin mundo indicado', value: ai.filter((r) => !r._ai.worlds.size).length }].filter((d, k) => k < WORLDS.length || d.value), { name: 'Proyectos', max: ai.length });
      if (acts.length) hbars($('#aiTopActs'), acts, { name: 'Proyectos', limit: 5, max: ai.length });
      else $('#aiTopActs').innerHTML = '<p class="mono">Aún sin acciones anotadas.</p>';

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
          base: { name: GLOBAL.name || 'Acciones globales', note: GLOBAL.note || '', items: globals.map(asLine) } });
        $('#aiLoose').textContent = loose.length ? `${loose.length} con IA sin acciones anotadas · pulsa una línea para ver sus referencias` : 'Pulsa una línea para ver sus referencias';
      }

      // Línea a línea: cuánto pesa, cuándo y en qué sectores (la tecnología va en «Con qué la hacemos»)
      const allLines = [...pair.flatMap((w, k) => (w.actions || []).map((name) => ({ name, world: w.name, k }))),
        ...globals.map((name) => ({ name, world: GLOBAL.name || 'Acciones globales', k: 2 }))];
      if (show('pAiLines', allLines.length > 0)) {
        $('#chAiLines').innerHTML = allLines.map((l, i) => {
          const li = inLine(l.name), peak = Math.max(1, ...span.map((y) => li.filter((r) => r.year === y).length));
          const sec = countBy(li, (r) => r.sector).slice(0, 2).map((s) => s.label).join(', ');
          return `<article class="ailine${l.k === 1 ? ' is-b' : l.k === 2 ? ' is-g' : ''}${li.length ? '' : ' is-empty'}" tabindex="0" role="button" data-line="${esc(l.name)}" style="--k:${i}">
            <small>${esc(l.world)}</small>
            <h3>${esc(l.name)}</h3>
            <span class="ailine__n">${fmt(li.length)}<em>${li.length === 1 ? 'proyecto' : 'proyectos'} · ${Math.round((li.length / ai.length) * 100)} % de la IA</em></span>
            <span class="ailine__bar" style="--v:${li.length / ai.length}"><i></i></span>
            <span class="ailine__years" title="Proyectos por año">${span.map((y) => `<i style="--v:${li.filter((r) => r.year === y).length / peak};"></i>`).join('')}</span>
            ${li.length ? `${sec ? `<p><b>Sectores</b>${esc(sec)}</p>` : ''}<p><b>Clientes</b>${fmt(countBy(li, (r) => r.client).length)}</p>` : '<p>Aún sin referencias en esta línea.</p>'}
          </article>`;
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
          pair.forEach((w, k) => series.push({ label: w.name, color: TONES[k], values: count((r) => r._ai.worlds.has(w.key)) }));
          const loose = (r) => r._ai.is && (!pair.length || !r._ai.worlds.size);
          if (ai.some(loose)) series.push({ label: pair.length ? 'IA sin mundo indicado' : 'Con IA', color: 'color-mix(in srgb, var(--c-glass-tint) 55%, var(--c-bg-2))', values: count(loose) });
          series.push({ label: 'Sin IA', color: 'color-mix(in srgb, var(--c-ink-3) 50%, var(--c-bg-2))', values: count((r) => !r._ai.is) });
        } else {
          const of = (r) => { const v = [g.pick(r)].flat().filter(Boolean); return v.length ? v : ['Sin dato']; };
          const cats = countBy(placed.map((x) => x.r), of), head = cats.slice(0, 5).map((c) => c.label);
          head.forEach((label) => series.push({ label, values: count((r) => of(r).includes(label)) }));
          if (cats.length > 5) series.push({ label: 'Otros', other: true, values: count((r) => of(r).some((v) => !head.includes(v))) });
        }
        ribbons($('#chAiTime'), ids.map(p.name), series, { unit: g.unit || 'proyectos' });
      };
      drawAiTime();

      const what = countBy(ai, (r) => r.technologies);
      if (show('pAiWhat', what.length > 0)) hbars($('#chAiWhat'), what, { name: 'Referencias', limit: 12 });

      // Dónde se aplica cada línea: líneas en filas, el campo elegido en columnas
      drawAiWhere = () => {
        const cd = DIMS.find((d) => d.key === $('#aiCols').value);
        if (!show('pAiWhere', allLines.length > 0)) return;
        const cols = cd ? countBy(ai, cd.pick).slice(0, 10).map((d) => d.label) : span;
        const match = cd ? (r, c) => has(r, cd, c) : (r, c) => r.year === c;
        heat($('#chAiWhere'), allLines.map((l) => l.name), cols, (name, c) => inLine(name).filter((r) => match(r, c)).length, { unit: 'proyectos', years: !cd });
      };
      drawAiWhere();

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

    // ===== Negocio =====
    // Valor comercial: qué referencias se usan y ganan ofertas
    const bids = items.map((r) => ({ label: short(r), total: num(r, 'bids') || 0, part: num(r, 'wins') || 0 })).filter((b) => b.total > 0).sort((a, b) => b.total - a.total).slice(0, 12);
    if (show('pBids', bids.length > 0)) bullets($('#chBids'), bids, { totalName: 'Ofertas en las que se usó', partName: 'Ofertas ganadas' });
    // Parte económica: importes por periodo, acumulados, año contra año, reparto y peso de los servicios IA.
    // Solo cuentan las referencias con importe; las que no lo tienen se dicen, no se estiman.
    const paid = items.filter((r) => r.budget > 0), tot = sum(paid, (r) => r.budget);
    const aiRefs = items.filter((r) => r._ai.is), aiTot = sum(aiRefs, (r) => r.budget);
    const isOpen = (r) => !/finaliz|termin|cerrad|complet/i.test(r.status || '');
    const dateB = (r) => num(r, 'start') ?? num(r, 'end');
    const yearB = (r) => r.year || (dateB(r) !== null ? new Date(dateB(r)).getFullYear() : null);
    const subOf = (r) => [r.client, yearB(r)].filter(Boolean).join(' · ');
    const bizYear = new Map();
    paid.forEach((r) => { const y = yearB(r); if (y) bizYear.set(y, (bizYear.get(y) || 0) + r.budget); });
    const lastY = bizYear.size ? Math.max(...bizYear.keys()) : null, firstY = bizYear.size ? Math.min(...bizYear.keys()) : null;
    const yearSeries = lastY ? Array.from({ length: lastY - firstY + 1 }, (_, k) => ({ label: String(firstY + k), value: bizYear.get(firstY + k) || 0 })) : [];
    // Variación del último año con importe sobre el anterior
    const prevV = lastY ? bizYear.get(lastY - 1) || 0 : 0, lastV = lastY ? bizYear.get(lastY) : 0;
    const yoy = prevV > 0 ? (lastV - prevV) / prevV : null;
    const yoyChip = yoy === null ? (lastY && bizYear.size > 1 ? `<span class="kpi__d">sin importe en ${lastY - 1}</span>` : '')
      : `<span class="kpi__d ${yoy > 0 ? 'is-up' : yoy < 0 ? 'is-down' : ''}">${yoy > 0 ? '▲ +' : yoy < 0 ? '▼ −' : '= '}${fmt(Math.abs(yoy) * 100, { maximumFractionDigits: 0 })} % <em>· sobre ${lastY - 1}</em></span>`;
    const biggest = paid.reduce((m, r) => (!m || r.budget > m.budget ? r : m), null);
    const openTot = sum(paid.filter(isOpen), (r) => r.budget);
    const bizTimed = paid.filter((r) => num(r, 'hoursReal') > 0);
    const perHour = bizTimed.length ? sum(bizTimed, (r) => r.budget) / sum(bizTimed, (r) => num(r, 'hoursReal')) : null;
    const planned = items.filter((r) => num(r, 'hoursPlan') > 0 && num(r, 'hoursReal') !== null);
    const drift = planned.length ? (sum(planned, (r) => num(r, 'hoursReal')) - sum(planned, (r) => num(r, 'hoursPlan'))) / sum(planned, (r) => num(r, 'hoursPlan')) : null;
    const byClient = countBy(paid, (r) => r.client).map((c) => ({ label: c.label, value: sum(paid.filter((r) => r.client === c.label), (r) => r.budget) })).sort((x, y) => y.value - x.value);
    const pcText = (v) => `${fmt(v * 100, { maximumFractionDigits: 0 })}<small>%</small>`;
    const plainK = (n, label, delta = '') => ({ n, label, delta });
    const noteK = (t, tone = '') => `<span class="kpi__d ${tone}">${t}</span>`;
    tiles($('#kpisBiz'), [
      { ico: 'coin', hero: true, spark: yearSeries, sparkTip: money, items: [
        plainK(tot ? kpiMoney(tot) : '—', 'Importe contratado', noteK(`${fmt(paid.length)} de ${fmt(items.length)} referencias con importe`)),
        lastY ? plainK(kpiMoney(lastV), `Contratado en ${lastY}`, yoyChip) : null] },
      { ico: 'spark', gold: true, meter: tot ? aiTot / tot : 0, items: [
        plainK(kpiMoney(aiTot), 'Importe en servicios IA', noteK(`${fmt(aiRefs.length)} ${aiRefs.length === 1 ? 'referencia' : 'referencias'} con IA${aiRefs.some((r) => !r.budget) ? ` · ${fmt(aiRefs.filter((r) => !r.budget).length)} sin importe` : ''}`, aiRefs.length ? 'is-up' : '')),
        tot ? plainK(pcText(aiTot / tot), 'Del importe total') : null] },
      { ico: 'target', items: [
        paid.length ? plainK(kpiMoney(tot / paid.length), 'Importe medio por contrato') : null,
        biggest ? plainK(kpiMoney(biggest.budget), `Mayor contrato · ${esc(short(biggest))}`) : null] },
      { ico: 'case', meter: tot ? openTot / tot : NaN, items: [
        tot ? plainK(kpiMoney(openTot), 'En proyectos abiertos') : null,
        tot ? plainK(kpiMoney(tot - openTot), 'En proyectos cerrados') : null] },
      { ico: 'users', meter: byClient.length ? byClient[0].value / tot : NaN, items: [
        byClient.length ? plainK(fmt(byClient.length), byClient.length === 1 ? 'Cliente con importe' : 'Clientes con importe') : null,
        byClient.length ? plainK(pcText(byClient[0].value / tot), `Del importe viene de ${esc(byClient[0].label)}`) : null] },
      { ico: 'clock', items: [
        perHour !== null ? plainK(`${fmt(perHour, { maximumFractionDigits: 0 })}<small>${esc(money(0).replace(/[\d\s.,]/g, '') || config.site.currency)}/h</small>`, 'Ingreso por hora trabajada', noteK(`${fmt(bizTimed.length)} con importe y horas`)) : null,
        drift !== null ? plainK(`${drift > 0 ? '+' : drift < 0 ? '−' : ''}${fmt(Math.abs(drift) * 100, { maximumFractionDigits: 0 })}<small>%</small>`, 'Desviación global de horas') : null] },
      { ico: 'gauge', items: [kWins], meter: kWins ? kWins.value / 100 : NaN },
    ]);

    show('pBizAi', items.length > 0);
    aiSplit($('#chBizAi'), {
      ai: aiTot, rest: tot - aiTot, nAi: aiRefs.length, nRest: items.length - aiRefs.length,
      refs: [...aiRefs].sort((x, y) => (y.budget || 0) - (x.budget || 0)).map((r) => ({ label: short(r), sub: subOf(r), value: r.budget || null, lines: [...r._ai.lines], href: editUrl(r) })),
    });

    drawBiz = () => {
      // Evolución: por año se usa el año de la referencia; por trimestre o mes, su fecha de inicio (o de fin)
      const g = bizGran.value.key, buckets = [];
      let out = 0;
      const add = (key, r) => { const b = buckets.find((x) => x.key === key); if (!b) { out++; return; } b[r._ai.is ? 'ai' : 'rest'] += r.budget; b.n++; };
      if (g === 'year') {
        if (lastY) for (let y = firstY; y <= lastY; y++) buckets.push({ key: y, label: String(y), ai: 0, rest: 0, n: 0 });
        paid.forEach((r) => add(yearB(r), r));
      } else {
        const size = g === 'quarter' ? 3 : 1;
        const idx = (t) => { const d = new Date(t); return Math.floor((d.getFullYear() * 12 + d.getMonth()) / size); };
        const dated = paid.filter((r) => dateB(r) !== null);
        if (dated.length) {
          const from = Math.min(...dated.map((r) => idx(dateB(r)))), to = Math.max(...dated.map((r) => idx(dateB(r))));
          for (let i = from; i <= to; i++) {
            const mo = i * size, y = Math.floor(mo / 12), mm = mo % 12;
            buckets.push({ key: i, label: size === 3 ? `T${mm / 3 + 1} ${String(y).slice(2)}` : `${MONTHS[mm]} ${String(y).slice(2)}`, tip: size === 3 ? `Trimestre ${mm / 3 + 1} de ${y}` : `${MONTHS[mm]} ${y}`, ai: 0, rest: 0, n: 0 });
          }
        }
        paid.forEach((r) => add(dateB(r) === null ? null : idx(dateB(r)), r));
      }
      if (show('pBizTrend', paid.length > 0)) {
        trend($('#chBizTrend'), buckets, { cumulative: bizMode.value.key === 'cum' });
        $('#bizTrendNote').textContent = out ? `${fmt(out)} sin ${g === 'year' ? 'año' : 'fecha'}, fuera del gráfico` : config.site.currency;
      }

      // Año contra año: acumulado mes a mes, según la fecha de inicio de cada contrato
      const dated = paid.filter((r) => dateB(r) !== null);
      const yrs = [...new Set(dated.map((r) => new Date(dateB(r)).getFullYear()))].sort((x, y) => x - y);
      const today = new Date();
      if (show('pBizRace', dated.length > 0)) {
        yearRace($('#chBizRace'), yrs.map((y) => {
          const months = Array(12).fill(0);
          dated.forEach((r) => { const d = new Date(dateB(r)); if (d.getFullYear() === y) months[d.getMonth()] += r.budget; });
          return { year: y, months };
        }), { months: MONTHS, nowYear: today.getFullYear(), until: Math.max(today.getMonth(), ...dated.filter((r) => new Date(dateB(r)).getFullYear() === today.getFullYear()).map((r) => new Date(dateB(r)).getMonth())) });
      }

      // Reparto por un campo; con varios valores (servicios), el importe se reparte a partes iguales
      const dim = bizDim.value, groups = new Map();
      paid.forEach((r) => {
        const vals = dim.of(r).filter(Boolean), keys = vals.length ? vals : ['Sin dato'];
        keys.forEach((k) => {
          const o = groups.get(k) || { label: k, value: 0, ai: 0, n: 0 };
          o.value += r.budget / keys.length; o.n++;
          if (r._ai.is) o.ai += r.budget / keys.length;
          groups.set(k, o);
        });
      });
      if (show('pBizMix', paid.length > 0)) {
        moneyMix($('#chBizMix'), [...groups.values()].sort((x, y) => y.value - x.value));
        $('#bizMixNote').textContent = dim.split ? 'Con varios valores, a partes iguales' : config.site.currency;
      }

      // Contratos, uno a uno
      const pick = bizPick.value.key;
      const list = items.filter((r) => pick === 'all' || (pick === 'ai') === r._ai.is)
        .sort((x, y) => (y.budget || 0) - (x.budget || 0) || short(x).localeCompare(short(y)));
      show('pBizDeals', items.length > 0);
      contracts($('#chBizDeals'), list.map((r) => ({ label: short(r), sub: subOf(r), value: r.budget || null, ai: r._ai.is, state: r.status || '', open: isOpen(r), href: editUrl(r) })));
      const withV = list.filter((r) => r.budget > 0);
      cap($('#chBizDeals'), '.deal__row');
      $('#bizDealsN').textContent = `${fmt(list.length)} ${list.length === 1 ? 'referencia' : 'referencias'} · ${money(sum(withV, (r) => r.budget))}${list.length - withV.length ? ` · ${fmt(list.length - withV.length)} sin importe` : ''}`;
    };
    drawBiz();

    // ===== Dato =====
    // Cómo está cada referencia: campos rellenos sobre los editables de la capa, adjuntos, ubicación y feedback
    const FBS = config.feedback?.status || {};
    const fbField = (layer.all || []).find((f) => f.name.toLowerCase() === String(FBS.field || 'estado_feedback_cliente').toLowerCase());
    const fbKind = (v) => (/recibido/i.test(v || '') ? 'done' : /recibir/i.test(v || '') ? 'wait' : v ? 'todo' : 'none');
    const dataFields = layer.all?.length ? layer.all.filter((f) => !SYSTEM.test(f.name) && f.editable !== false) : [];
    const filledIn = (r, f) => r.attrs[f.name] !== null && r.attrs[f.name] !== undefined && r.attrs[f.name] !== '';
    const recs = items.map((r) => {
      const missing = dataFields.filter((f) => !filledIn(r, f));
      const done = dataFields.length - missing.length;
      return { r, done, pc: dataFields.length ? done / dataFields.length : 0, missing: missing.map((f) => f.alias || f.name), fb: fbField ? r.attrs[fbField.name] : null };
    }).sort((a, b) => a.pc - b.pc || a.r.title.localeCompare(b.r.title));
    if (show('pRecords', recs.length > 0 && dataFields.length > 0)) {
      const yn = (ok, yes, no) => `<span class="recs__tag${ok ? ' is-ok' : ' is-no'}">${ok ? yes : no}</span>`;
      $('#chRecords').innerHTML = recs.map((x, i) => `
        <a class="recs__row" data-find="${esc(norm(`${x.r.title} ${short(x.r)} ${x.r.client || ''} ${x.r.year || ''} ${x.fb || ''}`))}" href="${document.body.classList.contains('is-editor') ? `editor.html#ref=${encodeURIComponent(x.r.id)}&paso=feedback` : `referencias.html#ref=${encodeURIComponent(x.r.id)}`}" style="--k:${Math.min(i, 14)}" data-tip="${esc(`${x.r.title}|${x.done} de ${dataFields.length} campos${x.missing.length ? `|Faltan: ${x.missing.slice(0, 8).join(', ')}${x.missing.length > 8 ? ` y ${x.missing.length - 8} más` : ''}` : '|Completa'}`)}">
          <span class="recs__name"><b>${esc(short(x.r))}</b><small>${esc([x.r.client, x.r.year].filter(Boolean).join(' · '))}</small></span>
          <span class="recs__bar" style="--v:${x.pc.toFixed(3)}"><i></i></span>
          <span class="recs__pc">${Math.round(x.pc * 100)}<small>%</small></span>
          <span class="recs__n mono">${x.done}/${dataFields.length} campos</span>
          <span class="recs__tags mono">
            ${yn(Number.isFinite(x.r.lon), 'Situada', 'Sin situar')}
            ${yn(x.r.images.length > 0, `${x.r.images.length} img`, 'Sin imágenes')}
            ${yn(x.r.videos.length > 0, `${x.r.videos.length} vídeo${x.r.videos.length > 1 ? 's' : ''}`, 'Sin vídeo')}
            ${fbField ? `<span class="recs__tag is-fb" data-k="${fbKind(x.fb)}">${esc(x.fb || 'Feedback sin estado')}</span>` : ''}
          </span>
        </a>`).join('');
      findRecs();
    }

    // ===== Seguimiento =====
    // Lista por estado con responsable, equipo, fechas y progreso, y la carga de trabajo de cada persona
    const TRK = config.insights?.tracking || {};
    const soonDays = TRK.soonDays ?? 30;
    const people = config.editor?.options?.[F.crew] || [];
    const split = (v) => String(v ?? '').split(/[,;\n]|\s+y\s+/).map((t) => t.trim()).filter(Boolean);
    const stField = (layer.all || []).find((f) => f.name.toLowerCase() === String(config.fields.status).toLowerCase());
    const stNames = stField?.domain?.codedValues?.map((c) => c.name) || countBy(all, (r) => r.status).map((d) => d.label);
    const trackRows = items.map((r) => ({
      id: r.id, title: short(r), sub: [r.client, r.sector].filter(Boolean).join(' · '), code: String(raw(r, TRK.code || config.feedback?.codeField || 'codigo') ?? '').trim(),
      find: [r.title, ...(TRK.search || []).map((f) => raw(r, f))].filter(Boolean).join(' '), rating: num(r, 'satisfaction'), lead: String(at(r, 'lead') ?? '').trim(), team: split(at(r, 'crew')),
      start: num(r, 'start'), end: num(r, 'end'), state: r.status || '', progress: num(r, 'progress'), href: editUrl(r),
      fb: fbField ? r.attrs[fbField.name] || '' : '', fbDone: Boolean(fbField) && fbKind(r.attrs[fbField.name]) === 'done',
    }));
    if (show('pTrack', items.length > 0)) {
      const drawLoad = () => {
        if (show('pLoad', people.length > 0)) workload($('#chLoad'), trackRows, { people, soonDays, picked: trackPeople, onPick: (name) => { trackPeople = list.toggle(name); drawLoad(); } });
      };
      const list = tracking($('#chTrack'), trackRows, { states: stNames, locale: config.site.locale, soonDays, feedback: Boolean(fbField), onChange: (who) => { trackPeople = who; drawLoad(); } });
      trackPeople = list.people;
      drawLoad();
    } else show('pLoad', false);
    // Proyectos: el mismo listado, con la valoración del cliente en la última columna (filas propias: cada lista anota su estado)
    if (show('pRefs', items.length > 0)) tracking($('#chRefs'), trackRows.map((r) => ({ ...r })), { states: stNames, locale: config.site.locale, soonDays, feedback: Boolean(fbField), last: satField ? 'rating' : 'fb' });
    const openRows = trackRows.filter((r) => !r.done), lateRows = openRows.filter((r) => r.due === 'late'), soonRows = openRows.filter((r) => r.due === 'soon');
    const openProg = avg(openRows.map((r) => r.progress));
    const closedRows = trackRows.filter((r) => r.done), closedFb = closedRows.filter((r) => r.fbDone).length;
    const ofAll = (n) => `${fmt(n)}<small>de ${fmt(items.length)}</small>`;
    tiles($('#kpisTrack'), [
      { ico: 'layers', hero: true, items: [{ n: fmt(openRows.length), label: 'Abiertas' }, { n: fmt(trackRows.length - openRows.length), label: 'Cerradas' },
        fbField ? { n: `${fmt(closedFb)}<small>de ${fmt(closedRows.length)}</small>`, label: 'Cerradas con feedback', delta: closedRows.length > closedFb ? `<span class="kpi__d is-up">${fmt(closedRows.length - closedFb)} sin feedback recibido</span>` : '' } : null], meter: items.length ? (trackRows.length - openRows.length) / items.length : 0 },
      { ico: 'gauge', items: [openProg === null ? null : { n: `${Math.round(openProg)}<small>%</small>`, label: 'Progreso medio de las abiertas' }], meter: openProg === null ? NaN : openProg / 100 },
      { ico: 'clock', gold: true, items: [{ n: ofAll(lateRows.length), label: 'Con retraso' }, { n: fmt(soonRows.length), label: `Vencen en ${soonDays} días` }] },
      { ico: 'users', items: [{ n: fmt(people.length || countBy(trackRows, (r) => [r.lead, ...r.team]).length), label: 'Personas' }, { n: fmt(trackRows.filter((r) => !r.lead).length), label: 'Sin responsable' }] },
    ]);

    // Lectura rápida del dato
    const pcMean = recs.length ? recs.reduce((s, x) => s + x.pc, 0) / recs.length : 0;
    const part = (n) => (items.length ? n / items.length : 0);
    const nLoc = items.filter((r) => Number.isFinite(r.lon)).length, nMedia = items.filter((r) => r.media.some((m) => !m.generated)).length;
    const nFull = recs.filter((x) => x.pc >= 0.8).length, nFb = fbField ? items.filter((r) => fbKind(r.attrs[fbField.name]) === 'done').length : 0;
    const pctN = (v) => `${Math.round(v * 100)}<small>%</small>`;
    tiles($('#kpisData'), [
      { ico: 'gauge', hero: true, items: [dataFields.length ? { n: pctN(pcMean), label: 'Completitud media' } : null, dataFields.length ? { n: fmt(dataFields.length), label: 'Campos por referencia' } : null], meter: pcMean },
      { ico: 'target', items: [dataFields.length ? { n: `${fmt(nFull)}<small>de ${fmt(items.length)}</small>`, label: 'Al 80 % o más' } : null], meter: part(nFull) },
      { ico: 'image', items: [{ n: `${fmt(nMedia)}<small>de ${fmt(items.length)}</small>`, label: 'Con imágenes o vídeo' }], meter: part(nMedia) },
      { ico: 'pin', items: [{ n: `${fmt(nLoc)}<small>de ${fmt(items.length)}</small>`, label: 'Situadas en el mapa' }], meter: part(nLoc) },
      { ico: 'quote', gold: true, items: [fbField ? { n: `${fmt(nFb)}<small>de ${fmt(items.length)}</small>`, label: 'Feedback recibido' } : null], meter: part(nFb) },
    ]);

    capLists();
    nav.place();
  }

  [fSector, fState, fFrom, fTo].forEach((s) => s.addEventListener('change', render));
  render();
  nav.start();
}
