// Desplegable propio para cualquier <select> del sitio. El <select> nativo se conserva (invisible)
// como fuente de verdad: el resto del código sigue leyendo su value y escuchando su evento change.
// La lista se abre en la capa superior del navegador (popover), así que nunca queda recortada.
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let uid = 0;

function enhance(sel) {
  if (sel.dataset.ui || sel.multiple || sel.size > 1) return;
  sel.dataset.ui = '1';

  const wrap = document.createElement('span');
  wrap.className = 'sel';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `${sel.className} sel__btn`;
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
  const list = document.createElement('div');
  list.className = 'sel__list';
  list.id = `sel-list-${++uid}`;
  list.popover = 'auto';
  list.setAttribute('role', 'listbox');
  btn.popoverTargetElement = list;

  sel.before(wrap);
  wrap.append(btn, sel);
  // Dentro de una ventana modal la lista va en la propia ventana: lo que queda fuera no se puede pulsar
  (sel.closest('dialog') || document.body).append(list);
  sel.classList.add('sel__native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');

  const sync = () => {
    btn.innerHTML = `<span>${esc(sel.selectedOptions[0]?.textContent ?? '') || '&nbsp;'}</span>`;
    btn.disabled = sel.disabled;
  };
  const opts = () => [...list.querySelectorAll('.sel__opt:not([disabled])')];

  const place = () => {
    const r = btn.getBoundingClientRect(), cs = getComputedStyle(btn);
    Object.assign(list.style, { font: cs.font, letterSpacing: cs.letterSpacing, textTransform: cs.textTransform, minWidth: `${r.width}px` });
    const below = innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < 180 && above > below;
    list.style.maxHeight = `${Math.max(120, Math.min(360, up ? above : below))}px`;
    list.style.left = `${Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8))}px`;
    list.style.top = up ? `${Math.max(8, r.top - list.offsetHeight - 6)}px` : `${r.bottom + 6}px`;
  };

  list.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    if (!sel.isConnected) { e.preventDefault(); list.remove(); return; }
    list.innerHTML = [...sel.options].map((o, i) =>
      `<button type="button" role="option" class="sel__opt" data-i="${i}" aria-selected="${o.selected}"${o.disabled ? ' disabled' : ''}>${esc(o.textContent)}</button>`).join('');
  });
  list.addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    btn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    place();
    place(); // la segunda pasada ya conoce el alto real de la lista
    (list.querySelector('[aria-selected="true"]:not([disabled])') || opts()[0])?.focus({ preventScroll: true });
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  });

  const choose = (i) => {
    list.hidePopover();
    btn.focus();
    if (i === sel.selectedIndex) return;
    sel.selectedIndex = i;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  list.addEventListener('click', (e) => {
    const o = e.target.closest('.sel__opt');
    if (o) choose(Number(o.dataset.i));
  });

  let typed = '', typedAt = 0;
  list.addEventListener('keydown', (e) => {
    const all = opts(), k = all.indexOf(document.activeElement);
    const move = (n) => { e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, n))]?.focus(); };
    if (e.key === 'ArrowDown') move(k + 1);
    else if (e.key === 'ArrowUp') move(k - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(all.length - 1);
    else if (e.key === 'Tab') { e.preventDefault(); list.hidePopover(); btn.focus(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && e.key !== ' ') {
      // Escribir salta a la opción que empieza por esas letras
      typed = (performance.now() - typedAt > 700 ? '' : typed) + e.key.toLowerCase();
      typedAt = performance.now();
      all.find((o) => o.textContent.trim().toLowerCase().startsWith(typed))?.focus();
    }
  });
  btn.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.matches(':popover-open')) { e.preventDefault(); list.showPopover(); }
  });
  sel.addEventListener('focus', () => btn.focus());

  // El valor puede cambiar por código (sin evento): se intercepta para mantener el texto al día.
  for (const prop of ['value', 'selectedIndex']) {
    const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
    Object.defineProperty(sel, prop, { configurable: true, get: () => d.get.call(sel), set: (v) => { d.set.call(sel, v); sync(); } });
  }
  new MutationObserver(sync).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
  sel.addEventListener('change', sync);
  sel.form?.addEventListener('reset', () => setTimeout(sync));
  sync();
}

/** Convierte todos los <select> presentes y los que se añadan después. */
export function selects() {
  if (!('popover' in HTMLElement.prototype)) return; // sin popover se queda el <select> nativo
  const scan = (root) => {
    if (root.nodeType !== 1) return;
    if (root.matches('select')) enhance(root);
    root.querySelectorAll('select').forEach(enhance);
  };
  scan(document.body);
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
  const close = (e) => { if (!e.target.closest?.('.sel__list')) document.querySelectorAll('.sel__list:popover-open').forEach((l) => l.hidePopover()); };
  addEventListener('scroll', close, { capture: true, passive: true });
  addEventListener('resize', close);
}
