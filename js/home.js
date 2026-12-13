// Portada a página completa: ciudad 3D de cristal con viento, relieve y partículas.
// Los últimos proyectos aparecen como balizas sobre los edificios más altos y, al pulsar
// «Últimas referencias» (todas; las destacadas, marcadas), en un panel animado que entra desde la derecha.
import { boot, loading, $, $$, esc, pad, countUp, toast } from './app.js';
import { createCity } from './city.js';
import { ParticleField } from './particles.js';
import { loadReferences, coverFor } from './data.js';
import { peek } from './peek.js';

// La sesión se comprueba siempre: sin ella la portada se ve, pero no se piden datos
const { config, session } = await boot({ gated: true, prefetch: () => loadReferences().catch(() => {}) });
// Si se llegó aquí rebotado desde Referencias por no tener sesión, al entrar se vuelve a donde se iba
const after = sessionStorage.getItem('refs.after');
if (after && session.signedIn) {
  sessionStorage.removeItem('refs.after');
  if (/^referencias\.html(#[\w=%.-]*)?$/.test(after)) { location.replace(after); await new Promise(() => {}); }
}

// Las últimas referencias (tarjetas y balizas) abren la ficha encima de la portada, sin salir de ella, como en
// el Atlas (js/peek.js). Solo con sesión: la ficha es la de Referencias, que la exige.
if (session.signedIn) peek();

// El botón de Atlas se coloca justo por encima del pie (cifras y capas), mida lo que mida
const foot = $('.stage__foot');
if (foot) new ResizeObserver(() => document.body.style.setProperty('--foot-h', `${Math.round(foot.offsetHeight)}px`)).observe(foot);
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// --- Escena
let city = null;
const canvas = $('#scene');
try {
  city = await createCity(canvas, {
    ...config.scene,
    colors: { bg: cssVar('--c-bg'), glass: cssVar('--c-glass-tint'), accent: cssVar('--c-accent'), accent2: cssVar('--c-accent-2') },
  });
} catch (e) {
  // Sin WebGL o sin red para cargar three.js: se cae a la malla 2D de partículas.
  console.warn('Escena 3D no disponible:', e);
  const flat = canvas.cloneNode();
  canvas.replaceWith(flat);
  new ParticleField(flat, { ...config.particles, mode: 'flow' });
  $('.layers').hidden = true;
}

// --- Términos que flotan sobre la ciudad (config.json → home.terms): cerca, más nítidos; al fondo, casi
// transparentes; y se apagan al pasar por detrás del texto de la portada.
const terms = (config.home?.terms || []).slice(0, 16);
if (city && terms.length) {
  const box = $('#terms');
  city.setTags(terms.length);
  box.innerHTML = terms.map((t) => `<span class="term">${esc(t)}</span>`).join('');
  const els = $$('.term', box);
  city.onTags = (pts) => {
    const w = innerWidth, wide = w / innerHeight >= 0.9;
    pts.forEach((p, k) => {
      const clear = wide ? Math.min(1, Math.max(0, (p.x / w - 0.4) / 0.12)) : 1;
      els[k].style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${(0.82 + p.near * 0.4).toFixed(3)})`;
      els[k].style.opacity = p.visible ? ((0.38 + p.near * 0.5) * clear).toFixed(3) : '0';
    });
  };
}

$$('[data-layer]').forEach((b) => b.addEventListener('click', () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  b.setAttribute('aria-pressed', String(on));
  city?.setLayer(b.dataset.layer, on);
}));

// --- Panel de últimas referencias
const drawer = $('#latest'), opener = $('#latest-open');
function setDrawer(open) {
  document.body.classList.toggle('has-drawer', open);
  drawer.inert = !open;
  opener.setAttribute('aria-expanded', String(open));
  if (open) { $('#recent').scrollTop = 0; $('#latest-close').focus({ preventScroll: true }); }
  else if (drawer.contains(document.activeElement)) opener.focus();
}
opener.addEventListener('click', () => setDrawer(!document.body.classList.contains('has-drawer')));
$('#latest-close').addEventListener('click', () => setDrawer(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });

// --- Datos: solo con sesión. Sin ella, la portada invita a entrar.
const locked = session.configured && !session.signedIn;
if (locked) {
  opener.hidden = true;
  $('#stats').hidden = true;
  $('#statsLock').hidden = false;
  const cta = $('#explore');
  cta.innerHTML = 'Entrar con ArcGIS <span>→</span>';
  cta.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); $('[data-auth]')?.click(); }, true);
}
const loaded = locked ? () => {} : loading($('#recent'), 'Cargando referencias');
if (!locked) try {
  const { items } = await loadReferences();
  // Cifras de la portada: proyectos, los del año en curso y los que llevan IA (campo de config.json →
  // insights.ai.field). Si la capa no expone ese campo, la cifra no sale.
  const aiField = String(config.insights?.ai?.field || '').toLowerCase();
  const attr = (r, name) => { const a = r.attrs || {}; const k = Object.keys(a).find((n) => n.toLowerCase() === name); return k ? a[k] : undefined; };
  const has = (f) => Boolean(f) && items.some((r) => attr(r, f) !== undefined);
  const yes = (r, f) => /^(s[ií]|true|1|yes)$/i.test(String(attr(r, f) ?? '').trim());
  const thisYear = new Date().getFullYear();
  const totalsOf = (list) => ({
    projects: list.length,
    year: list.filter((r) => r.year === thisYear).length,
    ai: list.filter((r) => yes(r, aiField)).length,
  });
  const totals = totalsOf(items);
  $('[data-stat="ai"]').parentElement.hidden = !has(aiField);
  $$('[data-stat]').forEach((n) => countUp(n, totals[n.dataset.stat]));

  // Qué hay de nuevo en el último cuatrimestre (fecha de alta del registro o, si falta, de fin del proyecto)
  const since = new Date();
  since.setMonth(since.getMonth() - (config.home?.recentMonths || 4));
  const when = (r) => { const a = r.attrs || {}; const k = Object.keys(a).find((n) => /^(creationdate|created_date|fecha_alta)$/i.test(n)); return Number(a[k]) || Number(a.fecha_fin) || 0; };
  if (items.some(when)) {
    const was = totalsOf(items.filter((r) => when(r) < since.getTime()));
    let any = false;
    $$('[data-stat]').forEach((n) => { const d = totals[n.dataset.stat] - was[n.dataset.stat]; if (d > 0) { any = true; n.parentElement.insertAdjacentHTML('beforeend', `<em class="stat__d" title="Nuevos en el último cuatrimestre">▲ ${d}</em>`); } });
    $('#statsNote').hidden = !any;
  }

  const count = config.home?.latestCount || 6;
  // Las últimas referencias, todas; las destacadas llevan su marca
  const RC = config.references || {};
  const starred = (r) => [r.attrs, r.rawAttrs].some((a) => /^(s[ií]|true|1|yes)$/i.test(String(a?.[RC.featuredField || 'destacado'] ?? '').trim()));
  const recent = [...items].sort((a, b) => (b.year || 0) - (a.year || 0) || b.id - a.id).slice(0, count);
  const href = (r) => `referencias.html#ref=${encodeURIComponent(r.id)}`;
  const list = $('#recent');
  loaded();
  list.innerHTML = recent.map((r, k) => `
    <a class="lcard" href="${href(r)}" data-k="${k}" style="--k:${k}">
      <span class="lcard__img"><img src="${esc(coverFor(r))}" alt="" loading="lazy"><b>${esc(r.year ?? '—')}</b>${starred(r) ? '<i class="star" title="Referencia destacada"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/></svg><span>Destacada</span></i>' : ''}</span>
      <span class="lcard__body">
        <small>${esc([r.client, r.city].filter(Boolean).join(' · '))}</small>
        <strong>${esc(r.title)}</strong>
        ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
      </span>
    </a>`).join('');

  if (city) {
    const n = city.setBeacons(recent.length);
    const box = $('#beacons');
    box.innerHTML = recent.slice(0, n).map((r, k) => `
      <a class="beacon is-off" href="${href(r)}" data-k="${k}" aria-label="${esc(r.title)}"><i>${k + 1}</i><span>${esc(r.title)}</span></a>`).join('');
    const marks = $$('.beacon', box);
    city.onBeacons = (pts) => pts.forEach((p, k) => {
      marks[k].style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      marks[k].classList.toggle('is-off', !p.visible);
    });
    // Pasar por una tarjeta del panel despliega su baliza en la ciudad
    const light = (e, on) => marks[Number(e.target.closest('.lcard')?.dataset.k)]?.classList.toggle('is-on', on);
    list.addEventListener('pointerover', (e) => light(e, true));
    list.addEventListener('pointerout', (e) => light(e, false));
    list.addEventListener('focusin', (e) => light(e, true));
    list.addEventListener('focusout', (e) => light(e, false));
  }
} catch (e) {
  loaded();
  $('#stats').hidden = true;
  $('#statsLock').hidden = false;
  $('#statsLock').textContent = 'Tu cuenta no tiene acceso al servicio de referencias';
  opener.hidden = true;
  toast(`No se pudieron cargar las referencias: ${e.message}`, 'err');
}
