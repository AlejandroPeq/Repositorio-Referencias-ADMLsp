// Mis referencias (privado: grupo de gestión y persona propietaria). Las referencias que quien ha iniciado
// sesión ha creado o editado (campos Creator y Editor de la capa: alta y última edición), con sus
// indicadores, la lista, el calendario y Visión IA. El usuario de ArcGIS de esos campos se traduce a su
// nombre completo. La persona propietaria del servicio ve todo y puede elegir a cualquiera.
import { boot, guard, $, esc, fmt, toast } from './app.js';
import { loadReferences, useEditableLayer } from './data.js';
import { auth } from './auth.js';
import { tracking, robot, mood } from './tracking.js';
import { ICONS } from './icons.js';
import { gantt, worlds } from './charts.js';
import { cap } from './cap.js';
import { activity, stamps } from './activity.js';
import { peek } from './peek.js';
import { ParticleField } from './particles.js';

const DAY = 864e5;
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter((w) => w.length > 1);
const split = (v) => String(v ?? '').split(/[,;\n]|\s+y\s+/).map((t) => t.trim()).filter(Boolean);
const isDone = (state) => /finaliz|termin|cerrad|complet/i.test(state || '');

/**
 * ¿Es la misma persona? «Alejandro Pequeño» (en la referencia) coincide con «Alejandro Pequeño Pulleiro»
 * (en ArcGIS) y al revés: todas las palabras del nombre más corto están en el más largo. Hace falta un
 * nombre y un apellido como mínimo, para que un nombre de pila suelto no coincida con media plantilla.
 */
export function samePerson(a, b) {
  const x = words(a), y = words(b);
  if (!x.length || !y.length) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= Math.min(2, long.length) && short.every((w) => long.includes(w));
}

function wind() {
  const c = document.createElement('canvas');
  c.className = 'field field--dim';
  c.setAttribute('aria-hidden', 'true');
  document.body.prepend(c);
  new ParticleField(c, { mode: 'flow', max: 220, density: 0.0002 });
}

const { config, session, loaded } = await boot({ gated: true, wait: 'Buscando tus referencias', hold: true });
// Solo para el grupo de gestión de referencias (arcgis.editorsGroupId) y la persona propietaria del servicio
if (guard(config, session, { editor: true, reason: 'Mis referencias está reservada al grupo de gestión de las referencias en ArcGIS. Tu sesión sigue abierta para el resto de la web.' })) { wind(); start().catch((e) => { loaded(); toast(e.message, 'err'); }); }
else loaded();

async function start() {
  peek(); // las fichas se abren encima, sin salir de la página (js/peek.js)
  // Quien tiene acceso al servicio principal (Insights o Editor) lo lee entero; el resto, la vista
  if (session.insights || session.editor) useEditableLayer();
  const app = $('#app');
  app.hidden = true;
  let data;
  try { data = await loadReferences(); } finally { loaded(); app.hidden = false; }
  const { items: all, source, layer } = data;
  $('#demo').hidden = source !== 'demo';

  const TRK = config.insights?.tracking || {};
  const soonDays = TRK.soonDays ?? 30;
  const F = { lead: 'responsable', crew: 'equipo', start: 'fecha_inicio', end: 'fecha_fin', progress: TRK.progress || 'progreso', rating: 'satisfaccion', code: TRK.code || 'codigo', short: 'titulo_corto', hours: 'horas_estimadas', ...(config.mine?.fields || {}) };
  const fields = new Map((layer?.all || []).map((f) => [f.name.toLowerCase(), f]));
  const raw = (r, name) => { const k = Object.keys(r.attrs || {}).find((x) => x.toLowerCase() === String(name).toLowerCase()); return k ? r.attrs[k] : null; };
  const num = (r, name) => { const v = raw(r, name); return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
  const fbField = fields.get(String(config.feedback?.status?.field || 'estado_feedback_cliente').toLowerCase());
  const satField = fields.has(String(F.rating).toLowerCase());
  const stField = fields.get(String(config.fields?.status || 'estado').toLowerCase());
  const stNames = stField?.domain?.codedValues?.map((c) => c.name) || [...new Set(all.map((r) => r.status).filter(Boolean))];
  const canEdit = document.body.classList.contains('is-editor');
  const hoursField = fields.has(String(F.hours).toLowerCase());
  const now = Date.now();

  if (![...fields.keys()].some((k) => /^(creator|editor)$/.test(k))) {
    $('#mineNone').hidden = false;
    $('#mineNoneSay').textContent = 'La capa de referencias no registra quién crea y edita cada referencia (campos Creator y Editor). Pide a quien la administra que active el seguimiento de ediciones.';
    return;
  }

  // Filas del listado (mismo formato que Seguimiento en Insights)
  const rows = all.map((r) => {
    const lead = String(raw(r, F.lead) ?? '').trim(), team = split(raw(r, F.crew));
    const fb = fbField ? String(r.attrs[fbField.name] ?? '') : '';
    return {
      r, id: r.id, title: raw(r, F.short) || r.title, client: r.client || '', sub: [r.client, r.sector].filter(Boolean).join(' · '), code: String(raw(r, F.code) ?? '').trim(),
      find: r.title, lead, team, start: num(r, F.start), end: num(r, F.end), state: r.status || '', progress: num(r, F.progress),
      rating: num(r, F.rating), hours: num(r, F.hours), href: canEdit ? `editor.html#ref=${encodeURIComponent(r.id)}` : `referencias.html#ref=${encodeURIComponent(r.id)}`,
      fb, fbDone: /recibido/i.test(fb),
    };
  });

  // IA: implica IA, mundo (IA en el GIS / GIS en la IA) y acciones anotadas, como en Insights → IA
  const AIC = config.insights?.ai || {};
  const WORLDS = AIC.worlds || [];
  const rawOf = (r, name) => { const o = r.rawAttrs || r.attrs || {}, k = Object.keys(o).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? o[k] : null; };
  const yes = (v) => /^s[ií]/i.test(String(v ?? '').trim());
  rows.forEach((x) => {
    const is = yes(rawOf(x.r, AIC.field));
    x.ai = { is, lines: new Set(is ? String(rawOf(x.r, AIC.actions) ?? '').split(/[,;]/).map((t) => t.trim()).filter(Boolean) : []),
      worlds: new Set(is ? WORLDS.filter((w) => yes(rawOf(x.r, w.field))).map((w) => w.key) : []) };
  });

  // Quién creó (Creator) y quién editó por última vez (Editor) cada referencia: usuarios de ArcGIS que se
  // traducen a su nombre completo. Una persona ve las referencias que ha creado o editado.
  const creatorOf = (x) => stamps(x.r).creator || '', editorOf = (x) => stamps(x.r).editor || '';
  const userName = await auth.fullNames(rows.flatMap((x) => [creatorOf(x), editorOf(x)])).catch(() => new Map());
  const isUser = (u, who) => Boolean(u) && ((session.user?.username && u === session.user.username && samePerson(who, me)) || samePerson(userName.get(u) || u, who));
  const madeBy = (x, who) => isUser(creatorOf(x), who);
  const editedBy = (x, who) => isUser(editorOf(x), who);

  // Personas: quienes han creado o editado alguna referencia
  const people = [];
  [...userName.values()].forEach((p) => {
    if (p && !people.some((q) => samePerson(q, p))) people.push(p);
  });
  people.sort((a, b) => a.localeCompare(b, 'es'));

  const me = session.user?.fullName || session.user?.username || '';
  const meInTeam = people.find((p) => samePerson(p, me)) || me;
  const owner = Boolean(session.owner);
  // Papel de una persona en una referencia: la ha creado o (sin haberla creado) la ha editado por última vez
  const roleOf = (x, who) => (madeBy(x, who) ? 'made' : editedBy(x, who) ? 'edit' : null);

  // La persona propietaria elige a quién ver (por defecto, todo el equipo); el resto se ve a sí misma
  const whoSel = $('#mineWho');
  // Vista previa: la persona propietaria ve la página exactamente como la vería la persona elegida
  let preview = /(?:^|[#&])como=1/.test(location.hash);
  let view = (location.hash.match(/vista=(\w+)/) || [])[1] || 'list';
  const setHash = () => {
    const q = [whoSel.value ? `persona=${encodeURIComponent(whoSel.value)}` : '', whoSel.value && preview ? 'como=1' : '', view !== 'list' ? `vista=${view}` : ''].filter(Boolean).join('&');
    history.replaceState(null, '', q ? `#${q}` : location.pathname);
  };
  if (owner) {
    $('#mineBar').hidden = false;
    whoSel.innerHTML = `<option value="">Todo el equipo</option>${people.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}`;
    const asked = decodeURIComponent((location.hash.match(/persona=([^&]+)/) || [])[1] || '');
    whoSel.value = people.includes(asked) ? asked : '';
  }
  const ROLES = [{ key: 'all', label: 'Todas' }, { key: 'made', label: 'Creadas' }, { key: 'edit', label: 'Editadas' }];
  let role = 'all';
  const roleBox = $('#mineRole');
  const drawRoles = () => { roleBox.innerHTML = ROLES.map((x) => `<button type="button" class="chip" data-role="${x.key}" aria-pressed="${x.key === role}">${x.label}</button>`).join(''); };
  drawRoles();
  roleBox.addEventListener('click', (e) => { const b = e.target.closest('[data-role]'); if (!b) return; role = b.dataset.role; drawRoles(); render(); });
  whoSel.addEventListener('change', () => { if (!whoSel.value) preview = false; setHash(); render(); });
  const asBtn = $('#mineAs');
  asBtn.addEventListener('click', () => { if (!whoSel.value) return; preview = true; setHash(); render(); scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#minePreviewOff').addEventListener('click', () => { preview = false; setHash(); render(); });

  const pct = (v) => `${fmt(Math.round(v))}<small>%</small>`;
  const day = (t) => new Date(t).toLocaleDateString(config.site.locale || 'es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  // Indicador: icono arriba a la derecha (ico: de js/icons.js, o bot: nota 0–10 | null para la cara del robot)
  // split: tramos de una barra repartida, [{v (peso), key (texto de la leyenda, con <b>), t: 'a' | 'b' | 'c' (intensidad)}]
  const kpi = (items, { meter, split, gold, ai, ico, bot } = {}) => {
    const its = items.filter(Boolean);
    if (!its.length) return '';
    const icon = bot !== undefined
      ? `<span class="kpi__ico kpi__bot" data-mood="${mood(bot)}">${robot(mood(bot))}</span>`
      : ico ? `<span class="kpi__ico" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[ico] || ''}</svg></span>` : '';
    return `<div class="kpi${its.length > 2 ? ' kpi--trio' : its.length > 1 ? ' kpi--duo' : ''}${gold ? ' is-gold' : ''}${ai ? ' is-ai' : ''}${split?.length > 3 ? ' kpi--k4' : ''}">
      ${icon}
      <div class="kpi__row">${its.map((k) => `<div><span class="kpi__n">${k.n}</span><span class="kpi__l mono">${k.label}</span>${k.note ? `<span class="kpi__note">${k.note}</span>` : ''}</div>`).join('')}</div>
      ${Number.isFinite(meter) ? `<span class="kpi__m" style="--v:${Math.max(0, Math.min(1, meter))}"><i></i></span>` : ''}
      ${split?.some((s) => s.v > 0) ? `<span class="kpi__foot"><span class="kpi__split" role="img" aria-label="${esc(split.map((s) => s.key.replace(/<[^>]+>/g, '')).join(' · '))}">${split.map((s) => (s.v > 0 ? `<i class="t-${s.t || 'b'}" style="--v:${s.v}"></i>` : '')).join('')}</span>
        <span class="kpi__keys">${split.map((s) => `<span class="t-${s.t || 'b'}">${s.key}</span>`).join('')}</span></span>` : ''}
    </div>`;
  };

  // --- Perfil de la persona: avatar, cifras, hexágono de tecnologías o servicios y sus puntos fuertes
  // IA: todas las acciones que se ofrecen bajo la IA (las de cada mundo y las globales, insights.ai), aunque estén a cero
  const AI_ALL = [...new Set([...(AIC.worlds || []).flatMap((w) => w.actions || []), ...(AIC.global?.actions || [])])];
  const DIMS = [
    { key: 'tech', label: 'Tecnologías', pick: (x) => x.r.technologies },
    { key: 'serv', label: 'Servicios', pick: (x) => x.r.services },
    ...(AI_ALL.length >= 3 ? [{ key: 'ai', label: 'IA', pick: (x) => [...x.ai.lines], all: AI_ALL, side: 'tech' }] : []),
  ];
  let dim = 'tech';
  const card = $('#mineCard');
  const listOf = (v) => (Array.isArray(v) ? v : split(v)).map((t) => String(t).trim()).filter(Boolean);
  const tally = (list, pick) => {
    const m = new Map();
    list.forEach((x) => new Set(listOf(pick(x))).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
    return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'es'));
  };
  const level = (p) => (p >= 0.6 ? 'Experto' : p >= 0.3 ? 'Avanzado' : 'Iniciado');
  const initialsOf = (name) => String(name).split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const clip = (t, n = 18) => (String(t).length > n ? `${String(t).slice(0, n - 1)}…` : String(t));

  // Hexágono: un vértice por cada una de las seis más frecuentes; el radio es el porcentaje de sus
  // referencias que la usan. La línea discontinua es la media del equipo, para comparar.
  function hexagon(top, base, total, all, name) {
    const W = 340, H = 300, cx = W / 2, cy = H / 2 + 4, R = 92, n = top.length;
    const pt = (i, k) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]; };
    const poly = (ks) => ks.map((k, i) => pt(i, k).map((v) => v.toFixed(1)).join(',')).join(' ');
    const mine = top.map((d) => Math.max(0.05, d.n / total));
    const lead = top.reduce((b, d, i) => (d.n > top[b].n ? i : b), 0);
    const team = base ? top.map((d) => Math.max(0.05, (base.find((b) => b.label === d.label)?.n || 0) / all)) : null;
    return `<svg class="who__hex${n > 6 ? ' is-many' : ''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)}" style="--cx:${cx}px;--cy:${cy}px">
      ${[0.25, 0.5, 0.75, 1].map((k) => `<polygon class="who__ring" points="${poly(top.map(() => k))}"/>`).join('')}
      ${top.map((_, i) => { const [x, y] = pt(i, 1); return `<line class="who__ring" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('')}
      ${team ? `<polygon class="who__team" points="${poly(team)}"/>` : ''}
      <polygon class="who__area" points="${poly(mine)}"/>
      ${top.map((d, i) => {
        const [x, y] = pt(i, mine[i]), [lx, ly] = pt(i, n > 6 ? 1.12 : 1.17), p = d.n / total;
        const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
        const dy = ly < cy - R * 0.9 ? -10 : ly > cy + R * 0.9 ? 6 : 0;
        const vs = team ? `|Media del equipo: ${fmt(Math.round(((base.find((b) => b.label === d.label)?.n || 0) / all) * 100))} %` : '';
        return `<g class="who__v" style="--i:${i}">
          <circle class="who__dot${i === lead ? ' is-top' : ''}${d.n ? '' : ' is-zero'}${focus && focus.dim === dim && focus.label === d.label ? ' is-on' : ''}" data-fdim="${dim}" data-focus="${esc(d.label)}" role="button" tabindex="0" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === 0 ? 5.5 : 4}" data-tip="${esc(`${d.label}|${fmt(d.n)} de ${fmt(total)} referencias · ${fmt(Math.round(p * 100))} %${vs}|Pulsa para filtrar las vistas`)}"/>
          <text class="who__n" x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}">${esc(clip(d.label))}</text>
          <text class="who__p" x="${lx.toFixed(1)}" y="${(ly + dy + 12).toFixed(1)}" text-anchor="${anchor}">${fmt(Math.round(p * 100))} %</text>
        </g>`;
      }).join('')}
    </svg>`;
  }

  function profile(list, who, everyone) {
    const name = everyone ? 'Equipo' : who || me;
    const self = !everyone && samePerson(name, me);
    const thumb = self ? session.user?.thumbnail : '';
    const total = list.length;
    const leads = list.filter((x) => x.role === 'made').length;
    // Destacadas: las que se enseñan en «Referencias destacadas» (config.references.featuredField)
    const fField = config.references?.featuredField || 'destacado';
    const featured = list.filter((x) => /^(s[ií]|true|1|yes)$/i.test(String(rawOf(x.r, fField) ?? '').trim())).length;
    const clients = new Set(list.map((x) => x.r.client).filter(Boolean)).size;
    const sectors = new Set(list.map((x) => x.r.sector).filter(Boolean)).size;
    const D = DIMS.find((d) => d.key === dim);
    const counts = tally(list, D.pick);
    // En IA salen todas las acciones, en el orden de la configuración (mundo a mundo); en el resto, las seis primeras
    const top = D.all ? D.all.map((label) => ({ label, n: counts.find((c) => c.label === label)?.n || 0 })) : counts.slice(0, 6);
    const base = everyone ? null : tally(rows, D.pick);
    const other = DIMS.find((d) => d.key === (D.side || (dim === 'tech' ? 'serv' : 'tech')));
    card.classList.toggle('is-ai', dim === 'ai');
    const strong = tally(list, other.pick).slice(0, 4);
    const sub = everyone
      ? `${fmt(people.length)} personas · ${fmt(total)} referencias`
      : `${fmt(leads)} ${leads === 1 ? 'creada' : 'creadas'} · ${fmt(total - leads)} ${total - leads === 1 ? 'editada' : 'editadas'}`;
    card.innerHTML = `
      <div class="who__me">
      <div class="who__top">
        <span class="who__av${thumb ? ' has-img' : ''}" aria-hidden="true">${thumb ? `<img src="${esc(thumb)}" alt="">` : `<b>${esc(everyone ? '∑' : initialsOf(name))}</b>`}</span>
        <div class="who__id"><strong>${esc(name)}</strong><span class="mono">${sub}</span></div>
      </div>
      <dl class="who__stats mono">
        <div><dt>Referencias</dt><dd>${fmt(total)}</dd></div>
        <div><dt>Clientes</dt><dd>${fmt(clients)}</dd></div>
        <div><dt>Sectores</dt><dd>${fmt(sectors)}</dd></div>
        <div data-tip="${esc(`Referencias destacadas|${fmt(featured)} de ${fmt(total)}`)}"><dt>Destacadas</dt><dd>${fmt(featured)}</dd></div>
      </dl>
      </div>
      <div class="who__chart">
      <div class="who__dims panel__dims" role="group" aria-label="Qué enseña el hexágono">${DIMS.map((d) => `<button type="button" class="chip" data-dim="${d.key}" aria-pressed="${d.key === dim}">${d.label}</button>`).join('')}</div>
      ${top.length >= 3 && top.some((d) => d.n)
        ? hexagon(top, base, total, rows.length, `${D.label} de ${name}`)
        : `<p class="who__few mono">${D.all ? 'Sin acciones de IA anotadas en sus referencias.' : top.length ? `Solo ${top.length === 1 ? 'una' : 'dos'} ${D.label.toLowerCase()} anotadas: hacen falta tres para dibujar el hexágono.` : `Sin ${D.label.toLowerCase()} anotadas en sus referencias.`}</p>`}
      ${top.length >= 3 && top.some((d) => d.n) ? `<p class="who__key mono"><i class="who__k-me"></i>${everyone ? 'Equipo' : esc(name.split(/\s+/)[0])}${base ? '<i class="who__k-team"></i>Media del equipo' : ''}<span>% de sus referencias</span></p>` : ''}
      </div>
      ${strong.length ? `<div class="who__skills"><p class="mono">${other.label} más frecuentes</p><ul>${strong.map((s) => {
        const p = s.n / total;
        return `<li class="${focus && focus.dim === other.key && focus.label === s.label ? 'is-on' : ''}" tabindex="0" role="button" data-fdim="${other.key}" data-focus="${esc(s.label)}" data-tip="${esc(`${s.label}|${fmt(s.n)} de ${fmt(total)} referencias|Pulsa para filtrar las vistas`)}"><span>${esc(s.label)}</span><em class="who__lv" data-lv="${level(p)}">${level(p)}</em><i style="--v:${p.toFixed(3)}"></i></li>`;
      }).join('')}</ul></div>` : ''}`;
  }
  card.addEventListener('click', (e) => { const b = e.target.closest('[data-dim]'); if (!b || b.dataset.dim === dim) return; dim = b.dataset.dim; render(); });

  // --- Vistas con pestañas: una a la vez, sin scroll. Cada vista dice si tiene algo que enseñar.
  const NOTES = { list: 'Por cliente o por estado · pulsa un grupo para desplegarlo · la marca dorada indica el plazo ya transcurrido', cal: 'Inicio y fin de cada proyecto · debajo, cuándo se dio de alta y se actualizó cada referencia' };
  const avail = { list: true, cal: false, ai: false };
  const tabBar = $('#mineTabs'), ink = $('.tabs__ink', tabBar), tabBtns = [...tabBar.querySelectorAll('[data-view]')];
  const placeInk = () => { const b = tabBar.querySelector('[aria-selected="true"]'); if (!b) return; ink.style.width = `${b.offsetWidth}px`; ink.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`; };
  function showView(v) {
    view = avail[v] ? v : 'list';
    tabBtns.forEach((b) => { b.hidden = !avail[b.dataset.view]; b.setAttribute('aria-selected', String(b.dataset.view === view)); b.tabIndex = b.dataset.view === view ? 0 : -1; });
    document.querySelectorAll('.mine__pane').forEach((p) => { p.hidden = p.dataset.pane !== view; });
    $('#mineViewNote').textContent = view === 'ai' ? $('#mineAiNote').textContent : NOTES[view];
    placeInk();
    setHash();
  }
  tabBar.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) showView(b.dataset.view); });
  tabBar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const on = tabBtns.filter((b) => !b.hidden), k = on.findIndex((b) => b.dataset.view === view);
    const next = on[(k + (e.key === 'ArrowRight' ? 1 : -1) + on.length) % on.length];
    showView(next.dataset.view); next.focus();
  });
  addEventListener('resize', placeInk);
  document.fonts?.ready.then(placeInk);

  // --- Filtro desde el perfil: un vértice del hexágono, una de sus tecnologías o servicios, o una línea de IA
  let focus = null;
  const FOCUS = { tech: (x) => listOf(x.r.technologies), serv: (x) => listOf(x.r.services), ai: (x) => [...x.ai.lines] };
  const inFocus = (x) => !focus || FOCUS[focus.dim](x).includes(focus.label);
  const setFocus = (dimKey, label) => {
    focus = focus && focus.dim === dimKey && focus.label === label ? null : { dim: dimKey, label };
    render();
  };
  const focusBox = $('#mineFocus');
  focusBox.addEventListener('click', (e) => { if (e.target.closest('[data-unfocus]')) { focus = null; render(); } });
  card.addEventListener('click', (e) => {
    const t = e.target.closest('[data-focus]');
    if (t) setFocus(t.dataset.fdim, t.dataset.focus);
  });
  card.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-focus]');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setFocus(t.dataset.fdim, t.dataset.focus); }
  });
  $('#chMineAi').addEventListener('click', (e) => {
    const t = e.target.closest('[data-line]');
    if (!t || t.classList.contains('is-empty')) return;
    focus = { dim: 'ai', label: t.dataset.line };
    render();
    showView('list');
  });

  // Los dos mundos de la IA con las referencias de la persona (mismo gráfico que Insights → IA)
  function drawAi(list) {
    const ai = list.filter((x) => x.ai.is), pair = WORLDS.slice(0, 2);
    avail.ai = pair.length >= 2 && ai.length > 0;
    if (!avail.ai) return;
    const GLOBAL = AIC.global || {};
    const known = new Set(pair.flatMap((w) => w.actions || []).map(norm));
    const extra = [...new Set(ai.flatMap((x) => [...x.ai.lines]))].filter((n) => !known.has(norm(n)));
    const globals = [...new Set([...(GLOBAL.actions || []), ...extra])];
    const names = (l) => (l.length ? `|${l.slice(0, 6).map((x) => x.title).join(' · ')}${l.length > 6 ? ` · +${l.length - 6}` : ''}` : '');
    const asLine = (name) => { const li = ai.filter((x) => x.ai.lines.has(name)); return { name, value: li.length, tip: `${name}|${fmt(li.length)} ${li.length === 1 ? 'proyecto' : 'proyectos'}${names(li)}` }; };
    const both = ai.filter((x) => pair.every((w) => x.ai.worlds.has(w.key)));
    worlds($('#chMineAi'), pair.map((w) => ({ name: w.name, claim: w.claim, total: ai.filter((x) => x.ai.worlds.has(w.key)).length, lines: (w.actions || []).map(asLine) })),
      { both: both.length, bothTip: `En los dos mundos|${fmt(both.length)} proyectos${names(both)}`, base: { name: GLOBAL.name || 'Acciones globales', note: GLOBAL.note || '', items: globals.map(asLine) } });
    const loose = ai.filter((x) => !x.ai.lines.size).length;
    drawAiRefs(ai, pair, list);
    $('#mineAiNote').textContent = `${fmt(ai.length)} de ${fmt(list.length)} ${list.length === 1 ? 'referencia' : 'referencias'} con IA${loose ? ` · ${fmt(loose)} sin acciones anotadas` : ''} · pulsa una línea para filtrar`;
  }

  // Visión IA: cada referencia con IA en detalle (mundos, acciones, estado, papel, tecnología y equipo)
  function drawAiRefs(ai, pair, list) {
    const ord = [...ai].sort((a, b) => (isDone(a.state) - isDone(b.state)) || (b.r.year || 0) - (a.r.year || 0) || a.title.localeCompare(b.title));
    const lines = new Set(ai.flatMap((x) => [...x.ai.lines])), clients = new Set(ai.map((x) => x.r.client).filter(Boolean));
    const open = ai.filter((x) => !isDone(x.state)).length, leads = ai.filter((x) => x.role === 'made').length;
    const stat = (n, label, sub = '') => `<span><b>${n}</b>${label}${sub ? `<small class="mono">${sub}</small>` : ''}</span>`;
    $('#mineAiSum').innerHTML = [
      stat(fmt(ai.length), ai.length === 1 ? 'referencia con IA' : 'referencias con IA', `${fmt(Math.round((ai.length / Math.max(1, list.length)) * 100))} % de las referencias`),
      ...pair.map((w, k) => stat(fmt(ai.filter((x) => x.ai.worlds.has(w.key)).length), esc(w.name), k ? '' : '')),
      stat(fmt(lines.size), lines.size === 1 ? 'acción de IA distinta' : 'acciones de IA distintas'),
      stat(fmt(open), open === 1 ? 'abierta' : 'abiertas', `${fmt(ai.length - open)} finalizadas`),
      leads ? stat(fmt(leads), leads === 1 ? 'creada' : 'creadas') : '',
      stat(fmt(clients.size), clients.size === 1 ? 'cliente' : 'clientes'),
    ].join('');
    $('#chMineAiRefs').innerHTML = ord.map((x, k) => {
      const tech = listOf(x.r.technologies), crew = [x.lead, ...x.team].filter(Boolean).filter((p, i, a) => a.findIndex((q) => samePerson(q, p)) === i);
      const p = x.progress === null ? null : Math.min(100, Math.max(0, x.progress));
      const due = !isDone(x.state) && x.end !== null ? (x.end < now ? `Con retraso desde el ${new Date(x.end).toLocaleDateString('es-ES')}` : `Fin previsto: ${new Date(x.end).toLocaleDateString('es-ES')}`) : '';
      return `<article class="mai" style="--k:${Math.min(k, 12)}">
        <header><small class="mono">${esc([x.r.sector, x.r.year].filter(Boolean).join(' · '))}</small>${x.role ? `<span class="mai__role mono">${x.role === 'made' ? 'Creada' : 'Editada'}</span>` : ''}</header>
        <h3>${esc(x.r.title)}</h3>
        <p class="mai__who">${esc([x.r.client, x.r.city].filter(Boolean).join(' · '))}</p>
        ${x.ai.worlds.size ? `<ul class="mai__worlds">${pair.filter((w) => x.ai.worlds.has(w.key)).map((w) => `<li class="${w === pair[1] ? 'is-b' : ''}">${esc(w.name)}</li>`).join('')}</ul>` : ''}
        <div class="mai__state"><span class="mono${isDone(x.state) ? ' is-done' : ''}">${esc(x.state || 'Sin estado')}</span>${p === null ? '' : `<span class="mai__prog" style="--v:${(p / 100).toFixed(3)}"><i></i></span><small class="mono">${Math.round(p)} %</small>`}</div>
        ${due ? `<p class="mai__due mono${x.end < now ? ' is-late' : ''}">${esc(due)}</p>` : ''}
        ${x.ai.lines.size ? `<div class="mai__sec"><b class="mono">Acciones de IA</b><ul class="tags">${[...x.ai.lines].map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '<div class="mai__sec"><b class="mono">Acciones de IA</b><p>Sin acciones anotadas.</p></div>'}
        ${tech.length ? `<div class="mai__sec"><b class="mono">Tecnología</b><p>${esc(tech.slice(0, 5).join(' · '))}${tech.length > 5 ? ` · +${tech.length - 5}` : ''}</p></div>` : ''}
        ${crew.length ? `<div class="mai__sec"><b class="mono">Equipo</b><p>${esc(crew.slice(0, 5).join(' · '))}${crew.length > 5 ? ` · +${crew.length - 5}` : ''}</p></div>` : ''}
        <a class="mv__tool mono mai__go" href="referencias.html#ref=${encodeURIComponent(x.r.id)}">Ver ficha →</a>
      </article>`;
    }).join('');
    $('#mineAiRefsTitle').textContent = ai.length === 1 ? 'La referencia con IA' : `Las ${fmt(ai.length)} referencias con IA`;
  }

  function render() {
    const who = owner ? whoSel.value : meInTeam;
    // boss: se comporta como propietaria (selector y filtros por persona). En la vista previa, no.
    if (!who) preview = false;
    const boss = owner && !preview;
    const everyone = boss && !who;
    asBtn.hidden = !owner || !who || preview;
    $('#minePreview').hidden = !preview;
    $('#mineBar').hidden = !owner || preview;
    if (preview) $('#minePreviewSay').textContent = `Así ve ${who} esta página al entrar con su cuenta.`;
    const first = String(who || me).split(/\s+/)[0];
    $('#mineAiTitle').innerHTML = everyone ? 'Participación del equipo en los dos mundos de la IA' : boss && !samePerson(who, me) ? `Participación de ${esc(who)} en los dos mundos de la IA` : 'Mi participación en los dos mundos de la IA';
    $('#mineTitle').innerHTML = everyone ? 'Referencias del <span class="hl">equipo</span>' : boss && !samePerson(who, me) ? `Referencias de <span class="hl">${esc(who)}</span>` : 'Mis <span class="hl">referencias</span>';
    $('#mineLede').textContent = everyone
      ? 'Como propietario del servicio ves todas las referencias. Elige una persona para ver solo las suyas.'
      : boss && !samePerson(who, me) ? `Las referencias que ${who} ha creado o editado.`
        : `Hola, ${first}. Estas son las referencias que has creado o editado.`;

    const mine = rows.map((x) => ({ ...x, role: everyone ? 'made' : roleOf(x, who) })).filter((x) => everyone || x.role);
    const list = mine.filter((x) => everyone || role === 'all' || x.role === role);
    // Filtrar por persona o papel es cosa de la persona propietaria: el resto solo ve sus referencias
    roleBox.closest('.mine__role').hidden = !boss || everyone;
    document.getElementById('chMineList').classList.toggle('is-solo', !boss);

    const none = !list.length;
    $('#mineNone').hidden = !none;
    if (none) {
      $('#mineNoneSay').innerHTML = mine.length
        ? 'Ninguna referencia con ese papel. Prueba con «Todas».'
        : `<b>${esc(who || me)}</b> no ha creado ni editado ninguna referencia todavía. Aquí aparecerán las que dé de alta o modifique en el Editor.`;
    }
    $('#kpisMine').hidden = none;
    $('#pMineViews').hidden = none;
    card.hidden = !mine.length;
    if (mine.length) profile(mine, who, everyone);
    if (none) return;

    // Indicadores, iguales para todo el equipo y para una persona: con una persona, sobre las referencias que
    // ha creado o editado (las de la página); las altas, solo las que ha creado ella.
    const base = list;
    const rated = base.filter((x) => x.rating !== null);
    const meanR = rated.length ? rated.reduce((s, x) => s + x.rating, 0) / rated.length : null;
    const withAi = base.filter((x) => x.ai.is).length;
    // Indicadores, todos sobre referencias: cuántas y de qué clientes; cuántas con IA (destacado); altas en el
    // mes, el trimestre y el año en curso, repartidas por trimestres; y la valoración de los clientes.
    const p = (n, of) => Math.round((n / Math.max(1, of)) * 100);
    const aiBoth = base.filter((x) => x.ai.is && WORLDS.length > 1 && WORLDS.slice(0, 2).every((w) => x.ai.worlds.has(w.key))).length;
    // Altas (fecha de alta de la capa; la vista pública no la tiene y entonces la ficha no aparece)
    const born = base.filter((x) => everyone || x.role === 'made').map((x) => stamps(x.r).created).filter(Boolean).map((t) => new Date(t));
    const today = new Date(now), yr = today.getFullYear(), mo = today.getMonth(), q0 = Math.floor(mo / 3) * 3; // trimestre en curso
    const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const perMonth = MON.map((_, k) => born.filter((d) => d.getFullYear() === yr && d.getMonth() === k).length);
    const inYear = perMonth.reduce((s, v) => s + v, 0), inQ = perMonth.slice(q0, q0 + 3).reduce((s, v) => s + v, 0), inMonth = perMonth[mo];
    // Leyenda de un tramo: porcentaje y texto; con short, un texto corto que la tarjeta usa cuando es estrecha
    const pk = (n, of, text, short) => `<b>${fmt(p(n, of))} %</b> ${short ? `<span class="kk-l">${text}</span><span class="kk-s">${short}</span>` : text}`;
    const fField = config.references?.featuredField || 'destacado';
    const feat = base.filter((x) => /^(s[ií]|true|1|yes)$/i.test(String(rawOf(x.r, fField) ?? '').trim())).length;
    const Q = [0, 3, 6, 9].map((s, k) => ({ s, short: `T${k + 1}`, label: `T${k + 1} · ${MON[s]} – ${MON[s + 2]}`, n: perMonth.slice(s, s + 3).reduce((t, v) => t + v, 0) }));
    $('#kpisMine').innerHTML = [
      // Referencias y su reparto entre destacadas y sin destacar (con una persona, las que ha creado)
      kpi([{ n: fmt(base.length), label: base.length === 1 ? 'Referencia' : 'Referencias' },
        { n: fmt(feat), label: feat === 1 ? 'Destacada' : 'Destacadas' }, { n: fmt(base.length - feat), label: 'Sin destacar' }],
        { ico: 'layers', split: [{ v: feat, t: 'a', key: pk(feat, base.length, feat === 1 ? 'destacada' : 'destacadas') }, { v: base.length - feat, key: pk(base.length - feat, base.length, 'sin destacar', 'resto') }] }),
      AIC.field ? kpi([{ n: fmt(withAi), label: withAi === 1 ? 'Referencia con IA' : 'Referencias con IA', note: aiBoth ? `<b>${fmt(aiBoth)}</b> en los dos mundos` : '' }],
        { ai: true, ico: 'spark', split: [{ v: withAi, t: 'a', key: pk(withAi, base.length, 'con IA') }, { v: base.length - withAi, key: pk(base.length - withAi, base.length, 'sin IA') }] }) : '',
      born.length ? kpi([{ n: fmt(inMonth), label: `Altas en ${MON[mo]}` }, { n: fmt(inQ), label: `Altas en T${q0 / 3 + 1}` }, { n: fmt(inYear), label: `Altas en ${yr}` }],
        { ico: 'cal', split: inYear ? Q.map((q) => ({ v: q.n, t: q.s === q0 ? 'a' : q.s < q0 ? 'b' : 'c', key: pk(q.n, inYear, q.label, q.short) })) : null }) : '',
      satField ? kpi([{ n: meanR === null ? '—' : `${fmt(meanR, { maximumFractionDigits: 1 })}<small>/ 10</small>`, label: 'Valoración media de los clientes' },
        { n: fmt(rated.length), label: rated.length === 1 ? 'Referencia valorada' : 'Referencias valoradas' }],
        { gold: true, bot: meanR, split: [{ v: rated.length, t: 'a', key: pk(rated.length, base.length, rated.length === 1 ? 'valorada' : 'valoradas') }, { v: base.length - rated.length, key: pk(base.length - rated.length, base.length, 'sin valorar', 'sin nota') }] }) : '',
    ].join('');

    // Vistas: lista, calendario e IA, sobre lo que deja el filtro del perfil
    const shown = list.filter(inFocus);
    focusBox.hidden = !focus;
    if (focus) focusBox.innerHTML = `Filtrado por <b>${esc(focus.label)}</b> · ${fmt(shown.length)} de ${fmt(list.length)}<button type="button" class="chip" data-unfocus aria-label="Quitar el filtro">×</button>`;
    const listEl = $('#chMineList');
    // Los filtros de la lista se conservan al cambiar de persona o de papel
    tracking(listEl, shown.map(({ r, role: _, ...x }) => ({ ...x })), { states: stNames, locale: config.site.locale, soonDays, feedback: Boolean(fbField), last: satField ? 'rating' : 'fb', hours: hoursField, groups: ['client', 'state'] });
    const timed = shown.map((x) => {
      const s = x.start, e = x.end ?? (s !== null ? s + 30.44 * DAY : null);
      return s !== null && e > s ? { label: x.title, start: s, end: e, tip: `${x.r.title}|${day(s)} → ${day(e)}|${x.r.client || ''}` } : null;
    }).filter(Boolean).sort((a, b) => a.start - b.start);
    // Altas y actualizaciones de estas referencias (fechas de alta y de edición que guarda la capa)
    const actRows = shown.map((x) => ({ id: x.id, title: x.title, sub: x.client, href: x.href, ...stamps(x.r) }));
    const hasAct = actRows.some((a) => a.created || a.edited);
    avail.cal = timed.length > 0 || hasAct;
    drawAi(shown);
    $('#chMineGantt').hidden = !timed.length;
    if (timed.length) { gantt($('#chMineGantt'), timed); cap($('#chMineGantt'), '.gantt__r:not(.gantt__r--axis)'); }
    $('#mineActBox').hidden = !hasAct;
    if (hasAct) activity($('#chMineAct'), actRows);
    showView(view);
  }
  render();
}
