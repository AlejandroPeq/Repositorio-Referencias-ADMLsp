// Áreas de texto que se ajustan solas a su contenido: crecen y encogen con una transición, sin tirador ni
// barra de desplazamiento. Un hilo de luz en el borde inferior muestra cuánto del límite del campo (maxlength,
// la longitud que tiene en el servicio) se lleva gastado; al escribir, un contador dice palabras y margen.
// La altura se mide en una copia oculta: medir en el propio campo obligaría a encogerlo y la página saltaría.

const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariationSettings', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textTransform', 'textIndent', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];
const MIN_ROWS = 2;
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
let probe = null;

// Alto que necesita un texto con el ancho y la letra del campo (sin bordes)
function measure(el, text) {
  if (!probe) {
    probe = Object.assign(document.createElement('textarea'), { tabIndex: -1, rows: 1 });
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;top:0;left:-9999px;height:0;min-height:0;border:0;overflow:hidden;visibility:hidden;resize:none;box-sizing:border-box';
    document.body.append(probe);
  }
  const cs = getComputedStyle(el);
  for (const k of COPY) probe.style[k] = cs[k];
  probe.style.width = `${el.clientWidth}px`;
  probe.value = text;
  const min = MIN_ROWS * (parseFloat(cs.lineHeight) || 24) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  return { need: probe.scrollHeight, min };
}

/**
 * Activa el ajuste en las áreas de texto de root. floor() da la altura de pantalla a partir de la cual algo
 * tapa la página (una barra fija). Devuelve sync(): hay que llamarla si los valores cambian por código o si
 * un campo que estaba oculto pasa a verse; solo vuelve a medir los que han cambiado.
 */
export function growAreas(root, { floor = () => innerHeight } = {}) {
  const areas = [...root.querySelectorAll('textarea')];
  const state = new Map(areas.map((el) => [el, { text: null, width: 0, height: 0 }]));

  function gauge(el) {
    const max = el.maxLength > 0 ? el.maxLength : 0, n = el.value.length, left = max - n;
    const words = (el.value.match(/\S+/g) || []).length;
    el.style.setProperty('--fill', max ? Math.min(1, n / max).toFixed(4) : 0);
    const near = max > 0 && n / max >= 0.9;
    el.classList.toggle('is-near', near);
    const say = state.get(el).say;
    say.classList.toggle('is-near', near);
    say.innerHTML = `<span>${nf.format(words)} ${words === 1 ? 'palabra' : 'palabras'}</span>${max ? `<b>${left <= 0 ? 'Límite alcanzado' : `${left === 1 ? 'queda' : 'quedan'} ${nf.format(left)}`}</b>` : ''}`;
  }
  function fit(el) {
    const st = state.get(el), width = el.clientWidth;
    if (!width || (st.text === el.value && st.width === width)) return;
    const still = st.width !== width; // la primera vez y al cambiar de ancho, sin transición
    if (st.text !== el.value) gauge(el);
    st.text = el.value;
    st.width = width;
    const { need, min } = measure(el, el.value);
    const height = Math.ceil(Math.max(need, min)) + el.offsetHeight - el.clientHeight;
    if (height === st.height) return;
    st.height = height;
    if (still) el.style.transition = 'none';
    el.style.height = `${height}px`;
    if (still) { void el.offsetHeight; el.style.transition = ''; }
    el.scrollTop = 0;
  }
  // Al crecer, la línea que se escribe no debe quedar debajo de la barra fija
  function follow(el) {
    const { need } = measure(el, el.value.slice(0, el.selectionEnd));
    const over = el.getBoundingClientRect().top + need - floor() + 8;
    if (over > 0) scrollBy(0, over);
  }

  const ro = new ResizeObserver((list) => requestAnimationFrame(() => list.forEach((x) => fit(x.target))));
  for (const el of areas) {
    const say = Object.assign(document.createElement('small'), { className: 'grow__n mono' });
    say.setAttribute('aria-hidden', 'true');
    el.after(say);
    state.get(el).say = say;
    el.classList.add('is-grow');
    el.addEventListener('input', (e) => { fit(el); if (e.isTrusted) follow(el); });
    // Y otra vez con el alto definitivo: al final de la página no había sitio para desplazarse hasta que creciera
    el.addEventListener('transitionend', (e) => { if (e.propertyName === 'height' && document.activeElement === el) follow(el); });
    ro.observe(el);
  }
  document.fonts?.ready.then(() => { state.forEach((st) => { st.width = 0; }); areas.forEach(fit); });
  return () => areas.forEach(fit);
}
