// Cuadrante de Mis referencias: la misma matriz de la ficha (config.json → references.scores: innovación en
// horizontal y complejidad en vertical, de 1 a 5, con sus cuatro cuadrantes), a toda la anchura y con todas las
// referencias de la persona (o del equipo) a la vez; el resto de referencias, en gris, como contexto.
// Al pasar por un punto, sus guías hasta los ejes y su aviso; al pulsarlo, la ficha encima (js/peek.js).
// Los cuadrantes de la derecha filtran el gráfico y listan sus referencias. Se exporta en PNG transparente o SVG:
// los colores van escritos en el propio SVG.

const W = 1400, H = 410, L = 64, T = 16, S = 1312, V = 344;
const CW = S / 5, CH = V / 5;
const ACC = '#62d9ff', ACC2 = '#ffd8ad', INK = '#e8f1f8', INK2 = '#a9bccb', INK3 = '#6f8596', LINE = 'rgba(232,241,248,0.10)', LINE2 = 'rgba(232,241,248,0.22)';
const MONO = "'JetBrains Mono', ui-monospace, Consolas, monospace";

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('es-ES', { useGrouping: 'always' });
const px = (v) => L + (v - 0.5) * CW, py = (v) => T + V - (v - 0.5) * CH;
// Cuadrante de una casilla (orden de config: arriba-derecha, abajo-derecha, arriba-izquierda, abajo-izquierda).
// La fila y la columna centrales (3) cuentan del lado alto, como en la ficha la línea media.
const quadOf = (x, y) => (x >= 3 ? (y >= 3 ? 0 : 1) : (y >= 3 ? 2 : 3));

/**
 * el: contenedor. mine: [{ id, title, client, x, y, href, edit }] (x, y de 1 a 5 o null); rest: [{ id, title, x, y }]
 * del resto (en gris). opts: { title, file, X: { name }, Y: { name }, quadrants: [4 nombres] }.
 */
export function matrix(el, mine, rest = [], opts = {}) {
  const X = opts.X || { name: 'Innovación' }, Y = opts.Y || { name: 'Complejidad' };
  const Q = opts.quadrants || ['Punteros', 'Innovación ágil', 'Retos técnicos', 'Entrega estándar'];
  const placed = mine.filter((r) => r.x && r.y), loose = mine.filter((r) => !(r.x && r.y));
  const restIn = rest.filter((r) => r.x && r.y);
  // Varias en la misma casilla se reparten en corro (las propias por fuera de las del resto)
  const cells = new Map();
  [...restIn.map((r) => ({ r, me: false })), ...placed.map((r) => ({ r, me: true }))].forEach((o) => {
    const k = `${o.r.x},${o.r.y}`; cells.set(k, [...(cells.get(k) || []), o]);
  });
  const dots = [];
  cells.forEach((list) => {
    const n = list.length, rad = n > 1 ? Math.min(42, 12 + n * 3) : 0;
    list.forEach((o, i) => {
      const a = (i / n) * Math.PI * 2 + (n > 2 ? -Math.PI / 2 : 0);
      dots.push({ ...o, cx: px(o.r.x) + Math.cos(a) * rad * 1.5, cy: py(o.r.y) + Math.sin(a) * rad * 0.6 });
    });
  });
  const byQ = Q.map((_, k) => placed.filter((r) => quadOf(r.x, r.y) === k));
  const tip = (r) => `${r.title}|${[r.client, `${X.name} ${r.x} · ${Y.name} ${r.y}`].filter(Boolean).join('|')}|Pulsa para abrir la ficha`;

  const svg = `<svg class="mxa__svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="${esc(`${opts.title || 'Cuadrante'}: ${placed.length} referencias`)}">
    <rect class="mxa__q" data-q="0" x="${L + S / 2}" y="${T}" width="${S / 2}" height="${V / 2}" fill="${ACC}" fill-opacity="0.07"/>
    <rect class="mxa__q" data-q="1" x="${L + S / 2}" y="${T + V / 2}" width="${S / 2}" height="${V / 2}" fill="${ACC}" fill-opacity="0"/>
    <rect class="mxa__q" data-q="2" x="${L}" y="${T}" width="${S / 2}" height="${V / 2}" fill="${ACC}" fill-opacity="0"/>
    <rect class="mxa__q" data-q="3" x="${L}" y="${T + V / 2}" width="${S / 2}" height="${V / 2}" fill="${ACC}" fill-opacity="0"/>
    ${[1, 2, 3, 4].map((k) => `<line x1="${L + k * CW}" y1="${T}" x2="${L + k * CW}" y2="${T + V}" stroke="${LINE}"/><line x1="${L}" y1="${T + k * CH}" x2="${L + S}" y2="${T + k * CH}" stroke="${LINE}"/>`).join('')}
    <line x1="${L + S / 2}" y1="${T}" x2="${L + S / 2}" y2="${T + V}" stroke="${LINE2}" stroke-dasharray="4 6"/><line x1="${L}" y1="${T + V / 2}" x2="${L + S}" y2="${T + V / 2}" stroke="${LINE2}" stroke-dasharray="4 6"/>
    <rect x="${L}" y="${T}" width="${S}" height="${V}" rx="10" fill="none" stroke="${LINE2}"/>
    ${[[L + S - 16, T + 28, 'end', 0], [L + S - 16, T + V - 16, 'end', 1], [L + 16, T + 28, 'start', 2], [L + 16, T + V - 16, 'start', 3]].map(([x, y, a, k]) =>
      `<text class="mxa__ql" data-q="${k}" x="${x}" y="${y}" text-anchor="${a}" font-family="${MONO}" font-size="12" font-weight="500" letter-spacing="1.4" fill="${k === 0 ? ACC : INK3}">${esc(String(Q[k] || '').toUpperCase())} · ${fmt(byQ[k].length)}</text>`).join('')}
    ${[1, 2, 3, 4, 5].map((k) => `<text x="${px(k)}" y="${T + V + 22}" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${INK3}">${k}</text><text x="${L - 14}" y="${py(k) + 4}" text-anchor="end" font-family="${MONO}" font-size="12" fill="${INK3}">${k}</text>`).join('')}
    <text x="${L + S}" y="${T + V + 46}" text-anchor="end" font-family="${MONO}" font-size="12.5" font-weight="500" letter-spacing="1" fill="${INK2}">${esc(X.name.toUpperCase())} →</text>
    <text x="18" y="${T}" text-anchor="end" transform="rotate(-90 18 ${T})" font-family="${MONO}" font-size="12.5" font-weight="500" letter-spacing="1" fill="${INK2}">${esc(Y.name.toUpperCase())} →</text>
    <g class="mxa__guides" aria-hidden="true"><line class="mxa__gx" stroke="${ACC}" stroke-dasharray="3 4"/><line class="mxa__gy" stroke="${ACC}" stroke-dasharray="3 4"/></g>
    ${dots.filter((d) => !d.me).map((d) => `<circle class="mxa__o" cx="${d.cx.toFixed(1)}" cy="${d.cy.toFixed(1)}" r="4.5" fill="${INK3}" fill-opacity="0.55" data-tip="${esc(`${d.r.title}|${X.name} ${d.r.x} · ${Y.name} ${d.r.y}`)}"/>`).join('')}
    ${dots.filter((d) => d.me).map((d, k) => `<g class="mxa__me" data-id="${esc(d.r.id)}" data-q="${quadOf(d.r.x, d.r.y)}" data-x="${d.cx.toFixed(1)}" data-y="${d.cy.toFixed(1)}" tabindex="0" role="link" aria-label="${esc(`${d.r.title}: ${X.name} ${d.r.x}, ${Y.name} ${d.r.y}`)}" data-tip="${esc(tip(d.r))}" style="--k:${k}">
        <circle class="mxa__halo" cx="${d.cx.toFixed(1)}" cy="${d.cy.toFixed(1)}" r="16" fill="${ACC}" fill-opacity="0.14"/>
        <circle cx="${d.cx.toFixed(1)}" cy="${d.cy.toFixed(1)}" r="8" fill="${ACC}" stroke="#0b1520" stroke-width="2.5"/>
      </g>`).join('')}
  </svg>`;

  el.classList.add('mxa');
  el.innerHTML = `
    <div class="mxa__bar">
      <p class="mxa__lede"><b>${esc(opts.title || 'Cuadrante')}</b><span>${fmt(placed.length)} ${placed.length === 1 ? 'referencia situada' : 'referencias situadas'} por ${esc(X.name.toLowerCase())} y ${esc(Y.name.toLowerCase())}${restIn.length ? ' · en gris, el resto de referencias' : ''}</span></p>
      <div class="mxa__exp mono">
        <button type="button" class="chip" data-exp="png" data-tip="Descargar en PNG|Fondo transparente, a doble resolución">PNG transparente</button>
        <button type="button" class="chip" data-exp="svg" data-tip="Descargar en SVG|Vectorial, fondo transparente">SVG</button>
      </div>
    </div>
    <div class="mxa__body">
      <div class="mxa__stage">${svg}</div>
      <aside class="mxa__side">
        ${Q.map((name, k) => `<button type="button" class="mxa__card${k === 0 ? ' is-top' : ''}" data-pick="${k}" ${byQ[k].length ? '' : 'disabled'}>
          <small class="mono">${['Arriba a la derecha', 'Abajo a la derecha', 'Arriba a la izquierda', 'Abajo a la izquierda'][k]}</small>
          <b>${esc(name)}</b><em>${fmt(byQ[k].length)}<small>${placed.length ? ` · ${Math.round((byQ[k].length / placed.length) * 100)} %` : ''}</small></em>
        </button>`).join('')}
        ${loose.length ? `<div class="mxa__loose"><small class="mono">Sin situar · ${fmt(loose.length)}</small><p>Les falta ${esc(X.name.toLowerCase())} o ${esc(Y.name.toLowerCase())}:</p>
          <ul>${loose.map((r) => `<li><a href="${esc(r.href)}">${esc(r.title)}</a>${r.edit ? `<a class="mxa__go mono" href="${esc(r.edit)}" data-tip="Puntuar en el Editor">Completar →</a>` : ''}</li>`).join('')}</ul></div>` : ''}
      </aside>
    </div>
    <div class="mxa__list" aria-live="polite"></div>`;

  const root = el.querySelector('svg'), list = el.querySelector('.mxa__list');
  const byId = new Map(mine.map((r) => [String(r.id), r]));
  let picked = null;
  const draw = () => {
    root.classList.toggle('has-pick', picked !== null);
    el.querySelectorAll('.mxa__me').forEach((g) => g.classList.toggle('is-out', picked !== null && Number(g.dataset.q) !== picked));
    el.querySelectorAll('.mxa__q').forEach((q) => q.classList.toggle('is-picked', Number(q.dataset.q) === picked));
    el.querySelectorAll('.mxa__card').forEach((c) => c.setAttribute('aria-pressed', String(Number(c.dataset.pick) === picked)));
    if (picked === null) { list.innerHTML = ''; return; }
    const refs = byQ[picked];
    list.innerHTML = `<header class="mxa__lh"><small class="mono">${esc(Q[picked])}</small><b>${fmt(refs.length)} ${refs.length === 1 ? 'referencia' : 'referencias'}</b><button type="button" class="chip" data-pick="">× Quitar</button></header>
      <ul class="mxa__refs">${refs.map((r, k) => `<li style="--k:${k}"><a href="${esc(r.href)}" data-id="${esc(r.id)}"><b>${esc(r.title)}</b><small>${esc([r.client, `${X.name} ${r.x} · ${Y.name} ${r.y}`].filter(Boolean).join(' · '))}</small></a></li>`).join('')}</ul>`;
  };
  const guide = (g) => {
    const gx = el.querySelector('.mxa__gx'), gy = el.querySelector('.mxa__gy');
    root.classList.toggle('has-hover', Boolean(g));
    el.querySelectorAll('.mxa__me.is-hover').forEach((n) => n.classList.remove('is-hover'));
    if (!g) return;
    g.classList.add('is-hover');
    const x = g.dataset.x, y = g.dataset.y;
    Object.entries({ x1: x, y1: y, x2: x, y2: T + V }).forEach(([k, v]) => gx.setAttribute(k, v));
    Object.entries({ x1: L, y1: y, x2: x, y2: y }).forEach(([k, v]) => gy.setAttribute(k, v));
  };
  root.addEventListener('pointerover', (e) => guide(e.target.closest('.mxa__me')));
  root.addEventListener('pointerleave', () => guide(null));
  list.addEventListener('pointerover', (e) => { const a = e.target.closest('[data-id]'); guide(a ? el.querySelector(`.mxa__me[data-id="${CSS.escape(a.dataset.id)}"]`) : null); });
  list.addEventListener('pointerleave', () => guide(null));
  const openRef = (id) => { const r = byId.get(String(id)); if (!r?.href) return; const a = Object.assign(document.createElement('a'), { href: r.href }); el.append(a); a.click(); a.remove(); };
  el._mxa = { open: openRef, pick: (k) => { picked = k === '' || k === null || Number(k) === picked ? null : Number(k); draw(); }, exp: (kind) => exportSvg(root, kind, opts.file || 'cuadrante') };
  draw();
  if (el._mxaBound) return;
  el._mxaBound = true; // los manejadores del contenedor, una sola vez: trabajan con el último pintado
  el.addEventListener('click', (e) => {
    const S = el._mxa, me = e.target.closest('.mxa__me'), p = e.target.closest('[data-pick]'), x = e.target.closest('[data-exp]');
    if (me) S.open(me.dataset.id);
    else if (p) S.pick(p.dataset.pick);
    else if (x) S.exp(x.dataset.exp);
  });
  el.addEventListener('keydown', (e) => {
    const me = e.target.closest?.('.mxa__me');
    if (me && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el._mxa.open(me.dataset.id); }
  });
  el.addEventListener('focusin', (e) => { const me = e.target.closest?.('.mxa__me'); if (me) guide(me); });
}

// Exportación sin fondo: el SVG lleva sus colores escritos; en PNG, a doble resolución
async function exportSvg(svg, kind, file) {
  const copy = svg.cloneNode(true);
  copy.querySelector('.mxa__guides')?.remove();
  copy.querySelectorAll('[class],[style],[tabindex],[role],[data-tip]').forEach((n) => ['class', 'style', 'tabindex', 'role', 'data-tip'].forEach((a) => n.removeAttribute(a)));
  copy.removeAttribute('class');
  const w = W, h = H + 30;
  copy.setAttribute('width', w); copy.setAttribute('height', h);
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(copy)}`], { type: 'image/svg+xml;charset=utf-8' });
  const save = (b, ext) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: `${file}.${ext}` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  if (kind === 'svg') { save(blob, 'svg'); return; }
  await document.fonts?.ready;
  const img = new Image(), url = URL.createObjectURL(blob);
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = url; });
  const c = document.createElement('canvas');
  c.width = w * 2; c.height = h * 2;
  c.getContext('2d').drawImage(img, 0, 0, w * 2, h * 2);
  URL.revokeObjectURL(url);
  c.toBlob((b) => b && save(b, 'png'), 'image/png');
}
