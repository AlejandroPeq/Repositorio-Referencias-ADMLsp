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

export function dataTable(headers, rows) {
  return `<details class="data mono"><summary>Ver tabla</summary><table class="table"><thead><tr>${
    headers.map((h, k) => `<th${k ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r) => `<tr>${r.map((c, k) => `<td${k ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}

const empty = '<p class="mono">Sin datos para este filtro.</p>';

/** Barras verticales. data: [{label, value}] */
export function columns(el, data, { format = fmt, unit = '', integer = true, name = 'Valor' } = {}) {
  if (!data.length) { el.innerHTML = empty; return; }
  const top = Math.max(...data.map((d) => d.value));
  const max = niceMax(top, integer);
  const every = Math.ceil(data.length / 14);
  // El máximo solo se destaca si es único; con empates no hay nada que señalar.
  const peak = (d) => d.value === top && top > 0 && data.filter((x) => x.value === top).length === 1;
  const tip = (d) => `${d.label}|${format(d.value)}${unit ? ` ${unit}` : ''}`;
  el.innerHTML = `
    <div class="cols" role="group" aria-label="${esc(name)}">
      <div class="cols__grid">${[0, 0.5, 1].map((k) => `<i style="bottom:${k * 100}%"><span>${format(max * k)}</span></i>`).join('')}</div>
      ${data.map((d, k) => `
        <div class="cols__c${peak(d) ? ' is-max' : ''}" tabindex="0" data-tip="${esc(tip(d))}" style="--v:${d.value / max}">
          <div class="cols__bar"></div>
          ${peak(d) ? `<b class="cols__top">${format(d.value)}</b>` : ''}
          ${k % every === 0 ? `<span class="cols__x">${esc(d.label)}</span>` : ''}
        </div>`).join('')}
    </div>${dataTable(['', name], data.map((d) => [d.label, format(d.value)]))}`;
}

/** Ranking de barras horizontales. data: [{label, value}] ya ordenado. */
export function hbars(el, data, { format = fmt, unit = '', limit = 10, max = null, name = 'Valor' } = {}) {
  if (!data.length) { el.innerHTML = empty; return; }
  const rows = data.slice(0, limit);
  const top = max ?? Math.max(...rows.map((d) => d.value), 1);
  el.innerHTML = `<div class="hbars">${rows.map((d) => `
    <div class="hbar" tabindex="0" data-tip="${esc(`${d.label}|${format(d.value)}${unit ? ` ${unit}` : ''}`)}">
      <span class="hbar__l">${esc(d.label)}</span>
      <span class="hbar__t"><i style="--v:${d.value / top}"></i></span>
      <span class="hbar__v">${format(d.value)}</span>
    </div>`).join('')}</div>${data.length > limit ? dataTable(['', name], data.map((d) => [d.label, format(d.value)])) : ''}`;
}

/** Mapa de calor de un solo tono. value(row, col) → número. */
export function heat(el, rows, cols, value, { unit = '', years = true } = {}) {
  if (!rows.length || !cols.length) { el.innerHTML = empty; return; }
  const grid = rows.map((r) => cols.map((c) => value(r, c)));
  const max = Math.max(1, ...grid.flat());
  el.innerHTML = `
    <div class="heat" style="grid-template-columns:minmax(90px,170px) repeat(${cols.length},minmax(${years ? 22 : 46}px,${years ? 46 : 72}px))">
      ${rows.map((r, i) => `<span class="heat__r">${esc(r)}</span>${cols.map((c, j) => {
        const v = grid[i][j];
        return `<span class="heat__cell${v / max > 0.55 ? ' is-hi' : ''}" tabindex="0" style="--v:${v ? 0.2 + 0.8 * (v / max) : 0}" data-tip="${esc(`${r} · ${c}|${fmt(v)} ${unit}`)}">${v ? fmt(v) : ''}</span>`;
      }).join('')}`).join('')}
      <span></span>${cols.map((c, j) => `<span class="heat__c" title="${esc(c)}">${years ? (cols.length > 12 && j % 2 ? '' : esc(String(c).slice(-2))) : esc(c)}</span>`).join('')}
    </div>
    <p class="heat__legend mono">0 <i></i> ${fmt(max)} ${esc(unit)}</p>
    ${dataTable(['', ...cols], rows.map((r, i) => [r, ...grid[i]]))}`;
}

// --- Gráficos de exploración ------------------------------------------------

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Cronograma. rows: [{label, start, end, tip}] con fechas en milisegundos. */
export function gantt(el, rows) {
  if (!rows.length) { el.innerHTML = empty; return; }
  let min = Math.min(...rows.map((r) => r.start)), max = Math.max(...rows.map((r) => r.end));
  const a = new Date(min), b = new Date(max);
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
  const byMonth = months <= 24;
  // El eje empieza y acaba en un límite de mes o de año para que las marcas caigan en sitio redondo
  min = (byMonth ? new Date(a.getFullYear(), a.getMonth(), 1) : new Date(a.getFullYear(), 0, 1)).getTime();
  max = (byMonth ? new Date(b.getFullYear(), b.getMonth() + 1, 1) : new Date(b.getFullYear() + 1, 0, 1)).getTime();
  const pos = (t) => ((t - min) / (max - min)) * 100;
  const every = byMonth ? Math.ceil(months / 12) : Math.ceil((b.getFullYear() - a.getFullYear() + 1) / 12);
  const ticks = [];
  for (let d = new Date(min); d.getTime() < max; byMonth ? d.setMonth(d.getMonth() + 1) : d.setFullYear(d.getFullYear() + 1)) {
    const k = byMonth ? d.getMonth() + d.getFullYear() * 12 : d.getFullYear();
    if (k % every) continue;
    const year = d.getMonth() === 0 || !ticks.length ? ` ${String(d.getFullYear()).slice(-2)}` : '';
    ticks.push({ at: pos(d.getTime()), label: byMonth ? `${MONTHS[d.getMonth()]}${year}` : String(d.getFullYear()) });
  }
  const now = Date.now(), today = now > min && now < max;
  const grid = ticks.map((t) => `<i style="left:${t.at.toFixed(2)}%"></i>`).join('') + (today ? `<u style="left:${pos(now).toFixed(2)}%"></u>` : '');
  el.innerHTML = `
    <div class="gantt">
      <div class="gantt__r gantt__r--axis"><span></span><span class="gantt__t">${ticks.map((t) => `<em style="left:${t.at.toFixed(2)}%">${esc(t.label)}</em>`).join('')}</span></div>
      ${rows.map((r) => `
        <div class="gantt__r" tabindex="0" data-tip="${esc(r.tip)}">
          <span class="gantt__l">${esc(r.label)}</span>
          <span class="gantt__t">${grid}<b style="left:${pos(r.start).toFixed(2)}%;width:${Math.max(0.6, pos(r.end) - pos(r.start)).toFixed(2)}%"></b></span>
        </div>`).join('')}
    </div>${today ? '<p class="heat__legend mono"><u class="gantt__now"></u> Hoy</p>' : ''}`;
}

/** Burbujas. pts: [{x, y, r, label, tip}] */
export function bubbles(el, pts, { xName = '', yName = '', fx = fmt, fy = fmt } = {}) {
  if (!pts.length) { el.innerHTML = empty; return; }
  const W = 640, H = 330, m = { l: 62, r: 20, t: 16, b: 44 };
  const xm = niceMax(Math.max(...pts.map((p) => p.x)), false), ym = niceMax(Math.max(...pts.map((p) => p.y)), false);
  const rm = Math.max(...pts.map((p) => p.r || 0));
  const X = (v) => m.l + (v / xm) * (W - m.l - m.r), Y = (v) => H - m.b - (v / ym) * (H - m.t - m.b);
  const R = (v) => (rm ? 6 + 16 * Math.sqrt((v || 0) / rm) : 9);
  const mid = (H - m.b + m.t) / 2;
  el.innerHTML = `
    <svg class="plot" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(`${yName} frente a ${xName}`)}">
      ${[0, 0.5, 1].map((k) => `<line class="plot__g" x1="${m.l}" x2="${W - m.r}" y1="${Y(ym * k)}" y2="${Y(ym * k)}"/>
        <text class="plot__t" x="${m.l - 8}" y="${Y(ym * k) + 4}" text-anchor="end">${esc(fy(ym * k))}</text>
        <text class="plot__t" x="${X(xm * k)}" y="${H - m.b + 18}" text-anchor="middle">${esc(fx(xm * k))}</text>`).join('')}
      <text class="plot__n" x="${(W + m.l - m.r) / 2}" y="${H - 6}" text-anchor="middle">${esc(xName)}</text>
      <text class="plot__n" x="14" y="${mid}" text-anchor="middle" transform="rotate(-90 14 ${mid})">${esc(yName)}</text>
      ${[...pts].sort((p, q) => (q.r || 0) - (p.r || 0)).map((p) => `<circle class="plot__b" tabindex="0" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${R(p.r).toFixed(1)}" data-tip="${esc(p.tip)}"/>`).join('')}
    </svg>${dataTable(['', xName, yName], pts.map((p) => [p.label, fx(p.x), fy(p.y)]))}`;
}

/** Radar de una sola serie. axes: [{label, value (0–1), text}] */
export function radar(el, axes) {
  const ax = axes.filter((a) => a.value !== null && Number.isFinite(a.value));
  if (ax.length < 3) { el.innerHTML = '<p class="mono">Hacen falta al menos tres indicadores informados para dibujar el perfil.</p>'; return; }
  const W = 420, H = 320, cx = W / 2, cy = H / 2 + 4, R = 108, n = ax.length;
  const pt = (i, k) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]; };
  const poly = (k) => ax.map((_, i) => pt(i, typeof k === 'function' ? k(i) : k).map((v) => v.toFixed(1)).join(',')).join(' ');
  el.innerHTML = `
    <svg class="plot" viewBox="0 0 ${W} ${H}" role="group" aria-label="Perfil medio">
      ${[0.25, 0.5, 0.75, 1].map((k) => `<polygon class="plot__g" points="${poly(k)}"/>`).join('')}
      ${ax.map((_, i) => { const [x, y] = pt(i, 1); return `<line class="plot__g" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('')}
      <polygon class="plot__area" points="${poly((i) => Math.max(0.03, ax[i].value))}"/>
      ${ax.map((a, i) => {
        const [x, y] = pt(i, Math.max(0.03, a.value)), [lx, ly] = pt(i, 1.2);
        const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
        return `<circle class="plot__dot" tabindex="0" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" data-tip="${esc(`${a.label}|${a.text}`)}"/>
          <text class="plot__n" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${esc(a.label)}</text>
          <text class="plot__v" x="${lx.toFixed(1)}" y="${(ly + 14).toFixed(1)}" text-anchor="${anchor}">${esc(a.text)}</text>`;
      }).join('')}
    </svg>`;
}

/** Diagrama de arcos: qué elementos aparecen juntos. nodes: [{label, value}], links: [{a, b, value}] (índices). */
export function arcs(el, nodes, links, { unit = 'proyectos' } = {}) {
  if (nodes.length < 2 || !links.length) { el.innerHTML = '<p class="mono">Aún no hay combinaciones que mostrar.</p>'; return; }
  const W = 760, base = 190, H = 300, n = nodes.length;
  const X = (i) => 50 + (i * (W - 100)) / (n - 1);
  const top = Math.max(...links.map((l) => l.value)), big = Math.max(...nodes.map((d) => d.value));
  const clip = (t) => (t.length > 22 ? `${t.slice(0, 21)}…` : t);
  el.innerHTML = `
    <svg class="plot plot--arcs" viewBox="0 0 ${W} ${H}" role="group" aria-label="Combinaciones">
      ${[...links].sort((p, q) => p.value - q.value).map((l) => {
        const x1 = X(Math.min(l.a, l.b)), x2 = X(Math.max(l.a, l.b)), r = (x2 - x1) / 2;
        return `<path class="plot__arc" tabindex="0" d="M${x1.toFixed(1)} ${base} A${r.toFixed(1)} ${Math.min(r, base - 14).toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${base}" stroke-width="${(1 + (l.value / top) * 7).toFixed(1)}" style="--o:${(0.3 + 0.6 * (l.value / top)).toFixed(2)}" data-tip="${esc(`${nodes[l.a].label} + ${nodes[l.b].label}|${fmt(l.value)} ${unit} en común`)}"/>`;
      }).join('')}
      ${nodes.map((d, i) => `<circle class="plot__dot" tabindex="0" cx="${X(i).toFixed(1)}" cy="${base}" r="${(4 + 6 * Math.sqrt(d.value / big)).toFixed(1)}" data-tip="${esc(`${d.label}|${fmt(d.value)} ${unit}`)}"/>
        <text class="plot__n" x="${X(i).toFixed(1)}" y="${base + 20}" text-anchor="start" transform="rotate(38 ${X(i).toFixed(1)} ${base + 20})">${esc(clip(d.label))}</text>`).join('')}
    </svg>${dataTable(['', '', 'En común'], [...links].sort((p, q) => q.value - p.value).map((l) => [nodes[l.a].label, nodes[l.b].label, l.value]))}`;
}

/** Barras divergentes en torno a cero. rows: [{label, value, tip}] con value con signo. */
export function diverging(el, rows, { unit = '%', over = 'Por encima', under = 'Por debajo' } = {}) {
  if (!rows.length) { el.innerHTML = empty; return; }
  const top = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  const sign = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v), { maximumFractionDigits: 0 })} ${unit}`;
  el.innerHTML = `
    <div class="dv">${rows.map((r) => `
      <div class="dv__r${r.value > 0 ? ' is-over' : ''}" tabindex="0" data-tip="${esc(r.tip || `${r.label}|${sign(r.value)}`)}">
        <span class="dv__l">${esc(r.label)}</span>
        <span class="dv__t"><i style="--v:${(Math.abs(r.value) / top).toFixed(3)}"></i></span>
        <span class="dv__v">${sign(r.value)}</span>
      </div>`).join('')}</div>
    <p class="heat__legend mono"><b class="dv__k"></b> ${esc(under)} <b class="dv__k is-over"></b> ${esc(over)}</p>`;
}

/** Mapa de árbol de dos niveles. groups: [{label, value, children: [{label, value}]}] */
export function treemap(el, groups, { format = fmt, unit = '' } = {}) {
  if (!groups.length) { el.innerHTML = empty; return; }
  const total = groups.reduce((s, g) => s + g.value, 0) || 1;
  const tip = (g, c) => `${c.label}|${g.label} · ${format(c.value)}${unit ? ` ${unit}` : ''}`;
  el.innerHTML = `
    <div class="tree">${groups.map((g) => `
      <div class="tree__g" style="flex:${g.value} 1 0">
        <b title="${esc(g.label)}">${esc(g.label)} <em>${Math.round((g.value / total) * 100)} %</em></b>
        <div class="tree__k">${g.children.map((c) => `<span tabindex="0" style="flex:${c.value} 1 0;--v:${(0.25 + 0.75 * (c.value / g.children[0].value)).toFixed(2)}" data-tip="${esc(tip(g, c))}"><i>${esc(c.label)}</i></span>`).join('')}</div>
      </div>`).join('')}</div>${dataTable(['', '', unit || 'Valor'], groups.flatMap((g) => g.children.map((c) => [g.label, c.label, format(c.value)])))}`;
}

/** Nube de términos: el tamaño indica cuántas referencias lo usan. words: [{label, value}] ordenadas. */
export function cloud(el, words, { unit = 'referencias', limit = 40 } = {}) {
  if (!words.length) { el.innerHTML = empty; return; }
  const top = words[0].value;
  el.innerHTML = `<ul class="cloud">${words.slice(0, limit).map((w) => `<li tabindex="0" style="--w:${(w.value / top).toFixed(2)}" data-tip="${esc(`${w.label}|${fmt(w.value)} ${unit}`)}">${esc(w.label)}</li>`).join('')}</ul>`;
}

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

/** Barras con parte sobre total. rows: [{label, total, part}] */
export function bullets(el, rows, { totalName = 'Total', partName = 'Parte' } = {}) {
  if (!rows.length) { el.innerHTML = empty; return; }
  const top = Math.max(1, ...rows.map((r) => r.total));
  el.innerHTML = `
    <div class="hbars">${rows.map((r) => `
      <div class="hbar hbar--bullet" tabindex="0" data-tip="${esc(`${r.label}|${totalName}: ${fmt(r.total)}|${partName}: ${fmt(r.part)}`)}">
        <span class="hbar__l">${esc(r.label)}</span>
        <span class="hbar__t"><i style="--v:${r.total / top}"></i><b style="--v:${r.part / top}"></b></span>
        <span class="hbar__v">${fmt(r.part)}/${fmt(r.total)}</span>
      </div>`).join('')}</div>
    <p class="heat__legend mono"><b class="bl__k"></b> ${esc(totalName)} <b class="bl__k is-part"></b> ${esc(partName)}</p>`;
}

// --- Gráficos con varias series y de relación ---------------------------------

// Colores categóricos en orden fijo (css/style.css → --s1…--s5); --s-other agrupa el resto.
const SERIES = ['--s1', '--s2', '--s3', '--s4', '--s5'];
export const seriesColor = (k, other = false) => `var(${other ? '--s-other' : SERIES[k % SERIES.length]})`;
const clip = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1)}…` : String(t));

/**
 * Cintas (streamgraph): cómo se reparte un total entre categorías a lo largo del tiempo.
 * periods: [etiqueta]; series: [{label, values: [n por periodo], other?, color?}] (como mucho 5 + «Otros»).
 */
export function ribbons(el, periods, series, { unit = 'referencias' } = {}) {
  const n = periods.length;
  const totals = periods.map((_, i) => series.reduce((s, x) => s + x.values[i], 0));
  if (!n || !series.length || !totals.some(Boolean)) { el.innerHTML = empty; return; }
  // Con un solo periodo la cinta cruza todo el ancho: así se lee como cinta y no como una barra gruesa
  const W = 760, H = 300, m = { t: 30, b: 30 }, side = 56, cap = n === 1 ? (W - 2 * side) / 2 : 34;
  // Con pocos proyectos la cinta no se estira hasta llenar el alto: cada proyecto ocupa como mucho 44 px
  const top = Math.max(...totals), ky = Math.min((H - m.t - m.b) / top, 44), cy = m.t + (H - m.t - m.b) / 2;
  const X = (i) => (n === 1 ? W / 2 : side + (i * (W - 2 * side)) / (n - 1));
  const stepX = n === 1 ? 2 * cap : (W - 2 * side) / (n - 1);
  // Límites apilados alrededor del eje central: bounds[k][i] es la base de la serie k en el periodo i
  const bounds = [periods.map((_, i) => cy + (totals[i] * ky) / 2)];
  series.forEach((sr, k) => bounds.push(sr.values.map((v, i) => bounds[k][i] - v * ky)));
  const fwd = (ys) => ys.map((y, i) => {
    if (!i) return `M${(X(0) - cap).toFixed(1)} ${y.toFixed(1)}L${X(0).toFixed(1)} ${y.toFixed(1)}`;
    const mx = ((X(i - 1) + X(i)) / 2).toFixed(1);
    return `C${mx} ${ys[i - 1].toFixed(1)} ${mx} ${y.toFixed(1)} ${X(i).toFixed(1)} ${y.toFixed(1)}`;
  }).join('') + `L${(X(n - 1) + cap).toFixed(1)} ${ys[n - 1].toFixed(1)}`;
  const back = (ys) => `L${(X(n - 1) + cap).toFixed(1)} ${ys[n - 1].toFixed(1)}L${X(n - 1).toFixed(1)} ${ys[n - 1].toFixed(1)}` + ys.map((_, j) => {
    const i = n - 1 - j;
    if (!i) return `L${(X(0) - cap).toFixed(1)} ${ys[0].toFixed(1)}`;
    const mx = ((X(i - 1) + X(i)) / 2).toFixed(1);
    return `C${mx} ${ys[i].toFixed(1)} ${mx} ${ys[i - 1].toFixed(1)} ${X(i - 1).toFixed(1)} ${ys[i - 1].toFixed(1)}`;
  }).join('');
  const every = Math.ceil(n / 12);
  const tip = (i) => [periods[i], `${fmt(totals[i])} ${unit}`, ...series.filter((sr) => sr.values[i]).map((sr) => `${sr.label}: ${fmt(sr.values[i])}`)].join('|');
  el.innerHTML = `
    <svg class="plot rib" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(unit)} por periodo">
      ${series.map((sr, k) => `<path class="rib__s" style="fill:${sr.color || seriesColor(k, sr.other)}" d="${fwd(bounds[k + 1])}${back(bounds[k])}Z"/>`).join('')}
      ${periods.map((p, i) => `
        ${totals[i] ? `<text class="rib__tot" x="${X(i).toFixed(1)}" y="${(bounds[series.length][i] - 8).toFixed(1)}" text-anchor="middle">${fmt(totals[i])}</text>` : ''}
        ${i % every === 0 ? `<text class="plot__t" x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(p)}</text>` : ''}
        <rect class="rib__hit" tabindex="0" x="${(X(i) - stepX / 2).toFixed(1)}" y="0" width="${stepX.toFixed(1)}" height="${H - m.b + 6}" data-tip="${esc(tip(i))}"/>`).join('')}
    </svg>
    ${series.length > 1 ? `<ul class="legend">${series.map((sr, k) => `<li><i style="background:${sr.color || seriesColor(k, sr.other)}"></i>${esc(sr.label)} · ${fmt(sr.values.reduce((a, b) => a + b, 0))}</li>`).join('')}</ul>` : ''}
    ${dataTable(['', ...series.map((sr) => sr.label), 'Total'], periods.map((p, i) => [p, ...series.map((sr) => sr.values[i]), totals[i]]))}`;
}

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

/** Dos grupos en la misma escala. rows: [{label, a, b, max, fa, fb}] (a y b pueden faltar). */
export function dumbbell(el, rows, { aName = 'A', bName = 'B' } = {}) {
  const ok = rows.filter((r) => r.a !== null && r.a !== undefined);
  if (!ok.length) { el.innerHTML = empty; return; }
  const pc = (v, r) => `${Math.max(0, Math.min(100, (v / r.max) * 100)).toFixed(1)}%`;
  el.innerHTML = `
    <div class="db">${ok.map((r) => {
      const hasB = r.b !== null && r.b !== undefined;
      return `<div class="db__r" tabindex="0" data-tip="${esc(`${r.label}|${aName}: ${r.fa}${hasB ? `|${bName}: ${r.fb}` : ''}`)}">
        <span class="db__l">${esc(r.label)}</span>
        <span class="db__t">${hasB ? `<u style="left:${pc(Math.min(r.a, r.b), r)};width:${pc(Math.abs(r.a - r.b), r)}"></u><b style="left:${pc(r.b, r)}"></b>` : ''}<i style="left:${pc(r.a, r)}"></i></span>
        <span class="db__v"><strong>${esc(r.fa)}</strong>${hasB ? ` · ${esc(r.fb)}` : ''}</span>
      </div>`;
    }).join('')}</div>
    <p class="heat__legend mono"><b class="db__k"></b> ${esc(aName)} <b class="db__k is-b"></b> ${esc(bName)}</p>`;
}

// --- Línea de tiempo ------------------------------------------------------------

let timelinePlayed = false;

/**
 * Línea de tiempo animada: los elementos de cada año a un lado y otro del eje. Se dibuja al entrar en
 * pantalla y se puede reproducir año a año con el acumulado.
 * years: [{year, items: [{title, sub, tip, href}]}] en orden cronológico.
 */
export function timeline(el, years, { perYear = 3, unit = 'proyectos' } = {}) {
  const total = years.reduce((s, y) => s + y.items.length, 0);
  if (!total) { el.innerHTML = empty; return; }
  let side = 0;
  el.innerHTML = `
    <div class="tl">
      <div class="tl__bar">
        <span class="tl__count mono"><b>${fmt(total)}</b>${esc(unit)} · ${years[0].year}${years.length > 1 ? `–${years.at(-1).year}` : ''}</span>
        <button type="button" class="mv__tool mono" data-play>▶ Reproducir</button>
      </div>
      <div class="tl__scroll" tabindex="0" role="group" aria-label="Línea de tiempo">
        <div class="tl__track"><i class="tl__line"></i><i class="tl__head"></i>
          ${years.map((y, k) => {
            const n = y.items.length, down = n ? side++ % 2 === 1 : false;
            return `<section class="tl__y${down ? ' is-down' : ''}${n ? '' : ' is-empty'}" style="--k:${Math.min(k, 14)}">
              ${n ? `<div class="tl__cards">${y.items.slice(0, perYear).map((it, j) =>
                `<a class="tl__c" style="--j:${j}" href="${esc(it.href)}" data-tip="${esc(it.tip || it.title)}"><strong>${esc(it.title)}</strong>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</a>`).join('')}${
                n > perYear ? `<span class="tl__more">+ ${n - perYear} más</span>` : ''}</div>` : ''}
              <div class="tl__node"><b>${esc(y.year)}</b>${n ? `<em>${fmt(n)} ${esc(unit)}</em>` : ''}</div>
            </section>`;
          }).join('')}
        </div>
      </div>
    </div>${dataTable(['Año', '', ''], years.flatMap((y) => y.items.map((it) => [y.year, it.title, it.sub || ''])))}`;

  const tl = el.firstElementChild, cols = [...tl.querySelectorAll('.tl__y')];
  const head = tl.querySelector('.tl__head'), scroll = tl.querySelector('.tl__scroll'), count = tl.querySelector('.tl__count b'), btn = tl.querySelector('[data-play]');
  let timer = 0, k = -1;
  const stop = (done) => {
    clearTimeout(timer);
    timer = 0;
    btn.textContent = '▶ Reproducir';
    if (done) { tl.classList.remove('is-playing'); count.textContent = fmt(total); k = -1; }
  };
  const step = () => {
    if (!tl.isConnected) return; // el gráfico se ha vuelto a dibujar
    k += 1;
    if (k >= cols.length) { timer = setTimeout(() => stop(true), 900); return; }
    cols.forEach((c, i) => { c.classList.toggle('is-past', i < k); c.classList.toggle('is-now', i === k); });
    const c = cols[k];
    head.style.left = `${c.offsetLeft + c.offsetWidth / 2}px`;
    scroll.scrollTo({ left: c.offsetLeft - (scroll.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
    count.textContent = fmt(years.slice(0, k + 1).reduce((s, y) => s + y.items.length, 0));
    timer = setTimeout(step, years[k].items.length ? 1500 : 550); // los años vacíos pasan deprisa
  };
  const play = () => {
    if (timer) { stop(false); return; }
    tl.classList.add('is-playing');
    btn.textContent = '❚❚ Pausa';
    step();
  };
  btn.addEventListener('click', play);

  // Entra dibujándose cuando se ve; la primera vez, además, se reproduce sola.
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    tl.classList.add('is-in');
    if (!timelinePlayed && years.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      timelinePlayed = true;
      timer = setTimeout(() => { timer = 0; if (tl.isConnected) play(); }, 2400);
    }
  }, { threshold: 0.3 });
  io.observe(tl);
}

/**
 * Radar por campo: un vértice por cada valor del campo elegido (tantos como haya), a más
 * distancia del centro cuanto más adelantado va. data: [{label, value}] ordenado de mayor a menor.
 */
export function spider(el, data, { format = fmt, unit = '', name = 'Valor', more = 0 } = {}) {
  if (!data.length) { el.innerHTML = empty; return; }
  // Con uno o dos valores no hay polígono posible: se enseñan como barras
  if (data.length < 3) {
    hbars(el, data, { format, unit, name });
    el.insertAdjacentHTML('beforeend', '<p class="spider__note mono">Con tres valores o más se dibuja el radar.</p>');
    return;
  }
  const W = 480, H = 360, cx = W / 2, cy = H / 2 + 2, R = 112, n = data.length, top = data[0].value || 1;
  const lead = data.filter((d) => d.value === top).length === 1;
  const pt = (i, k) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]; };
  const ring = (k) => data.map((_, i) => pt(i, k).map((v) => v.toFixed(1)).join(',')).join(' ');
  const share = (d) => Math.max(0.04, d.value / top);
  const clip = (t) => (String(t).length > 20 ? `${String(t).slice(0, 19)}…` : String(t));
  const tip = (d, i) => `${d.label}|${format(d.value)}${unit ? ` ${unit}` : ''}|${i === 0 && lead ? 'El más adelantado' : `${Math.round((d.value / top) * 100)} % del primero`}`;
  el.innerHTML = `
    <svg class="plot spider" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(name)}" style="--cx:${cx}px;--cy:${cy}px">
      ${[0.25, 0.5, 0.75, 1].map((k) => `<polygon class="plot__g" points="${ring(k)}"/>`).join('')}
      ${data.map((_, i) => { const [x, y] = pt(i, 1); return `<line class="plot__g" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('')}
      <text class="plot__t" x="${cx + 4}" y="${(cy - R * 0.5 - 3).toFixed(1)}">${esc(format(top / 2))}</text>
      <text class="plot__t" x="${cx + 4}" y="${(cy - R - 3).toFixed(1)}">${esc(format(top))}</text>
      <polygon class="plot__area spider__area" points="${data.map((d, i) => pt(i, share(d)).map((v) => v.toFixed(1)).join(',')).join(' ')}"/>
      ${data.map((d, i) => {
        const [x, y] = pt(i, share(d)), [lx, ly] = pt(i, 1.16);
        const anchor = Math.abs(lx - cx) < 14 ? 'middle' : lx > cx ? 'start' : 'end';
        const up = ly < cy - R * 0.9 ? -12 : 0;
        const first = i === 0 && lead;
        return `<g class="spider__v${first ? ' is-lead' : ''}" style="--i:${i}">
          <circle class="plot__dot" tabindex="0" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${first ? 6.5 : 4.5}" data-tip="${esc(tip(d, i))}"/>
          <text class="plot__n" x="${lx.toFixed(1)}" y="${(ly + up).toFixed(1)}" text-anchor="${anchor}">${esc(clip(d.label))}</text>
          <text class="plot__v" x="${lx.toFixed(1)}" y="${(ly + up + 13).toFixed(1)}" text-anchor="${anchor}">${esc(format(d.value))}</text>
        </g>`;
      }).join('')}
    </svg>
    <p class="heat__legend mono">${lead ? `<b class="spider__key"></b> ${esc(clip(data[0].label))} va por delante · ` : ''}${n} vértices${more ? ` · ${more} valores más en la tabla` : ''}</p>
    ${dataTable(['', name], data.map((d) => [d.label, format(d.value)]))}`;
}

/**
 * Dos mundos que se solapan, cada uno con sus líneas como satélites. worlds: dos elementos
 * [{name, claim, total, lines: [{name, value, tip}]}]; both: proyectos que están en los dos.
 * Cada satélite lleva data-line con el nombre de la línea, para que la página filtre al pulsarlo.
 */
export function worlds(el, pair, { both = 0, bothTip = '', unit = 'proyectos', base = null } = {}) {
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
    <div class="wd__claims">${pair.slice(0, 2).map((w, k) => `<p class="is-${k ? 'b' : 'a'}"><b></b>${esc(w.claim || '')}</p>`).join('')}</div>
    ${dataTable(['', 'Mundo', 'Proyectos'], [...pair.flatMap((w) => w.lines.map((l) => [l.name, w.name, l.value])), ...(base?.items || []).map((l) => [l.name, base.name, l.value])])}`;
}

/**
 * Horas estimadas frente a reales, referencia a referencia y en la misma escala.
 * rows: [{label, sub, plan, real, href}] (plan o real pueden faltar).
 */
export function hours(el, rows) {
  const ok = rows.filter((r) => r.plan !== null || r.real !== null);
  if (!ok.length) { el.innerHTML = '<p class="hrs__none mono">Ninguna referencia tiene todavía horas estimadas ni reales. Se rellenan en el Editor, paso «Plazos y equipo».</p>'; return; }
  const top = Math.max(...ok.flatMap((r) => [r.plan || 0, r.real || 0])) || 1;
  const dev = (r) => (r.plan && r.real !== null ? (r.real - r.plan) / r.plan : null);
  const both = ok.filter((r) => dev(r) !== null);
  const sumP = both.reduce((n, r) => n + r.plan, 0), sumR = both.reduce((n, r) => n + r.real, 0);
  const sign = (d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))} %`;
  const kind = (d) => (d === null ? 'na' : d > 0.005 ? 'over' : d < -0.005 ? 'under' : 'even');
  const x = (v) => `${((v / top) * 100).toFixed(2)}%`;
  const list = [...ok].sort((a, b) => (dev(b) ?? -Infinity) - (dev(a) ?? -Infinity) || a.label.localeCompare(b.label));
  el.innerHTML = `
    ${both.length ? `<div class="hrs__sum">
      <span><b>${fmt(sumP)}</b><small class="mono">h estimadas</small></span>
      <span><b>${fmt(sumR)}</b><small class="mono">h reales</small></span>
      <span class="hrs__dev" data-k="${kind((sumR - sumP) / sumP)}"><b>${sign((sumR - sumP) / sumP)}</b><small class="mono">desviación global · ${fmt(both.length)} referencia${both.length > 1 ? 's' : ''}</small></span>
    </div>` : ''}
    <div class="hrs">${list.map((r, i) => { const d = dev(r), k = kind(d); return `
      <a class="hrs__row" data-k="${k}" ${r.href ? `href="${esc(r.href)}"` : ''} style="--k:${Math.min(i, 14)}" data-tip="${esc(`${r.label}|Estimadas: ${r.plan === null ? 'sin dato' : `${fmt(r.plan)} h`}|Reales: ${r.real === null ? 'sin dato' : `${fmt(r.real)} h`}${d === null ? '' : `|Desviación: ${sign(d)} (${d > 0 ? '+' : d < 0 ? '−' : ''}${fmt(Math.abs(r.real - r.plan))} h)`}`)}">
        <span class="hrs__name"><b>${esc(r.label)}</b><small>${esc(r.sub || '')}</small></span>
        <span class="hrs__t">
          ${d !== null ? `<u style="left:${x(Math.min(r.plan, r.real))};width:${x(Math.abs(r.real - r.plan))}"></u>` : ''}
          ${r.plan !== null ? `<i class="is-plan" style="left:${x(r.plan)}"></i>` : ''}
          ${r.real !== null ? `<i class="is-real" style="left:${x(r.real)}"></i>` : ''}
        </span>
        <span class="hrs__v mono">${r.real === null ? '—' : fmt(r.real)} <small>/ ${r.plan === null ? '—' : fmt(r.plan)} h</small></span>
        <span class="hrs__d mono">${d === null ? 'Incompleto' : sign(d)}</span>
      </a>`; }).join('')}</div>
    <p class="heat__legend mono"><b class="hrs__k is-plan"></b> Estimadas <b class="hrs__k is-real"></b> Reales <b class="hrs__k is-over"></b> Más horas de las previstas <b class="hrs__k is-under"></b> Menos horas de las previstas</p>
    ${dataTable(['Referencia', 'Estimadas', 'Reales', 'Desviación'], list.map((r) => [r.label, r.plan ?? '', r.real ?? '', dev(r) === null ? '' : sign(dev(r))]))}`;
}

/**
 * Grafo de personas y proyectos: quién dirige y quién participa en qué. La posición sale de una
 * simulación de fuerzas determinista (mismos datos, mismo dibujo).
 * projects: [{label, title, href, lead, team: [nombre], size}]
 */
const pkey = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function people(el, projects) {
  // El lienzo mide lo que mide el panel (así el texto sale siempre a su tamaño real, no ampliado) y crece
  // en alto con el número de nodos. Si el panel cambia de ancho, o se abre su pestaña, se vuelve a dibujar.
  // Encima, un filtro por persona: con una o varias elegidas, el grafo se rehace solo con sus proyectos
  // y con quienes comparten esos proyectos.
  const members = (p) => [...new Set([p.lead, ...(p.team || [])].filter(Boolean).map(pkey))];
  const everyone = new Map();
  projects.forEach((p) => [p.lead, ...(p.team || [])].filter(Boolean).forEach((n) => { if (!everyone.has(pkey(n))) everyone.set(pkey(n), { name: n, n: 0 }); }));
  projects.forEach((p) => members(p).forEach((k) => { everyone.get(k).n += 1; }));
  const picks = el._pgPick || (el._pgPick = new Set());
  [...picks].forEach((k) => { if (!everyone.has(k)) picks.delete(k); });
  if (!el._pgWired) {
    el._pgWired = true;
    el.innerHTML = '<div class="panel__dims pgf" role="group" aria-label="Filtrar por persona"></div><div class="pgc"></div>';
    el.firstElementChild.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.all !== undefined) el._pgPick.clear();
      else if (el._pgPick.has(b.dataset.k)) el._pgPick.delete(b.dataset.k); else el._pgPick.add(b.dataset.k);
      el._pgRender();
    });
    el.closest('.panel')?.addEventListener('panelresize', () => el._pgRender()); // al ampliar o restaurar el panel
    let seen = el.clientWidth;
    new ResizeObserver(() => { const w = el.clientWidth; if (w && Math.abs(w - seen) > 24) { seen = w; el._pgRender(); } }).observe(el);
  }
  el._pgRender = () => {
    const names = [...everyone.entries()].sort((x, y) => x[1].name.localeCompare(y[1].name));
    el.firstElementChild.hidden = names.length < 2;
    el.firstElementChild.innerHTML = `<button type="button" class="chip" data-all aria-pressed="${!picks.size}">Todas</button>${names.map(([k, o]) => `<button type="button" class="chip" data-k="${esc(k)}" aria-pressed="${picks.has(k)}" title="${fmt(o.n)} proyecto${o.n > 1 ? 's' : ''}">${esc(o.name)} <small>${fmt(o.n)}</small></button>`).join('')}`;
    peopleDraw(el.lastElementChild, picks.size ? projects.filter((p) => members(p).some((k) => picks.has(k))) : projects, picks);
  };
  el._pgRender();
}
function peopleDraw(el, projects, picks = new Set()) {
  const key = pkey;
  const persons = new Map();
  const nodes = [], links = [];
  projects.forEach((p) => {
    const members = new Map();
    if (p.lead) members.set(key(p.lead), { name: p.lead, lead: true });
    (p.team || []).forEach((n) => { if (n && !members.has(key(n))) members.set(key(n), { name: n, lead: false }); });
    if (!members.size) return;
    const pi = nodes.push({ type: 'proj', label: p.label, title: p.title || p.label, href: p.href, lead: p.lead || '', team: [...members.values()].filter((m) => !m.lead).map((m) => m.name), count: Math.max(members.size, p.size || 0) }) - 1;
    members.forEach((m, k) => {
      if (!persons.has(k)) persons.set(k, nodes.push({ type: 'person', label: m.name, pick: picks.has(k), leads: [], works: [] }) - 1);
      const qi = persons.get(k);
      nodes[qi][m.lead ? 'leads' : 'works'].push(p.label);
      links.push({ a: qi, b: pi, lead: m.lead });
    });
  });
  if (!links.length) { el.innerHTML = '<p class="hrs__none mono">Ninguna referencia tiene todavía responsable ni equipo. Se rellenan en el Editor, paso «Plazos y equipo».</p>'; return; }

  // --- Posición: repulsión entre todos, muelles en los enlaces y una ligera atracción al centro
  const W = Math.max(560, Math.round(el.clientWidth || 1000)), H = Math.round(Math.max(340, Math.min(960, (nodes.length * 30000) / W)));
  const zoom = Math.max(0.62, Math.min(1, 5.5 / Math.sqrt(nodes.length))); // con muchos nodos, más pequeños
  return peopleRender(el, nodes, links, W, H, zoom);
}
function peopleRender(el, nodes, links, W, H0, zoom) {
  // Con el panel ampliado, el grafo aprovecha también el alto disponible
  const big = el.closest('.panel.is-max');
  const H = big ? Math.max(H0, Math.round(big.clientHeight - el.offsetTop - 150)) : H0, cx = W / 2, cy = H / 2;
  const projN = nodes.filter((n) => n.type === 'proj').length, persN = nodes.length - projN;
  let a = 0, b = 0;
  nodes.forEach((n) => {
    const proj = n.type === 'proj', t = proj ? (a++ / projN) : (b++ / persN) + 0.07, R = proj ? H * 0.2 : H * 0.38;
    n.x = cx + Math.cos(t * Math.PI * 2) * R * 1.5; n.y = cy + Math.sin(t * Math.PI * 2) * R;
    n.deg = links.filter((l) => l.a === nodes.indexOf(n) || l.b === nodes.indexOf(n)).length;
    n.r = (proj ? 13 + 3.2 * Math.sqrt(n.count) : 5 + 2.6 * Math.sqrt(n.deg)) * zoom;
  });
  for (let step = 0; step < 320; step += 1) {
    const cool = 1 - step / 320;
    nodes.forEach((p, i) => {
      let fx = (cx - p.x) * 0.012, fy = (cy - p.y) * 0.02;
      nodes.forEach((q, j) => {
        if (i === j) return;
        let dx = p.x - q.x, dy = p.y - q.y; const d2 = Math.max(dx * dx + dy * dy, 60);
        const f = 5200 / d2; const d = Math.sqrt(d2); fx += (dx / d) * f; fy += (dy / d) * f;
      });
      p.fx = fx; p.fy = fy;
    });
    links.forEach((l) => {
      const p = nodes[l.a], q = nodes[l.b], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - (l.lead ? 96 : 122)) * 0.05;
      p.fx += (dx / d) * f; p.fy += (dy / d) * f; q.fx -= (dx / d) * f; q.fy -= (dy / d) * f;
    });
    nodes.forEach((p) => {
      p.x = Math.max(90, Math.min(W - 90, p.x + Math.max(-14, Math.min(14, p.fx)) * (0.25 + cool)));
      p.y = Math.max(34, Math.min(H - 44, p.y + Math.max(-14, Math.min(14, p.fy)) * (0.25 + cool)));
    });
  }
  // El dibujo se estira hasta ocupar el lienzo (sin deformarlo más del doble)
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const kx = Math.min(6, (W - 240) / Math.max(1, x1 - x0)), ky = Math.min(3, (H - 110) / Math.max(1, y1 - y0));
  nodes.forEach((n) => { n.x = cx + (n.x - (x0 + x1) / 2) * kx; n.y = cy - 6 + (n.y - (y0 + y1) / 2) * ky; });
  const many = (list) => list.slice(0, 6).join(', ') + (list.length > 6 ? ` y ${list.length - 6} más` : '');
  el.innerHTML = `
    <svg class="plot pg${nodes.length > 28 ? ' is-dense' : ''}" viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W} / ${H}" role="group" aria-label="Personas y proyectos">
      ${links.map((l) => { const p = nodes[l.a], q = nodes[l.b]; return `<line class="pg__l${l.lead ? ' is-lead' : ''}" data-a="${l.a}" data-b="${l.b}" x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}"/>`; }).join('')}
      ${nodes.map((n, i) => (n.type === 'proj'
        ? `<a class="pg__n is-proj" data-i="${i}" ${n.href ? `href="${esc(n.href)}"` : ''} tabindex="0" style="--k:${i}" data-tip="${esc(`${n.title}|${fmt(n.count)} persona${n.count > 1 ? 's' : ''}${n.lead ? `|Responsable: ${n.lead}` : ''}${n.team.length ? `|Equipo: ${many(n.team)}` : ''}`)}">
            <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}"/>
            <text class="pg__c" x="${n.x.toFixed(1)}" y="${(n.y + 4).toFixed(1)}" text-anchor="middle">${n.count}</text>
            <text x="${n.x.toFixed(1)}" y="${(n.y + n.r + 14).toFixed(1)}" text-anchor="middle">${esc(clip(n.label, 26))}</text></a>`
        : `<g class="pg__n is-person${n.leads.length ? ' is-lead' : ''}${n.pick ? ' is-pick' : ''}" data-i="${i}" tabindex="0" style="--k:${i}" data-tip="${esc(`${n.label}|${n.leads.length ? `Responsable de ${n.leads.length}: ${many(n.leads)}` : 'No dirige ninguna'}${n.works.length ? `|En el equipo de ${n.works.length}: ${many(n.works)}` : ''}`)}">
            <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}"/>
            <text x="${n.x.toFixed(1)}" y="${(n.y - n.r - 6).toFixed(1)}" text-anchor="middle">${esc(clip(n.label, 22))}</text></g>`)).join('')}
    </svg>
    <p class="heat__legend mono"><b class="pg__k is-proj"></b> Proyecto (dentro, nº de personas) <b class="pg__k is-lead"></b> Responsable <b class="pg__k"></b> Persona del equipo <b class="pg__k is-line-lead"></b> Dirige <b class="pg__k is-line"></b> Participa</p>
    ${dataTable(['Persona', 'Dirige', 'Participa en'], nodes.filter((n) => n.type === 'person').sort((p, q) => q.deg - p.deg).map((n) => [n.label, n.leads.join(', '), n.works.join(', ')]))}`;
  const svg = el.querySelector('svg');
  const focus = (i) => {
    svg.classList.toggle('is-focus', i !== null);
    const near = new Set([i]);
    svg.querySelectorAll('.pg__l').forEach((p) => {
      const u = Number(p.dataset.a), v = Number(p.dataset.b), on = i !== null && (u === i || v === i);
      p.classList.toggle('is-on', on);
      if (on) { near.add(u); near.add(v); }
    });
    svg.querySelectorAll('.pg__n').forEach((g) => g.classList.toggle('is-on', near.has(Number(g.dataset.i))));
  };
  const over = (e) => { const g = e.target.closest('.pg__n'); focus(g ? Number(g.dataset.i) : null); };
  svg.addEventListener('pointerover', over);
  svg.addEventListener('focusin', over);
  svg.addEventListener('pointerleave', () => focus(null));
  svg.addEventListener('focusout', () => focus(null));
}
