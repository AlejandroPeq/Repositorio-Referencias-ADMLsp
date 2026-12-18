// Desplegable con buscador para un <input> de texto que debe tomar su valor de una lista cerrada (listados
// maestros: masterValues() en js/data.js). Se escribe en el propio campo para filtrar (sin tildes ni mayúsculas, todas las
// palabras en cualquier orden) y se elige con el ratón o con las flechas e Intro. La lista se abre en la capa
// superior del navegador (popover), como los desplegables de js/select.js, así que nunca queda recortada.
// Con strict, un valor que no esté en la lista deja el campo inválido (setCustomValidity): el formulario no se
// guarda y el aviso dice por qué. Si lo escrito coincide con un valor salvo tildes o mayúsculas, se corrige solo.
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const SHOW = 80; // opciones que se pintan de cada vez; al llegar al final de la lista se añaden otras tantas
let uid = 0;

/**
 * @param {HTMLInputElement} input
 * @param {string[]} values  valores permitidos
 * @param {{ strict?: boolean, noun?: string, one?: string }} opts  noun / one: «clientes» / «cliente»… para los textos
 */
export function combo(input, values, { strict = true, noun = 'valores', one = 'valor' } = {}) {
  if (input.dataset.combo) return;
  input.dataset.combo = '1';
  const keys = values.map((v) => [v, norm(v)]);
  const byKey = new Map(keys.map(([v, k]) => [k, v]));
  const list = document.createElement('div');
  list.className = 'sel__list combo__list';
  list.id = `combo-${++uid}`;
  list.popover = 'manual';
  list.setAttribute('role', 'listbox');
  (input.closest('dialog') || document.body).append(list);
  input.removeAttribute('list');
  input.nextElementSibling?.matches('datalist') && input.nextElementSibling.remove();
  input.classList.add('combo');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  input.autocomplete = 'off';
  input.spellcheck = false;

  let hits = [], at = -1, limit = SHOW, words = [], cur;
  const num = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
  const open = () => list.matches(':popover-open');
  const place = () => {
    const r = input.getBoundingClientRect(), cs = getComputedStyle(input);
    Object.assign(list.style, { font: cs.font, letterSpacing: cs.letterSpacing, width: `${r.width}px`, minWidth: '0' });
    const below = innerHeight - r.bottom - 12, above = r.top - 12, up = below < 200 && above > below;
    list.style.maxHeight = `${Math.max(140, Math.min(340, up ? above : below))}px`;
    list.style.left = `${r.left}px`;
    list.style.top = up ? `${Math.max(8, r.top - list.offsetHeight - 6)}px` : `${r.bottom + 6}px`;
  };
  // Resalta en cada opción las palabras buscadas
  const mark = (v, words) => {
    if (!words.length) return esc(v);
    const n = norm(v).split(''), plain = v.normalize('NFC');
    if (n.length !== plain.length) return esc(v); // letras que cambian de longitud al quitar tildes: sin resaltar
    const on = new Array(plain.length).fill(false), s = n.join('');
    words.forEach((w) => { let i = s.indexOf(w); while (i >= 0) { for (let j = i; j < i + w.length; j++) on[j] = true; i = s.indexOf(w, i + w.length); } });
    let out = '', inMark = false;
    [...plain].forEach((c, i) => { if (on[i] !== inMark) { out += on[i] ? '<mark>' : '</mark>'; inMark = on[i]; } out += esc(c); });
    return out + (inMark ? '</mark>' : '');
  };
  const options = (from, to) => hits.slice(from, to).map(([v], k) => `<button type="button" role="option" tabindex="-1" class="sel__opt" id="${list.id}-${from + k}" data-i="${from + k}" aria-posinset="${from + k + 1}" aria-setsize="${hits.length}" aria-selected="${v === cur}"><span>${mark(v, words)}</span></button>`).join('');
  const more = () => {
    if (limit >= hits.length) return;
    list.insertAdjacentHTML('beforeend', options(limit, limit + SHOW));
    limit += SHOW;
  };
  const paint = () => {
    const q = norm(input.value);
    words = q ? q.split(' ') : [];
    // Si el campo ya tiene un valor de la lista, al abrir se ve la lista entera con ese valor el primero y marcado
    const exact = byKey.has(q);
    cur = byKey.get(q);
    hits = exact ? [[cur, q], ...keys.filter(([, k]) => k !== q)] : keys.filter(([, k]) => words.every((w) => k.includes(w)));
    // Primero los que empiezan por lo escrito
    if (!exact && q) hits = [...hits.filter(([, k]) => k.startsWith(q)), ...hits.filter(([, k]) => !k.startsWith(q))];
    at = hits.length ? 0 : -1;
    if (exact) words = [];
    limit = SHOW;
    list.innerHTML = `<p class="combo__head mono">${hits.length === keys.length ? `${num(keys.length)} ${noun} · escribe para buscar` : `${num(hits.length)} de ${num(keys.length)} ${noun}`}</p>`
      + (hits.length ? options(0, limit)
        : `<p class="combo__none">Ningún ${one} coincide con «${esc(input.value.trim())}»</p>`);
    list.scrollTop = 0;
    light();
  };
  const light = () => {
    list.querySelectorAll('.sel__opt').forEach((o) => o.classList.toggle('is-at', Number(o.dataset.i) === at));
    const o = list.querySelector(`[data-i="${at}"]`);
    if (o) { input.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const show = () => {
    paint();
    if (!open()) list.showPopover();
    input.setAttribute('aria-expanded', 'true');
    place(); place();
  };
  const hide = () => {
    if (open()) list.hidePopover();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const set = (v) => {
    if (input.value !== v) {
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    check();
  };
  // Validez: vacío vale (lo obligatorio lo decide required); otro valor, solo si está en la lista
  const check = () => {
    const v = input.value.trim();
    input.setCustomValidity(!strict || !v || byKey.has(norm(v)) ? '' : `«${v}» no está en el maestro de ${noun} del CRM. Elige uno de la lista.`);
  };

  input.addEventListener('input', () => { check(); if (document.activeElement === input) show(); });
  input.addEventListener('focus', () => { if (!input.readOnly && !input.disabled) show(); });
  input.addEventListener('click', () => { if (!open() && !input.readOnly && !input.disabled) show(); });
  input.addEventListener('blur', () => {
    hide();
    const hit = byKey.get(norm(input.value));
    if (hit && hit !== input.value) set(hit); // «ayuntamiento de jaen» → «Ayuntamiento de Jaén»
    else check();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open()) { show(); return; }
      at = Math.max(hits.length ? 0 : -1, Math.min(hits.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      if (at >= limit) more();
      light();
    } else if (e.key === 'Enter' && open()) {
      e.preventDefault(); // Intro elige, no envía el formulario
      if (at >= 0 && hits[at]) set(hits[at][0]);
      hide();
    } else if (e.key === 'Escape' && open()) {
      e.preventDefault(); e.stopPropagation();
      hide();
    } else if (e.key === 'Tab' && open() && at >= 0 && input.value.trim() && !byKey.has(norm(input.value))) {
      set(hits[at][0]); // salir con Tab tras escribir parte del nombre se queda con la opción marcada
    }
  });
  // El campo no pierde el foco al pulsar una opción o la barra de desplazamiento
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('scroll', () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 200) more(); }, { passive: true });
  list.addEventListener('click', (e) => {
    const o = e.target.closest('.sel__opt');
    if (!o) return;
    set(hits[Number(o.dataset.i)][0]);
    hide();
  });
  list.addEventListener('pointermove', (e) => { const o = e.target.closest('.sel__opt'); if (o && Number(o.dataset.i) !== at) { at = Number(o.dataset.i); light(); } });
  addEventListener('resize', () => open() && place());
  addEventListener('scroll', (e) => { if (open() && !list.contains(e.target)) place(); }, true);
  // El valor también cambia por código (al abrir otra referencia, al vaciar el formulario): se revalida
  const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', { configurable: true, get: () => d.get.call(input), set: (v) => { d.set.call(input, v); check(); } });
  input.form?.addEventListener('reset', () => setTimeout(check));
  check();
  if (document.activeElement === input) show(); // el listado ha llegado con el campo ya en uso
}
