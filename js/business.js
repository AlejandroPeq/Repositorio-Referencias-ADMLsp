// Insights · Negocio: gráficos de la parte económica, sin dependencias.
// Dos tonos con significado fijo en toda la pestaña: azul (--c-accent) para el importe que no es de IA
// y el color de contraste (--c-accent-2) para el de servicios de IA. Un solo eje por gráfico.
import { esc, fmt, money } from './app.js';
import { dataTable } from './charts.js';

const empty = '<p class="mono">Sin importes para este filtro.</p>';
const nice = (m) => { if (m <= 0) return 1; const p = 10 ** Math.floor(Math.log10(m)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= m); };
const pc = (v) => `${fmt(v * 100, { maximumFractionDigits: v > 0 && v < 0.1 ? 1 : 0 })} %`;
const signed = (v) => `${v > 0 ? '+' : '−'}${fmt(Math.abs(v) * 100, { maximumFractionDigits: 0 })} %`;
const deals = (n) => `${fmt(n)} ${n === 1 ? 'contrato' : 'contratos'}`;
// Barra con la punta de arriba redondeada y la base recta, apoyada en la línea de origen
const bar = (x, y, w, h) => {
  const r = Math.min(4, h, w / 2);
  return `M${x.toFixed(1)} ${(y + h).toFixed(1)}V${(y + r).toFixed(1)}q0 ${-r} ${r} ${-r}H${(x + w - r).toFixed(1)}q${r} 0 ${r} ${r}V${(y + h).toFixed(1)}Z`;
};

/**
 * Evolución del importe: columnas apiladas por periodo (resto + servicios IA) o, en acumulado, áreas apiladas.
 * buckets: [{label, tip?, ai, rest, n}] en orden cronológico, sin huecos.
 */
export function trend(el, buckets, { cumulative = false } = {}) {
  if (!buckets.length || !buckets.some((b) => b.ai + b.rest > 0)) { el.innerHTML = empty; return; }
  let ra = 0, rr = 0;
  const pts = buckets.map((b, i) => {
    ra += b.ai; rr += b.rest;
    const own = b.ai + b.rest, prev = i ? buckets[i - 1].ai + buckets[i - 1].rest : 0;
    return { ...b, own, run: ra + rr, a: cumulative ? ra : b.ai, r: cumulative ? rr : b.rest, delta: i && prev > 0 ? (own - prev) / prev : null };
  });
  const n = pts.length, W = 760, H = 300, m = { t: 34, r: 18, b: 30, l: 60 };
  const max = nice(Math.max(...pts.map((p) => p.a + p.r)));
  const iw = W - m.l - m.r, ih = H - m.t - m.b, step = iw / n, base = m.t + ih;
  const X = (i) => m.l + step * (i + 0.5), Y = (v) => base - (v / max) * ih;
  const bw = Math.min(18, step * 0.56), every = Math.ceil(n / 12);
  const area = cumulative && n > 1;
  const top = Math.max(...pts.map((p) => p.a + p.r));
  // Etiquetas directas: todas si caben; si no, solo el máximo y el último periodo
  const tagged = (p, i) => p.a + p.r > 0 && (cumulative ? p.own > 0 || i === n - 1 : n <= 8 || i === n - 1 || p.a + p.r === top);
  const tip = (p) => [p.tip || p.label, `Importe: ${money(p.own)}`, `Servicios IA: ${money(p.ai)}`, `Resto: ${money(p.rest)}`, deals(p.n),
    p.delta !== null ? `${signed(p.delta)} sobre el periodo anterior` : null, `Acumulado: ${money(p.run)}`].filter(Boolean).join('|');
  const line = (f) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(f(p)).toFixed(1)}`).join('');
  const marks = area ? `
      <path class="biz__ar" d="${line((p) => p.r)}L${X(n - 1).toFixed(1)} ${base}L${X(0).toFixed(1)} ${base}Z"/>
      ${ra > 0 ? `<path class="biz__aa" d="${line((p) => p.a + p.r)}${[...pts].reverse().map((p, j) => `L${X(n - 1 - j).toFixed(1)} ${Y(p.r).toFixed(1)}`).join('')}Z"/>` : ''}
      <path class="biz__lr" d="${line((p) => p.r)}"/>
      ${ra > 0 ? `<path class="biz__la" d="${line((p) => p.a + p.r)}"/>` : ''}
      ${pts.map((p, i) => (p.own > 0 ? `<circle class="biz__pt${p.ai > 0 ? ' is-ai' : ''}" cx="${X(i).toFixed(1)}" cy="${Y(p.a + p.r).toFixed(1)}" r="4"/>` : '')).join('')}`
    : pts.map((p, i) => {
      const hr = (p.r / max) * ih, ha = (p.a / max) * ih, gap = hr > 0 && ha > 0 ? 2 : 0;
      return `${hr > 0 ? `<path class="biz__r" style="--k:${i}" d="${bar(X(i) - bw / 2, base - hr, bw, hr)}"/>` : ''}
        ${ha > 0 ? `<path class="biz__a" style="--k:${i}" d="${bar(X(i) - bw / 2, base - hr - gap - ha, bw, ha)}"/>` : ''}`;
    }).join('');
  el.innerHTML = `
    <svg class="plot biz" viewBox="0 0 ${W} ${H}" role="group" aria-label="Importe ${cumulative ? 'acumulado' : 'por periodo'}">
      ${[0, 0.5, 1].map((k) => `<line class="plot__g" x1="${m.l}" x2="${W - m.r}" y1="${Y(max * k)}" y2="${Y(max * k)}"/><text class="plot__t" x="${m.l - 8}" y="${Y(max * k) + 3}" text-anchor="end">${esc(money(max * k))}</text>`).join('')}
      ${marks}
      ${pts.map((p, i) => `
        ${tagged(p, i) ? `<text class="plot__v" x="${X(i).toFixed(1)}" y="${(Y(p.a + p.r) - (area ? 12 : 8)).toFixed(1)}" text-anchor="middle">${esc(money(p.a + p.r))}</text>` : ''}
        ${!cumulative && n <= 8 && p.delta !== null && p.own > 0 ? `<text class="biz__d" x="${X(i).toFixed(1)}" y="${(Y(p.own) - 20).toFixed(1)}" text-anchor="middle">${p.delta > 0 ? '▲' : p.delta < 0 ? '▼' : '='} ${esc(signed(p.delta).replace(/^[+−]/, ''))}</text>` : ''}
        ${i % every === 0 ? `<text class="plot__t" x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>` : ''}
        <rect class="rib__hit" tabindex="0" x="${(X(i) - step / 2).toFixed(1)}" y="${m.t - 20}" width="${step.toFixed(1)}" height="${ih + 26}" data-tip="${esc(tip(p))}"/>`).join('')}
    </svg>
    <ul class="legend"><li><i class="biz__k"></i>Resto de servicios · ${esc(money(rr))}</li><li><i class="biz__k is-ai"></i>Servicios IA · ${esc(money(ra))}</li></ul>
    ${dataTable(['', 'Servicios IA', 'Resto', 'Total', 'Acumulado', 'Contratos'], pts.map((p) => [p.tip || p.label, money(p.ai), money(p.rest), money(p.own), money(p.run), p.n]))}`;
}

/**
 * Año contra año: el importe acumulado mes a mes de cada año, sobre el mismo eje de enero a diciembre.
 * years: [{year, months: [12 importes del mes]}] en orden; el último es el que se destaca.
 * until: índice del último mes transcurrido del año en curso (su línea no sigue más allá).
 */
export function yearRace(el, years, { months, nowYear, until } = {}) {
  const list = years.slice(-4).map((y) => {
    let run = 0;
    const last = y.year === nowYear ? until : 11;
    return { year: y.year, own: y.months, last, cum: y.months.map((v) => (run += v)).slice(0, last + 1), total: y.months.reduce((a, b) => a + b, 0) };
  });
  if (!list.length || !list.some((y) => y.total > 0)) { el.innerHTML = empty; return; }
  const W = 760, H = 300, m = { t: 22, r: 104, b: 30, l: 60 };
  const max = nice(Math.max(...list.map((y) => y.total)));
  const iw = W - m.l - m.r, ih = H - m.t - m.b, base = m.t + ih;
  const X = (i) => m.l + (iw * i) / 11, Y = (v) => base - (v / max) * ih;
  const now = list[list.length - 1];
  // La línea sube en escalón: el importe entra el mes en que empieza el contrato
  const path = (y) => y.cum.map((v, i) => (i ? `H${X(i).toFixed(1)}V${Y(v).toFixed(1)}` : `M${X(0).toFixed(1)} ${Y(v).toFixed(1)}`)).join('');
  // Etiquetas de final de línea, separadas si quedan a la misma altura
  const ends = list.map((y, k) => ({ k, y: Y(y.cum[y.cum.length - 1]), x: X(y.last) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 13) e.y = ends[i - 1].y + 13; });
  const tip = (i) => [months[i], ...[...list].reverse().filter((y) => i <= y.last).map((y) => `${y.year}: ${money(y.cum[i])}${y.own[i] ? ` (+${money(y.own[i])})` : ''}`)].join('|');
  el.innerHTML = `
    <svg class="plot biz" viewBox="0 0 ${W} ${H}" role="group" aria-label="Importe acumulado de cada año, mes a mes">
      ${[0, 0.5, 1].map((k) => `<line class="plot__g" x1="${m.l}" x2="${W - m.r}" y1="${Y(max * k)}" y2="${Y(max * k)}"/><text class="plot__t" x="${m.l - 8}" y="${Y(max * k) + 3}" text-anchor="end">${esc(money(max * k))}</text>`).join('')}
      <path class="race__fill" d="${path(now)}V${base}H${X(0).toFixed(1)}Z"/>
      ${list.map((y, k) => `<path class="race__l${y === now ? ' is-now' : ''}" style="--o:${y === now ? 1 : 0.35 + (0.4 * k) / Math.max(1, list.length - 1)}" d="${path(y)}"/>`).join('')}
      ${now.own.map((v, i) => (v > 0 && i <= now.last ? `<circle class="race__pt" cx="${X(i).toFixed(1)}" cy="${Y(now.cum[i]).toFixed(1)}" r="4"/>` : '')).join('')}
      ${ends.map((e) => { const y = list[e.k]; return `<text class="race__n${y === now ? ' is-now' : ''}" x="${(e.x + 9).toFixed(1)}" y="${(e.y + 3).toFixed(1)}">${y.year} · ${esc(money(y.total))}</text>`; }).join('')}
      ${months.map((mo, i) => `
        <text class="plot__t" x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(mo)}</text>
        <rect class="rib__hit" tabindex="0" x="${(X(i) - iw / 22).toFixed(1)}" y="${m.t - 8}" width="${(iw / 11).toFixed(1)}" height="${ih + 14}" data-tip="${esc(tip(i))}"/>`).join('')}
    </svg>
    ${dataTable(['Acumulado a fin de mes', ...list.map((y) => String(y.year))], months.map((mo, i) => [mo, ...list.map((y) => (i <= y.last ? money(y.cum[i]) : '—'))]))}`;
}

/** Reparto del importe por un campo. groups: [{label, value, ai, n}] ordenado de mayor a menor. */
export function mix(el, groups, { limit = 8 } = {}) {
  const total = groups.reduce((s, g) => s + g.value, 0);
  if (!groups.length || !total) { el.innerHTML = empty; return; }
  const head = groups.slice(0, limit), tail = groups.slice(limit);
  const rows = tail.length ? [...head, { label: `Otros (${tail.length})`, value: tail.reduce((s, g) => s + g.value, 0), ai: tail.reduce((s, g) => s + g.ai, 0), n: tail.reduce((s, g) => s + g.n, 0), other: true }] : head;
  const top = Math.max(...rows.map((g) => g.value));
  el.innerHTML = `<div class="mixr">${rows.map((g, k) => `
    <div class="mixr__r" tabindex="0" style="--k:${k}" data-tip="${esc([g.label, `Importe: ${money(g.value)} · ${pc(g.value / total)} del total`, `Servicios IA: ${money(g.ai)}`, `Resto: ${money(g.value - g.ai)}`, deals(g.n)].join('|'))}">
      <span class="mixr__l">${esc(g.label)}</span>
      <span class="mixr__t" style="--v:${g.value / top}">${g.value - g.ai > 0 ? `<i style="flex:${g.value - g.ai}"></i>` : ''}${g.ai > 0 ? `<i class="is-ai" style="flex:${g.ai}"></i>` : ''}</span>
      <b class="mixr__v">${esc(money(g.value))}</b>
      <span class="mixr__p mono">${pc(g.value / total)}</span>
    </div>`).join('')}</div>
    <ul class="legend"><li><i class="biz__k"></i>Resto de servicios</li><li><i class="biz__k is-ai"></i>Servicios IA</li></ul>
    ${groups.length > limit ? dataTable(['', 'Importe', 'Servicios IA', 'Contratos'], groups.map((g) => [g.label, money(g.value), money(g.ai), g.n])) : ''}`;
}

/**
 * Venta de servicios IA: cuánto del importe viene de referencias con IA y cuáles son.
 * d: {ai, rest, nAi, nRest, refs: [{label, sub, value|null, lines: [], href}]}
 */
export function aiSplit(el, d) {
  const total = d.ai + d.rest, voids = d.refs.filter((r) => !r.value).length;
  const refs = (n) => `${fmt(n)} ${n === 1 ? 'referencia' : 'referencias'}`;
  el.innerHTML = `<div class="ais">
    <div class="ais__nums">
      <div class="is-ai"><b>${esc(money(d.ai))}</b><span>Servicios IA${total ? ` · ${pc(d.ai / total)}` : ''}</span><small class="mono">${refs(d.nAi)}${voids ? ` · ${fmt(voids)} sin importe` : ''}</small></div>
      <div><b>${esc(money(d.rest))}</b><span>Resto${total ? ` · ${pc(d.rest / total)}` : ''}</span><small class="mono">${refs(d.nRest)}</small></div>
    </div>
    ${total ? `<div class="ais__bar" role="img" aria-label="Servicios IA: ${pc(d.ai / total)} del importe">${d.ai > 0 ? `<i class="is-ai" style="flex:${d.ai}"></i>` : ''}${d.rest > 0 ? `<i style="flex:${d.rest}"></i>` : ''}</div>` : ''}
    <p class="ais__h mono">Referencias que venden servicios IA</p>
    ${d.refs.length ? `<ul class="ais__refs">${d.refs.map((r) => `
      <li><a href="${esc(r.href)}">
        <span class="ais__name"><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></span>
        <span class="ais__v${r.value ? '' : ' is-void'}">${r.value ? esc(money(r.value)) : 'Sin importe'}</span>
        ${r.lines.length ? `<ul class="tags">${r.lines.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      </a></li>`).join('')}</ul>` : '<p class="mono ais__none">Ninguna referencia de este filtro implica IA.</p>'}
  </div>`;
}

/**
 * Contratos, uno a uno: cada referencia con su importe, su peso en el total y el acumulado (Pareto).
 * rows: [{label, sub, value|null, ai, state, open, href}] de mayor a menor; las que no tienen importe van al final.
 */
export function contracts(el, rows) {
  if (!rows.length) { el.innerHTML = '<p class="mono">Ninguna referencia en este filtro.</p>'; return; }
  const total = rows.reduce((s, r) => s + (r.value || 0), 0), top = Math.max(1, ...rows.map((r) => r.value || 0));
  let run = 0;
  el.innerHTML = `<div class="deal">
    <div class="deal__head mono"><span></span><span>Referencia</span><span></span><span>Importe</span><span></span><span>Del total · acumulado</span></div>
    ${rows.map((r, k) => {
    run += r.value || 0;
    const tip = [r.label, r.value ? `Importe: ${money(r.value)} · ${pc(r.value / total)} del total` : 'Sin importe registrado', r.ai ? 'Implica servicios IA' : null, r.state || null].filter(Boolean).join('|');
    return `<a class="deal__row${r.ai ? ' is-ai' : ''}${r.value ? '' : ' is-void'}" href="${esc(r.href)}" style="--k:${Math.min(k, 14)}" data-tip="${esc(tip)}">
      <span class="deal__k mono">${r.value ? k + 1 : '—'}</span>
      <span class="deal__name"><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></span>
      <span class="deal__tags mono">${r.ai ? '<em class="is-ai">✦ IA</em>' : ''}${r.state ? `<em${r.open ? ' class="is-open"' : ''}>${esc(r.state)}</em>` : ''}</span>
      <span class="deal__bar"><i style="--v:${(r.value || 0) / top}"></i></span>
      <b class="deal__v">${r.value ? esc(money(r.value)) : '<small>Sin importe</small>'}</b>
      <span class="deal__p mono">${r.value ? `${pc(r.value / total)}<small>acum. ${pc(run / total)}</small>` : ''}</span>
    </a>`;
  }).join('')}</div>`;
}
