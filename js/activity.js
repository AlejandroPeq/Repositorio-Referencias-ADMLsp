// Altas y actualizaciones en el tiempo (Insights → Seguimiento → Cronograma y Mis referencias → Calendario).
// La capa guarda, por referencia, la fecha y la persona del alta (CreationDate, Creator) y de la última edición
// (EditDate, Editor); no guarda el historial de ediciones intermedias. Con eso se dibujan:
//   · el ritmo: altas y últimas actualizaciones por día, semana o mes (según el periodo que abarquen),
//   · una línea de vida por referencia, del alta a la última actualización, con «hoy» marcado,
//   · un calendario por meses con la actividad de cada día; pulsar un día resalta sus referencias.
import { esc, fmt } from './app.js';
import { cap } from './cap.js';

const DAY = 864e5;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MON = MONTHS.map((m) => m.slice(0, 3));
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const CREATED = /^(creationdate|created_date|fecha_alta)$/i, EDITED = /^(editdate|last_edited_date|fecha_edicion)$/i;
const CREATOR = /^(creator|created_user)$/i, EDITOR = /^(editor|last_edited_user)$/i;

/** Fechas y personas de alta y de última edición de una referencia, sea cual sea el nombre de los campos. */
export function stamps(r) {
  const o = r.rawAttrs || r.attrs || {}, pick = (re) => { const k = Object.keys(o).find((x) => re.test(x)); return k ? o[k] : null; };
  const t = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  return { created: t(pick(CREATED)), edited: t(pick(EDITED)), creator: pick(CREATOR) || '', editor: pick(EDITOR) || '' };
}

const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const when = (t) => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dayName = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export function ago(t, now = Date.now()) {
  const s = Math.max(0, (now - t) / 1000);
  if (s < 3600) return `hace ${Math.max(1, Math.round(s / 60))} min`;
  if (s < DAY / 1000) return `hace ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400);
  if (d < 31) return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
  const m = Math.round(d / 30.44);
  if (m < 12) return `hace ${m} ${m === 1 ? 'mes' : 'meses'}`;
  const y = Math.round(d / 365.25);
  return `hace ${y} ${y === 1 ? 'año' : 'años'}`;
}

/**
 * rows: [{id, title, sub?, href?, created, edited, creator?, editor?}] (fechas en milisegundos)
 * opts: now, months (meses de calendario como mucho), same (ms: una edición tan cerca del alta es la propia alta)
 */
export function activity(el, rows, { now = Date.now(), months = 3, same = 5 * 60e3 } = {}) {
  const list = rows.filter((r) => r.created || r.edited).map((r) => ({ ...r, touched: Boolean(r.edited) && (!r.created || r.edited - r.created > same) }));
  if (!list.length) { el.innerHTML = '<p class="mono">La capa no guarda las fechas de alta ni de edición de estas referencias.</p>'; return; }
  const times = list.flatMap((r) => [r.created, r.touched ? r.edited : null]).filter(Boolean);

  // Periodo y detalle: por días hasta tres semanas, por semanas hasta medio año y, si no, por meses
  const first = midnight(Math.min(...times)), span0 = midnight(now) + DAY - first;
  const g = span0 <= 21 * DAY ? 'day' : span0 <= 182 * DAY ? 'week' : 'month';
  const startOf = (t) => {
    const d = new Date(midnight(t));
    if (g === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (g === 'month') d.setDate(1);
    return d.getTime();
  };
  const next = (t) => { const d = new Date(t); if (g === 'month') d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + (g === 'week' ? 7 : 1)); return d.getTime(); };
  const bins = [];
  for (let t = startOf(Math.min(first, now)); t <= now; t = next(t)) bins.push({ t, c: [], e: [] });
  const from = bins[0].t, to = next(bins[bins.length - 1].t), span = to - from;
  const x = (t) => (((t - from) / span) * 100).toFixed(3);
  const binOf = (t) => bins.findLastIndex((b) => b.t <= t);
  list.forEach((r) => {
    if (r.created) bins[binOf(r.created)]?.c.push(r);
    if (r.touched) bins[binOf(r.edited)]?.e.push(r);
  });
  const top = Math.max(1, ...bins.map((b) => Math.max(b.c.length, b.e.length)));
  const lab = (t) => (g === 'month' ? `${MON[new Date(t).getMonth()]} ${String(new Date(t).getFullYear()).slice(2)}` : `${new Date(t).getDate()} ${MON[new Date(t).getMonth()]}`);
  const every = Math.ceil(bins.length / 10);
  const names = (l) => l.slice(0, 6).map((r) => r.title).join(' · ') + (l.length > 6 ? ` · +${l.length - 6}` : '');
  const period = (b) => (g === 'day' ? dayName(b.t) : g === 'week' ? `Semana del ${lab(b.t)}` : `${MONTHS[new Date(b.t).getMonth()]} de ${new Date(b.t).getFullYear()}`);
  const binTip = (b) => [period(b), `${fmt(b.c.length)} ${b.c.length === 1 ? 'alta' : 'altas'}${b.c.length ? ` · ${names(b.c)}` : ''}`, `${fmt(b.e.length)} ${b.e.length === 1 ? 'actualizada' : 'actualizadas'}${b.e.length ? ` · ${names(b.e)}` : ''}`].join('|');

  // Resumen
  const created = list.filter((r) => r.created), touched = list.filter((r) => r.touched);
  const last = list.reduce((m, r) => { const t = Math.max(r.created || 0, r.touched ? r.edited : 0); return t > (m?.t || 0) ? { r, t } : m; }, null);
  const days = new Set(list.flatMap((r) => [r.created && dayKey(r.created), r.touched && dayKey(r.edited)]).filter(Boolean));
  const week = list.filter((r) => Math.max(r.created || 0, r.touched ? r.edited : 0) >= now - 7 * DAY).length;

  // Filas: de la actividad más reciente a la más antigua
  const order = [...list].sort((a, b) => Math.max(b.created || 0, b.touched ? b.edited : 0) - Math.max(a.created || 0, a.touched ? a.edited : 0));
  const rowDays = (r) => [r.created && dayKey(r.created), r.touched && dayKey(r.edited)].filter(Boolean).join(' ');
  const line = (r, i) => {
    const c = r.created, e = r.touched ? r.edited : null;
    const tipC = `Alta · ${r.title}|${when(c)}${r.creator ? `|Por ${r.creator}` : ''}`;
    const tipE = `Última actualización · ${r.title}|${when(e)} · ${ago(e, now)}${r.editor ? `|Por ${r.editor}` : ''}`;
    const name = r.href ? `<a class="act__name" href="${esc(r.href)}"><b>${esc(r.title)}</b><small>${esc(r.sub || '')}</small></a>` : `<span class="act__name"><b>${esc(r.title)}</b><small>${esc(r.sub || '')}</small></span>`;
    return `<div class="act__row" data-days="${rowDays(r)}" style="--i:${Math.min(i, 14)}">
      ${name}
      <div class="act__track">
        ${c && e ? `<i class="act__life" style="left:${x(c)}%;width:calc(${x(e)}% - ${x(c)}%)"></i>` : ''}
        ${c ? `<b class="act__c" tabindex="0" style="left:${x(c)}%" data-tip="${esc(tipC)}"></b>` : ''}
        ${e ? `<b class="act__e" tabindex="0" style="left:${x(e)}%" data-tip="${esc(tipE)}"></b>` : ''}
      </div>
      <small class="act__ago mono${e ? ' is-e' : ''}">${e ? `editada ${ago(e, now)}` : `alta ${ago(c, now)}<br>sin cambios`}${(e ? r.editor : r.creator) ? `<em>${esc(e ? r.editor : r.creator)}</em>` : ''}</small>
    </div>`;
  };

  // Calendario: los últimos meses con actividad (como mucho `months`), de lunes a domingo
  const byDay = new Map();
  list.forEach((r) => {
    const add = (t, k) => { const key = dayKey(t), o = byDay.get(key) || { c: [], e: [] }; o[k].push(r); byDay.set(key, o); };
    if (r.created) add(r.created, 'c');
    if (r.touched) add(r.edited, 'e');
  });
  const lastM = new Date(now); lastM.setDate(1); lastM.setHours(0, 0, 0, 0);
  const firstM = new Date(first); firstM.setDate(1);
  const monthsList = [];
  for (let d = new Date(lastM); d >= firstM && monthsList.length < months; d.setMonth(d.getMonth() - 1)) monthsList.unshift(new Date(d));
  const peak = Math.max(1, ...[...byDay.values()].map((o) => o.c.length + o.e.length));
  const todayKey = dayKey(now);
  const month = (m) => {
    const y = m.getFullYear(), mo = m.getMonth(), n = new Date(y, mo + 1, 0).getDate(), lead = (new Date(y, mo, 1).getDay() + 6) % 7;
    const cells = Array.from({ length: lead }, () => '<span class="cal__x"></span>');
    for (let dd = 1; dd <= n; dd++) {
      const t = new Date(y, mo, dd).getTime(), key = dayKey(t), o = byDay.get(key), k = o ? o.c.length + o.e.length : 0;
      const tip = o ? `${dayName(t)}|${o.c.length ? `${fmt(o.c.length)} ${o.c.length === 1 ? 'alta' : 'altas'}: ${names(o.c)}` : 'Sin altas'}|${o.e.length ? `${fmt(o.e.length)} ${o.e.length === 1 ? 'actualizada' : 'actualizadas'}: ${names(o.e)}` : 'Sin actualizaciones'}` : '';
      cells.push(`<span class="cal__d${k ? ' is-on' : ''}${key === todayKey ? ' is-today' : ''}${t > now ? ' is-future' : ''}" ${k ? `tabindex="0" role="button" data-day="${key}" data-tip="${esc(tip)}" style="--h:${(k / peak).toFixed(3)}"` : ''}>
        <em>${dd}</em>${o?.c.length ? `<i class="cal__c">${o.c.length}</i>` : ''}${o?.e.length ? `<i class="cal__e">${o.e.length}</i>` : ''}</span>`);
    }
    return `<section class="cal__m"><h4 class="mono">${MONTHS[mo]} ${y}</h4><div class="cal__g">${WEEK.map((w) => `<span class="cal__w mono">${w}</span>`).join('')}${cells.join('')}</div></section>`;
  };

  el.innerHTML = `
    <div class="act">
      <div class="act__sum">
        ${created.length ? `<span><b>${fmt(created.length)}</b>${created.length === 1 ? 'alta' : 'altas'}<small class="mono">desde ${new Date(first).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>` : ''}
        <span><b>${fmt(touched.length)}</b>${touched.length === 1 ? 'actualizada' : 'actualizadas'}${created.length ? ' tras el alta' : ''}<small class="mono">${created.length ? `${fmt(list.length - touched.length)} sin cambios` : 'la capa solo guarda la última edición'}</small></span>
        <span><b>${fmt(week)}</b>con actividad<small class="mono">en los últimos 7 días</small></span>
        <span><b>${fmt(days.size)}</b>${days.size === 1 ? 'día' : 'días'} con actividad</span>
        ${last ? `<span class="is-last"><b>${esc(ago(last.t, now))}</b>último movimiento<small class="mono">${esc(last.r.title)}</small></span>` : ''}
      </div>
      <div class="act__body">
        <div class="act__plot" style="--p:${x(Math.min(now, to))}">
          <div class="act__row is-bars"><span class="act__name mono"><small>${g === 'day' ? 'Por día' : g === 'week' ? 'Por semana' : 'Por mes'}</small></span>
            <div class="act__track">${bins.map((b, i) => `<span class="act__bin" tabindex="0" style="left:${x(b.t)}%;width:calc(${x(next(b.t))}% - ${x(b.t)}%);--k:${i}" data-tip="${esc(binTip(b))}">
              <i class="act__bc" style="--v:${(b.c.length / top).toFixed(3)}">${b.c.length ? `<em>${b.c.length}</em>` : ''}</i><i class="act__be" style="--v:${(b.e.length / top).toFixed(3)}">${b.e.length ? `<em>${b.e.length}</em>` : ''}</i></span>`).join('')}</div><span></span></div>
          <div class="act__row is-axis"><span></span><div class="act__track">${bins.map((b, i) => (i % every === 0 ? `<small class="mono" style="left:${x(b.t)}%">${lab(b.t)}</small>` : '')).join('')}</div><span></span></div>
          <div class="act__rows">${order.map(line).join('')}</div>
          <i class="act__now" aria-hidden="true"><small class="mono">hoy</small></i>
        </div>
        <div class="act__cal">${monthsList.map(month).join('')}</div>
      </div>
      <ul class="legend act__legend"><li><b class="act__c is-key"></b>Alta en la capa</li><li><b class="act__e is-key"></b>Última actualización</li><li><i class="act__life is-key"></i>Tiempo entre las dos</li><li><span class="cal__key"></span>Más actividad, más intenso · pulsa un día para resaltar sus referencias</li></ul>
    </div>`;

  // Un día del calendario resalta sus referencias en las líneas (otro clic, o Escape, lo quita)
  const plot = el.querySelector('.act');
  const pick = (key) => {
    const on = key && plot.dataset.day !== key ? key : '';
    plot.dataset.day = on;
    plot.classList.toggle('is-picking', Boolean(on));
    el.querySelectorAll('.cal__d[data-day]').forEach((d) => d.classList.toggle('is-picked', d.dataset.day === on));
    el.querySelectorAll('.act__rows .act__row').forEach((r) => r.classList.toggle('is-hit', Boolean(on) && r.dataset.days.split(' ').includes(on)));
    if (on) { const hits = [...el.querySelectorAll('.act__rows .act__row.is-hit')]; hits.forEach((r) => r.classList.remove('is-capped')); }
  };
  el.querySelector('.act__cal').addEventListener('click', (e) => { const d = e.target.closest('[data-day]'); if (d) pick(d.dataset.day); });
  el.querySelector('.act__cal').addEventListener('keydown', (e) => {
    const d = e.target.closest('[data-day]');
    if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(d.dataset.day); }
    if (e.key === 'Escape') pick('');
  });
  cap(el.querySelector('.act__rows'), '.act__row');
}
