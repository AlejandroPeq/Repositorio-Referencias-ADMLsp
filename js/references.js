// Índice de referencias (con sesión): filtros, galería en franjas (o lista) y ficha de detalle
// con el visor de imágenes y vídeos (js/media.js).
import { boot, guard, blocked, go, $, $$, esc, pad, toast, EMBED } from './app.js';
import { getConfig } from './config.js';
import { ParticleField } from './particles.js';
import { loadReferences, coverFor, artFor, aiLinesOf, openDoc } from './data.js';
import { MediaViewer } from './media.js';
import { similar } from './similar.js';
import { taleHtml, taleLive, taleBack } from './tale.js';
import { fromLink, collector, presenter } from './collection.js';

// Las referencias exigen sesión. Sin ella se vuelve a la portada, que es la que invita a entrar, y se
// recuerda adónde se iba (p. ej. una ficha) para retomarlo al iniciar sesión.
const toHome = (smooth) => {
  sessionStorage.setItem('refs.after', location.pathname.split('/').pop() + location.hash);
  if (smooth) go('index.html', { remember: false, replace: true }); else location.replace('index.html');
  return new Promise(() => {});
};
// Si en esta pestaña no consta sesión, se redirige antes de pintar nada (referencias.html ya ha
// ocultado la página): la portada comprueba la sesión y, si la hay, devuelve aquí.
const hidden = document.documentElement.style.visibility === 'hidden';
if (hidden) {
  if ((await getConfig()).arcgis.oauthAppId) await toHome(false);
  document.documentElement.style.cssText = '';
}
// Un solo indicador desde la comprobación hasta que están cargadas
const { config, session, loaded } = await boot({ gated: true, hold: true, wait: 'Abriendo las referencias', prefetch: () => loadReferences().catch(() => {}) });
// La sesión constaba pero ha caducado: salida con fundido, sin retirar el indicador
if (session.configured && !session.signedIn) await toHome(true);
if (!guard(config, session)) { loaded(); await new Promise(() => {}); } // OAuth sin configurar: puerta con el modo demo
if (!EMBED) new ParticleField($('#field'), { mode: 'flow', max: 260, density: 0.00022 });
// Incrustada, la ficha es lo único que se ve: cerrarla devuelve a la página de debajo
if (EMBED) $('#sheet [data-close]').innerHTML = '← Volver';

const deck = $('#deck'), sheet = $('#sheet');
// Presentación de una colección (referencias.html#col=…, js/collection.js): portada y recorrido por sus fichas
const SHOW = EMBED ? null : fromLink();
const COLS = !EMBED && !SHOW && session.signedIn && config.collections?.enabled !== false;
let cols = null, show = null;
const saved = localStorage.getItem('refs.view');
const state = { q: '', sectors: new Set(), year: '', sort: 'recent', view: saved === 'list' ? 'list' : 'strips' };
let all = [];
let shown = [];
let current = -1;

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Texto en el que busca el buscador: además de lo visible, palabras clave, capacidades y código
// (config.json → references.searchFields, campos de la capa por su nombre)
const SEARCH_EXTRA = config.references?.searchFields || ['palabras_clave', 'capacidades', 'codigo'];
const extraOf = (r) => { const o = r.rawAttrs || r.attrs || {}; return SEARCH_EXTRA.map((n) => { const k = Object.keys(o).find((x) => x.toLowerCase() === n.toLowerCase()); return k ? o[k] ?? '' : ''; }); };
const haystack = (r) => norm([r.title, r.client, r.sector, r.city, r.country, r.summary, ...r.technologies, ...Object.entries(r.techVer || {}).map(([t, v]) => `${t} ${v} ${t} v.${v}`), ...r.services, ...extraOf(r)].join(' '));
const sorters = {
  recent: (a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title),
  old: (a, b) => (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title),
  az: (a, b) => a.title.localeCompare(b.title),
  client: (a, b) => a.client.localeCompare(b.client) || a.title.localeCompare(b.title),
};

// Láminas por fila según el ancho disponible
const huge = matchMedia('(min-width: 2100px)'), wide = matchMedia('(min-width: 1200px)'), mid = matchMedia('(min-width: 821px)');
const perRow = () => (huge.matches ? 7 : wide.matches ? 5 : mid.matches ? 3 : 1);
[huge, wide, mid].forEach((m) => m.addEventListener('change', () => render()));

// Resumen de adjuntos de una referencia: «3 img · 1 vídeo»
const mediaTag = (r) => [r.images.length && `${r.images.length} img`, r.videos.length && `${r.videos.length} vídeo${r.videos.length > 1 ? 's' : ''}`].filter(Boolean).join(' · ');

// Marca de las referencias destacadas
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/></svg>';
const starTag = (r) => (r._star ? `<span class="star" title="Referencia destacada">${STAR}<span>Destacada</span></span>` : '');

const slat = (r, k, open) => `
  <a class="slat${open ? ' is-open' : ''}${r._star ? ' is-star' : ''}${cols?.has(r.id) ? ' is-col' : ''}" href="#ref=${encodeURIComponent(r.id)}" data-k="${k}">
    ${COLS ? colBtn(r) : ''}
    <img class="slat__img" src="${esc(coverFor(r))}" alt="" decoding="async" ${k < perRow() ? 'fetchpriority="high"' : 'loading="lazy"'}>
    <span class="slat__spine"><span class="mono">${pad(k + 1)}</span>${r._star ? `<i class="star star--mini" title="Referencia destacada">${STAR}</i>` : ''}<b>${esc(r.title)}</b><span class="mono">${esc(r.year ?? '')}</span></span>
    <span class="slat__body">
      <span class="slat__meta mono">${[pad(k + 1), r.sector, r.year, mediaTag(r)].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join('')}</span>
      ${starTag(r)}<h2>${esc(r.title)}</h2>
      <p>${esc([r.client, r.city].filter(Boolean).join(' · '))}</p>
      <ul class="slat__tech">${r.technologies.map((t) => `<li>${esc(t)}</li>`).join('')}${r.technologies.length > 1 ? '<li class="slat__more" hidden></li>' : ''}</ul>
      <span class="slat__go mono">Ver ficha →</span>
    </span>
  </a>`;

// Botón + de cada lámina y fila: añade o quita la referencia de la colección en curso
const colBtn = (r) => `<span class="colbtn" role="button" tabindex="0" data-col="${esc(r.id)}" aria-pressed="${Boolean(cols?.has(r.id))}" aria-label="${cols?.has(r.id) ? 'Quitar de' : 'Añadir a'} la colección: ${esc(r.title)}" data-tip="${cols?.has(r.id) ? 'En la colección|Pulsa para quitarla' : 'Añadir a la colección'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="colbtn__plus" d="M12 6v12M6 12h12"/><path class="colbtn__ok" d="M6.5 12.5l3.6 3.6 7.4-8"/></svg></span>`;

const lrow = (r, k) => `
  <a class="lrow${r._star ? ' is-star' : ''}${cols?.has(r.id) ? ' is-col' : ''}" href="#ref=${encodeURIComponent(r.id)}" data-k="${k}">${COLS ? colBtn(r) : ''}
    <span class="mono">${pad(k + 1)}</span><h2>${esc(r.title)}${r._star ? ` <i class="star star--mini" title="Referencia destacada">${STAR}</i>` : ''}</h2><p>${esc(r.client)}</p>
    <span class="mono">${esc(r.sector)}</span><span class="mono">${esc(r.year ?? '')}</span>
  </a>`;

function render() {
  const q = norm(state.q.trim());
  shown = all
    .filter((r) => (!state.sectors.size || state.sectors.has(r.sector)) && (!state.year || String(r.year) === state.year) && (!q || r._hay.includes(q)))
    .sort((a, b) => (b._star - a._star) || (a._star && b._star ? a._ord - b._ord : 0) || sorters[state.sort](a, b));

  $('#shown').textContent = shown.length;
  $('#count').textContent = pad(shown.length);
  $('#empty').hidden = shown.length > 0;
  $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));

  if (state.view === 'list') {
    deck.innerHTML = shown.map(lrow).join('');
    return;
  }
  const n = perRow();
  let html = '';
  for (let i = 0; i < shown.length; i += n) {
    // En cada fila se abre una lámina distinta para que el conjunto no sea monótono
    const lead = n === 1 ? 0 : (i / n) % Math.min(n, shown.length - i);
    html += `<div class="strip" style="--i:${Math.min(i / n, 6)};--n:${Math.min(n, shown.length - i)}">${shown.slice(i, i + n).map((r, j) => slat(r, i + j, n === 1 || j === lead)).join('')}</div>`;
  }
  deck.innerHTML = html;
  smooth(deck);
  techLine();
}

// Tecnologías de cada lámina en una sola línea: las que caben enteras y «+N» con el resto
function techLine() {
  const rows = $$('.slat__tech', deck).map((ul) => ({ ul, more: $('.slat__more', ul), items: $$('li:not(.slat__more)', ul) })).filter((x) => x.more);
  rows.forEach(({ more, items }) => { items.forEach((li) => { li.hidden = false; }); more.textContent = `+${items.length}`; more.hidden = false; });
  rows.forEach((x) => { x.max = x.ul.clientWidth; x.plus = x.more.offsetWidth; x.w = x.items.map((li) => li.offsetWidth); }); // se mide todo antes de ocultar nada
  rows.forEach(({ more, items, max, plus, w }) => {
    let n = items.length, sum = w.reduce((a, b) => a + b, 0);
    while (n > 1 && sum + (n < items.length ? plus : 0) > max) sum -= w[--n];
    items.forEach((li, k) => { li.hidden = k >= n; });
    more.hidden = n === items.length;
    more.textContent = `+${items.length - n}`;
    more.title = items.slice(n).map((li) => li.textContent).join(' · ');
  });
}
document.fonts?.ready.then(techLine);
let techT;
addEventListener('resize', () => { clearTimeout(techT); techT = setTimeout(techLine, 150); });

// Carga suave de las portadas: la imagen no se enseña hasta estar descargada y decodificada entera
// (nunca se ve rellenándose a trozos); mientras, la lámina muestra un brillo de espera. Si falla, el dibujo de respaldo.
function smooth(root) {
  $$('.slat__img', root).forEach((img) => {
    const card = img.closest('.slat');
    const show = () => img.decode().catch(() => {}).then(() => card.classList.add('is-ready'));
    if (img.complete && img.naturalWidth) { card.classList.add('is-ready', 'is-instant'); return; } // ya en caché: sin esperas
    img.addEventListener('load', show, { once: true });
    img.addEventListener('error', () => { img.src = artFor(`${card.dataset.k}-${card.querySelector('h2')?.textContent || ''}`); }, { once: true });
  });
}

// Abrir una lámina pliega a sus compañeras de fila
function unfold(el) {
  if (!el || el.classList.contains('is-open')) return false;
  $$('.slat', el.parentElement).forEach((s) => s.classList.toggle('is-open', s === el));
  return true;
}
deck.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') unfold(e.target.closest('.slat')); });
deck.addEventListener('focusin', (e) => unfold(e.target.closest('.slat')));

// --- Ficha de detalle
const setWide = (on) => {
  sheet.classList.toggle('is-wide', on);
  const b = $('[data-act="wide"]', sheet);
  b.textContent = on ? 'Reducir' : 'Ampliar';
  b.setAttribute('aria-pressed', String(on));
  viewer.wide = on;
};
const viewer = new MediaViewer($('#viewer'), { onWide: () => setWide(!sheet.classList.contains('is-wide')) });

// --- Huella radial de la ficha: un eje por capa de tecnología (references.techFamilies) frente al archivo
const RCF = config.references || {};
const rawOf = (r, name) => { const o = r.rawAttrs || r.attrs || {}, k = Object.keys(o).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? o[k] : null; };
const numOf = (r, name) => { const v = rawOf(r, name); return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
const isYes = (v) => /^(s[ií]|true|1|yes)$/i.test(String(v ?? '').trim());
const listOf = (v) => String(v ?? '').split(/[,;]/).map((t) => t.trim()).filter(Boolean);
const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const FAM = (RCF.techFamilies?.families || []).map((f) => ({ ...f, re: new RegExp(f.match, 'i') }));
const PF = { progress: config.mine?.fields?.progress || config.insights?.tracking?.progress || 'progreso', start: config.mine?.fields?.start || 'fecha_inicio', end: config.mine?.fields?.end || 'fecha_fin' };
let every = []; // todas las referencias legibles (no solo las destacadas): escala de cada eje

// «Experience Builder» y «ArcGIS Experience Builder», o «Story Maps» y «StoryMaps», son la misma: se queda el nombre más completo
function dedupe(list) {
  const seen = new Map();
  list.forEach((t) => { const k = fold(t).replace(/^arcgis\s*/, '').replace(/[^a-z0-9]/g, ''); if (!seen.has(k) || t.length > seen.get(k).length) seen.set(k, t); });
  return [...seen.values()];
}
// Herramientas de una referencia: sus tecnologías, sin las excluidas (techFamilies.exclude), más las acciones de IA
// que también son una herramienta (techFamilies.fromActions: «Asistentes»). Las usan Huella y Herramientas.
const keyOf = (t) => fold(t).replace(/^arcgis\s*/, '').replace(/[^a-z0-9]/g, '');
const NO_TOOL = new Set((RCF.techFamilies?.exclude || []).map(keyOf));
const ACT_TOOLS = RCF.techFamilies?.fromActions || [];
const isTool = (t) => !NO_TOOL.has(keyOf(t));
function toolsOf(r) {
  const acts = ACT_TOOLS.length ? new Set(listOf(rawOf(r, config.insights?.ai?.actions)).map(keyOf)) : null;
  return dedupe([...(r.technologies || []).filter(isTool), ...ACT_TOOLS.filter((t) => acts.has(keyOf(t)))]);
}
// Capas de tecnología de una referencia (los servicios van aparte: no son herramientas)
function axesOf(r) {
  const fam = FAM.map((f) => ({ key: f.key, name: f.name, short: f.short || f.name, items: [] }));
  const other = [];
  toolsOf(r).forEach((t) => { const k = FAM.findIndex((f) => f.re.test(t)); (k >= 0 ? fam[k].items : other).push(t); });
  return { axes: fam, other };
}
const isAi = (r) => {
  const AIC = config.insights?.ai, flag = AIC ? rawOf(r, AIC.field) : null;
  return isYes(flag) || ((flag === null || flag === '') && axesOf(r).axes.some((x) => x.key === 'ai' && x.items.length));
};
const withVer = (r, t) => (r.techVer?.[t] ? `${t} v.${r.techVer[t]}` : t);

// Pestaña «Huella»: polígono de capas frente a la media del archivo. Todos los ejes con la misma escala,
// la capa con más herramientas de este proyecto (llega al borde), para que la longitud se compare entre
// capas: la que más herramientas tiene es la que más sale. La media del resto de referencias, con la misma escala.
function radar(r) {
  const { axes } = axesOf(r);
  const rest = every.filter((x) => x.id !== r.id), pool = rest.length ? rest : [r];
  const all = pool.map((x) => axesOf(x).axes);
  const top = Math.max(1, ...axes.map((x) => x.items.length));
  const avg = axes.map((_, i) => Math.min(1, all.reduce((t, ax) => t + ax[i].items.length, 0) / all.length / top));
  const val = axes.map((x) => x.items.length / top);
  const W = 560, H = 400, cx = W / 2, cy = H / 2, R = 148, n = axes.length;
  const pt = (i, k) => { const ang = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(ang) * R * k, cy + Math.sin(ang) * R * k]; };
  const poly = (ks) => ks.map((k, i) => pt(i, Math.max(0.06, k)).map((v) => v.toFixed(1)).join(',')).join(' ');
  const svg = `<svg class="fp__svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Huella tecnológica" style="--cx:${cx}px;--cy:${cy}px">
    <defs><radialGradient id="fpFill" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="var(--c-accent)" stop-opacity="0.05"/><stop offset="1" stop-color="var(--c-accent)" stop-opacity="0.38"/></radialGradient></defs>
    ${[0.25, 0.5, 0.75, 1].map((k) => `<polygon class="fp__ring${k === 1 ? ' is-out' : ''}" points="${poly(axes.map(() => k))}"/>`).join('')}
    ${axes.map((_, i) => { const [x, y] = pt(i, 1); return `<line class="fp__ax" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('')}
    <polygon class="fp__avg" points="${poly(avg)}"/>
    <polygon class="fp__area" points="${poly(val)}" fill="url(#fpFill)"/>
    ${axes.map((x, i) => {
      const [px, py] = pt(i, Math.max(0.06, val[i])), [lx, ly] = pt(i, 1.16);
      const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
      const dy = ly < cy - R ? -8 : ly > cy + R ? 16 : 5;
      return `<g class="fp__v${x.key === 'ai' ? ' is-ai' : ''}${x.items.length ? '' : ' is-zero'}" style="--i:${i}">
        <circle class="fp__halo" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="11"/>
        <circle class="fp__dot" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5"><title>${esc(`${x.name}: ${x.items.length ? x.items.map((t) => withVer(r, t)).join(', ') : 'ninguna'}`)}</title></circle>
        <text class="fp__n" x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}">${esc(x.name)}<tspan class="fp__c" dx="8">${x.items.length}</tspan></text>
      </g>`;
    }).join('')}
  </svg>`;
  const used = axes.filter((x) => x.items.length).length;
  const tot = axes.reduce((t, x) => t + x.items.length, 0);
  // Capa predominante: la que más herramientas tiene; si empatan, la que más se aleja de la media
  const wide = axes.map((x, i) => ({ x, n: x.items.length, d: val[i] - avg[i] })).sort((p, q) => q.n - p.n || q.d - p.d)[0];
  return `${svg}<div class="fp__stats">
    <p><b>${tot}</b><span>herramientas</span></p>
    <p><b>${used}<small>/${axes.length}</small></b><span>capas cubiertas</span></p>
    ${wide && wide.n > 0 ? `<p><b class="is-word">${esc(wide.x.name)}</b><span>capa predominante</span></p>` : ''}
    <p class="fp__key mono"><span><i class="is-me"></i>Este proyecto</span><span><i class="is-avg"></i>Media del resto de referencias</span></p>
  </div>`;
}

// Pestaña «Herramientas»: el catálogo completo por capas. Encendidas las del proyecto; la barra de cada
// casilla es el calor de uso en el resto de referencias (sin contar esta).
function heat(r) {
  const mine = new Set(toolsOf(r).map(keyOf));
  const vers = new Map(Object.entries(r.techVer || {}).map(([t, v]) => [keyOf(t), v]));
  const cat = new Map();
  [...(config.editor?.options?.[config.fields?.technologies || 'tecnologias'] || []).filter(isTool), ...ACT_TOOLS, ...toolsOf(r), ...every.flatMap(toolsOf)]
    .forEach((t) => { const k = keyOf(t); if (k && (!cat.has(k) || t.length > cat.get(k).length)) cat.set(k, t); });
  const uses = new Map();
  every.filter((x) => x.id !== r.id).forEach((x) => new Set(toolsOf(x).map(keyOf)).forEach((k) => uses.set(k, (uses.get(k) || 0) + 1)));
  const top = Math.max(1, ...uses.values());
  const rows = FAM.map((f) => ({ ...f, tools: [] })).concat({ key: 'other', name: RCF.techFamilies?.other || 'Otras', tools: [] });
  [...cat.entries()].forEach(([k, t]) => (rows.find((x) => x.re?.test(t)) || rows[rows.length - 1]).tools.push({ k, t, on: mine.has(k), v: vers.get(k), n: uses.get(k) || 0 }));
  let j = 0;
  return `<div class="hm">${rows.filter((x) => x.tools.length).map((x) => `
    <div class="hm__row${x.key === 'ai' ? ' is-ai' : ''}"><span class="hm__fam">${esc(x.short || x.name)}<small class="mono">${x.tools.filter((t) => t.on).length}/${x.tools.length}</small></span>
      <ul>${x.tools.sort((p, q) => q.on - p.on || q.n - p.n).map((t) => `<li class="${t.on ? 'is-on' : ''}" style="--h:${(t.n / top).toFixed(2)};--j:${j++}" title="${esc(`${t.t}${t.v ? ` v.${t.v}` : ''} · ${t.on ? 'usada en este proyecto' : 'no usada'} · ${t.n ? `en ${t.n} ${t.n === 1 ? 'referencia' : 'referencias'} más` : 'en ninguna otra referencia'}`)}">${esc(t.t.replace(/^ArcGIS\s+/, ''))}${t.v ? ` <b class="hm__v mono">v.${esc(t.v)}</b>` : ''}<i></i></li>`).join('')}</ul></div>`).join('')}
    <p class="hm__key mono"><span><i class="is-on"></i>Usada en el proyecto</span><span><i class="is-heat"></i>Uso en el resto de referencias</span></p>
  </div>`;
}

function footprint(r) {
  if (!(r.technologies || []).length) return '';
  return `<section class="fp" aria-label="Tecnología">
    <div class="fp__tabs" role="tablist"><button type="button" role="tab" aria-selected="true" data-fp="hex">Huella</button><button type="button" role="tab" aria-selected="false" data-fp="heat">Herramientas</button></div>
    <div class="fp__pane fp__body" data-pane="hex">${radar(r)}</div>
    <div class="fp__pane" data-pane="heat" hidden>${heat(r)}</div>
  </section>`;
}

function servicesHtml(r) {
  const list = r.services || [];
  if (!list.length) return '';
  const cat = config.editor?.options?.[config.fields?.services || 'servicios'] || [];
  const uses = new Map();
  every.forEach((x) => new Set(x.services || []).forEach((k) => uses.set(k, (uses.get(k) || 0) + 1)));
  return `<section class="rsv" aria-label="Servicios prestados">
    <header class="rsv__head"><p class="eyebrow">Servicios prestados</p>${cat.length ? `<span class="mono">${list.length} de ${cat.length} del catálogo</span>` : ''}</header>
    <ul>${list.map((x, i) => { const n = uses.get(x) || 0; return `<li style="--i:${i}">
      <i class="mono">${String(i + 1).padStart(2, '0')}</i><strong>${esc(x)}</strong>
      ${every.length ? `<small>${n <= 1 ? 'Solo en este proyecto' : `En ${n} de ${every.length} referencias`}</small>` : ''}</li>`; }).join('')}</ul>
  </section>`;
}

// Innovación y complejidad (1-5) como diales; la IA como diagrama de los dos mundos que se cruzan
function scoresHtml(r) {
  const SC = RCF.scores || {}, lv = SC.levels || [];
  const [X, Y] = SC.items || [];
  const clamp = (v) => (v === null || v <= 0 ? null : Math.max(1, Math.min(5, Math.round(v))));
  const xv = X ? clamp(numOf(r, X.field)) : null, yv = Y ? clamp(numOf(r, Y.field)) : null;
  const AIC = config.insights?.ai, ai = isAi(r);
  const hasM = xv !== null && yv !== null;
  if (!hasM && !ai) return '';
  // Matriz: el proyecto frente al resto del archivo. Varias referencias en la misma casilla se reparten en corro.
  let matrix = '';
  if (hasM) {
    const W = 330, H = 250, L = 34, T = 12, S = 270, V = 200, cw = S / 5, ch = V / 5;
    const px = (v) => L + (v - 0.5) * cw, py = (v) => T + V - (v - 0.5) * ch;
    const cells = new Map();
    every.filter((o) => o !== r).forEach((o) => {
      const ox = clamp(numOf(o, X.field)), oy = clamp(numOf(o, Y.field));
      if (ox === null || oy === null) return;
      const k = `${ox},${oy}`; cells.set(k, [...(cells.get(k) || []), o]);
    });
    const others = [...cells.entries()].flatMap(([k, list]) => {
      const [ox, oy] = k.split(',').map(Number), same = ox === xv && oy === yv;
      return list.map((o, i) => {
        const n = list.length + (same ? 1 : 0), ang = (i / n) * Math.PI * 2 + (same ? Math.PI / n : 0), rad = n > 1 ? 9 : 0;
        return `<circle class="mx__o" cx="${(px(ox) + Math.cos(ang) * rad).toFixed(1)}" cy="${(py(oy) + Math.sin(ang) * rad).toFixed(1)}" r="3.5"><title>${esc(`${o.title} · ${X.name} ${ox} · ${Y.name} ${oy}`)}</title></circle>`;
      });
    }).join('');
    const q = SC.quadrants || [];
    matrix = `<div class="mx">
      <svg class="mx__svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`${X.name} ${xv} de 5 y ${Y.name} ${yv} de 5`)}">
        <rect class="mx__q is-top" x="${L + S / 2}" y="${T}" width="${S / 2}" height="${V / 2}"/>
        ${[1, 2, 3, 4].map((k) => `<line class="mx__g" x1="${L + k * cw}" y1="${T}" x2="${L + k * cw}" y2="${T + V}"/><line class="mx__g" x1="${L}" y1="${T + k * ch}" x2="${L + S}" y2="${T + k * ch}"/>`).join('')}
        <line class="mx__mid" x1="${L + S / 2}" y1="${T}" x2="${L + S / 2}" y2="${T + V}"/><line class="mx__mid" x1="${L}" y1="${T + V / 2}" x2="${L + S}" y2="${T + V / 2}"/>
        <rect class="mx__frame" x="${L}" y="${T}" width="${S}" height="${V}" rx="6"/>
        <text class="mx__ql" x="${L + S - 8}" y="${T + 16}" text-anchor="end">${esc(q[0] || '')}</text>
        <text class="mx__ql" x="${L + S - 8}" y="${T + V - 8}" text-anchor="end">${esc(q[1] || '')}</text>
        <text class="mx__ql" x="${L + 8}" y="${T + 16}">${esc(q[2] || '')}</text>
        <text class="mx__ql" x="${L + 8}" y="${T + V - 8}">${esc(q[3] || '')}</text>
        ${[1, 2, 3, 4, 5].map((k) => `<text class="mx__t" x="${px(k)}" y="${T + V + 14}" text-anchor="middle">${k}</text><text class="mx__t" x="${L - 8}" y="${py(k) + 3.5}" text-anchor="end">${k}</text>`).join('')}
        <text class="mx__ax" x="${L + S}" y="${H - 2}" text-anchor="end">${esc(X.name)} →</text>
        <text class="mx__ax" x="10" y="${T}" text-anchor="end" transform="rotate(-90 10 ${T})">${esc(Y.name)} →</text>
        ${others}
        <g class="mx__me" style="--x:${px(xv)}px;--y:${py(yv)}px">
          <line class="mx__guide" x1="${px(xv)}" y1="${py(yv)}" x2="${px(xv)}" y2="${T + V}"/><line class="mx__guide" x1="${L}" y1="${py(yv)}" x2="${px(xv)}" y2="${py(yv)}"/>
          <circle class="mx__pulse" cx="${px(xv)}" cy="${py(yv)}" r="9"/><circle class="mx__dot" cx="${px(xv)}" cy="${py(yv)}" r="7"/>
        </g>
      </svg>
      <div class="mx__read">
        <p><span>${esc(X.name)}</span><b>${xv}<small>/5</small></b><em>${esc(lv[xv - 1] || '')}</em></p>
        <p><span>${esc(Y.name)}</span><b>${yv}<small>/5</small></b><em>${esc(lv[yv - 1] || '')}</em></p>
        <p class="mx__key mono"><i class="is-me"></i>Este proyecto <i class="is-o"></i>Resto de referencias</p>
      </div>
    </div>`;
  }
  let venn = '';
  if (ai && AIC) {
    const acts = aiLinesOf(r, AIC); // acciones de IA y servicios que son una línea de IA
    const W = (AIC.worlds || []).slice(0, 2).map((w) => ({ ...w, a: acts.filter((x) => (w.actions || []).includes(x)) }))
      .map((w) => ({ ...w, on: isYes(rawOf(r, w.field)) || w.a.length > 0 }));
    const rest = acts.filter((x) => !(AIC.worlds || []).some((w) => (w.actions || []).includes(x)));
    const known = W.some((w) => w.on) || rest.length;
    venn = `<div class="ai">
      <svg class="ai__venn" viewBox="0 0 150 96" width="150" height="96" aria-hidden="true">
        <circle class="ai__c${W[0]?.on || !known ? ' is-on' : ''}" cx="54" cy="48" r="38"/><circle class="ai__c${W[1]?.on || !known ? ' is-on' : ''}" cx="96" cy="48" r="38"/>
        <text x="36" y="52" text-anchor="middle" class="ai__t">GIS</text><text x="114" y="52" text-anchor="middle" class="ai__t">IA</text><path class="ai__spark" d="M75 34c.6 6 2.8 8.8 10 10.6v.5c-7.2 1.8-9.4 4.6-10 10.6h-.5c-.6-6-2.8-8.8-10-10.6v-.5c7.2-1.8 9.4-4.6 10-10.6z"/>
      </svg>
      <div class="ai__txt"><p class="eyebrow">Proyecto con IA</p>
        ${known ? W.filter((w) => w.on).map((w) => `<p><b>${esc(w.name)}</b>${w.a.length ? ` · ${esc(w.a.join(', '))}` : ''}</p>`).join('') + (rest.length ? `<p><b>${esc(AIC.global?.name || 'Acciones globales')}</b> · ${esc(rest.join(', '))}</p>` : '')
          : '<p>La inteligencia artificial forma parte de la solución.</p>'}
      </div></div>`;
  }
  return `<section class="sc${ai && hasM ? ' has-ai' : ''}" aria-label="Innovación, complejidad e IA">${matrix}${venn}</section>`;
}

// Avance (solo en curso): dos barras finas, avance y plazo consumido, y si va por delante o por detrás
function progressHtml(r) {
  const p = numOf(r, PF.progress), s = numOf(r, PF.start), e = numOf(r, PF.end);
  const live = new RegExp(RCF.inProgress || 'curso', 'i').test(r.status || '') || (p !== null && p > 0 && p < 100);
  const span = s && e && e > s ? Math.max(0, Math.min(1, (Date.now() - s) / (e - s))) : null;
  if (!live || (p === null && span === null)) return '';
  const v = p === null ? null : Math.max(0, Math.min(100, p));
  const left = span !== null ? Math.max(0, Math.round((e - Date.now()) / 2629746000)) : null;
  const bar = (label, k, cls) => `<div class="pg__row ${cls}"><span>${label}</span><div class="pg__bar" style="--v:${k.toFixed(3)}"><b></b></div><strong class="mono">${Math.round(k * 100)} %</strong></div>`;
  return `<section class="pg" aria-label="Avance">
    <p class="eyebrow"><i class="pg__live"></i>En curso${left !== null ? ` · ${left ? `quedan ${left} ${left === 1 ? 'mes' : 'meses'}` : 'último mes'}` : ''}</p>
    ${v !== null ? bar('Avance', v / 100, 'is-v') : ''}
  </section>`;
}

// Pestañas de la tecnología (Huella / Herramientas)
$('#info').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fp]');
  if (!b) return;
  const fp = b.closest('.fp');
  $$('[data-fp]', fp).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  $$('.fp__pane', fp).forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.fp; });
});

// Título de la ficha: como mucho dos líneas. Si no cabe, la letra baja hasta un mínimo; solo si aun así no cabe, se
// corta con puntos suspensivos (el título entero queda en el aviso al pasar el ratón). Se rehace al cambiar de ancho.
const TITLE_MIN = 22; // px
let titleW = 0;
function fitTitle() {
  const h = $('#sheetTitle');
  if (!h || !h.clientWidth) return;
  titleW = h.clientWidth;
  h.style.fontSize = '';
  h.style.display = 'block'; // se mide sin el recorte a dos líneas: con él, la altura no dice cuántas líneas hay
  let size = parseFloat(getComputedStyle(h).fontSize);
  const lines = () => Math.round(h.offsetHeight / parseFloat(getComputedStyle(h).lineHeight));
  while (lines() > 2 && size > TITLE_MIN) {
    size = Math.max(TITLE_MIN, size * 0.92);
    h.style.fontSize = `${size}px`;
  }
  h.style.display = '';
}
new ResizeObserver(() => { const h = $('#sheetTitle'); if (h && h.clientWidth && h.clientWidth !== titleW) fitTitle(); }).observe($('#info'));

// Editar: quien puede usar el Editor (grupo de gestión o propietaria) salta a él con la referencia abierta.
// Incrustada (portada, Atlas, Insights…), el Editor se abre en la ventana entera, no dentro del marco.
const canEdit = session.editor;
if (EMBED) $('#sheetEdit').target = '_top';
const toEditor = () => (EMBED ? top.location.assign($('#sheetEdit').href) : go($('#sheetEdit').href));
function open(k) {
  const r = shown[k];
  if (!r) return;
  current = k;
  closeDoc();
  $('#sheetPos').textContent = `${pad(k + 1)} / ${pad(shown.length)}`;
  viewer.set(r.media, { fallback: coverFor(r) });

  const facts = [
    ['Sector', r.sector], ['Año', r.year], ['Ubicación', [r.city, r.country].filter(Boolean).join(', ')],
    ['Duración', r.duration ? `${r.duration} ${Number(r.duration) === 1 ? 'mes' : 'meses'}` : ''], ['Equipo', r.team ? `${r.team} ${Number(r.team) === 1 ? 'persona' : 'personas'}` : ''], ['Estado', r.status],
  ].filter(([, v]) => v !== '' && v !== null && v !== undefined);
  const ai = isAi(r);
  sheet.classList.toggle('is-ai', ai);

  $('#info').innerHTML = `
    <div class="sheet__top"><p class="eyebrow">${esc([r.sector, r.year].filter(Boolean).join(' · '))}${ai ? '<span class="sheet__aitag">IA</span>' : ''}${r._star ? starTag(r) : ''}</p>
      ${/^https?:\/\//i.test(r.url) ? `<a class="btn sheet__go" href="${esc(r.url)}" target="_blank" rel="noopener">Ver proyecto <span>↗</span></a>` : ''}</div>
    <h2 id="sheetTitle" title="${esc(r.title)}">${esc(r.title)}</h2>
    ${r.client ? `<p class="sheet__client">${esc(r.client)}</p>` : ''}
    ${taleHtml(r, (name) => rawOf(r, name), config)}
    <dl class="facts">${facts.map(([k2, v]) => `<div><dt>${k2}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${progressHtml(r)}
    ${scoresHtml(r)}
    ${servicesHtml(r)}
    ${footprint(r)}
    ${SHOW ? '' : likeHtml(r)}
    ${docsHtml(r)}`;
  $('#info').scrollTop = 0;
  $('.sheet__body', sheet).scrollTop = 0; // en móvil se desplaza la ficha entera (galería y datos)
  const lk = $('.like', $('#info'));
  if (lk) likeNav(lk);

  if (!sheet.open) {
    sheet.classList.remove('is-closing');
    sheet.showModal();
  }
  $('#viewer').focus({ preventScroll: true });
  taleLive($('#info'), $('.sheet__body', sheet));
  fitTitle();
  if (!SHOW) history.replaceState(null, '', `#ref=${encodeURIComponent(r.id)}`);
  else $('#sheetPos').textContent = `${pad(k + 1)} / ${pad(shown.length)} · ${SHOW.title}`;
  colSheet(r);
  $('#sheetEdit').hidden = !canEdit || Boolean(SHOW);
  if (canEdit) $('#sheetEdit').href = `editor.html#ref=${encodeURIComponent(r.id)}`;
}

// Documentos PDF adjuntos: se ven en un visor dentro de la ficha o se descargan (js/data.js → openDoc)
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
function docsHtml(r) {
  const docs = r.docs || [];
  if (!docs.length) return '';
  return `<section class="docs" aria-label="Documentos">
    <h3 class="docs__h mono">Documentos<small>${docs.length}</small></h3>
    <ul class="docs__list">${docs.map((d, k) => `<li>
      <button type="button" class="docs__open" data-doc="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>
        <span><b>${esc(String(d.name || 'Documento').replace(/\.pdf$/i, ''))}</b><small class="mono">PDF${d.size ? ` · ${kb(d.size)}` : ''}</small></span><em class="mono">Ver →</em></button>
      <button type="button" class="docs__dl" data-docdl="${k}" aria-label="Descargar ${esc(d.name || 'el documento')}" data-tip="Descargar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></button>
    </li>`).join('')}</ul>
  </section>`;
}
let docUrl = '';
async function showDoc(k, download = false) {
  const d = shown[current]?.docs?.[k];
  if (!d) return;
  try {
    if (docUrl) URL.revokeObjectURL(docUrl);
    docUrl = await openDoc(d);
    if (download) {
      const a = Object.assign(document.createElement('a'), { href: docUrl, download: d.name || 'documento.pdf' });
      sheet.append(a); a.click(); a.remove();
      return;
    }
    let box = $('#docv', sheet);
    if (!box) {
      box = document.createElement('div');
      box.id = 'docv';
      box.className = 'docv';
      box.innerHTML = '<div class="docv__bar"><b class="docv__t"></b><button type="button" class="mono" data-docv="dl">Descargar ↓</button><button type="button" class="mono" data-docv="x">Cerrar ✕</button></div><iframe class="docv__f" title="Documento"></iframe>';
      sheet.append(box);
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-docv]');
        if (!b) return;
        if (b.dataset.docv === 'x') closeDoc();
        else { const a = Object.assign(document.createElement('a'), { href: docUrl, download: box.dataset.name || 'documento.pdf' }); box.append(a); a.click(); a.remove(); }
      });
    }
    box.dataset.name = d.name || 'documento.pdf';
    $('.docv__t', box).textContent = d.name || 'Documento';
    $('.docv__f', box).src = docUrl;
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('is-in'));
    $('[data-docv="x"]', box).focus();
  } catch (e) { toast(e.message, 'err'); }
}
function closeDoc() {
  const box = $('#docv', sheet);
  if (!box || box.hidden) return false;
  box.classList.remove('is-in');
  box.hidden = true;
  $('.docv__f', box).src = 'about:blank';
  return true;
}

// Referencias parecidas al pie de la ficha (js/similar.js): se abren en la misma ficha
// En un carrusel horizontal, todas las tarjetas del mismo alto: sector y año en una línea, título en dos como
// máximo y el motivo resumido («Mismo sector · 4 tecnologías»), con el motivo completo en el aviso
const SECTOR_SHORT = { 'administracion autonomica': 'Admón. autonómica', 'administracion local': 'Admón. local', 'administracion general del estado': 'AGE' };
const short = (t) => SECTOR_SHORT[fold(t)] || t;
const whyShort = (w) => w.replace(/ en común$/, '').replace('Innovación y complejidad parecidas', 'Matriz parecida');
function likeHtml(r) {
  const list = similar(r, all, config, { n: config.references?.similar?.count ?? 8 });
  if (!list.length) return '';
  return `<section class="like" aria-label="Referencias parecidas">
    <header class="like__head"><h3 class="like__h mono">Referencias parecidas<small>${list.length}</small></h3>
      ${list.length > 1 ? '<span class="like__nav"><button type="button" data-likenav="-1" aria-label="Anteriores">‹</button><button type="button" data-likenav="1" aria-label="Siguientes">›</button></span>' : ''}</header>
    <ul class="like__list">${list.map((x, k) => `<li style="--k:${k}"><a href="#ref=${encodeURIComponent(x.r.id)}" data-like="${esc(x.r.id)}" data-tip="${esc(`${x.r.title}|${x.r.client || ''}|${x.why.join(' · ')}`)}">
      <img src="${esc(coverFor(x.r))}" alt="" loading="lazy">
      <span class="like__txt"><small class="mono">${esc([short(x.r.sector), x.r.year].filter(Boolean).join(' · '))}</small><b>${esc(x.r.title)}</b><em>${esc(x.why.slice(0, 2).map(whyShort).join(' · '))}</em></span>
    </a></li>`).join('')}</ul>
  </section>`;
}
// Flechas del carrusel: avanzan una tarjeta (o lo que quepa) y se apagan en los extremos
function likeNav(root) {
  const ul = $('.like__list', root), nav = $$('[data-likenav]', root);
  if (!ul || !nav.length) return;
  const sync = () => {
    nav[0].disabled = ul.scrollLeft <= 2;
    nav[1].disabled = ul.scrollLeft + ul.clientWidth >= ul.scrollWidth - 2;
    root.querySelector('.like__nav').hidden = ul.scrollWidth <= ul.clientWidth + 2;
  };
  ul.addEventListener('scroll', sync, { passive: true });
  nav.forEach((b) => b.addEventListener('click', () => {
    const card = ul.querySelector('li')?.getBoundingClientRect().width || 220;
    ul.scrollBy({ left: Number(b.dataset.likenav) * Math.max(card + 12, Math.floor(ul.clientWidth / (card + 12)) * (card + 12)), behavior: 'smooth' });
  }));
  requestAnimationFrame(sync);
}
// Abre una referencia por su id; si los filtros la ocultan, se quitan para poder recorrerla
function openId(id) {
  let k = shown.findIndex((r) => String(r.id) === String(id));
  if (k < 0) {
    state.q = ''; state.sectors.clear(); state.year = '';
    $('#q').value = ''; $('#year').value = '';
    $$('#sectors .chip').forEach((c) => c.setAttribute('aria-pressed', String(!c.dataset.sector)));
    render();
    k = shown.findIndex((r) => String(r.id) === String(id));
  }
  if (k >= 0) open(k);
}
// Botón «Colección» de la ficha
function colSheet(r) {
  const b = $('[data-colsheet]', sheet);
  if (!b) return;
  b.hidden = !COLS;
  if (!COLS) return;
  const on = cols.has(r.id);
  b.classList.toggle('is-on', on);
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = on ? 'En la colección <i aria-hidden="true">✓</i>' : 'Colección <i aria-hidden="true">+</i>';
}

function fromHash() {
  if (SHOW) return;
  const id = decodeURIComponent((location.hash.match(/ref=([^&]+)/) || [])[1] || '');
  if (!id) return;
  const k = shown.findIndex((r) => String(r.id) === id);
  if (k >= 0) open(k);
}

deck.addEventListener('click', (e) => {
  const el = e.target.closest('.slat, .lrow');
  if (!el) return;
  e.preventDefault();
  // En táctil, el primer toque abre la lámina y el segundo la ficha
  const add = e.target.closest('[data-col]');
  if (add) { cols?.toggle(add.dataset.col, all.find((r) => String(r.id) === add.dataset.col)?.title || ''); return; }
  if (el.classList.contains('slat') && unfold(el)) return;
  open(Number(el.dataset.k));
});
deck.addEventListener('keydown', (e) => {
  const add = e.target.closest?.('[data-col]');
  if (add && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); add.click(); }
});
// Pasar de ficha: en una presentación, antes de la primera y después de la última está la portada
const step = (d) => { if (show) show.nav(d); else open((current + d + shown.length) % shown.length); };
// Copiar el enlace a la ficha abierta (referencias.html#ref=<id>): quien lo abra necesita acceso a la web
async function copyLink() {
  const r = shown[current];
  if (!r) return;
  const url = new URL(`referencias.html#ref=${encodeURIComponent(r.id)}`, location.href).href;
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {
    const t = Object.assign(document.createElement('textarea'), { value: url });
    t.style.cssText = 'position:fixed;opacity:0';
    sheet.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch { /* sin portapapeles */ }
    t.remove();
  }
  const b = $('[data-copy]', sheet);
  if (ok) {
    b.classList.add('is-done');
    b.innerHTML = 'Enlace copiado <i aria-hidden="true">✓</i>';
    clearTimeout(copyLink.t);
    copyLink.t = setTimeout(() => { b.classList.remove('is-done'); b.innerHTML = 'Copiar enlace <i aria-hidden="true">⧉</i>'; }, 2200);
    toast(`Enlace copiado: ${r.title}`, 'ok');
  } else toast('No se ha podido copiar el enlace', 'err');
}
sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-copy]')) { copyLink(); return; }
  const doc = e.target.closest('[data-doc], [data-docdl]');
  if (doc) { showDoc(Number(doc.dataset.doc ?? doc.dataset.docdl), 'docdl' in doc.dataset); return; }
  if (e.target.closest('[data-colsheet]')) { const r = shown[current]; if (r) { cols?.toggle(r.id, r.title); colSheet(r); } return; }
  const like = e.target.closest('[data-like]');
  if (like) { e.preventDefault(); openId(like.dataset.like); return; }
  const nav = e.target.closest('[data-nav]');
  if (nav) step(Number(nav.dataset.nav));
  if (e.target.closest('[data-close]')) closeSheet();
});
// La ficha se cierra con una salida suave antes de desaparecer.
function closeSheet() {
  if (!sheet.open || sheet.classList.contains('is-closing')) return;
  viewer.pause();
  sheet.classList.add('is-closing');
  setTimeout(() => {
    sheet.close();
    sheet.classList.remove('is-closing');
    if (EMBED) parent.postMessage({ type: 'refs:peek-close' }, location.origin); // incrustada: vuelve a la página de debajo
  }, 260);
}
sheet.addEventListener('close', () => {
  viewer.pause();
  setWide(false);
  if (show) { show.onClose(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  if (EMBED) parent.postMessage({ type: 'refs:peek-close' }, location.origin);
});
// Escape cierra primero la lupa, después el visor ampliado y por último la ficha.
// Flechas: recorren los medios; si la referencia solo tiene uno, cambian de proyecto.
sheet.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (closeDoc()) { e.preventDefault(); return; }
    if (viewer.escape()) e.preventDefault();
    else if (sheet.classList.contains('is-wide')) { e.preventDefault(); setWide(false); }
    else if (taleBack($('#info'))) e.preventDefault();
    else { e.preventDefault(); closeSheet(); }
    return;
  }
  if (viewer.key(e)) return;
  // E: abre esta referencia en el Editor (también en modo presentación, donde el botón no se ve)
  if (canEdit && e.key.toLowerCase() === 'e' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.matches?.('input, textarea')) {
    e.preventDefault(); toEditor(); return;
  }
  // C: copia el enlace a la ficha
  if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.matches?.('input, textarea')) { e.preventDefault(); copyLink(); return; }
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
});
addEventListener('hashchange', fromHash);

// --- Filtros
$('#q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
$('#year').addEventListener('change', (e) => { state.year = e.target.value; render(); });
$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
$('#sectors').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  // Selección múltiple: cada sector se activa o desactiva; «Todos» (o desmarcar el último) los quita
  const s = chip.dataset.sector, chips = $$('#sectors .chip').filter((c) => c.dataset.sector);
  if (!s) state.sectors.clear();
  else if (state.sectors.has(s)) state.sectors.delete(s);
  else state.sectors.add(s);
  if (state.sectors.size === chips.length) state.sectors.clear(); // todos marcados = Todos
  $$('#sectors .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.sector ? state.sectors.has(c.dataset.sector) : !state.sectors.size)));
  render();
});
$('.viewtoggle').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (!b) return;
  state.view = b.dataset.view;
  localStorage.setItem('refs.view', state.view);
  render();
});

// --- Carga
try {
  const { items, source } = await loadReferences();
  every = items;
  // Se enseñan todas las referencias. Las destacadas (config.references.featuredField) van primero, en su
  // orden (orderField), y llevan su marca; el resto sigue el orden elegido.
  const RC = config.references || {};
  const yesF = (v) => /^(s[ií]|true|1|yes)$/i.test(String(v ?? '').trim());
  const starred = (r) => yesF(r.attrs?.[RC.featuredField || 'destacado']) || yesF(r.rawAttrs?.[RC.featuredField || 'destacado']);
  const ord = (r) => Number(r.attrs?.[RC.orderField || 'orden_destacado'] ?? r.rawAttrs?.[RC.orderField || 'orden_destacado']) || 999;
  all = items.map((r) => ({ ...r, _hay: haystack(r), _star: starred(r), _ord: starred(r) ? ord(r) : 0 }));
  $('#total').textContent = all.length;
  $('#demo').hidden = source !== 'demo';

  const sectors = [...new Set(all.map((r) => r.sector).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $('#sectors').innerHTML = ['', ...sectors]
    .map((s) => `<button type="button" class="chip" data-sector="${esc(s)}" aria-pressed="${s === ''}">${esc(s || 'Todos')}</button>`).join('');
  const years = [...new Set(all.map((r) => r.year).filter(Boolean))].sort((a, b) => b - a);
  $('#year').insertAdjacentHTML('beforeend', years.map((y) => `<option>${y}</option>`).join(''));

  loaded();
  if (SHOW) {
    // Presentación: solo las referencias de la colección, en su orden; la página de debajo no se enseña
    const byId = new Map(all.map((r) => [String(r.id), r]));
    shown = SHOW.ids.map((id) => byId.get(id)).filter(Boolean);
    if (!shown.length) { toast('Las referencias de esta colección ya no están disponibles', 'err'); location.replace('referencias.html'); }
    show = presenter({ config, col: SHOW, items: shown, sheet, open, close: closeSheet, current: () => current, canLeave: true });
  } else {
    if (COLS) cols = collector({ config, session, all, visible: () => shown, onChange: () => { if (all.length) { render(); const r = shown[current]; if (sheet.open && r) colSheet(r); } } });
    render();
    fromHash();
  }
  if (EMBED) parent.postMessage({ type: 'refs:peek-ready' }, location.origin);
} catch (e) {
  loaded();
  blocked(e);
}

// Volver arriba: aparece al bajar por el listado (más de una pantalla) y sube con suavidad
{
  const up = document.createElement('button');
  up.type = 'button';
  up.className = 'totop';
  up.setAttribute('aria-label', 'Volver arriba');
  up.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
  up.addEventListener('click', () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  document.body.append(up);
  const sync = () => up.classList.toggle('is-on', scrollY > innerHeight * 0.9);
  addEventListener('scroll', sync, { passive: true });
  sync();
}
