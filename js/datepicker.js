// Calendario propio para las casillas de fecha (<input type="date">). El desplegable nativo del
// navegador no admite estilos, así que se sustituye por un panel con la estética del sitio. La casilla
// sigue siendo la nativa: se puede escribir la fecha a mano y su valor (aaaa-mm-dd) es el de siempre.
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };

let pop = null, target = null, view = null, mode = 'days';

function build(locale) {
  const monthName = new Intl.DateTimeFormat(locale, { month: 'long' });
  const monthShort = new Intl.DateTimeFormat(locale, { month: 'short' });
  const long = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  // Lunes primero: el 1 de enero de 2024 fue lunes
  const week = Array.from({ length: 7 }, (_, k) => new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + k)).toUpperCase());
  pop = document.createElement('div');
  pop.className = 'cal';
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Elegir fecha');
  document.body.append(pop);

  const draw = () => {
    const today = new Date(), picked = parse(target.value);
    const y = view.getFullYear(), m = view.getMonth();
    const same = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    let body = '';
    if (mode === 'days') {
      const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7;
      const cells = Array.from({ length: 42 }, (_, k) => new Date(y, m, 1 - lead + k));
      body = `<div class="cal__week mono" aria-hidden="true">${week.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="cal__days">${cells.map((d) => `<button type="button" data-day="${iso(d)}" aria-label="${long.format(d)}" class="${d.getMonth() !== m ? 'is-out' : ''}${same(d, today) ? ' is-today' : ''}${same(d, picked) ? ' is-on' : ''}"${same(d, picked) ? ' aria-current="date"' : ''}>${d.getDate()}</button>`).join('')}</div>`;
    } else if (mode === 'months') {
      body = `<div class="cal__grid">${Array.from({ length: 12 }, (_, k) => `<button type="button" data-month="${k}" class="${picked && picked.getFullYear() === y && picked.getMonth() === k ? 'is-on' : ''}${today.getFullYear() === y && today.getMonth() === k ? ' is-today' : ''}">${monthShort.format(new Date(y, k, 1)).replace('.', '')}</button>`).join('')}</div>`;
    } else {
      const from = y - (y % 12);
      body = `<div class="cal__grid">${Array.from({ length: 12 }, (_, k) => `<button type="button" data-year="${from + k}" class="${picked && picked.getFullYear() === from + k ? 'is-on' : ''}${today.getFullYear() === from + k ? ' is-today' : ''}">${from + k}</button>`).join('')}</div>`;
    }
    const title = mode === 'days' ? `<b>${monthName.format(view)}</b> ${y}` : mode === 'months' ? `<b>${y}</b>` : `<b>${y - (y % 12)} – ${y - (y % 12) + 11}</b>`;
    pop.innerHTML = `
      <header class="cal__head">
        <button type="button" class="cal__title" data-up aria-label="Cambiar de mes o de año">${title}<i aria-hidden="true"></i></button>
        <span class="cal__nav"><button type="button" data-step="-1" aria-label="Anterior">‹</button><button type="button" data-step="1" aria-label="Siguiente">›</button></span>
      </header>
      <div class="cal__body" data-mode="${mode}">${body}</div>
      <footer class="cal__foot mono"><button type="button" data-clear>Borrar</button><button type="button" data-today>Hoy</button></footer>`;
  };

  const place = () => {
    const r = target.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const below = r.bottom + 8 + h <= innerHeight || r.top < h + 8;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    pop.style.top = `${below ? r.bottom + 8 : r.top - h - 8}px`;
    pop.dataset.side = below ? 'below' : 'above';
  };
  const set = (value) => {
    target.value = value;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };

  pop.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.day) { set(b.dataset.day); close(); target?.focus(); return; }
    if (b.dataset.month !== undefined) { view = new Date(view.getFullYear(), Number(b.dataset.month), 1); mode = 'days'; }
    else if (b.dataset.year !== undefined) { view = new Date(Number(b.dataset.year), view.getMonth(), 1); mode = 'months'; }
    else if (b.dataset.up !== undefined) mode = mode === 'days' ? 'months' : mode === 'months' ? 'years' : 'days';
    else if (b.dataset.step) { const k = Number(b.dataset.step); view = mode === 'days' ? new Date(view.getFullYear(), view.getMonth() + k, 1) : new Date(view.getFullYear() + k * (mode === 'years' ? 12 : 1), view.getMonth(), 1); }
    else if (b.dataset.today !== undefined) { set(iso(new Date())); close(); return; }
    else if (b.dataset.clear !== undefined) { set(''); close(); return; }
    draw();
    place();
  });
  // Se cierra al pulsar fuera, con Escape o al desplazar la página
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.date')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { close(); target?.focus(); } });
  addEventListener('resize', () => { if (!pop.hidden) place(); });
  addEventListener('scroll', () => { if (!pop.hidden) place(); }, true);
  return { draw, place };
}

let api = null;
function close() {
  if (!pop || pop.hidden) return;
  pop.classList.remove('is-in');
  pop.hidden = true;
  target?.closest('.date')?.classList.remove('is-open');
}
function open(input, locale) {
  if (!api) api = build(locale);
  if (target === input && !pop.hidden) { close(); return; }
  close();
  target = input;
  view = parse(input.value) || new Date();
  view = new Date(view.getFullYear(), view.getMonth(), 1);
  mode = 'days';
  api.draw();
  pop.hidden = false;
  api.place();
  input.closest('.date').classList.add('is-open');
  void pop.offsetWidth;
  pop.classList.add('is-in');
}

/** Convierte las casillas de fecha de `root` para que abran el calendario propio. */
export function datePickers(root, { locale = 'es-ES' } = {}) {
  root.querySelectorAll('input[type="date"]').forEach((input) => {
    if (input.closest('.date')) return;
    const box = document.createElement('span');
    box.className = 'date';
    input.replaceWith(box);
    box.append(input);
    box.insertAdjacentHTML('beforeend', '<button type="button" class="date__btn" aria-label="Abrir el calendario"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/></svg></button>');
    box.querySelector('.date__btn').addEventListener('click', () => { if (!input.readOnly && !input.disabled) open(input, locale); });
    // El desplegable nativo no se abre: en su lugar va el propio
    input.addEventListener('click', (e) => e.preventDefault());
    input.addEventListener('keydown', (e) => {
      if (e.key === ' ' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); open(input, locale); }
    });
  });
}
