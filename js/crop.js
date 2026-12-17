// Recorte opcional de las imágenes que se van a subir (Editor → paso de imágenes y vídeos).
// Solo elige el encuadre: devuelve un rectángulo en píxeles de la imagen original y js/imgopt.js lo aplica al
// preparar el fichero. La original no se toca, así que el recorte se puede rehacer o quitar hasta guardar.
//  · Se dibuja arrastrando sobre la imagen, se mueve por dentro y se ajusta por los tiradores.
//  · Con teclado: flechas para mover el marco o el tirador que tenga el foco (Mayús, pasos grandes).
//  · Con varias imágenes, se pasa de una a otra sin cerrar y se aplican todas a la vez.
import { esc, fmt } from './app.js';

/** Imágenes que se pueden recortar: GIF (pueden ser animados) y SVG se suben siempre enteros. */
export const canCrop = (file) => /^image\//.test(file.type) && !/^image\/(gif|svg\+xml)$/i.test(file.type);

const RATIOS = [['Libre', 0], ['Original', -1], ['16:9', 16 / 9], ['4:3', 4 / 3], ['1:1', 1]];
const HANDLES = [['nw', -1, -1, 'Esquina superior izquierda'], ['n', 0, -1, 'Borde superior'], ['ne', 1, -1, 'Esquina superior derecha'], ['e', 1, 0, 'Borde derecho'], ['se', 1, 1, 'Esquina inferior derecha'], ['s', 0, 1, 'Borde inferior'], ['sw', -1, 1, 'Esquina inferior izquierda'], ['w', -1, 0, 'Borde izquierdo']];
const SMALL = 800; // px de lado mayor por debajo de los que se avisa: en la ficha se vería borrosa
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Abre el recorte. list: [{file, crop}] (crop: recorte previo o null); start: imagen por la que se empieza.
 * Devuelve una lista paralela de recortes ({x, y, w, h} en píxeles, o null si va entera), o null si se cancela.
 */
export function cropImages(list, start = 0) {
  const items = list.map(({ file, crop }) => ({ file, url: URL.createObjectURL(file), was: crop || null, sel: crop ? { ...crop } : null, ratio: 0, W: 0, H: 0, bad: false }));
  let k = clamp(start, 0, items.length - 1), it = items[k], drag = null, result = null;

  const dlg = document.createElement('dialog');
  dlg.className = 'crop';
  dlg.setAttribute('aria-labelledby', 'cropTitle');
  dlg.innerHTML = `
    <header class="crop__head">
      <div><h2 id="cropTitle">Recortar ${items.length > 1 ? 'imágenes' : 'imagen'}</h2><p class="mono" data-name></p></div>
      <button type="button" class="crop__x" data-act="cancel" aria-label="Cerrar sin recortar" title="Cerrar sin recortar">✕</button>
    </header>
    <div class="crop__stage">
      <div class="crop__pic" hidden>
        <img alt="" draggable="false">
        <div class="crop__veil" aria-hidden="true"><i></i></div>
        <div class="crop__frame" tabindex="0" role="group" aria-label="Marco del recorte: muévelo con las flechas">
          <span class="crop__grid" aria-hidden="true"></span>
          ${HANDLES.map(([id, , , label]) => `<button type="button" class="crop__h" data-h="${id}" aria-label="${label}: ajusta con las flechas"></button>`).join('')}
        </div>
      </div>
      <p class="crop__bad" hidden>Este navegador no puede abrir esta imagen, así que no se puede recortar. Se subirá entera.</p>
    </div>
    ${items.length > 1 ? `<div class="crop__rail" role="group" aria-label="Imágenes por subir">${items.map((x, i) => `<button type="button" data-k="${i}" aria-label="${esc(x.file.name)}" title="${esc(x.file.name)}"><img src="${x.url}" alt=""></button>`).join('')}</div>` : ''}
    <footer class="crop__foot">
      <div class="crop__ratios" role="group" aria-label="Proporción">${RATIOS.map(([t], i) => `<button type="button" class="chip" data-r="${i}">${t}</button>`).join('')}</div>
      <p class="crop__say mono" role="status"></p>
      <div class="crop__acts">
        <button type="button" class="btn btn--small btn--ghost" data-act="reset">Imagen entera</button>
        <button type="button" class="btn btn--small btn--ghost" data-act="cancel">Cancelar</button>
        <button type="button" class="btn btn--small btn--accent" data-act="ok">Aplicar recorte</button>
      </div>
    </footer>`;
  const q = (s) => dlg.querySelector(s), qq = (s) => [...dlg.querySelectorAll(s)];
  const stage = q('.crop__stage'), pic = q('.crop__pic'), img = q('.crop__pic > img'), frame = q('.crop__frame'), say = q('.crop__say');

  const full = (x) => !x.sel || (x.sel.x < 1 && x.sel.y < 1 && x.sel.w > x.W - 1.5 && x.sel.h > x.H - 1.5);
  const ratioOf = (x) => (x.ratio === -1 ? x.W / x.H : x.ratio); // 0: libre
  // Recorte final en píxeles enteros, o null si es la imagen entera
  const final = (x) => {
    if (!x.W) return x.was; // no se ha llegado a abrir
    if (full(x)) return null;
    const px = Math.round(clamp(x.sel.x, 0, x.W - 1)), py = Math.round(clamp(x.sel.y, 0, x.H - 1));
    return { x: px, y: py, w: clamp(Math.round(x.sel.w), 1, x.W - px), h: clamp(Math.round(x.sel.h), 1, x.H - py) };
  };
  const same = (a, b) => (!a && !b) || Boolean(a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

  // La imagen ocupa lo que cabe en el hueco; el marco va en porcentajes y la sigue solo
  function layout() {
    if (!it.W || !stage.clientWidth) return;
    const cs = getComputedStyle(stage), bw = stage.clientWidth - parseFloat(cs.paddingLeft) * 2, bh = stage.clientHeight - parseFloat(cs.paddingTop) * 2;
    const s = Math.min(bw / it.W, bh / it.H, 2);
    pic.style.width = `${it.W * s}px`;
    pic.style.height = `${it.H * s}px`;
  }
  function paint() {
    const changed = items.filter((x) => !same(final(x), x.was)).length, cropped = items.filter((x) => final(x)).length;
    q('[data-act="ok"]').disabled = !changed;
    q('[data-act="ok"]').textContent = cropped > 1 ? `Aplicar ${cropped} recortes` : changed && !cropped ? 'Usar entera' : 'Aplicar recorte';
    qq('.crop__rail button').forEach((b, i) => { b.setAttribute('aria-current', String(i === k)); b.classList.toggle('is-cut', Boolean(final(items[i]))); });
    qq('[data-r]').forEach((b) => { b.setAttribute('aria-pressed', String(RATIOS[b.dataset.r][1] === it.ratio)); b.disabled = !it.W; });
    q('[data-act="reset"]').disabled = !it.W || (full(it) && !it.ratio);
    if (!it.W) { say.textContent = ''; return; }
    const { x, y, w, h } = it.sel;
    Object.entries({ x: x / it.W, y: y / it.H, w: w / it.W, h: h / it.H }).forEach(([n, v]) => pic.style.setProperty(`--${n}`, `${(v * 100).toFixed(4)}%`));
    pic.classList.toggle('is-full', full(it));
    pic.classList.toggle('is-locked', Boolean(it.ratio)); // con proporción fija, solo las esquinas
    const c = final(it), size = `${fmt(c?.w ?? it.W)} × ${fmt(c?.h ?? it.H)} px`;
    say.textContent = !c ? `Entera · ${size}` : Math.max(c.w, c.h) < SMALL ? `${size} · pequeña: puede verse borrosa` : size;
    say.classList.toggle('is-low', Boolean(c) && Math.max(c.w, c.h) < SMALL);
  }
  function open(i) {
    k = i; it = items[i]; drag = null;
    pic.classList.remove('is-drag');
    q('[data-name]').textContent = items.length > 1 ? `${i + 1} de ${items.length} · ${it.file.name}` : it.file.name;
    q('.crop__bad').hidden = !it.bad;
    pic.hidden = true;
    img.src = it.url;
    qq('.crop__rail button')[i]?.scrollIntoView({ block: 'nearest', inline: 'center' });
    paint();
  }
  img.addEventListener('load', () => {
    it.W = img.naturalWidth; it.H = img.naturalHeight;
    it.sel ||= { x: 0, y: 0, w: it.W, h: it.H };
    pic.hidden = false;
    layout(); paint();
  });
  img.addEventListener('error', () => { it.bad = true; q('.crop__bad').hidden = false; paint(); });

  // Marco entre un punto fijo (ax, ay) y el puntero, dentro de la imagen y con la proporción elegida
  function span(ax, ay, px, py) {
    const r = ratioOf(it), min = Math.min(24, it.W, it.H), sx = px < ax ? -1 : 1, sy = py < ay ? -1 : 1;
    const mw = sx > 0 ? it.W - ax : ax, mh = sy > 0 ? it.H - ay : ay;
    let w = clamp(Math.abs(px - ax), Math.min(min, mw), mw), h = clamp(Math.abs(py - ay), Math.min(min, mh), mh);
    if (r) { w = Math.min(Math.max(w, h * r), mw, mh * r); h = w / r; }
    it.sel = { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
  }
  // Lleva un tirador a (px, py): el lado o la esquina contraria no se mueve
  function pull(hx, hy, s, px, py) {
    if (hx && hy) { span(hx > 0 ? s.x : s.x + s.w, hy > 0 ? s.y : s.y + s.h, px, py); return; }
    const min = Math.min(24, it.W, it.H), n = { ...s };
    if (hx > 0) n.w = clamp(px - s.x, Math.min(min, it.W - s.x), it.W - s.x);
    if (hx < 0) { n.x = clamp(px, 0, Math.max(0, s.x + s.w - min)); n.w = s.x + s.w - n.x; }
    if (hy > 0) n.h = clamp(py - s.y, Math.min(min, it.H - s.y), it.H - s.y);
    if (hy < 0) { n.y = clamp(py, 0, Math.max(0, s.y + s.h - min)); n.h = s.y + s.h - n.y; }
    it.sel = n;
  }
  const move = (s, dx, dy) => { it.sel = { ...s, x: clamp(s.x + dx, 0, it.W - s.w), y: clamp(s.y + dy, 0, it.H - s.h) }; };
  const at = (e) => { const b = pic.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * it.W, (e.clientY - b.top) / b.height * it.H]; };

  stage.addEventListener('pointerdown', (e) => {
    if (e.button || drag || pic.hidden) return;
    const [x, y] = at(e), h = e.target.closest('[data-h]'), s = { ...it.sel };
    if (h) {
      const [, hx, hy] = HANDLES.find((d) => d[0] === h.dataset.h);
      const gx = hx > 0 ? s.x + s.w : s.x, gy = hy > 0 ? s.y + s.h : s.y;
      drag = { s, go: (px, py) => pull(hx, hy, s, px - x + gx, py - y + gy) };
    } else if (e.target.closest('.crop__frame') && !full(it)) drag = { s, go: (px, py) => move(s, px - x, py - y) };
    else {
      const ax = clamp(x, 0, it.W), ay = clamp(y, 0, it.H), slack = 8 * it.W / pic.clientWidth; // un clic suelto no borra el marco
      drag = { s, go: (px, py) => { if (Math.hypot(px - x, py - y) < slack) it.sel = { ...s }; else span(ax, ay, clamp(px, 0, it.W), clamp(py, 0, it.H)); } };
    }
    drag.id = e.pointerId;
    e.preventDefault();
    (h || frame).focus({ preventScroll: true });
    stage.setPointerCapture(e.pointerId);
    pic.classList.add('is-drag');
  });
  const drop = (e) => { if (drag?.id !== e.pointerId) return; if (e.type === 'pointercancel') it.sel = drag.s; drag = null; pic.classList.remove('is-drag'); paint(); };
  // Si se suelta fuera de la ventana puede no llegar el pointerup: sin botón pulsado o sin captura, el arrastre acaba
  stage.addEventListener('pointermove', (e) => { if (drag?.id !== e.pointerId) return; if (!e.buttons) { drop(e); return; } drag.go(...at(e)); paint(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => stage.addEventListener(ev, drop));

  frame.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || drag) return;
    e.preventDefault();
    const step = Math.max(1, Math.round(Math.max(it.W, it.H) * (e.shiftKey ? 0.05 : 0.005))), s = { ...it.sel }, h = e.target.closest('[data-h]');
    if (!h) move(s, d[0] * step, d[1] * step);
    else {
      const [, hx, hy] = HANDLES.find((x) => x[0] === h.dataset.h), r = ratioOf(it);
      let gx = hx > 0 ? s.x + s.w : s.x, gy = hy > 0 ? s.y + s.h : s.y;
      if (r && hx && hy) { const g = d[0] ? d[0] * hx * step : d[1] * hy * step * r; gx += hx * g; gy += hy * g / r; } // la flecha mueve toda la esquina
      else { gx += d[0] * step; gy += d[1] * step; }
      pull(hx, hy, s, gx, gy);
    }
    paint();
  });

  function setRatio(v) {
    it.ratio = v;
    const r = ratioOf(it);
    if (r) { // el mayor marco de esa proporción que conserva el centro y el tamaño de lo elegido
      const s = it.sel, w = Math.min(Math.max(s.w, s.h * r), it.W, it.H * r), h = w / r;
      it.sel = { w, h, x: clamp(s.x + s.w / 2 - w / 2, 0, it.W - w), y: clamp(s.y + s.h / 2 - h / 2, 0, it.H - h) };
    }
    paint();
  }

  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.k !== undefined) open(Number(b.dataset.k));
    else if (b.dataset.r !== undefined) setRatio(RATIOS[b.dataset.r][1]);
    else if (b.dataset.act === 'reset') { it.ratio = 0; it.sel = { x: 0, y: 0, w: it.W, h: it.H }; paint(); } else if (b.dataset.act === 'cancel') dlg.close();
    else if (b.dataset.act === 'ok') { result = items.map(final); dlg.close(); }
  });

  document.body.append(dlg);
  const ro = new ResizeObserver(layout);
  ro.observe(stage);
  dlg.showModal();
  open(k);
  img.addEventListener('load', () => frame.focus({ preventScroll: true }), { once: true }); // hasta entonces el marco no se ve
  return new Promise((done) => dlg.addEventListener('close', () => {
    ro.disconnect();
    dlg.remove();
    items.forEach((x) => URL.revokeObjectURL(x.url));
    done(result);
  }, { once: true }));
}
