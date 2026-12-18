// Visor de medios de una referencia: imágenes y vídeos a toda la superficie de la ficha.
//  · Cada referencia empieza rellenando el visor. «Encajar» lo muestra entero y, si el recorte es
//    grande, el botón «Ampliar» (o «Encajar») se enfatiza para invitar a verlo completo. Lo que elija
//    la persona (encajar o rellenar, la lupa) se mantiene al pasar de un adjunto a otro.
//  · Las pestañas separan imágenes y vídeos.
//  · Imágenes: lupa con zoom hacia el cursor y desplazamiento. «Copiar» lleva la imagen al portapapeles.
//  · Vídeos: arrancan solos, en bucle y sin sonido. El botón de abajo a la derecha lo activa sin cortar el vídeo y se
//    mantiene en los demás vídeos de la referencia. Al pulsar el vídeo, se pausa o sigue. La
//    miniatura del vídeo a la vista se despliega en la tira como línea de tiempo: se pulsa o se arrastra para saltar.
//  · Ampliado, «Ocultar controles» (H) deja solo el medio; un botón discreto, H o Escape los devuelven.
import { esc } from './app.js';
import { imageBlob } from './data.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const LABEL = { all: 'Todo', image: 'Imágenes', video: 'Vídeos' };
const FRAMES = 12;
const COPY_MAX = 2560; // lado mayor, en píxeles, de la imagen copiada: nítida en un documento sin hacerlo enorme
const canCopy = Boolean(navigator.clipboard?.write && window.ClipboardItem);

// Los portapapeles solo garantizan PNG: cualquier formato (JPG, WebP, SVG…) se convierte antes de copiar
async function toPng(blob) {
  const img = new Image(), url = URL.createObjectURL(blob);
  try {
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1600, h = img.naturalHeight || 1000, k = Math.min(1, COPY_MAX / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, ko) => { c.toBlob((b) => (b ? ok(b) : ko(new Error('No se pudo convertir la imagen'))), 'image/png'); });
  } finally { URL.revokeObjectURL(url); }
}

export class MediaViewer {
  /**
   * @param {HTMLElement} root
   * @param {{onWide?: () => void}} opts  onWide: se pide ampliar o reducir el visor.
   */
  constructor(root, { onWide } = {}) {
    this.root = root;
    this.onWide = onWide;
    root.classList.add('mv');
    root.tabIndex = 0;
    root.innerHTML = `
      <div class="mv__stage"></div>
      <button type="button" class="mv__arrow mv__arrow--prev" data-step="-1" aria-label="Medio anterior"><i></i></button>
      <button type="button" class="mv__arrow mv__arrow--next" data-step="1" aria-label="Medio siguiente"><i></i></button>
      <p class="mv__hint mono" role="status" aria-hidden="true"></p>
      <div class="mv__top">
        <div class="mv__tabs" role="group" aria-label="Tipo de medio"></div>
        <span class="mv__count mono" aria-live="polite"></span>
        <button type="button" class="mv__tool mv__copy mono" data-act="copy" title="Copiar la imagen para pegarla en un documento o correo (Ctrl+C)" aria-label="Copiar imagen" hidden><span>Copiar</span></button>
        <button type="button" class="mv__tool mono" data-act="fit" title="Ver el medio entero o rellenar el visor (A)">Encajar</button>
        <button type="button" class="mv__tool mono" data-act="zoom" title="Lupa (Z)">Lupa</button>
        <button type="button" class="mv__tool mono" data-act="focus" title="Dejar solo la imagen o el vídeo (H)" hidden>Ocultar controles</button>
        <button type="button" class="mv__tool mono" data-act="wide" title="Ampliar el visor (F)">Ampliar</button>
      </div>
      <button type="button" class="mv__show mono" data-act="focus" title="Mostrar controles (H)" aria-label="Mostrar controles"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg><span>Mostrar controles</span></button>
      <div class="mv__bottom">
        <div class="mv__dock">
          <button type="button" class="mv__pp" data-act="play" aria-label="Reproducir o pausar"><i></i></button>
          <div class="mv__rail" role="group" aria-label="Medios del proyecto"></div>
          <div class="mv__vc" hidden>
            <span class="mv__time mono">0:00 / 0:00</span>
            <button type="button" class="mv__tool mv__mute mono" data-act="mute" title="Activar o quitar el sonido (M)" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="is-off" d="M16 9.5l5 5M21 9.5l-5 5"/><path class="is-onn" d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a7.8 7.8 0 0 1 0 11"/></svg><span>Activar sonido</span></button>
          </div>
        </div>
      </div>`;
    const q = (s) => root.querySelector(s);
    // Línea de tiempo: dentro de la tira, en el sitio de la miniatura del vídeo que se ve (#sync)
    const film = document.createElement('div');
    film.className = 'mv__film';
    Object.entries({ role: 'slider', tabindex: '0', 'aria-label': 'Línea de tiempo del vídeo', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }).forEach(([k, v]) => film.setAttribute(k, v));
    film.innerHTML = '<div class="mv__frames"></div><span class="mv__head" aria-hidden="true"></span><span class="mv__peek mono" aria-hidden="true"></span>';
    Object.assign(this, {
      stage: q('.mv__stage'), tabs: q('.mv__tabs'), count: q('.mv__count'), hint: q('.mv__hint'),
      dock: q('.mv__dock'), ppBtn: q('.mv__pp'), vc: q('.mv__vc'), time: q('.mv__time'), rail: q('.mv__rail'), film,
      frames: film.firstElementChild, peek: film.lastElementChild, fitBtn: q('[data-act="fit"]'), zoomBtn: q('[data-act="zoom"]'),
      muteBtn: q('[data-act="mute"]'), copyBtn: q('[data-act="copy"]'), focusBtn: q('.mv__top [data-act="focus"]'), showBtn: q('.mv__show'),
    });
    this.items = [];
    this.view = [];
    this.slides = [];
    this.filter = 'all';
    this.idx = 0;
    this.fit = false;
    this.isWide = false;
    this.zoom = { on: false, s: 1, x: 0, y: 0 };
    this.sound = false; // sin sonido hasta que se active
    this.strips = new Map(); // url → fotogramas ya generados
    this.drag = null;
    this.wheelAt = 0;
    this.job = 0;

    this.focused = false; // solo el medio, sin controles

    root.addEventListener('click', (e) => this.#click(e));
    const st = this.stage;
    st.addEventListener('pointerdown', (e) => this.#down(e));
    st.addEventListener('pointermove', (e) => this.#move(e));
    st.addEventListener('pointerup', (e) => this.#up(e));
    st.addEventListener('pointercancel', () => { this.drag = null; });
    st.addEventListener('wheel', (e) => this.#wheel(e), { passive: false });
    st.addEventListener('dragstart', (e) => e.preventDefault());

    // Tira de fotogramas: pulsar o arrastrar salta en el vídeo
    const seekTo = (e) => {
      const v = this.video();
      const r = this.film.getBoundingClientRect();
      const k = clamp((e.clientX - r.left) / r.width, 0, 1);
      this.peek.style.left = `${k * 100}%`;
      this.peek.textContent = clock(k * (v?.duration || 0));
      if (v && Number.isFinite(v.duration) && e.buttons & 1) v.currentTime = k * v.duration;
    };
    this.film.addEventListener('pointerdown', (e) => { this.film.setPointerCapture(e.pointerId); seekTo(e); });
    this.film.addEventListener('pointermove', seekTo);
    this.film.addEventListener('keydown', (e) => {
      const v = this.video(), d = { ArrowRight: 5, ArrowLeft: -5 }[e.key];
      if (!v || !d) return;
      v.currentTime = clamp(v.currentTime + d, 0, v.duration || 0);
      e.preventDefault();
      e.stopPropagation();
    });

    new ResizeObserver(() => this.#assess()).observe(st);
  }

  /** El visor ocupa toda la ficha (lo decide la página). Cambia qué botón se enfatiza. */
  set wide(on) {
    this.isWide = on;
    this.focusBtn.hidden = !on;
    if (!on) this.#focus(false);
    this.#assess();
  }

  /** Carga los medios de una referencia. items: [{kind: 'image'|'video', url, name}]. */
  set(items, { fallback = '' } = {}) {
    this.pause();
    this.items = items.length ? items : [{ kind: 'image', url: fallback, name: 'Sin imágenes ni vídeos adjuntos', placeholder: true }];
    this.filter = 'all';
    this.sound = false;
    this.wantZoom = false;
    this.#fit(false);
    this.#build();
  }

  get current() { return this.view[this.idx]; }
  video(k = this.idx) { return this.slides[k]?.querySelector('video') || null; }
  pause() { this.slides.forEach((s) => s.querySelector('video')?.pause()); }

  /** Va al medio k. */
  go(k) {
    k = (k + this.view.length) % this.view.length;
    if (k === this.idx) return;
    this.video()?.pause();
    this.#zoom(false, false);
    this.idx = k;
    this.#sync();
    // La lupa sigue puesta en la siguiente imagen (en un vídeo no hay lupa; vuelve en la próxima imagen)
    if (this.wantZoom && this.#zoomable()) this.#zoom(true, false);
  }

  /** Teclas del visor. Devuelve true si la tecla se ha usado. */
  key(e) {
    const many = this.view.length > 1, k = e.key.toLowerCase();
    if (e.target.matches?.('input, .mv__film')) return false;
    // Ctrl+C (Cmd+C) copia la imagen, salvo que haya texto seleccionado
    if (k === 'c' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      if (this.copyBtn.hidden || !getSelection().isCollapsed) return false;
      e.preventDefault();
      if (!e.repeat) this.#copy();
      return true;
    }
    if (e.key === 'ArrowRight' && many) this.go(this.idx + 1);
    else if (e.key === 'ArrowLeft' && many) this.go(this.idx - 1);
    else if (e.key === ' ' && this.current?.kind === 'video' && !e.target.closest?.('button, a')) this.#play(); // en un botón, Espacio lo pulsa
    else if (k === 'm' && this.current?.kind === 'video' && !e.ctrlKey && !e.metaKey) this.#mute();
    else if (k === 'z' && this.#zoomable()) this.#zoom(!this.zoom.on);
    else if (k === 'a' && !this.current?.placeholder) this.#fit(!this.fit);
    else if (k === 'f') this.onWide?.();
    else if (k === 'h' && this.isWide) this.#focus(!this.focused);
    else return false;
    e.preventDefault();
    return true;
  }

  /** Escape: sale de la lupa o devuelve los controles ocultos. Devuelve true si la ha consumido. */
  escape() {
    if (this.zoom.on) this.#zoom(false);
    else if (this.focused) this.#focus(false);
    else return false;
    return true;
  }

  // --- Construcción ---------------------------------------------------------
  #build() {
    const count = (k) => this.items.filter((m) => !m.placeholder && (k === 'all' || m.kind === k)).length;
    const kinds = ['image', 'video'].filter((k) => count(k));
    this.tabs.hidden = kinds.length < 2;
    this.tabs.innerHTML = ['all', ...kinds].map((k) =>
      `<button type="button" data-f="${k}" aria-pressed="${k === this.filter}">${LABEL[k]}<b>${count(k)}</b></button>`).join('');

    this.view = this.items.filter((m) => this.filter === 'all' || m.kind === this.filter);
    // Sin lupa al cambiar de medios: también su botón, que si no seguía diciendo «Cerrar lupa»
    this.#zoom(false, false);
    this.zoomBtn.textContent = 'Lupa';
    this.zoomBtn.setAttribute('aria-pressed', 'false');
    this.root.classList.toggle('is-single', this.view.length < 2);
    this.stage.innerHTML = this.view.map((m, k) => (m.kind === 'video'
      ? `<figure class="mv__slide" data-k="${k}" data-kind="video">
           <video src="${esc(m.url)}#t=0.1" preload="auto" playsinline muted loop></video>
           <span class="mv__err mono">Este navegador no puede reproducir el formato del vídeo</span>
         </figure>`
      : `<figure class="mv__slide" data-k="${k}" data-kind="image" style="--src:url('${esc(m.url)}')">
           <img src="${esc(m.url)}" alt="${esc(m.name || '')}" draggable="false"${k > 1 ? ' loading="lazy"' : ''}>
         </figure>`)).join('');
    this.slides = [...this.stage.children];
    this.slides.forEach((s) => s.querySelector('img')?.addEventListener('load', () => this.#assess()));

    this.slides.forEach((slide, k) => {
      const v = slide.querySelector('video');
      if (!v) return;
      ['loadedmetadata', 'timeupdate', 'play', 'pause', 'volumechange'].forEach((ev) => v.addEventListener(ev, () => { if (k === this.idx) this.#controls(); }));
      v.addEventListener('loadedmetadata', () => this.#assess());
      v.addEventListener('error', () => slide.classList.add('is-error'));
    });

    this.rail.innerHTML = this.view.map((m, k) => `
      <button type="button" data-k="${k}" data-kind="${m.kind}" aria-label="${esc(`${m.kind === 'video' ? 'Vídeo' : 'Imagen'} ${k + 1}`)}">
        ${m.kind === 'video' ? `<video src="${esc(m.url)}#t=0.1" preload="metadata" muted playsinline tabindex="-1"></video><i></i>` : `<img src="${esc(m.url)}" alt="" loading="lazy" draggable="false">`}
      </button>`).join('');
    this.thumbs = [...this.rail.children];

    this.idx = 0;
    this.#sync();
  }

  #sync() {
    const m = this.current, n = this.view.length, video = m.kind === 'video';
    const two = (v) => String(v).padStart(2, '0');
    this.count.textContent = m.placeholder ? '' : `${two(this.idx + 1)} / ${two(n)}`;
    this.root.dataset.kind = m.kind;
    this.root.classList.toggle('is-empty', Boolean(m.placeholder));
    this.zoomBtn.hidden = !this.#zoomable();
    this.fitBtn.hidden = Boolean(m.placeholder);
    this.copyBtn.hidden = !canCopy || !this.#zoomable();
    this.#copyState('');
    this.slides.forEach((s, k) => s.classList.toggle('is-active', k === this.idx));
    this.thumbs.forEach((b, k) => b.setAttribute('aria-current', String(k === this.idx)));
    // Una sola tira: la miniatura del vídeo a la vista se despliega y pasa a ser su línea de tiempo
    const th = this.thumbs[this.idx];
    this.thumbs.forEach((b) => { b.hidden = video && b === th; });
    if (video) th.after(this.film); else this.film.remove();
    this.dock.hidden = !video && n < 2;
    this.ppBtn.hidden = !video;
    this.root.classList.toggle('has-dock', !this.dock.hidden);
    const on = video ? this.film : th;
    this.rail.scrollTo({ left: on.offsetLeft - (this.rail.clientWidth - on.offsetWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });

    if (video) {
      this.#auto();
      this.#strip(m.url);
    }
    this.#hint(m.placeholder || video ? '' : 'Pulsa para abrir la lupa');
    this.#controls();
    this.#assess();
  }

  // Ampliado: deja solo el medio, o devuelve los controles. Se mantiene al cambiar de medio o de referencia
  #focus(on) {
    if (on === this.focused) return;
    const had = this.root.contains(document.activeElement);
    this.focused = on;
    this.root.classList.toggle('is-focus', on);
    if (had) this.root.focus({ preventScroll: true }); // el botón pulsado deja de verse
  }

  #controls() {
    const v = this.video();
    this.vc.hidden = !v;
    this.root.classList.toggle('is-playing', Boolean(v) && !v.paused);
    if (!v) return;
    const d = v.duration, p = Number.isFinite(d) && d > 0 ? v.currentTime / d : 0;
    this.film.style.setProperty('--p', `${p * 100}%`);
    this.film.setAttribute('aria-valuenow', Math.round(p * 100));
    this.film.setAttribute('aria-valuetext', `${clock(v.currentTime)} de ${clock(d)}`);
    this.time.textContent = `${clock(v.currentTime)} / ${clock(d)}`;
    this.muteBtn.lastElementChild.textContent = v.muted ? 'Activar sonido' : 'Quitar sonido';
    this.muteBtn.setAttribute('aria-pressed', String(!v.muted));
  }

  // Copia la imagen a la vista, entera (sin el recorte ni la lupa del visor). El resultado se dice en el propio
  // visor: los avisos de la página quedan por debajo de la ficha.
  async #copy() {
    const m = this.current;
    if (this.copying || !m || this.copyBtn.hidden) return;
    this.copying = true;
    this.#copyState('busy');
    let ok = false;
    try {
      // El navegador exige pedir el portapapeles en el mismo clic: se le entrega la promesa, no la imagen ya lista
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': imageBlob(m).then(toPng) })]);
      ok = true;
    } catch (e) { console.warn('No se pudo copiar la imagen:', e?.message || e); }
    this.copying = false;
    if (this.current !== m) { this.#copyState(''); return; } // ya se está viendo otro medio
    this.#copyState(ok ? 'ok' : 'err');
    this.#hint(ok ? 'Imagen copiada · pégala donde quieras' : 'No se ha podido copiar la imagen', true);
    this.copyT = setTimeout(() => this.#copyState(''), 2400);
  }

  #copyState(s) {
    clearTimeout(this.copyT);
    this.copyBtn.dataset.state = s;
    this.copyBtn.setAttribute('aria-busy', String(s === 'busy'));
    this.copyBtn.firstElementChild.textContent = { busy: 'Copiando', ok: 'Copiada', err: 'Error' }[s] || 'Copiar';
  }

  // msg: respuesta a una acción (se lee en voz alta y se muestra también en móvil)
  #hint(text, msg = false) {
    this.hint.classList.toggle('is-msg', msg);
    this.hint.setAttribute('aria-hidden', String(!msg));
    this.hint.textContent = text;
    this.hint.classList.remove('is-on');
    if (!text) return;
    void this.hint.offsetWidth;
    this.hint.classList.add('is-on');
  }

  // Tira de fotogramas de un vídeo. Se dibuja una vez con un segundo reproductor oculto y se reutiliza.
  async #strip(url) {
    const job = ++this.job;
    let cells = this.strips.get(url);
    if (cells) { this.frames.replaceChildren(...cells); return; }
    cells = Array.from({ length: FRAMES }, () => document.createElement('canvas'));
    this.strips.set(url, cells);
    this.frames.replaceChildren(...cells);

    const src = document.createElement('video');
    Object.assign(src, { muted: true, preload: 'auto', playsInline: true, src: url });
    const once = (ev) => new Promise((ok, ko) => {
      src.addEventListener(ev, ok, { once: true });
      src.addEventListener('error', ko, { once: true });
    });
    try {
      if (src.readyState < 1) await once('loadedmetadata');
      const dpr = Math.min(devicePixelRatio || 1, 2);
      for (let i = 0; i < FRAMES; i++) {
        if (job !== this.job && !cells[0].isConnected) break; // se cambió de medio: se deja para la próxima visita
        src.currentTime = ((i + 0.5) / FRAMES) * src.duration;
        await once('seeked');
        const c = cells[i];
        // Con el tamaño que tendrá ampliado: la línea de tiempo cambia de ancho y no se vuelve a dibujar
        const w = Math.round(Math.max(72, innerWidth / FRAMES) * dpr), h = Math.round(48 * dpr);
        c.width = w; c.height = h;
        const k = Math.max(w / src.videoWidth, h / src.videoHeight);
        const dw = src.videoWidth * k, dh = src.videoHeight * k;
        c.getContext('2d').drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
        c.classList.add('is-in');
      }
      if (!cells[FRAMES - 1].classList.contains('is-in')) this.strips.delete(url);
    } catch {
      this.strips.delete(url);
    } finally {
      src.removeAttribute('src');
      src.load();
    }
  }

  // --- Encuadre -------------------------------------------------------------
  // Si al rellenar se pierde buena parte del medio, se enfatiza el botón que lo deja ver entero:
  // «Ampliar» mientras el visor comparte la ficha con los datos; «Encajar» cuando ya está ampliado.
  #assess() {
    const el = this.slides[this.idx]?.querySelector('img, video');
    const w = el?.naturalWidth || el?.videoWidth, h = el?.naturalHeight || el?.videoHeight;
    const r = this.stage.getBoundingClientRect();
    let shown = 1;
    if (w && h && r.width && r.height) {
      const a = w / h, b = r.width / r.height;
      shown = Math.min(a / b, b / a);
    }
    const cropped = shown < 0.78 && !this.fit && !this.zoom.on && !this.current?.placeholder;
    this.root.querySelector('[data-act="wide"]').classList.toggle('is-nudge', cropped && !this.isWide);
    this.fitBtn.classList.toggle('is-nudge', cropped && this.isWide);
  }

  // Encajar o rellenar quita la lupa: con ella puesta la imagen siempre se ve entera y el botón no haría nada
  #fit(on) {
    if (this.zoom.on) this.#zoom(false);
    this.fit = on;
    this.root.classList.toggle('is-fit', on);
    this.fitBtn.textContent = on ? 'Rellenar' : 'Encajar'; // el rótulo dice lo que hará: no se marca como pulsado
    this.#assess();
  }

  // --- Interacción ----------------------------------------------------------
  #click(e) {
    const f = e.target.closest('[data-f]');
    if (f && f.dataset.f !== this.filter) { this.pause(); this.filter = f.dataset.f; this.#build(); return; }
    const th = e.target.closest('.mv__rail [data-k]');
    if (th) { const key = e.detail === 0; this.go(Number(th.dataset.k)); if (key) (th.hidden ? this.film : th).focus(); return; }
    const step = e.target.closest('[data-step]');
    if (step) { this.go(this.idx + Number(step.dataset.step)); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'zoom') this.#zoom(!this.zoom.on);
    if (act === 'fit') this.#fit(!this.fit);
    if (act === 'copy') this.#copy();
    if (act === 'wide') this.onWide?.();
    if (act === 'focus') this.#focus(!this.focused);
    if (act === 'play') this.#play();
    if (act === 'mute') this.#mute();
  }

  #down(e) {
    if (e.button !== 0) return;
    this.drag = { x: e.clientX, y: e.clientY, zx: this.zoom.x, zy: this.zoom.y, moved: false };
    this.stage.setPointerCapture(e.pointerId);
  }

  #move(e) {
    const g = this.drag;
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
    if (g.moved && this.zoom.on) {
      this.zoom.x = g.zx + dx;
      this.zoom.y = g.zy + dy;
      this.#applyZoom();
    }
  }

  #up(e) {
    const g = this.drag;
    if (!g) return;
    this.drag = null;
    const dx = e.clientX - g.x;
    if (!g.moved) { this.#tap(e); return; }
    if (!this.zoom.on && Math.abs(dx) > 50 && this.view.length > 1) this.go(this.idx - Math.sign(dx));
  }

  #tap(e) {
    const m = this.current;
    if (m.placeholder) return;
    if (m.kind === 'video') { this.#play(); return; }
    if (!this.zoom.on) { this.#zoom(true); return; }
    this.#zoomAt(e.clientX, e.clientY, this.zoom.s > 1.05 ? 1 : 2.6);
  }

  #wheel(e) {
    e.preventDefault();
    if (this.zoom.on) { this.#zoomAt(e.clientX, e.clientY, this.zoom.s * Math.exp(-e.deltaY * 0.0016)); return; }
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const now = performance.now();
    if (this.view.length < 2 || Math.abs(d) < 8 || now - this.wheelAt < 320) return;
    this.wheelAt = now;
    this.go(this.idx + Math.sign(d));
  }

  // --- Vídeo ----------------------------------------------------------------
  // Arranca solo. Si el navegador no deja empezar con sonido, empieza sin él; si aún no ha cargado, en cuanto pueda.
  #auto() {
    const v = this.video();
    if (!v) return;
    v.muted = !this.sound;
    v.play().catch((e) => {
      if (v !== this.video()) return;
      if (e?.name === 'NotAllowedError' && !v.muted) { this.sound = false; v.muted = true; v.play().catch(() => {}); }
      else if (e?.name === 'AbortError') v.addEventListener('canplay', () => { if (v === this.video() && v.paused) v.play().catch(() => {}); }, { once: true });
    });
  }

  #mute() {
    const v = this.video();
    if (!v) return;
    this.sound = v.muted;
    v.muted = !this.sound;
    if (this.sound && v.paused) this.#play();
    this.#controls();
  }

  #play() {
    const v = this.video();
    if (!v) return;
    if (v.paused) v.play().catch(() => this.slides[this.idx].classList.add('is-error'));
    else v.pause();
  }

  // --- Lupa -----------------------------------------------------------------
  #zoomable() { const m = this.current; return Boolean(m) && m.kind === 'image' && !m.placeholder; }

  // user: lo ha pedido la persona (se recuerda para los siguientes adjuntos); false, un cambio interno
  #zoom(on, user = true) {
    if (user) this.wantZoom = on;
    if (on === this.zoom.on || (on && !this.#zoomable())) return;
    Object.assign(this.zoom, { on, s: 1, x: 0, y: 0 });
    this.root.classList.toggle('is-zoom', on);
    this.zoomBtn.setAttribute('aria-pressed', String(on));
    this.zoomBtn.textContent = on ? 'Cerrar lupa' : 'Lupa';
    this.#applyZoom();
    this.#hint(on ? 'Rueda para acercar · arrastra para mover · Esc para salir' : '');
    this.#assess();
  }

  #zoomAt(cx, cy, s) {
    const z = this.zoom, r = this.stage.getBoundingClientRect();
    s = clamp(s, 1, 8);
    const px = cx - (r.left + r.width / 2), py = cy - (r.top + r.height / 2);
    z.x = px - (px - z.x) * (s / z.s);
    z.y = py - (py - z.y) * (s / z.s);
    z.s = s;
    this.#applyZoom();
    this.#hint(`× ${s.toFixed(1).replace('.', ',')}`);
  }

  #applyZoom() {
    const z = this.zoom, img = this.slides[this.idx]?.querySelector('img');
    if (!img) return;
    const r = this.stage.getBoundingClientRect();
    const mx = ((z.s - 1) * r.width) / 2, my = ((z.s - 1) * r.height) / 2;
    z.x = clamp(z.x, -mx, mx);
    z.y = clamp(z.y, -my, my);
    img.style.transform = z.on ? `translate(${z.x.toFixed(1)}px, ${z.y.toFixed(1)}px) scale(${z.s.toFixed(3)})` : '';
    this.stage.classList.toggle('is-pan', z.on && z.s > 1.01);
  }
}
