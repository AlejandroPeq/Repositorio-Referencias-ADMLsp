// Relieve vivo: curvas de nivel de un campo que cambia despacio, dibujadas en un <canvas>.
// Es el mismo motivo de las portadas y del indicador de carga, pero en movimiento.
// Solo dibuja mientras el lienzo se ve (opacidad > 0 y pestaña visible).

// Para cada combinación de esquinas por encima del nivel, qué lados de la celda une la curva
// (0 arriba, 1 derecha, 2 abajo, 3 izquierda).
const CASES = [[], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[0, 3], [2, 1]], [[0, 2]], [[0, 3]], [[0, 3]], [[0, 2]], [[0, 1], [2, 3]], [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], []];
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class Relief {
  #cv; #ctx; #o; #w = 0; #h = 0; #cols = 0; #rows = 0; #field = new Float32Array(0); #raf = 0; #last = 0; #t = Math.random() * 100;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{cell?: number, levels?: number, speed?: number}} o  cell: tamaño de celda en px; levels: nº de curvas
   */
  constructor(canvas, o = {}) {
    this.#cv = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#o = { cell: 26, levels: 10, speed: 1, ...o };
    this.minor = cssVar('--c-glass-tint');
    this.major = cssVar('--c-accent');
    new ResizeObserver(() => this.#size()).observe(canvas);
    this.#size();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.#draw();
    else this.#raf = requestAnimationFrame(this.#tick);
  }

  #size() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.#w = this.#cv.clientWidth;
    this.#h = this.#cv.clientHeight;
    this.#cv.width = Math.max(1, Math.round(this.#w * dpr));
    this.#cv.height = Math.max(1, Math.round(this.#h * dpr));
    this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.#cols = Math.ceil(this.#w / this.#o.cell) + 1;
    this.#rows = Math.ceil(this.#h / this.#o.cell) + 1;
    this.#field = new Float32Array(this.#cols * this.#rows);
  }

  #tick = (now) => {
    this.#raf = requestAnimationFrame(this.#tick);
    if (now - this.#last < 33 || document.hidden || !this.#w) return;
    if (getComputedStyle(this.#cv).opacity === '0') return;
    this.#t += Math.min(0.1, (now - this.#last) / 1000) * this.#o.speed;
    this.#last = now;
    this.#draw();
  };

  #draw() {
    const { cell, levels } = this.#o, cols = this.#cols, rows = this.#rows, f = this.#field, t = this.#t, ctx = this.#ctx;
    const k = cell * 0.0085;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = i * k, y = j * k;
        f[j * cols + i] = Math.sin(x * 1.3 + t * 0.21) * Math.cos(y * 1.1 - t * 0.17)
          + 0.6 * Math.sin((x + y) * 0.9 + t * 0.13)
          + 0.4 * Math.cos(x * 0.6 - y * 1.7 - t * 0.11);
      }
    }
    ctx.clearRect(0, 0, this.#w, this.#h);
    ctx.lineCap = 'round';
    for (let l = 0; l < levels; l++) {
      const v = -1.7 + (3.4 * (l + 0.5)) / levels;
      const strong = l % 4 === 1;
      ctx.beginPath();
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const a = f[j * cols + i], b = f[j * cols + i + 1], c = f[(j + 1) * cols + i + 1], d = f[(j + 1) * cols + i];
          const idx = (a > v ? 8 : 0) | (b > v ? 4 : 0) | (c > v ? 2 : 0) | (d > v ? 1 : 0);
          if (idx === 0 || idx === 15) continue;
          const x0 = i * cell, y0 = j * cell;
          const edge = (e) => (e === 0 ? [x0 + ((v - a) / (b - a)) * cell, y0]
            : e === 1 ? [x0 + cell, y0 + ((v - b) / (c - b)) * cell]
              : e === 2 ? [x0 + ((v - d) / (c - d)) * cell, y0 + cell]
                : [x0, y0 + ((v - a) / (d - a)) * cell]);
          for (const [e1, e2] of CASES[idx]) {
            const p = edge(e1), q = edge(e2);
            ctx.moveTo(p[0], p[1]);
            ctx.lineTo(q[0], q[1]);
          }
        }
      }
      ctx.strokeStyle = strong ? this.major : this.minor;
      ctx.globalAlpha = strong ? 0.8 : 0.38;
      ctx.lineWidth = strong ? 1.4 : 0.8;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  stop() { cancelAnimationFrame(this.#raf); }
}
