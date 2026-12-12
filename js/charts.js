// Gráficos sin dependencias, hechos con HTML y CSS. Una sola serie por gráfico:
// el tono de acento señala el máximo o el elemento bajo el cursor, nunca categorías.
// Cada gráfico lleva tooltip (data-tip) y una tabla desplegable con los mismos datos.
import { esc, fmt } from './app.js';

function niceMax(m, integer) {
  if (m <= 0) return 1;
  if (integer && m <= 10) return m % 2 ? m + 1 : m;
  const pow = 10 ** Math.floor(Math.log10(m));
  return [1, 2, 2.5, 5, 10].map((k) => k * pow).find((v) => v >= m);
}

function dataTable(headers, rows) {
  return `<details class="data mono"><summary>Ver tabla</summary><table class="table"><thead><tr>${
    headers.map((h, k) => `<th${k ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r) => `<tr>${r.map((c, k) => `<td${k ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}

const empty = '<p class="mono">Sin datos para este filtro.</p>';

// --- Gráficos de exploración ------------------------------------------------

/**
 * Nube de términos: cuanto más se repite un término, más grande, más grueso y más luminoso. Los más
 * repetidos van al centro y los tres primeros se destacan con el acento. words: [{label, value}] ordenado.
 */
export function terms(el, words, { unit = 'referencias', limit = 48 } = {}) {
  if (!words.length) { el.innerHTML = empty; return; }
  const list = words.slice(0, limit), max = list[0].value, min = list[list.length - 1].value;
  const t = (v) => (max === min ? 0.5 : (v - min) / (max - min));
  const placed = [];
  list.forEach((w, i) => (i % 2 ? placed.push(w) : placed.unshift(w)));
  const rank = new Map(list.map((w, i) => [w, i]));
  el.innerHTML = `<ul class="terms" aria-label="Términos por repetición">${placed.map((w) => {
    const i = rank.get(w), tier = i < 3 && w.value > 1 && w.value > min ? ' is-top' : w.value > 1 ? ' is-rep' : '';
    return `<li class="terms__w${tier}" tabindex="0" style="--t:${t(w.value).toFixed(2)};--i:${i}" data-tip="${esc(`${w.label}|${fmt(w.value)} ${unit}`)}">${esc(w.label)}${w.value > 1 ? `<sup>${fmt(w.value)}</sup>` : ''}</li>`;
  }).join('')}</ul>${dataTable(['Término', unit[0].toUpperCase() + unit.slice(1)], words.map((w) => [w.label, fmt(w.value)]))}`;
}

/**
 * Barras apiladas por periodo: el total encima y, dentro, cada serie con su color (la primera abajo).
 * periods: [etiqueta]; series: [{label, values: [n por periodo], other?, color?}]
 */
export function stacked(el, periods, series, { unit = 'referencias' } = {}) {
  const totals = periods.map((_, i) => series.reduce((s, x) => s + x.values[i], 0));
  if (!periods.length || !series.length || !totals.some(Boolean)) { el.innerHTML = empty; return; }
  const max = niceMax(Math.max(...totals), true), every = Math.ceil(periods.length / 14);
  const col = (sr, k) => sr.color || seriesColor(k, sr.other);
  const tip = (i) => [periods[i], `${fmt(totals[i])} ${unit}`, ...series.filter((sr) => sr.values[i]).map((sr) => `${sr.label}: ${fmt(sr.values[i])}`)].join('|');
  el.innerHTML = `
    <div class="stk" role="group" aria-label="${esc(unit)} por periodo">
      <div class="cols__grid">${[0, 0.5, 1].map((k) => `<i style="bottom:${k * 100}%"><span>${fmt(max * k)}</span></i>`).join('')}</div>
      ${periods.map((p, i) => `
        <div class="stk__c" tabindex="0" data-tip="${esc(tip(i))}" style="--v:${(totals[i] / max).toFixed(4)};--k:${i}">
          <div class="stk__bar">${series.map((sr, k) => (sr.values[i] ? `<i style="flex:${sr.values[i]};background:${col(sr, k)}"></i>` : '')).join('')}</div>
          ${totals[i] ? `<b class="stk__top">${fmt(totals[i])}</b>` : ''}
          ${i % every === 0 ? `<span class="cols__x">${esc(p)}</span>` : ''}
        </div>`).join('')}
    </div>
    ${series.length > 1 ? `<ul class="legend">${series.map((sr, k) => ({ sr, k, n: sr.values.reduce((a, b) => a + b, 0) })).filter((x) => x.n).map(({ sr, k, n }) => `<li><i style="background:${col(sr, k)}"></i>${esc(sr.label)} · ${fmt(n)}</li>`).join('')}</ul>` : ''}
    ${dataTable(['', ...series.map((sr) => sr.label), 'Total'], periods.map((p, i) => [p, ...series.map((sr) => sr.values[i]), totals[i]]))}`;
}

// --- Gráficos con varias series y de relación ---------------------------------

// Colores categóricos en orden fijo (css/style.css → --s1…--s5); --s-other agrupa el resto.
const SERIES = ['--s1', '--s2', '--s3', '--s4', '--s5'];
const seriesColor = (k, other = false) => `var(${other ? '--s-other' : SERIES[k % SERIES.length]})`;
const clip = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1)}…` : String(t));

/** Burbujas empaquetadas: el área indica el peso de cada elemento. data: [{label, value}] ordenado. */
export function pack(el, data, { unit = 'referencias', limit = 22 } = {}) {
  if (!data.length) { el.innerHTML = empty; return; }
  const top = data[0].value;
  const nodes = data.slice(0, limit).map((d, k) => ({ ...d, k, r: 17 + 43 * Math.sqrt(d.value / top) }));
  const placed = [];
  nodes.forEach((nd) => {
    // Cada burbuja se coloca en el primer hueco libre de una espiral que sale del centro
    for (let t = 0; ; t += 0.2) {
      const x = Math.cos(t) * t * 2.9, y = Math.sin(t) * t * 1.7;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + nd.r + 4)) { Object.assign(nd, { x, y }); placed.push(nd); break; }
    }
  });
  const x0 = Math.min(...nodes.map((d) => d.x - d.r)) - 4, x1 = Math.max(...nodes.map((d) => d.x + d.r)) + 4;
  const y0 = Math.min(...nodes.map((d) => d.y - d.r)) - 4, y1 = Math.max(...nodes.map((d) => d.y + d.r)) + 4;
  const lines = (d) => {
    const max = Math.floor((d.r * 2 - 10) / 6.1), out = [''];
    String(d.label).split(/\s+/).forEach((w) => { if (`${out.at(-1)} ${w}`.trim().length <= max) out[out.length - 1] = `${out.at(-1)} ${w}`.trim(); else out.push(w); });
    const all = out.filter(Boolean), kept = all.slice(0, 2).map((l) => clip(l, max));
    if (all.length > 2) kept[1] = clip(`${kept[1]}…`, max);
    return kept;
  };
  el.innerHTML = `
    <svg class="plot pack" viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" role="group" aria-label="${esc(unit)}">
      ${nodes.map((d) => {
        const ls = d.r >= 30 ? lines(d) : [];
        return `<circle tabindex="0" cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.r.toFixed(1)}" style="--v:${(d.value / top).toFixed(2)};--k:${d.k}" data-tip="${esc(`${d.label}|${fmt(d.value)} ${unit}`)}"/>
          ${ls.map((l, i) => `<text x="${d.x.toFixed(1)}" y="${(d.y - (ls.length - 1) * 6.5 + i * 13 - 3).toFixed(1)}" text-anchor="middle" style="--k:${d.k}">${esc(l)}</text>`).join('')}
          <text class="pack__n" x="${d.x.toFixed(1)}" y="${(ls.length ? d.y + ls.length * 6.5 + 9 : d.y + 4).toFixed(1)}" text-anchor="middle" style="--k:${d.k}">${fmt(d.value)}</text>`;
      }).join('')}
    </svg>${dataTable(['', unit], data.map((d) => [d.label, d.value]))}`;
}

/** Barras radiales: un anillo por elemento, de mayor a menor. data: [{label, value}] ordenado. */
export function radial(el, data, { unit = 'referencias', limit = 8 } = {}) {
  if (!data.length) { el.innerHTML = empty; return; }
  const rows = data.slice(0, limit), top = rows[0].value, n = rows.length;
  const W = 400, H = 340, cx = 214, cy = 172, R = 156, gap = 5, w = Math.min(15, (R - 30) / n - gap);
  const single = rows.filter((x) => x.value === top).length === 1;
  el.innerHTML = `
    <svg class="plot rad" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(unit)}">
      ${rows.map((d, k) => {
        const r = R - k * (w + gap), arc = `M${cx} ${(cy - r).toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 1 1 ${(cx - r).toFixed(1)} ${cy}`;
        const len = 1.5 * Math.PI * r * (d.value / top);
        return `<path class="rad__t" d="${arc}" stroke-width="${w.toFixed(1)}"/>
          <path class="rad__b${k === 0 && single ? ' is-max' : ''}" tabindex="0" d="${arc}" stroke-width="${w.toFixed(1)}" stroke-dasharray="${len.toFixed(1)} 9999" style="--k:${k}" data-tip="${esc(`${d.label}|${fmt(d.value)} ${unit}`)}"/>
          <text class="plot__n" x="${cx - 12}" y="${(cy - r + 4).toFixed(1)}" text-anchor="end">${esc(clip(d.label, 26))} <tspan class="plot__v">${fmt(d.value)}</tspan></text>`;
      }).join('')}
    </svg>${dataTable(['', unit], data.map((d) => [d.label, d.value]))}`;
}

/** Grafo circular compacto: qué elementos aparecen juntos. nodes: [{label, value}], links: [{a, b, value}] (índices). */
export function network(el, nodes, links, { unit = 'proyectos' } = {}) {
  if (nodes.length < 2 || !links.length) { el.innerHTML = '<p class="mono">Aún no hay combinaciones que mostrar.</p>'; return; }
  const W = 460, H = 360, cx = W / 2, cy = H / 2, R = 112, n = nodes.length;
  const pos = nodes.map((_, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return { a, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R }; });
  const top = Math.max(...links.map((l) => l.value)), big = Math.max(...nodes.map((d) => d.value));
  el.innerHTML = `
    <svg class="plot net" viewBox="0 0 ${W} ${H}" role="group" aria-label="Combinaciones">
      ${[...links].sort((p, q) => p.value - q.value).map((l) => {
        const p = pos[l.a], q = pos[l.b], qx = cx + ((p.x + q.x) / 2 - cx) * 0.2, qy = cy + ((p.y + q.y) / 2 - cy) * 0.2;
        return `<path class="net__l" data-a="${l.a}" data-b="${l.b}" d="M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${qx.toFixed(1)} ${qy.toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}" stroke-width="${(1 + (l.value / top) * 5).toFixed(1)}" style="--o:${(0.22 + 0.6 * (l.value / top)).toFixed(2)}"/>`;
      }).join('')}
      ${nodes.map((d, i) => {
        const p = pos[i], c = Math.cos(p.a), lx = cx + c * (R + 14), ly = cy + Math.sin(p.a) * (R + 14) + 4;
        const anchor = Math.abs(c) < 0.25 ? 'middle' : c > 0 ? 'start' : 'end';
        return `<g class="net__n" tabindex="0" data-i="${i}" data-tip="${esc(`${d.label}|${fmt(d.value)} ${unit}`)}">
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(4 + 6 * Math.sqrt(d.value / big)).toFixed(1)}"/>
          <text x="${lx.toFixed(1)}" y="${(ly + (anchor === 'middle' ? Math.sign(Math.sin(p.a)) * 6 : 0)).toFixed(1)}" text-anchor="${anchor}">${esc(clip(d.label, 20))}</text></g>`;
      }).join('')}
    </svg>${dataTable(['', '', 'En común'], [...links].sort((p, q) => q.value - p.value).map((l) => [nodes[l.a].label, nodes[l.b].label, l.value]))}`;
  // Al señalar un nodo se quedan encendidos solo sus enlaces y sus vecinos
  const svg = el.querySelector('svg');
  const focus = (i) => {
    svg.classList.toggle('is-focus', i !== null);
    const near = new Set([i]);
    svg.querySelectorAll('.net__l').forEach((p) => {
      const a = Number(p.dataset.a), b = Number(p.dataset.b), on = i !== null && (a === i || b === i);
      p.classList.toggle('is-on', on);
      if (on) { near.add(a); near.add(b); }
    });
    svg.querySelectorAll('.net__n').forEach((g) => g.classList.toggle('is-on', near.has(Number(g.dataset.i))));
  };
  const over = (e) => { const g = e.target.closest('.net__n'); focus(g ? Number(g.dataset.i) : null); };
  svg.addEventListener('pointerover', over);
  svg.addEventListener('focusin', over);
  svg.addEventListener('pointerleave', () => focus(null));
  svg.addEventListener('focusout', () => focus(null));
}

// --- Mundos de la IA -------------------------------------------------------------

/**
 * Dos mundos que se solapan, cada uno con sus líneas como satélites. worlds: dos elementos
 * [{name, claim, total, lines: [{name, value, tip}]}]; both: proyectos que están en los dos.
 * Cada satélite lleva data-line con el nombre de la línea, para que la página filtre al pulsarlo.
 */
export function worlds(el, pair, { both = 0, bothTip = '', unit = 'proyectos', base = null, table = true } = {}) {
  if (pair.length < 2) { el.innerHTML = empty; return; }
  const W = 820, H = 384, cy = 196, R = 150;
  const top = Math.max(1, ...pair.flatMap((w) => w.lines.map((l) => l.value)));
  const clip = (t) => (String(t).length > 22 ? `${String(t).slice(0, 21)}…` : String(t));
  const side = (w, k) => {
    const left = k === 0, cx = left ? 300 : 520, hub = left ? cx - 36 : cx + 36, n = w.lines.length;
    // Los satélites se reparten en el arco exterior de su mundo, lejos de la zona común
    const spread = n > 1 ? Math.min(150, 60 * (n - 1) + 20) : 0;
    const sats = w.lines.map((l, i) => {
      const deg = (left ? 180 : 0) + (n > 1 ? -spread / 2 + (spread * i) / (n - 1) : 0), a = (deg * Math.PI) / 180;
      const x = hub + Math.cos(a) * 88, y = cy + Math.sin(a) * 88 * (left ? -1 : 1), r = l.value ? 21 + 17 * Math.sqrt(l.value / top) : 17;
      const lx = left ? x - r - 9 : x + r + 9;
      return `<g class="wd__sat${l.value ? '' : ' is-empty'}" style="--i:${i + k * 3}" tabindex="0" role="button" data-line="${esc(l.name)}" data-tip="${esc(l.tip || `${l.name}|${fmt(l.value)} ${unit}`)}">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}"/>
        <text class="wd__n" x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle">${fmt(l.value)}</text>
        <text class="wd__l" x="${lx.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${left ? 'end' : 'start'}">${esc(clip(l.name))}</text>
      </g>`;
    }).join('');
    return `<g class="wd__w wd__w--${left ? 'a' : 'b'}">
      <circle class="wd__ring" cx="${cx}" cy="${cy}" r="${R}" pathLength="100"/>
      <circle class="wd__orbit" cx="${hub}" cy="${cy}" r="88" style="transform-origin:${hub}px ${cy}px"/>
      <text class="wd__t" x="${left ? 232 : 588}" y="22" text-anchor="middle">${esc(w.name)}</text>
      <text class="wd__c" x="${left ? 232 : 588}" y="${H - 6}" text-anchor="middle">${fmt(w.total)} ${unit}</text>
      ${sats}
    </g>`;
  };
  el.innerHTML = `
    <svg class="plot wd" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(pair.map((w) => w.name).join(' y '))}">
      ${pair.slice(0, 2).map(side).join('')}
      <g class="wd__both" tabindex="0" data-tip="${esc(bothTip || `En los dos mundos|${fmt(both)} ${unit}`)}">
        <text class="wd__bn" x="410" y="${cy + 8}" text-anchor="middle">${fmt(both)}</text>
        <text class="wd__bl" x="410" y="${cy + 26}" text-anchor="middle">en ambos</text>
      </g>
    </svg>
    ${base?.items?.length ? `<div class="wd__base">
      <p class="wd__base-t mono"><b>${esc(base.name)}</b>${base.note ? `<span>${esc(base.note)}</span>` : ''}</p>
      <div class="wd__base-i">${base.items.map((l, i) => `<button type="button" class="wd__g${l.value ? '' : ' is-empty'}" style="--i:${i}" data-line="${esc(l.name)}" data-tip="${esc(l.tip || `${l.name}|${fmt(l.value)} ${unit}`)}"><b>${fmt(l.value)}</b><span>${esc(l.name)}</span></button>`).join('')}</div>
    </div>` : ''}
    <div class="wd__claims mono">${pair.slice(0, 2).map((w, k) => `<p class="is-${k ? 'b' : 'a'}"><b></b>${esc(w.claim || '')}</p>`).join('')}</div>
    ${table ? dataTable(['', 'Mundo', 'Proyectos'], [...pair.flatMap((w) => w.lines.map((l) => [l.name, w.name, l.value])), ...(base?.items || []).map((l) => [l.name, base.name, l.value])]) : ''}`;
}

// --- Mapa teselado de España ------------------------------------------------

// Una casilla hexagonal por comunidad o ciudad autónoma, colocada según su posición aproximada
// (fila, columna; las filas impares van media casilla a la derecha). Canarias, al suroeste, separada.
const HEX_ES = [
  ['GAL', 'Galicia', 0, 0], ['AST', 'Asturias', 0, 1], ['CAN', 'Cantabria', 0, 2], ['PVA', 'País Vasco', 0, 3], ['NAV', 'Navarra', 0, 4],
  ['CYL', 'Castilla y León', 1, 1], ['RIO', 'La Rioja', 1, 3], ['ARA', 'Aragón', 1, 4], ['CAT', 'Cataluña', 1, 5],
  ['EXT', 'Extremadura', 2, 1], ['MAD', 'Madrid', 2, 2], ['CLM', 'Castilla-La Mancha', 2, 3], ['VAL', 'Comunitat Valenciana', 2, 4], ['BAL', 'Illes Balears', 2, 6],
  ['AND', 'Andalucía', 3, 2], ['MUR', 'Murcia', 3, 3],
  ['CNR', 'Canarias', 4, 0], ['CEU', 'Ceuta', 4, 2], ['MEL', 'Melilla', 4, 3],
];
// Nombres con los que puede venir cada una (sin mayúsculas, tildes, artículos ni prefijos oficiales)
const HEX_ALIAS = { PVA: ['euskadi', 'paisvasco'], CAT: ['catalunya'], VAL: ['valenciana', 'comunidadvalenciana', 'paisvalencia'], BAL: ['baleares', 'islasbaleares', 'balears'],
  AND: ['andalucia'], MAD: ['madrid'], MUR: ['murcia'], NAV: ['navarra', 'nafarroa'], AST: ['asturias'], CNR: ['canarias', 'islascanarias'] };
const hexKey = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\b(comunidad|comunitat|foral|autonoma|region|principado|de|del|la|las|el|illes|islas|ciudad)\b/g, '').replace(/[^a-z]/g, '');
/** La comunidad (código de HEX_ES) de un texto de región, o null. */
export function hexRegion(name) {
  const k = hexKey(name);
  if (!k) return null;
  const hit = HEX_ES.find(([code, label]) => hexKey(label) === k || (HEX_ALIAS[code] || []).some((a) => a === k || hexKey(a) === k));
  return hit ? hit[0] : null;
}

/**
 * Mapa de hexágonos de las comunidades: values Map(código → {value, total, tip}). El relleno crece con value
 * (una sola escala, del fondo al acento cálido de la IA); total > 0 sin value se marca con borde (hay
 * referencias, pero ninguna cuenta); el resto queda apagado. unit: «proyectos con IA».
 */
function hexmap(el, values, { unit = 'proyectos', one = 'proyecto', totalUnit = 'referencias', totalOne = 'referencia', table = true } = {}) {
  const R = 24, W = Math.sqrt(3) * R, H = 1.5 * R, pad = 1;
  // px: margen lateral para que el trazo del primer hexágono (dibujado 1,5 más pequeño) toque el borde del contenido
  const px = 0.5 - 1.5 * Math.cos(Math.PI / 6);
  const max = Math.max(1, ...[...values.values()].map((v) => v.value || 0));
  const pos = ([, , row, col]) => [px + W / 2 + col * W + (row % 2 ? W / 2 : 0), pad + R + row * H + (row === 4 ? R * 0.35 : 0)];
  const pts = HEX_ES.map(pos);
  const vw = Math.max(...pts.map(([x]) => x)) + W / 2 + px, vh = Math.max(...pts.map(([, y]) => y)) + R + pad;
  const hex = (x, y) => Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 3) * k - Math.PI / 2; return `${(x + (R - 1.5) * Math.cos(a)).toFixed(1)},${(y + (R - 1.5) * Math.sin(a)).toFixed(1)}`; }).join(' ');
  const rows = HEX_ES.map((t, i) => ({ t, xy: pts[i], d: values.get(t[0]) || { value: 0, total: 0 } }));
  el.innerHTML = `<svg class="hexmap" viewBox="0 0 ${vw.toFixed(0)} ${vh.toFixed(0)}" role="img" aria-label="Mapa de hexágonos por comunidad autónoma">
    ${rows.map(({ t: [code, name], xy: [x, y], d }, i) => `<g class="hexmap__t${d.value ? ' is-on' : d.total ? ' is-ref' : ''}" style="--i:${i};--v:${(d.value / max).toFixed(3)}" tabindex="${d.total ? 0 : -1}" data-code="${code}" data-name="${esc(name)}"
      data-tip="${esc(`${name}|${d.total ? `${fmt(d.value)} ${d.value === 1 ? one : unit} de ${fmt(d.total)} ${d.total === 1 ? totalOne : totalUnit}${d.tip ? ` · ${d.tip}` : ''}` : `Sin ${totalUnit}`}`)}">
      <polygon points="${hex(x, y)}"/><text class="hexmap__c" x="${x.toFixed(1)}" y="${(y - (d.value ? 4 : -3)).toFixed(1)}" text-anchor="middle">${code}</text>${d.value ? `<text class="hexmap__n" x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" text-anchor="middle">${fmt(d.value)}</text>` : ''}
    </g>`).join('')}
  </svg>
  <p class="hexmap__key mono"><span><i class="is-on"></i>Con IA <em>· más tono, más proyectos</em></span><span><i class="is-ref"></i>Sin IA</span></p>
  ${table ? dataTable(['Comunidad', unit[0].toUpperCase() + unit.slice(1), totalUnit[0].toUpperCase() + totalUnit.slice(1)], rows.filter((r) => r.d.total).sort((a, b) => b.d.value - a.d.value || b.d.total - a.d.total).map((r) => [r.t[1], fmt(r.d.value), fmt(r.d.total)])) : ''}`;
}

/**
 * Panel «Proyectos con IA» (Insights → Visión IA y Mis referencias → Visión IA): anillo con el peso de la IA,
 * cifras (proyectos con IA, clientes, acciones distintas, desde) y «Dónde está la IA», el mapa de hexágonos
 * por comunidad. entries: [{ ref, ai: { is, lines: Set } }] con todas las referencias del ámbito; table: false, sin «Ver tabla»;
 * summary: false, solo el mapa (sin anillo ni cifras), a todo el ancho.
 */
export function aiHero(el, entries, { table = true, summary = true } = {}) {
  const ai = entries.filter((e) => e.ai.is), part = ai.length / Math.max(1, entries.length), C = 2 * Math.PI * 62;
  const first = Math.min(...ai.map((e) => e.ref.year || Infinity));
  const acts = new Set(ai.flatMap((e) => [...e.ai.lines])), clients = new Set(ai.map((e) => e.ref.client).filter(Boolean));
  // Un hexágono por comunidad (campo región): relleno, proyectos con IA; borde, referencias aún sin IA;
  // en el tooltip, las tres líneas de IA más presentes allí
  const hexes = new Map();
  entries.forEach(({ ref, ai: a }) => {
    const code = hexRegion(ref.region);
    if (!code) return;
    const h = hexes.get(code) || { value: 0, total: 0, lines: new Map() };
    h.total += 1;
    if (a.is) { h.value += 1; a.lines.forEach((l) => h.lines.set(l, (h.lines.get(l) || 0) + 1)); }
    hexes.set(code, h);
  });
  hexes.forEach((h) => { h.tip = [...h.lines].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([l]) => l).join(', '); });
  const unplaced = ai.filter((e) => !hexRegion(e.ref.region)).length;
  el.classList.toggle('aihero--map', !summary);
  el.innerHTML = `${summary ? `
    <div class="aihero__top">
      <svg class="ring" viewBox="0 0 160 160" role="img" aria-label="${Math.round(part * 100)} % de las referencias usan IA">
        <defs><linearGradient id="aiRingG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--c-accent)"/><stop offset="1" style="stop-color:var(--c-accent-2)"/></linearGradient></defs>
        <circle class="ring__t" cx="80" cy="80" r="62"/>
        <circle class="ring__v" cx="80" cy="80" r="62" transform="rotate(-90 80 80)" stroke-dasharray="${(C * part).toFixed(1)} 9999"/>
        <text class="ring__n" x="80" y="86" text-anchor="middle">${Math.round(part * 100)} %</text>
        <text class="ring__l" x="80" y="104" text-anchor="middle">del total</text>
      </svg>
      <dl>
        <div><dt>Proyectos con IA</dt><dd>${fmt(ai.length)}<small>de ${fmt(entries.length)}</small></dd></div>
        <div><dt>Clientes</dt><dd>${fmt(clients.size)}</dd></div>
        <div><dt>Acciones distintas</dt><dd>${fmt(acts.size)}</dd></div>
        ${Number.isFinite(first) ? `<div><dt>Desde</dt><dd>${first}</dd></div>` : ''}
      </dl>
    </div>` : ''}
    <section><h3 class="mono"><b>Dónde está la IA</b> proyectos con IA por comunidad${unplaced ? ` · ${fmt(unplaced)} sin región` : ''}</h3><div class="aihero__map"></div></section>`;
  hexmap(el.querySelector('.aihero__map'), hexes, { unit: 'proyectos con IA', one: 'proyecto con IA', table });
}
