// Listas acotadas: una lista que crece con cada referencia enseña por defecto las primeras filas y,
// debajo, botones para cargar unas pocas más, verlas todas o volver al tamaño inicial.
// Las filas ocultas por un buscador (atributo hidden) no cuentan; las que sobran se retiran con .is-capped.
const fmt = (n) => new Intl.NumberFormat('es-ES', { useGrouping: 'always' }).format(n);

/**
 * @param {Element} el     contenedor estable de la lista (el botón de pie se coloca tras la última fila)
 * @param {string}  sel    selector de las filas dentro de el
 * @param {object}  opts   size: filas iniciales y de cada tanda; state: {n} si quien llama quiere conservarlo
 */
export function cap(el, sel, { size = 10, state } = {}) {
  if (!el) return;
  const st = state || el._cap || (el._cap = { n: size });
  if (!st.n) st.n = size;
  el.querySelectorAll('.is-capped').forEach((r) => r.classList.remove('is-capped'));
  el.querySelectorAll('.cap').forEach((f) => f.remove());
  const rows = [...el.querySelectorAll(sel)].filter((r) => !r.hidden);
  if (rows.length <= size) return;
  const shown = Math.min(st.n, rows.length);
  rows.forEach((r, i) => r.classList.toggle('is-capped', i >= shown));
  const foot = document.createElement('div');
  foot.className = 'cap mono';
  foot.innerHTML = `<span>${fmt(shown)} de ${fmt(rows.length)}</span>
    ${shown < rows.length ? `<button type="button" class="chip" data-cap="more">Ver ${fmt(Math.min(size, rows.length - shown))} más</button><button type="button" class="chip" data-cap="all">Ver todas</button>` : ''}
    ${shown > size ? '<button type="button" class="chip" data-cap="less">Ver menos</button>' : ''}`;
  foot.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cap]');
    if (!b) return;
    st.n = b.dataset.cap === 'more' ? shown + size : b.dataset.cap === 'all' ? Infinity : size;
    cap(el, sel, { size, state: st });
  });
  rows[rows.length - 1].after(foot);
}
