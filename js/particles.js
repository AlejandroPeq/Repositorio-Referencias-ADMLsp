// Malla de partículas viva. Un único motor con tres comportamientos:
//   mesh  → red que se teje entre vecinos y huye del puntero
//   flow  → campo de corrientes con estela; el puntero crea un remolino
//   globe → las partículas se ordenan en una esfera que se puede arrastrar
// Los colores salen de las variables CSS --c-bg, --c-ink y --c-accent.

const RAD = Math.PI / 180;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function rgb(hex) {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

export class ParticleField {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} opts  max, density, linkDist, speed, mode, globe ({x,y,r} relativo o función),
   *                       scope (elemento que recibe el puntero; por defecto window)
   */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.o = { max: 900, density: 0.0006, linkDist: 110, speed: 1, globe: { x: 0.5, y: 0.5, r: 0.38 }, ...opts };
    this.mode = this.o.mode || 'mesh';
    this.pointer = { x: -1e4, y: -1e4, down: false };
    this.rot = { x: 0.38, y: 0.06, spin: 0.0022, target: null };
    this.markers = [];
    this.t = 0;
    this.fade = 1;
    this.link = this.mode === 'mesh' ? 1 : 0;
    this.buckets = [[], [], []];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.readColors();
    this.resize();
    this.bind();
    this.frame = this.frame.bind(this);
    if (this.reduced) this.settle();
    else this.raf = requestAnimationFrame(this.frame);
  }

  readColors() {
    const css = getComputedStyle(this.canvas);
    this.bg = rgb(css.getPropertyValue('--c-bg') || '#000');
    this.ink = rgb(css.getPropertyValue('--c-ink') || '#fff');
    this.accent = rgb(css.getPropertyValue('--c-accent') || '#f40');
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.fillStyle = `rgb(${this.bg})`;
    this.ctx.fillRect(0, 0, this.w, this.h);
    const n = Math.round(Math.min(this.o.max, this.w * this.h * this.o.density));
    if (n !== this.n) this.seed(n);
    if (this.reduced && this.x) this.settle();
  }

  seed(n) {
    this.n = n;
    const f = () => new Float32Array(n);
    Object.assign(this, { x: f(), y: f(), px: f(), py: f(), vx: f(), vy: f(), ux: f(), uy: f(), uz: f(), z: f(), size: f() });
    this.next = new Int32Array(n);
    this.ok = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = this.px[i] = Math.random() * this.w;
      this.y[i] = this.py[i] = Math.random() * this.h;
      // Reparto uniforme sobre la esfera (espiral de Fibonacci)
      const yy = 1 - (2 * (i + 0.5)) / n;
      const rad = Math.sqrt(1 - yy * yy);
      this.ux[i] = Math.cos(i * GOLDEN) * rad;
      this.uy[i] = yy;
      this.uz[i] = Math.sin(i * GOLDEN) * rad;
      this.z[i] = 1;
      this.size[i] = 1.3 + Math.random() * 1.4;
    }
  }

  bind() {
    const scope = this.o.scope || window;
    const local = (e) => {
      const r = this.canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const free = (e) => !e.target.closest?.('a,button,input,select,textarea,label,summary,dialog');
    this.on = [
      [scope, 'pointermove', (e) => {
        const [x, y] = local(e);
        if (this.pointer.down && this.mode === 'globe') {
          this.rot.y += (x - this.pointer.x) * 0.006;
          this.rot.x = Math.max(-1.2, Math.min(1.2, this.rot.x + (y - this.pointer.y) * 0.004));
        }
        this.pointer.x = x;
        this.pointer.y = y;
      }],
      [scope, 'pointerdown', (e) => {
        if (!free(e)) return;
        [this.pointer.x, this.pointer.y] = local(e);
        this.pointer.down = true;
        if (this.mode !== 'globe') this.burst(this.pointer.x, this.pointer.y);
      }],
      [window, 'pointerup', () => { this.pointer.down = false; }],
      [window, 'pointercancel', () => { this.pointer.down = false; }],
      [document, 'pointerleave', () => { this.pointer.x = this.pointer.y = -1e4; }],
      [window, 'resize', () => this.resize()],
    ];
    this.on.forEach(([t, ev, fn]) => t.addEventListener(ev, fn, { passive: true }));
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.on.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (this.reduced) this.settle();
  }

  /** Puntos destacados sobre el globo: [{lon, lat}] */
  setMarkers(list) {
    this.markers = list
      .filter((m) => Number.isFinite(m.lon) && Number.isFinite(m.lat))
      .map((m) => {
        const c = Math.cos(m.lat * RAD);
        return { ...m, ux: c * Math.sin(m.lon * RAD), uy: Math.sin(m.lat * RAD), uz: c * Math.cos(m.lon * RAD) };
      });
  }

  /** Gira el globo hasta encarar una coordenada; sin argumentos vuelve al giro libre. */
  focus(lon, lat) {
    this.rot.target = Number.isFinite(lon) && Number.isFinite(lat) ? { y: -lon * RAD, x: lat * RAD, lon, lat } : null;
  }

  /** Onda expansiva desde un punto. */
  burst(bx, by, power = 9, radius = 280) {
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - bx, dy = this.y[i] - by;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 0.01) continue;
      const f = (1 - d / radius) * power;
      this.vx[i] += (dx / d) * f;
      this.vy[i] += (dy / d) * f;
    }
  }

  globeBox() {
    const g = typeof this.o.globe === 'function' ? this.o.globe(this.w, this.h) : this.o.globe;
    return { gx: g.x * this.w, gy: g.y * this.h, R: g.r * Math.min(this.w, this.h) };
  }

  // Con "reducir movimiento" activo se dibuja un único fotograma ya asentado.
  settle() {
    this.fade = 1;
    for (let k = 0; k < 90; k++) this.step(1);
    this.link = this.mode === 'mesh' ? 1 : this.mode === 'globe' ? 0.5 : 0;
    this.draw();
  }

  frame(now) {
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const dt = Math.min(2, (now - (this.last || now)) / 16.67) || 1;
    this.last = now;
    this.step(dt);
    this.draw();
  }

  step(dt) {
    const { x, y, px, py, vx, vy, ux, uy, uz, z, n, w, h, pointer: p, mode, rot } = this;
    const sp = this.o.speed;
    this.t += 0.01 * dt;
    const t = this.t;

    const fadeTo = mode === 'flow' ? 0.07 : mode === 'globe' ? 0.32 : 0.5;
    const linkTo = mode === 'mesh' ? 1 : mode === 'globe' ? 0.5 : 0;
    this.fade += (fadeTo - this.fade) * 0.05 * dt;
    this.link += (linkTo - this.link) * 0.06 * dt;

    if (mode === 'globe') {
      if (rot.target) {
        let d = (rot.target.y - rot.y) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        rot.y += d * 0.07 * dt;
        rot.x += (rot.target.x - rot.x) * 0.07 * dt;
      } else if (!p.down) {
        rot.y += rot.spin * dt;
      }
    }
    const cY = Math.cos(rot.y), sY = Math.sin(rot.y), cX = Math.cos(rot.x), sX = Math.sin(rot.x);
    const { gx, gy, R } = this.globeBox();
    this.proj = { cY, sY, cX, sX, gx, gy, R };
    const PR = 150, PR2 = PR * PR;

    for (let i = 0; i < n; i++) {
      px[i] = x[i];
      py[i] = y[i];

      if (mode === 'globe') {
        const X = ux[i] * cY + uz[i] * sY;
        const Z1 = -ux[i] * sY + uz[i] * cY;
        const Y = uy[i] * cX - Z1 * sX;
        z[i] = uy[i] * sX + Z1 * cX;
        vx[i] = (vx[i] + (gx + X * R - x[i]) * 0.05 * dt) * 0.78;
        vy[i] = (vy[i] + (gy - Y * R - y[i]) * 0.05 * dt) * 0.78;
      } else if (mode === 'flow') {
        const a = (Math.sin(x[i] * 0.0023 + t * 1.3) + Math.cos(y[i] * 0.0029 - t) + Math.sin((x[i] + y[i]) * 0.0014 + t * 0.7)) * Math.PI;
        vx[i] += (Math.cos(a) * 1.7 * sp - vx[i]) * 0.08;
        vy[i] += (Math.sin(a) * 1.7 * sp - vy[i]) * 0.08;
        z[i] += (1 - z[i]) * 0.1;
      } else {
        const a = (Math.sin(x[i] * 0.004 + t * 2 + i) + Math.cos(y[i] * 0.004 - t * 1.5 + i * 0.5)) * Math.PI;
        vx[i] = (vx[i] + Math.cos(a) * 0.014 * sp) * 0.985;
        vy[i] = (vy[i] + Math.sin(a) * 0.014 * sp) * 0.985;
        z[i] += (1 - z[i]) * 0.1;
      }

      const dx = x[i] - p.x, dy = y[i] - p.y, d2 = dx * dx + dy * dy;
      if (d2 < PR2 && d2 > 0.01) {
        const d = Math.sqrt(d2), f = 1 - d / PR;
        if (mode === 'flow') {
          vx[i] += (-dy / d) * f * 1.4;
          vy[i] += (dx / d) * f * 1.4;
        } else {
          vx[i] += (dx / d) * f * 0.7;
          vy[i] += (dy / d) * f * 0.7;
        }
      }

      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;

      if (mode !== 'globe') {
        let wrapped = false;
        if (x[i] < -10) { x[i] = w + 10; wrapped = true; } else if (x[i] > w + 10) { x[i] = -10; wrapped = true; }
        if (y[i] < -10) { y[i] = h + 10; wrapped = true; } else if (y[i] > h + 10) { y[i] = -10; wrapped = true; }
        if (wrapped) { px[i] = x[i]; py[i] = y[i]; }
      }
    }
  }

  draw() {
    const { ctx, x, y, px, py, z, size, n, w, h, mode, ink, accent, pointer: p } = this;
    ctx.fillStyle = `rgba(${this.bg},${Math.min(1, this.fade)})`;
    ctx.fillRect(0, 0, w, h);

    if (mode === 'flow') {
      ctx.strokeStyle = `rgba(${ink},0.5)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < n; i++) { ctx.moveTo(px[i], py[i]); ctx.lineTo(x[i], y[i]); }
      ctx.stroke();
    } else {
      // Partículas cuadradas en dos pasadas: las de la cara oculta del globo, más tenues.
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = `rgba(${ink},${pass ? 0.75 : 0.16})`;
        for (let i = 0; i < n; i++) {
          if ((z[i] >= 0) !== Boolean(pass)) continue;
          const s = size[i] * (mode === 'globe' ? 0.6 + 0.5 * Math.max(0, z[i]) : 1);
          ctx.fillRect(x[i] - s / 2, y[i] - s / 2, s, s);
        }
      }
    }

    if (this.link > 0.03) this.drawLinks(mode === 'globe' ? this.o.linkDist * 0.42 : this.o.linkDist);

    if (mode === 'mesh' && p.x > -1e3) {
      const R = 190;
      ctx.strokeStyle = `rgba(${accent},0.55)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const dx = x[i] - p.x, dy = y[i] - p.y;
        if (dx * dx + dy * dy < R * R) { ctx.moveTo(p.x, p.y); ctx.lineTo(x[i], y[i]); }
      }
      ctx.stroke();
    }

    if (mode === 'globe' && this.markers.length) this.drawMarkers();
  }

  // Vecindad con rejilla espacial: coste casi lineal aunque haya muchas partículas.
  drawLinks(dist) {
    const { ctx, x, y, z, n, w, h, next, ok, buckets, ink } = this;
    const cols = Math.ceil(w / dist) + 2, rows = Math.ceil(h / dist) + 2;
    if (!this.head || this.head.length < cols * rows) this.head = new Int32Array(cols * rows);
    const head = this.head;
    head.fill(-1);
    const globe = this.mode === 'globe';
    for (let i = 0; i < n; i++) {
      ok[i] = x[i] >= 0 && x[i] < w && y[i] >= 0 && y[i] < h && !(globe && z[i] < 0) ? 1 : 0;
      if (!ok[i]) continue;
      const c = ((y[i] / dist | 0) + 1) * cols + (x[i] / dist | 0) + 1;
      next[i] = head[c];
      head[c] = i;
    }
    buckets.forEach((b) => { b.length = 0; });
    const d2max = dist * dist;
    for (let i = 0; i < n; i++) {
      if (!ok[i]) continue;
      const cx = (x[i] / dist | 0) + 1, cy = (y[i] / dist | 0) + 1;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          for (let j = head[(cy + oy) * cols + cx + ox]; j !== -1; j = next[j]) {
            if (j <= i) continue;
            const dx = x[i] - x[j], dy = y[i] - y[j], d2 = dx * dx + dy * dy;
            if (d2 > d2max) continue;
            buckets[d2 < d2max * 0.25 ? 0 : d2 < d2max * 0.6 ? 1 : 2].push(x[i], y[i], x[j], y[j]);
          }
        }
      }
    }
    const alphas = [0.3, 0.15, 0.06];
    ctx.lineWidth = 1;
    buckets.forEach((b, k) => {
      ctx.strokeStyle = `rgba(${ink},${alphas[k] * this.link})`;
      ctx.beginPath();
      for (let q = 0; q < b.length; q += 4) { ctx.moveTo(b[q], b[q + 1]); ctx.lineTo(b[q + 2], b[q + 3]); }
      ctx.stroke();
    });
  }

  drawMarkers() {
    const { ctx, accent, rot } = this;
    const { cY, sY, cX, sX, gx, gy, R } = this.proj;
    this.markers.forEach((m, k) => {
      const X = m.ux * cY + m.uz * sY;
      const Z1 = -m.ux * sY + m.uz * cY;
      const Y = m.uy * cX - Z1 * sX;
      const Z = m.uy * sX + Z1 * cX;
      if (Z < 0.05) return;
      const mx = gx + X * R, my = gy - Y * R;
      const hot = rot.target && rot.target.lon === m.lon && rot.target.lat === m.lat;
      const s = hot ? 9 : 5;
      ctx.fillStyle = `rgba(${accent},${0.35 + 0.65 * Z})`;
      ctx.fillRect(mx - s / 2, my - s / 2, s, s);
      const pulse = (this.t * 30 + k * 9) % 26;
      ctx.strokeStyle = `rgba(${accent},${(1 - pulse / 26) * 0.7 * Z})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(mx - s / 2 - pulse / 2, my - s / 2 - pulse / 2, s + pulse, s + pulse);
    });
  }
}
