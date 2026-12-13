// Listado de Mis referencias: las referencias agrupadas por estado (o por cliente),
// con su responsable, su equipo, las fechas previstas y el progreso. La lista se filtra por cualquier columna
// y se ordena pulsando su cabecera; las referencias terminadas pasan a la lista de su estado.
import { esc, fmt, go } from './app.js';
import { cap } from './cap.js';

const DAY = 864e5;
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const initials = (name) => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const isDone = (state) => /finaliz|termin|cerrad|complet/i.test(state || '');
const clamp = (v) => Math.max(0, Math.min(100, v));

/** Cuándo vence: tarde (ya pasó el fin y sigue abierta) o pronto (vence en los próximos días). */
function due(row, soonDays, now) {
  if (row.done || row.end === null) return '';
  if (row.end < now) return 'late';
  return row.end - now <= soonDays * DAY ? 'soon' : '';
}

const avatar = (name, cls = '') => `<i class="av${cls}" data-tip="${esc(name)}">${esc(initials(name))}</i>`;

const COLS = [
  { key: 'title', label: 'Referencia' },
  { key: 'lead', label: 'Responsable' },
  { key: 'team', label: 'Equipo' },
  { key: 'start', label: 'Inicio' },
  { key: 'end', label: 'Fecha de fin' },
  { key: 'progress', label: 'Progreso' },
  { key: 'fb', label: 'Feedback' },
];
const PROG = [
  ['', 'Cualquiera'], ['none', 'Sin dato'], ['0', 'Menos del 25 %'], ['25', '25 – 49 %'], ['50', '50 – 74 %'], ['75', '75 – 99 %'], ['100', '100 %'],
];
const inProg = (p, f) => (f === 'none' ? p === null : p !== null && (f === '100' ? p >= 100 : p >= Number(f) && p < Math.min(100, Number(f) + 25)));

// Valoración del cliente: cara de robot según la nota (contento desde 8, neutro desde 5, triste por debajo; apagado sin nota)
export const mood = (v) => (v === null ? 'off' : v >= 8 ? 'happy' : v >= 5 ? 'ok' : 'sad');
const MOUTH = { happy: 'M8.5 14.6q3.5 3 7 0', ok: 'M9 15.6h6', sad: 'M8.5 16.6q3.5-3 7 0', off: 'M10 15.6h4' };
const MOOD = { happy: 'Cliente contento', ok: 'Valoración normal', sad: 'Cliente descontento', off: 'Sin valorar' };
export const robot = (m) => `<svg class="trk__bot" viewBox="0 0 24 24" role="img" aria-label="${MOOD[m]}"><path d="M12 2.6v2.6"/><circle cx="12" cy="2.4" r="1" class="f"/><rect x="4.5" y="5.4" width="15" height="14.2" rx="4.2"/><path d="M2.4 11v3.4M21.6 11v3.4"/>${m === 'off' ? '<path d="M8 10.8h2.4M13.6 10.8H16"/>' : '<circle cx="9.2" cy="10.6" r="1.25" class="f"/><circle cx="14.8" cy="10.6" r="1.25" class="f"/>'}<path d="${MOUTH[m]}"/></svg>`;

/**
 * Lista de seguimiento.
 * rows: [{id, title, sub, lead, team: [nombres], start, end (ms | null), state, progress (0–100 | null), href,
 *         fb (estado del feedback del cliente, texto), fbDone (¿recibido?)}]. Con feedback: false no hay columna de feedback.
 * states: orden de los estados (dominio de la capa); el resto van al final como «Sin estado».
 */
// pending: cada fila trae r.pend ([{ key, label, text, href }], js/pending.js): se marcan en la fila, cada uno con
// su «Completar», y la barra suma el filtro «Pendientes».
export function tracking(el, rows, { states = [], locale = 'es', soonDays = 30, feedback = true, last = 'fb', hours = false, groups = ['state'], pending = false, onChange, onFilter } = {}) {
  const now = Date.now();
  // last: qué enseña la última columna. 'fb', el estado del feedback; 'rating', la nota del cliente (0-10) con su barra
  const rating = last === 'rating';
  const note = (v) => fmt(v, { maximumFractionDigits: 1 });
  // Una referencia terminada sin feedback recibido es un aviso: es el momento de pedírselo al cliente
  rows.forEach((r) => { r.done = isDone(r.state); r.due = due(r, soonDays, now); r.fbMiss = !rating && feedback && r.done && !r.fbDone; });
  el.classList.toggle('has-fb', feedback || rating);
  el.classList.toggle('is-rating', rating);
  // hours: columna «Horas estimadas» tras la fecha de fin (cada fila trae r.hours, en horas, o null)
  el.classList.toggle('has-hours', hours);
  el.classList.toggle('has-pend', pending);
  // groups: cómo se agrupa la lista ('state' por estado, 'client' por cliente); con dos, se elige con botones.
  // Cada grupo se despliega y se pliega con animación, sin volver a dibujar la lista.
  const BY = { state: 'Estado', client: 'Cliente' };
  const hrs = (v) => (v === null || v === undefined ? '—' : `${fmt(v, { maximumFractionDigits: 0 })}<small> h</small>`);
  const st = el._trk || (el._trk = { f: { q: '', lead: '', start: '', end: '', progress: '', fb: '', state: '', pend: '' }, who: [], sort: { key: 'end', dir: 1 }, shut: new Set([...states, ...rows.map((r) => r.state)].filter((x) => x && isDone(x))) }); // los estados cerrados empiezan plegados
  const date = (t) => (t === null ? '—' : new Date(t).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }));
  const uniq = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), locale));
  const yearsOf = (key) => uniq(rows.map((r) => (r[key] === null ? null : String(new Date(r[key]).getFullYear()))));

  if (!el._built) {
    el._built = true;
    el.innerHTML = `
      <!-- Resumen, encima de los filtros: cuántas, cómo se agrupa, personas elegidas y limpiar -->
      <div class="trk__tools mono">
        <span class="trk__count" data-count></span>
        ${groups.length > 1 ? `<span class="trk__by"><small>Agrupar por</small>${groups.map((g) => `<button type="button" class="chip" data-by="${g}">${BY[g]}</button>`).join('')}</span>` : ''}
        <span class="trk__who" data-who></span>
        <button type="button" class="panels__reset" data-clear hidden>Limpiar filtros</button>
      </div>
      <!-- Filtros: una sola barra, cada uno con su etiqueta encima y todos del mismo alto -->
      <div class="trk__fbar mono">
        <label class="trk__f trk__f--q"><small>Buscar</small><input class="input" type="search" data-f="q" placeholder="Referencia, cliente o código" aria-label="Buscar por referencia, cliente, código o imputación"></label>
        <label class="trk__f"><small>Estado</small><select class="select" data-f="state"></select></label>
        <label class="trk__f trk__f--lead"><small>Responsable</small><select class="select" data-f="lead"></select></label>
        <label class="trk__f trk__f--who"><small>Personas</small><select class="select" data-add aria-label="Añadir una persona al filtro"></select></label>
        <label class="trk__f"><small>Inicio</small><select class="select" data-f="start"></select></label>
        <label class="trk__f"><small>Fecha de fin</small><select class="select" data-f="end"></select></label>
        <label class="trk__f"><small>Progreso</small><select class="select" data-f="progress"></select></label>
        <label class="trk__f trk__f--fb"><small>${rating ? 'Valoración' : 'Feedback'}</small><select class="select" data-f="fb"></select></label>
        ${pending ? '<label class="trk__f trk__f--pend"><small>Pendientes</small><select class="select" data-f="pend"></select></label>' : ''}
      </div>
      <div class="trk__scroll">
        <div class="trk__head mono" role="row">${COLS.flatMap((c) => (c.key === 'end' && hours ? [c, { key: 'hours', label: 'Horas estimadas' }] : c.key === 'title' && pending ? [c, { key: 'pend', label: 'Pendientes' }] : [c])).map((c) => ({ ...c, label: rating && c.key === 'fb' ? 'Valoración' : c.label })).map((c) => `<button type="button" data-sort="${c.key}" title="Ordenar por ${c.label.toLowerCase()}">${c.label}<i aria-hidden="true"></i></button>`).join('')}</div>
        <div class="trk__body"></div>
      </div>`;
    el.addEventListener('keydown', (e) => {
      const done = e.target.closest?.('[data-go]');
      if (done && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); go(done.dataset.go); }
    });
    el.addEventListener('input', (e) => {
      const c = e.target.closest('[data-f]'), add = e.target.closest('[data-add]');
      if (c) { st.f[c.dataset.f] = c.value; el._draw(); }
      // Personas: cada elección se suma al filtro (una o varias)
      if (add && add.value) { if (!st.who.some((p) => norm(p) === norm(add.value))) st.who.push(add.value); el._fill(); el._draw(); el._changed(); }
    });
    el.addEventListener('click', (e) => {
      // «Completar» de un pendiente: va a su sitio del Editor (el de feedback, a su paso), no al de la fila
      const done = e.target.closest('[data-go]');
      if (done) { e.preventDefault(); e.stopPropagation(); go(done.dataset.go); return; }
      const s = e.target.closest('[data-sort]'), g = e.target.closest('[data-group]'), off = e.target.closest('[data-off]');
      if (s) { st.sort = { key: s.dataset.sort, dir: st.sort.key === s.dataset.sort ? -st.sort.dir : 1 }; el._draw(); }
      else if (g) {
        // Por estado se recuerdan los plegados; por cliente, los desplegados (empiezan todos plegados)
        const k = g.dataset.group, set = st.by === 'client' ? st.openC : st.shut;
        set.has(k) ? set.delete(k) : set.add(k);
        const open = st.by === 'client' ? set.has(k) : !set.has(k);
        g.setAttribute('aria-expanded', open);
        g.closest('.trk__g').classList.toggle('is-open', open);
      }
      // Pulsar la agrupación activa la quita: la lista se ve entera, sin grupos
      else if (e.target.closest('[data-by]')) { const b = e.target.closest('[data-by]').dataset.by; st.by = st.by === b ? null : b; el._draw(); }
      else if (off) { st.who = st.who.filter((p) => norm(p) !== norm(off.dataset.off)); el._fill(); el._draw(); el._changed(); }
      else if (e.target.closest('[data-clear]')) { Object.keys(st.f).forEach((k) => { st.f[k] = ''; }); st.who = []; el._fill(); el._draw(); el._changed(); }
    });
  }
  el._changed = () => onChange?.([...st.who]);
  el._onFilter = onFilter;

  // Opciones de los filtros, según lo que hay en las referencias
  const options = (sel, list, any) => {
    const c = el.querySelector(`[data-f="${sel}"]`);
    c.innerHTML = `<option value="">${any}</option>${list.map((o) => (Array.isArray(o) ? `<option value="${esc(o[0])}">${esc(o[1])}</option>` : `<option>${esc(o)}</option>`)).join('')}`;
    if (![...c.options].some((o) => o.value === st.f[sel])) st.f[sel] = '';
    c.value = st.f[sel];
  };
  const names = uniq([...states, ...rows.map((r) => r.state)]);
  const order = [...states, ...names.filter((n) => !states.includes(n))];
  el._fill = () => {
    options('state', order, 'Todos');
    options('lead', uniq(rows.map((r) => r.lead)), 'Cualquiera');
    const everyone = uniq(rows.flatMap((r) => [r.lead, ...r.team]));
    const add = el.querySelector('[data-add]');
    add.innerHTML = `<option value="">${st.who.length ? `${st.who.length} ${st.who.length === 1 ? 'persona' : 'personas'} · añadir` : 'Cualquiera'}</option>${everyone.filter((p) => !st.who.some((w) => norm(w) === norm(p))).map((p) => `<option>${esc(p)}</option>`).join('')}`;
    add.value = '';
    el.querySelector('[data-who]').innerHTML = st.who.map((p) => `<button type="button" class="chip" data-off="${esc(p)}" aria-pressed="true" title="Quitar del filtro">${esc(p)} <b>×</b></button>`).join('');
    options('start', yearsOf('start'), 'Cualquiera');
    options('end', [['late', 'Con retraso'], ['soon', `Vence en ${soonDays} días`], ['none', 'Sin fecha de fin'], ...yearsOf('end').map((y) => [y, y])], 'Cualquiera');
    options('progress', PROG.slice(1), PROG[0][1]);
    options('fb', rating ? [['rated', 'Con valoración'], ['none', 'Sin valorar'], ['high', '8 o más'], ['low', 'Menos de 8']]
      : [['done', 'Recibido'], ['todo', 'Sin recibir'], ['miss', 'Finalizadas sin feedback']], 'Cualquiera');
    if (pending) {
      const KINDS = [['fill', 'Ficha incompleta'], ['fbsend', 'Feedback por pedir'], ['fb', 'Feedback sin respuesta'], ['end', 'Fecha de fin pasada']];
      const n = (k) => rows.filter((r) => (r.pend || []).some((p) => !k || p.key === k)).length;
      options('pend', [['any', `Con pendientes (${n()})`], ...KINDS.filter(([k]) => n(k)).map(([k, t]) => [k, `${t} (${n(k)})`]), ['none', 'Al día']], 'Cualquiera');
    }
    el.querySelector('[data-f="q"]').value = st.f.q;
  };
  el._fill();

  const has = (r) => r.rating !== null && r.rating !== undefined;
  const rated = (r, f) => (f === 'rated' ? has(r) : f === 'none' ? !has(r) : f === 'high' ? has(r) && r.rating >= 8 : has(r) && r.rating < 8);
  const sorters = {
    title: (r) => norm(r.title), lead: (r) => norm(r.lead) || '￿', team: (r) => -r.team.length,
    pend: (r) => -(r.pend?.length || 0), start: (r) => r.start ?? Infinity, end: (r) => r.end ?? Infinity, hours: (r) => (r.hours ?? -1) * -1, progress: (r) => (r.progress === null ? -1 : r.progress),
    fb: rating ? (r) => (has(r) ? -r.rating : Infinity) : (r) => (r.fbMiss ? 0 : r.fbDone ? 2 : 1),
  };

  el._draw = () => {
    const f = st.f, q = norm(f.q);
    const list = rows.filter((r) => (!q || norm(`${r.title} ${r.sub} ${r.code || ''} ${r.find || ''}`).includes(q))
      && (!f.state || r.state === f.state)
      && (!f.lead || r.lead === f.lead)
      && (!st.who.length || st.who.some((p) => norm(r.lead) === norm(p) || r.team.some((t) => norm(t) === norm(p))))
      && (!f.start || (r.start !== null && String(new Date(r.start).getFullYear()) === f.start))
      && (!f.end || (f.end === 'late' || f.end === 'soon' ? r.due === f.end : f.end === 'none' ? r.end === null : r.end !== null && String(new Date(r.end).getFullYear()) === f.end))
      && (!f.progress || inProg(r.progress, f.progress))
      && (!f.fb || (rating ? rated(r, f.fb) : f.fb === 'done' ? r.fbDone : f.fb === 'miss' ? r.fbMiss : !r.fbDone))
      && (!f.pend || (f.pend === 'any' ? r.pend?.length > 0 : f.pend === 'none' ? !r.pend?.length : (r.pend || []).some((p) => p.key === f.pend))));
    const pick = sorters[st.sort.key];
    list.sort((a, b) => { const x = pick(a), y = pick(b); return (x < y ? -1 : x > y ? 1 : 0) * st.sort.dir || norm(a.title).localeCompare(norm(b.title)); });

    el.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-sort', b.dataset.sort === st.sort.key ? (st.sort.dir > 0 ? 'ascending' : 'descending') : 'none'));
    const active = Object.values(f).some(Boolean) || st.who.length > 0;
    el.querySelector('[data-clear]').hidden = !active;
    el.querySelector('[data-count]').textContent = active ? `${fmt(list.length)} de ${fmt(rows.length)} referencias` : `${fmt(rows.length)} ${rows.length === 1 ? 'referencia' : 'referencias'}`;

    // null: sin agrupar (solo si se puede elegir; con una única agrupación, siempre agrupada)
    st.by = (st.by === null && groups.length > 1) || groups.includes(st.by) ? st.by : groups[0];
    st.openC = st.openC || new Set();
    el.querySelectorAll('[data-by]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.by === st.by));
    const byClient = st.by === 'client';
    const clients = byClient ? [...new Set(list.map((r) => r.client || ''))].map((c) => ({ name: c || 'Sin cliente', key: `c:${c}`, list: list.filter((r) => (r.client || '') === c) }))
      .sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name, locale)) : null;
    const sets = clients || [...order.map((name) => ({ name, key: name, list: list.filter((r) => r.state === name) })),
      { name: 'Sin estado', key: '—', list: list.filter((r) => !r.state) }].filter((g) => g.list.length || (!active && g.key !== '—'));
    // Pendientes de la fila (columna propia): una píldora corta por pendiente; pulsarla («Completar») va a su sitio
    // del Editor sin abrir la fila. El detalle, en el aviso al pasar por encima.
    const ICO = { fill: '◔', fbsend: '✉', fb: '⋯', end: '⏱' };
    const SHORT = { fill: (p) => p.label.replace(/^Ficha al /, 'Ficha '), fbsend: () => 'Feedback', fb: () => 'Sin respuesta', end: () => 'Cerrar' };
    const shown = (p) => !f.pend || f.pend === 'any' || f.pend === p.key;
    const pendOf = (r) => {
      const list = (r.pend || []).filter(shown);
      if (!list.length) return `<span class="trk__pends"><small class="trk__ok mono">${r.pend?.length ? '' : '✓ Al día'}</small></span>`;
      return `<span class="trk__pends">${list.map((p) => `<span class="trk__pd mono" data-k="${p.key}" data-go="${esc(p.href)}" role="link" tabindex="0" aria-label="${esc(`${p.label}: completar`)}" data-tip="${esc(`${p.label}|${p.text}|Pulsa para completarlo`)}"><i aria-hidden="true">${ICO[p.key] || '!'}</i>${esc((SHORT[p.key] || ((x) => x.label))(p))}<b aria-hidden="true">→</b></span>`).join('')}</span>`;
    };
    const row = (r, i) => {
      const p = r.progress === null ? null : clamp(r.progress);
      // Marca de referencia: la parte del plazo que ya ha transcurrido (si ya venció lo dice la fecha, en rojo)
      const span = r.start !== null && r.end !== null && r.end > now && r.end > r.start ? clamp(((now - r.start) / (r.end - r.start)) * 100) : null;
      const tip = [r.title, p === null ? 'Progreso sin anotar' : `Progreso: ${p} %`, !r.done && span !== null ? `Plazo transcurrido: ${Math.round(span)} %` : '',
        r.due === 'late' ? `Con retraso: debía terminar el ${date(r.end)}` : r.due === 'soon' ? `Vence el ${date(r.end)}` : '',
        r.fbMiss ? 'Terminada y sin feedback del cliente recibido' : '', rating ? (has(r) ? `Valoración del cliente: ${note(r.rating)} de 10` : 'Sin valoración del cliente') : ''].filter(Boolean).join('|');
      const rv = has(r) ? Math.min(10, Math.max(0, r.rating)) : null;
      const others = r.team.filter((t) => norm(t) !== norm(r.lead));
      return `<a class="trk__row${r.done ? ' is-done' : ''}" role="row" href="${r.href}" style="--k:${Math.min(i, 14)}" data-tip="${esc(tip)}">
        <span class="trk__name"><b>${esc(r.title)}</b><small>${r.code ? `<span class="trk__code mono">${esc(r.code)}</span>` : ''}${esc(r.sub)}</small></span>
        ${pending ? pendOf(r) : ''}
        <span class="trk__lead">${r.lead ? `${avatar(r.lead, ' av--lead')}<span>${esc(r.lead)}</span>` : '<small class="mono">Sin responsable</small>'}</span>
        <span class="trk__team">${others.length ? `${others.slice(0, 5).map((t) => avatar(t)).join('')}${others.length > 5 ? `<i class="av av--more" data-tip="${esc(others.slice(5).join(', '))}">+${others.length - 5}</i>` : ''}` : '<small class="mono">—</small>'}</span>
        <span class="trk__date">${date(r.start)}</span>
        <span class="trk__date${r.due ? ` is-${r.due}` : ''}"><em>${date(r.end)}</em></span>
        ${hours ? `<span class="trk__hours mono${r.hours === null || r.hours === undefined ? ' is-none' : ''}">${hrs(r.hours)}</span>` : ''}
        <span class="trk__prog${p === null ? ' is-none' : ''}${p !== null && p >= 100 ? ' is-full' : ''}" style="--v:${p === null ? 0 : (p / 100).toFixed(3)}${!r.done && span !== null ? `;--t:${(span / 100).toFixed(3)}` : ''}">
          <span class="trk__t${!r.done && span !== null ? ' has-mark' : ''}"><i></i></span><b>${p === null ? '—' : `${p}<small>%</small>`}</b></span>
        ${rating ? `<span class="trk__prog trk__rate${rv === null ? ' is-none' : ''}" data-mood="${mood(rv)}" style="--v:${rv === null ? 0 : (rv / 10).toFixed(3)}">${robot(mood(rv))}<span class="trk__t"><i></i></span><b>${rv === null ? '<small class="mono">Sin valorar</small>' : `${note(rv)}<small>/10</small>`}</b></span>`
        : feedback ? `<span class="trk__fb mono" data-k="${r.fbMiss ? 'miss' : r.fbDone ? 'done' : 'todo'}">${r.fbMiss ? '<i aria-hidden="true">!</i>Falta feedback' : r.fbDone ? '<i aria-hidden="true"></i>Recibido' : esc(r.fb || 'Sin estado')}</span>` : ''}
      </a>`;
    };
    if (st.by === null) {
      el.querySelector('.trk__body').innerHTML = list.length ? `<div class="trk__flat">${list.map(row).join('')}</div>` : '<p class="trk__empty mono">Ninguna referencia cumple esos filtros.</p>';
      st.caps = st.caps || {};
      cap(el.querySelector('.trk__flat'), '.trk__row', { state: st.caps['*'] || (st.caps['*'] = { n: 10 }) });
      return;
    }
    el.querySelector('.trk__body').innerHTML = sets.length ? sets.map((g) => {
      const withP = g.list.filter((r) => r.progress !== null), open = byClient ? st.openC.has(g.key) : !st.shut.has(g.key);
      const states = byClient ? uniq(g.list.map((r) => r.state)).map((s) => `${fmt(g.list.filter((r) => r.state === s).length)} ${s.toLowerCase()}`).join(' · ') : '';
      const mean = withP.length ? Math.round(withP.reduce((s, r) => s + clamp(r.progress), 0) / withP.length) : null;
      const late = g.list.filter((r) => r.due === 'late').length, miss = g.list.filter((r) => r.fbMiss).length;
      const votes = rating ? g.list.filter(has) : [];
      const sumH = hours ? g.list.reduce((s, r) => s + (Number.isFinite(r.hours) ? r.hours : 0), 0) : 0;
      return `<section class="trk__g${!byClient && isDone(g.name) ? ' is-done' : ''}${byClient ? ' is-client' : ''}${open ? ' is-open' : ''}">
        <button type="button" class="trk__gh" data-group="${esc(g.key)}" aria-expanded="${open}">
          <i aria-hidden="true"></i><b>${esc(g.name)}</b><span class="mono">${fmt(g.list.length)}</span>
          <small class="mono">${[states, mean === null ? '' : `Progreso medio ${mean} %`, late ? `${fmt(late)} con retraso` : '', votes.length ? `Valoración media ${note(votes.reduce((s, r) => s + r.rating, 0) / votes.length)}` : '', sumH ? `${fmt(sumH, { maximumFractionDigits: 0 })} h estimadas` : ''].filter(Boolean).join(' · ')}</small>
          ${miss ? `<em class="trk__warn mono"><i aria-hidden="true">!</i>${fmt(miss)} sin feedback recibido</em>` : ''}
          ${pending && g.list.some((r) => r.pend?.length) ? `<em class="trk__warn trk__warn--pend mono"><i aria-hidden="true">!</i>${fmt(g.list.filter((r) => r.pend?.length).length)} con pendientes</em>` : ''}
        </button>
        <div class="trk__gb"><div class="trk__gin">${g.list.length ? g.list.map(row).join('') : '<p class="trk__empty mono">Ninguna referencia en este estado</p>'}</div></div>
      </section>`;
    }).join('') : '<p class="trk__empty mono">Ninguna referencia cumple esos filtros.</p>';
    // Cada estado enseña sus diez primeras referencias; lo que se haya ampliado se conserva al reordenar o filtrar
    st.caps = st.caps || {};
    el.querySelectorAll('.trk__g').forEach((g) => {
      const key = g.querySelector('.trk__gh')?.dataset.group || '';
      cap(g, '.trk__row', { state: st.caps[key] || (st.caps[key] = { n: 10 }) });
    });
    el._onFilter?.(list); // lo que dejan los filtros, para otras vistas de las mismas referencias (el cuadrante)
  };
  el._draw();

  return {
    /** Marca o desmarca a una persona desde fuera (las fichas de carga de trabajo). */
    toggle(name) {
      st.who = st.who.some((p) => norm(p) === norm(name)) ? st.who.filter((p) => norm(p) !== norm(name)) : [...st.who, name];
      el._fill(); el._draw();
      return [...st.who];
    },
    get people() { return [...st.who]; },
  };
}
