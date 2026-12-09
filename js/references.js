// Índice de referencias (con sesión): filtros, galería en franjas (o lista) y ficha de detalle
// con el visor de imágenes y vídeos (js/media.js).
import { boot, guard, blocked, go, $, $$, esc, pad, toast } from './app.js';
import { getConfig } from './config.js';
import { ParticleField } from './particles.js';
import { loadReferences, coverFor } from './data.js';
import { MediaViewer } from './media.js';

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
const { config, session, loaded } = await boot({ gated: true, hold: true, wait: 'Abriendo las referencias' });
// La sesión constaba pero ha caducado: salida con fundido, sin retirar el indicador
if (session.configured && !session.signedIn) await toHome(true);
if (!guard(config, session)) { loaded(); await new Promise(() => {}); } // OAuth sin configurar: puerta con el modo demo
new ParticleField($('#field'), { mode: 'flow', max: 260, density: 0.00022 });

const deck = $('#deck'), sheet = $('#sheet');
const saved = localStorage.getItem('refs.view');
const state = { q: '', sector: '', year: '', sort: 'recent', view: saved === 'list' ? 'list' : 'strips' };
let all = [];
let shown = [];
let current = -1;

const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const haystack = (r) => norm([r.title, r.client, r.sector, r.city, r.country, r.summary, ...r.technologies, ...r.services].join(' '));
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

const slat = (r, k, open) => `
  <a class="slat${open ? ' is-open' : ''}" href="#ref=${encodeURIComponent(r.id)}" data-k="${k}">
    <img class="slat__img" src="${esc(coverFor(r))}" alt="" loading="lazy">
    <span class="slat__spine"><span class="mono">${pad(k + 1)}</span><b>${esc(r.title)}</b><span class="mono">${esc(r.year ?? '')}</span></span>
    <span class="slat__body">
      <span class="slat__meta mono">${[pad(k + 1), r.sector, r.year, mediaTag(r)].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join('')}</span>
      <h2>${esc(r.title)}</h2>
      <p>${esc([r.client, r.city].filter(Boolean).join(' · '))}</p>
      <ul class="tags">${r.technologies.slice(0, 4).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <span class="slat__go mono">Ver ficha →</span>
    </span>
  </a>`;

const lrow = (r, k) => `
  <a class="lrow" href="#ref=${encodeURIComponent(r.id)}" data-k="${k}">
    <span class="mono">${pad(k + 1)}</span><h2>${esc(r.title)}</h2><p>${esc(r.client)}</p>
    <span class="mono">${esc(r.sector)}</span><span class="mono">${esc(r.year ?? '')}</span>
  </a>`;

function render() {
  const q = norm(state.q.trim());
  shown = all
    .filter((r) => (!state.sector || r.sector === state.sector) && (!state.year || String(r.year) === state.year) && (!q || r._hay.includes(q)))
    .sort(sorters[state.sort]);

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
    html += `<div class="strip" style="--i:${Math.min(i / n, 6)}">${shown.slice(i, i + n).map((r, j) => slat(r, i + j, n === 1 || j === lead)).join('')}</div>`;
  }
  deck.innerHTML = html;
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

function open(k) {
  const r = shown[k];
  if (!r) return;
  current = k;
  $('#sheetPos').textContent = `${pad(k + 1)} / ${pad(shown.length)}`;
  viewer.set(r.media, { fallback: coverFor(r) });

  const facts = [
    ['Cliente', r.client], ['Sector', r.sector], ['Año', r.year], ['Ubicación', [r.city, r.country].filter(Boolean).join(', ')],
    ['Duración', r.duration ? `${r.duration} meses` : ''], ['Equipo', r.team ? `${r.team} personas` : ''], ['Estado', r.status],
  ].filter(([, v]) => v !== '' && v !== null && v !== undefined);
  const group = (label, list) => (list.length
    ? `<div class="sheet__group"><p class="eyebrow">${label}</p><ul class="tags">${list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '');

  $('#info').innerHTML = `
    <p class="eyebrow">${esc([r.sector, r.year].filter(Boolean).join(' · '))}</p>
    <h2 id="sheetTitle">${esc(r.title)}</h2>
    ${r.client ? `<p class="sheet__client">${esc(r.client)}</p>` : ''}
    ${r.description || r.summary ? `<p class="sheet__desc">${esc(r.description || r.summary)}</p>` : ''}
    <dl class="facts">${facts.map(([k2, v]) => `<div><dt>${k2}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${group('Tecnología', r.technologies)}
    ${group('Servicios', r.services)}
    ${/^https?:\/\//i.test(r.url) ? `<p><a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener">Ver proyecto <span>↗</span></a></p>` : ''}`;
  $('#info').scrollTop = 0;

  if (!sheet.open) {
    sheet.classList.remove('is-closing');
    sheet.showModal();
  }
  $('#viewer').focus({ preventScroll: true });
  history.replaceState(null, '', `#ref=${encodeURIComponent(r.id)}`);
}

function fromHash() {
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
  if (el.classList.contains('slat') && unfold(el)) return;
  open(Number(el.dataset.k));
});
sheet.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) open((current + Number(nav.dataset.nav) + shown.length) % shown.length);
  if (e.target.closest('[data-close]')) closeSheet();
});
// La ficha se cierra con una salida suave antes de desaparecer.
function closeSheet() {
  if (!sheet.open || sheet.classList.contains('is-closing')) return;
  viewer.pause();
  sheet.classList.add('is-closing');
  setTimeout(() => { sheet.close(); sheet.classList.remove('is-closing'); }, 260);
}
sheet.addEventListener('close', () => {
  viewer.pause();
  setWide(false);
  history.replaceState(null, '', location.pathname + location.search);
});
// Escape cierra primero la lupa, después el visor ampliado y por último la ficha.
// Flechas: recorren los medios; si la referencia solo tiene uno, cambian de proyecto.
sheet.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (viewer.escape()) e.preventDefault();
    else if (sheet.classList.contains('is-wide')) { e.preventDefault(); setWide(false); }
    else { e.preventDefault(); closeSheet(); }
    return;
  }
  if (viewer.key(e)) return;
  if (e.key === 'ArrowRight') open((current + 1) % shown.length);
  if (e.key === 'ArrowLeft') open((current - 1 + shown.length) % shown.length);
});
addEventListener('hashchange', fromHash);

// --- Filtros
$('#q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
$('#year').addEventListener('change', (e) => { state.year = e.target.value; render(); });
$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
$('#sectors').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  state.sector = chip.dataset.sector;
  $$('#sectors .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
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
  // Destacadas (config.references): solo las marcadas, en su orden. La que llega por enlace directo
  // (#ref=…, desde Mis referencias o el Atlas) se enseña aunque no esté destacada.
  const RC = config.references || {};
  const linked = decodeURIComponent((location.hash.match(/ref=([^&]+)/) || [])[1] || '');
  const yesF = (v) => /^(s[ií]|true|1|yes)$/i.test(String(v ?? '').trim());
  const starred = (r) => yesF(r.attrs?.[RC.featuredField || 'destacado']) || yesF(r.rawAttrs?.[RC.featuredField || 'destacado']);
  const pool = RC.featuredOnly ? items.filter((r) => starred(r) || String(r.id) === linked) : items;
  if (RC.featuredOnly) {
    const ord = (r) => Number(r.attrs?.[RC.orderField || 'orden_destacado']) || 999;
    pool.sort((a, b) => ord(a) - ord(b));
    $('#refsTitle').innerHTML = `Destaca<span class="hl">das</span><sup id="count">000</sup>`;
  }
  all = pool.map((r) => ({ ...r, _hay: haystack(r) }));
  $('#total').textContent = all.length;
  $('#demo').hidden = source !== 'demo';

  const sectors = [...new Set(all.map((r) => r.sector).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $('#sectors').innerHTML = ['', ...sectors]
    .map((s) => `<button type="button" class="chip" data-sector="${esc(s)}" aria-pressed="${s === ''}">${esc(s || 'Todos')}</button>`).join('');
  const years = [...new Set(all.map((r) => r.year).filter(Boolean))].sort((a, b) => b - a);
  $('#year').insertAdjacentHTML('beforeend', years.map((y) => `<option>${y}</option>`).join(''));

  loaded();
  render();
  fromHash();
} catch (e) {
  loaded();
  blocked(e);
}
