// Paneles flexibles: cada panel de una rejilla (.panels > .panel[id]) se puede estrechar o ensanchar,
// contraer a su cabecera, ocultar o ampliar a toda la zona de trabajo. La rejilla recoloca el resto
// (grid-auto-flow: dense) y la distribución se recuerda en este navegador.
const COLS = 12;
const STEPS = [4, 6, 8, 12];
const ICON = {
  less: '<path d="M4 12h5M9 12l-2.5-2.5M9 12l-2.5 2.5M20 12h-5M15 12l2.5-2.5M15 12l2.5 2.5"/>',
  more: '<path d="M9 12H3M3 12l2.5-2.5M3 12l2.5 2.5M15 12h6M21 12l-2.5-2.5M21 12l-2.5 2.5"/>',
  fold: '<path d="M6 14.5l6-6 6 6"/>',
  max: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
  min: '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>',
  hide: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

/**
 * @param {Element} root   contenedor con una o varias rejillas .panels
 * @param {string}  key    clave de localStorage donde se guarda la distribución
 * @param {() => number} top  borde inferior (px desde arriba de la ventana) de lo que debe quedar visible al ampliar
 * @param {() => void} before  se llama justo antes de medir, con el panel ya fuera del flujo (p. ej. para recolocar la página)
 */
export function flexPanels(root, { key = 'panels.layout', top = () => 0, before } = {}) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { saved = {}; }
  const store = () => { try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* sin almacenamiento: vale solo para esta visita */ } };
  const panels = [...root.querySelectorAll('.panels > .panel[id]')];
  const base = new Map(panels.map((p) => [p.id, Number((/panel--w(\d+)/.exec(p.className) || [])[1]) || 6]));
  const stepsOf = (p) => [...new Set([...STEPS, base.get(p.id)])].sort((a, b) => a - b);
  const state = (p) => ({ w: base.get(p.id), c: false, h: false, ...(saved[p.id] || {}) });
  const title = (p) => p.querySelector('h2')?.textContent.trim() || p.id;
  let maxed = null;

  const apply = (p) => {
    const s = state(p), steps = stepsOf(p);
    p.style.setProperty('--w', Math.min(COLS, s.w));
    p.classList.toggle('is-flex', true);
    p.classList.toggle('is-collapsed', s.c);
    p.classList.toggle('is-off', s.h);
    const ctl = p.querySelector('.panel__ctl');
    ctl.querySelector('[data-do="less"]').disabled = s.w <= steps[0];
    ctl.querySelector('[data-do="more"]').disabled = s.w >= steps[steps.length - 1];
    const fold = ctl.querySelector('[data-do="fold"]');
    fold.setAttribute('aria-expanded', String(!s.c));
    fold.title = s.c ? 'Desplegar' : 'Contraer';
  };
  const set = (p, patch) => {
    const next = { ...state(p), ...patch };
    if (next.w === base.get(p.id) && !next.c && !next.h) delete saved[p.id]; else saved[p.id] = { w: next.w, c: next.c, h: next.h };
    store();
    apply(p);
    bars();
    fit();
  };

  // Filas completas: cuando un panel se oculta por falta de datos (o lo oculta el usuario), el hueco que deja
  // en su fila lo ocupa el panel más ancho de esa fila. Los que el usuario ha redimensionado no se tocan.
  let queued = 0;
  function fit() {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() => grids.forEach((g) => {
      const left = panels.filter((p) => p.parentElement === g && !p.hidden && !state(p).h);
      left.forEach((p) => p.style.removeProperty('--fit'));
      while (left.length) {
        // Misma colocación que la rejilla (grid-auto-flow: dense): la fila toma, en orden, los que caben
        const row = [];
        let used = 0;
        for (let i = 0; i < left.length && used < COLS;) {
          const w = Math.min(COLS, state(left[i]).w);
          if (used + w <= COLS) { row.push(left.splice(i, 1)[0]); used += w; } else i++;
        }
        const free = row.filter((p) => !saved[p.id]);
        if (used < COLS && free.length) {
          const wide = free.reduce((a, b) => (state(b).w >= state(a).w ? b : a));
          wide.style.setProperty('--fit', state(wide).w + COLS - used);
        }
      }
    }));
  }

  // Barra de cada pestaña: qué paneles están ocultos (para recuperarlos) y volver a la distribución original
  const grids = [...root.querySelectorAll('.panels')];
  grids.forEach((g) => { if (!g.previousElementSibling?.classList.contains('panels__bar')) g.insertAdjacentHTML('beforebegin', '<div class="panels__bar mono" hidden></div>'); });
  function bars() {
    grids.forEach((g) => {
      const bar = g.previousElementSibling, mine = panels.filter((p) => p.parentElement === g);
      const off = mine.filter((p) => state(p).h), changed = mine.some((p) => saved[p.id]);
      bar.hidden = !changed;
      bar.innerHTML = `${off.length ? `<span>Ocultos</span>${off.map((p) => `<button type="button" class="chip" data-show="${p.id}" title="Volver a mostrar">${title(p)} <b>+</b></button>`).join('')}` : '<span>Distribución personalizada</span>'}
        <button type="button" class="panels__reset" data-reset>Restablecer</button>`;
    });
  }
  root.addEventListener('click', (e) => {
    const show = e.target.closest('[data-show]'), reset = e.target.closest('[data-reset]');
    if (show) set(root.querySelector(`#${CSS.escape(show.dataset.show)}`), { h: false });
    if (reset) {
      const g = reset.closest('.panels__bar').nextElementSibling;
      panels.filter((p) => p.parentElement === g).forEach((p) => { delete saved[p.id]; apply(p); });
      store();
      bars();
      fit();
    }
  });

  // Ampliar: el panel ocupa toda la zona bajo la navegación y la barra de filtros
  const place = () => { if (maxed) maxed.style.setProperty('--top', `${Math.round(top())}px`); };
  const unmax = () => {
    if (!maxed) return;
    const p = maxed;
    maxed = null;
    p.classList.remove('is-max');
    document.body.classList.remove('has-max');
    const b = p.querySelector('[data-do="max"]');
    b.innerHTML = svg('max');
    b.title = 'Ampliar';
    b.setAttribute('aria-pressed', 'false');
    p.scrollIntoView({ block: 'nearest' });
    p.dispatchEvent(new CustomEvent('panelresize', { bubbles: true }));
  };
  const max = (p) => {
    if (maxed === p) { unmax(); return; }
    unmax();
    maxed = p;
    p.classList.add('is-max');
    document.body.classList.add('has-max');
    before?.();
    place();
    const b = p.querySelector('[data-do="max"]');
    b.innerHTML = svg('min');
    b.title = 'Volver a su tamaño';
    b.setAttribute('aria-pressed', 'true');
    p.dispatchEvent(new CustomEvent('panelresize', { bubbles: true }));
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && maxed) unmax(); });
  addEventListener('resize', place);

  panels.forEach((p) => {
    const head = p.querySelector('.panel__head');
    if (!head || head.querySelector('.panel__ctl')) return;
    const ctl = document.createElement('span');
    ctl.className = 'panel__ctl';
    ctl.innerHTML = `
      <button type="button" data-do="less" title="Estrechar">${svg('less')}</button>
      <button type="button" data-do="more" title="Ensanchar">${svg('more')}</button>
      <button type="button" data-do="fold" title="Contraer" aria-expanded="true">${svg('fold')}</button>
      <button type="button" data-do="max" title="Ampliar" aria-pressed="false">${svg('max')}</button>
      <button type="button" data-do="hide" title="Ocultar este panel">${svg('hide')}</button>`;
    head.insertBefore(ctl, head.querySelector('.panel__png'));
    ctl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const s = state(p), steps = stepsOf(p), i = steps.findIndex((w) => w >= s.w);
      if (b.dataset.do === 'less') set(p, { w: steps[Math.max(0, i - 1)] });
      else if (b.dataset.do === 'more') set(p, { w: steps[Math.min(steps.length - 1, (steps[i] === s.w ? i : i - 1) + 1)] });
      else if (b.dataset.do === 'fold') set(p, { c: !s.c });
      else if (b.dataset.do === 'hide') { if (maxed === p) unmax(); set(p, { h: true }); }
      else if (b.dataset.do === 'max') max(p);
    });
    apply(p);
  });
  bars();
  // Los gráficos sin datos se ocultan con el atributo hidden: al cambiar, se recolocan las filas
  new MutationObserver(fit).observe(root, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  fit();
  return { unmax };
}
