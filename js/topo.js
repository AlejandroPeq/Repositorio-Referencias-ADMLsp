// Curvas de nivel generadas: portadas de proyectos sin imagen y fondo de las páginas con scroll.
// Mismo texto de semilla → mismo relieve.

export function seeded(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * SVG de curvas de nivel como data URI.
 * @param {string} seed
 * @param {object} o  w, h, peaks (cimas), rings (curvas por cima), step, stroke (grosor), marker
 */
export function contours(seed, o = {}) {
  const { w = 100, h = 75, peaks = 1, rings = 16, step = 5.5, stroke = 0.3, marker = true, fill = true } = o;
  const r = seeded(seed);
  const line = cssVar('--c-accent'), tint = cssVar('--c-glass-tint');
  let body = '';
  for (let p = 0; p < peaks; p++) {
    const cx = (0.15 + r() * 0.7) * w, cy = (0.15 + r() * 0.7) * h;
    const k1 = 2 + Math.floor(r() * 3), k2 = 3 + Math.floor(r() * 4), p1 = r() * 6.28, p2 = r() * 6.28, sq = 1 + r() * 0.7;
    for (let i = 1; i <= rings; i++) {
      const rad = i * step;
      let d = '';
      for (let s = 0; s <= 48; s++) {
        const t = (s / 48) * Math.PI * 2;
        const wob = rad * (1 + 0.2 * Math.sin(t * k1 + p1 + i * 0.12) + 0.09 * Math.cos(t * k2 + p2));
        d += `${s ? 'L' : 'M'}${(cx + Math.cos(t) * wob * sq).toFixed(1)} ${(cy + Math.sin(t) * wob).toFixed(1)}`;
      }
      const major = i % 5 === 0;
      body += `<path d="${d}Z" stroke="${major ? line : tint}" stroke-opacity="${major ? 0.75 : 0.38}" stroke-width="${major ? stroke * 1.8 : stroke}"/>`;
    }
    if (marker) {
      body += `<circle cx="${cx}" cy="${cy}" r="${step * 1.6}" fill="${line}" fill-opacity=".12"/><circle cx="${cx}" cy="${cy}" r="${step * 0.22}" fill="${cssVar('--c-accent-2')}"/>`;
    }
  }
  const bg = fill
    ? `<defs><radialGradient id="g" cx="30%" cy="20%" r="90%"><stop offset="0" stop-color="${cssVar('--c-bg-3')}"/><stop offset="1" stop-color="${cssVar('--c-bg')}"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${bg}<g fill="none">${body}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
