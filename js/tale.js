// El relato de la referencia. La ficha solo lleva un enlace; al pulsarlo, el mismo panel pasa a una vista con la
// entradilla y un índice vivo de capítulos (config.json → references.story), unidos por un hilo: se abre uno cada
// vez y de los demás se ve cómo empiezan. Cada texto se compone solo, en una columna y con un único tamaño de letra:
// la primera frase, resaltada; las listas «Nombre: texto», como ficha técnica, y las demás, con marcas.
// Lo que no esté escrito no se muestra y, si no hay nada, tampoco sale el enlace.
import { $, $$, esc } from './app.js';

const CHAPTERS = [
  { field: 'reto', label: 'Reto' }, { field: 'solucion', label: 'Solución' },
  { field: 'resultado', label: 'Resultado' }, { field: 'descripcion', label: 'En detalle' },
];
const LEAD = 420;   // una entradilla más larga pasa a ser un capítulo
const MIN = 25;     // por debajo no es un texto, es una palabra suelta

const clean = (t) => String(t ?? '').replace(/\r\n?/g, '\n').replace(/[ \t ]+/g, ' ').trim();
const worth = (t) => t.length >= MIN && t.includes(' ');
const same = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const sentences = (t) => t.match(/.+?(?:[.!?…]+["»)]*(?=\s+[¿¡«"(]?\p{Lu})|$)/gsu)?.map((x) => x.trim()).filter(Boolean) || [t];

/** Trocea un texto en bloques: párrafos y listas (viñetas, o líneas cortas tras una que acaba en dos puntos). */
function blocksOf(text) {
  const out = [];
  let list = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { list = null; continue; }
    const bullet = /^(?:[-•·*–▪]|\d{1,2}[.)])\s+/.test(line), t = line.replace(/^(?:[-•·*–▪]|\d{1,2}[.)])\s+/, '');
    const named = /^[^:.]{2,60}:\s+\S/.test(t);
    if (bullet && !list) { list = { intro: '', items: [], mark: true }; out.push(list); }
    // Sin viñetas, la lista sigue mientras las líneas se parezcan a la primera: «Nombre: texto», o cortas
    if (list && (bullet || (!list.mark && (list.items.length ? (list.named ? named : !named && t.length <= 100) : named || t.length <= 100)))) {
      if (!list.items.length) list.named = named;
      list.items.push(t);
      continue;
    }
    list = null;
    if (t.endsWith(':')) { list = { intro: t, items: [] }; out.push(list); } else out.push({ p: t });
  }
  // Dos puntos sin nada detrás: es un párrafo
  return out.map((b) => (b.items && !b.items.length ? { p: b.intro } : b));
}

/**
 * Puntos por los que se puede partir una palabra al justificar (guiones opcionales, invisibles si no hacen falta).
 * Se calculan aquí porque muchos navegadores no traen diccionario español. Solo palabras de 8 letras o más en
 * minúscula: ni nombres propios ni siglas. Nunca deja menos de tres letras a un lado.
 */
const SHY = '\u00AD', PAIR = /^(?:[pbtdcgfk]r|[pbcgf]l|ll|rr|ch)$/;
export const soft = (text) => text.replace(/(?<![\p{L}\p{N}])[a-záéíóúüñ]{8,}(?![\p{L}\p{N}])/gu, (w) => {
  const cuts = [];
  for (const m of w.matchAll(/(?<=[aeiouáéíóúü])[^aeiouáéíóúü]+(?=[aeiouáéíóúü])/g)) {
    const c = m[0], n = c.length;
    // El grupo que se lleva la sílaba siguiente: una consonante, o dos inseparables (pr, bl, ll…)
    const at = m.index + (n > 1 && PAIR.test(c.slice(-2)) ? n - 2 : n - 1);
    if (at >= 3 && w.length - at >= 3) cuts.push(at);
  }
  return cuts.reduceRight((t, at) => t.slice(0, at) + SHY + t.slice(at), w);
});

/** Resalta en el texto las tecnologías de la referencia, con o sin «ArcGIS» delante (la primera vez en cada capítulo). */
function marker(techs) {
  const names = [...new Set((techs || []).map((t) => String(t).replace(/^(arcgis|esri)\s+/i, '').trim()).filter((t) => t.length > 2))].sort((a, b) => b.length - a.length);
  const re = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:ArcGIS\\s+)?(?:${names.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')).join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null;
  return (seen) => (t) => {
    if (!re) return soft(esc(t));
    let out = '', at = 0;
    for (const m of t.matchAll(re)) {
      const k = same(m[0]);
      if (seen.has(k)) continue;
      seen.add(k);
      out += `${soft(esc(t.slice(at, m.index)))}<mark>${esc(m[0])}</mark>`;
      at = m.index + m[0].length;
    }
    return out + soft(esc(t.slice(at)));
  };
}

/** Compone el texto de un capítulo. */
function bodyHtml(blocks, say) {
  const list = [...blocks];
  let head = '';
  if (list[0]?.p) {
    const [first, ...rest] = sentences(list[0].p);
    head = `<p class="tale__say">${say(first)}</p>`;
    if (rest.length) list[0] = { p: rest.join(' ') }; else list.shift();
  }
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length) out.push(`<div class="tale__text">${run.map((t) => `<p>${say(t)}</p>`).join('')}</div>`);
    run = [];
  };
  for (const b of list) {
    if (b.p) { run.push(b.p); continue; }
    flush();
    if (b.intro) out.push(`<p class="tale__intro">${say(b.intro)}</p>`);
    const pairs = b.items.map((t) => /^([^:.]{2,60}):\s+(.+)$/s.exec(t));
    out.push(pairs.every(Boolean)
      ? `<dl class="tale__spec">${pairs.map(([, k, v]) => `<div><dt>${esc(k)}</dt><dd>${say(v.replace(/^./u, (c) => c.toUpperCase()))}</dd></div>`).join('')}</dl>`
      : `<ul class="tale__pts">${b.items.map((t) => `<li>${say(t)}</li>`).join('')}</ul>`);
  }
  flush();
  return head + out.join('');
}

/**
 * Enlace de la ficha y vista del relato (oculta hasta que se pulsa: taleLive). get(campo): valor del campo en la capa.
 * Devuelve '' si no hay nada que contar.
 */
export function taleHtml(r, get, config = {}) {
  const sum = clean(r.summary);
  let lead = worth(sum) && sum.length <= LEAD ? sum.replace(/\n+/g, ' ') : '';
  const conf = config.references?.story || CHAPTERS, descField = String(config.fields?.description || 'descripcion').toLowerCase();
  const list = conf.map((c) => {
    let text = clean(String(c.field).toLowerCase() === descField ? r.description || get(c.field) : get(c.field));
    // Sin repetir la entradilla si el texto empieza con ella
    if (lead) text = text.split('\n').filter((l) => same(l) !== same(lead)).join('\n').trim();
    return { label: c.label, text };
  }).filter((c) => worth(c.text));
  if (!lead && sum.length > LEAD) list.unshift({ label: 'Resumen', text: sum });
  // Un único texto corto no necesita índice: es la entradilla
  if (!lead && list.length === 1 && list[0].text.length <= LEAD && !list[0].text.includes('\n')) lead = list.pop().text;
  if (!lead && !list.length) return '';

  const say = marker(r.technologies);
  const [first, ...rest] = lead ? sentences(lead) : [];
  const names = [...(lead ? ['Resumen'] : []), ...list.map((c) => c.label)];
  return `<button type="button" class="tlink" data-taleopen>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14"/><circle cx="6" cy="5" r="1.8"/><circle cx="6" cy="12" r="1.8"/><circle cx="6" cy="19" r="1.8"/><path d="M11 5h9M11 12h9M11 19h6"/></svg>
      <span><b>Conocer el proyecto</b><small>${names.map(esc).join(' · ')}</small></span><i aria-hidden="true">→</i></button>
    <div class="tview" hidden>
      <button type="button" class="tview__back mono" data-taleback><i aria-hidden="true">←</i> Volver a la ficha</button>
      <header class="tview__h"><h3 class="eyebrow" tabindex="-1">${esc(r.title)}</h3>
        ${lead ? `<p class="tale__lead">${esc(first)}</p>${rest.length ? `<p class="tale__sub">${soft(esc(rest.join(' ')))}</p>` : ''}` : ''}</header>
      ${list.length ? `<ol class="tale${list.length === 1 ? ' is-one' : ''}">${list.map((c, k) => `
        <li class="tale__ch${k ? '' : ' is-open'}">
          <button type="button" class="tale__t" aria-expanded="${!k}" aria-controls="tale${k}"><em class="mono">${String(k + 1).padStart(2, '0')}</em>
            <span><b>${esc(c.label)}</b><small>${esc(c.text.slice(0, 160).replace(/\n/g, ' '))}</small></span><i aria-hidden="true"></i></button>
          <div class="tale__b" id="tale${k}" role="region" aria-label="${esc(c.label)}"><div><div class="tale__in">${bodyHtml(blocksOf(c.text), say(new Set()))}</div></div></div>
        </li>`).join('')}</ol>` : ''}
    </div>`;
}

/**
 * Enlace y vista del relato dentro de root (el panel de datos de la ficha): mientras se lee, el resto del panel se
 * oculta; al volver, queda donde estaba. scroller: lo que se desplaza en móvil (la ficha entera).
 */
export function taleLive(root, scroller) {
  root.classList.remove('is-tale');
  const link = $('[data-taleopen]', root), view = $('.tview', root);
  if (!link) return;
  // Al copiar, el texto va sin los guiones opcionales
  view.addEventListener('copy', (e) => { const t = String(getSelection()); if (t.includes(SHY)) { e.clipboardData.setData('text/plain', t.replaceAll(SHY, '')); e.preventDefault(); } });
  const mobile = () => scroller.scrollHeight > scroller.clientHeight + 2;
  let was = [0, 0];
  link.addEventListener('click', () => {
    was = [root.scrollTop, scroller.scrollTop];
    root.classList.add('is-tale');
    view.hidden = false;
    root.scrollTop = 0;
    // En móvil, la galería queda encima: se baja hasta el relato
    if (mobile()) scroller.scrollTop += root.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    $('h3', view).focus({ preventScroll: true });
  });
  $('[data-taleback]', view).addEventListener('click', () => taleBack(root, () => { [root.scrollTop, scroller.scrollTop] = was; }));

  // Un capítulo abierto cada vez. Al cerrarse el anterior, el título pulsado no se mueve de la vista
  const chaps = $$('.tale__ch', view);
  if (chaps.length < 2) return;
  const set = (li, on) => { li.classList.toggle('is-open', on); $('.tale__t', li).setAttribute('aria-expanded', String(on)); };
  chaps.forEach((li) => $('.tale__t', li).addEventListener('click', () => {
    const on = !li.classList.contains('is-open');
    chaps.forEach((x) => set(x, x === li && on));
    if (!on) return;
    $('.tale__b', li).addEventListener('transitionend', () => {
      const box = mobile() ? scroller : root, d = li.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const low = li.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
      if (d < 0 || low > 0) box.scrollBy({ top: d < 0 ? d - 16 : Math.min(low + 24, d - 16), behavior: 'smooth' });
    }, { once: true });
  }));
}

/** Vuelve a los datos si se está leyendo el relato (también con Escape). Devuelve si lo estaba. */
export function taleBack(root, restore) {
  if (!root.classList.contains('is-tale')) return false;
  if (!restore) { $('[data-taleback]', root).click(); return true; }
  root.classList.remove('is-tale');
  $('.tview', root).hidden = true;
  restore();
  $('[data-taleopen]', root).focus({ preventScroll: true });
  return true;
}
