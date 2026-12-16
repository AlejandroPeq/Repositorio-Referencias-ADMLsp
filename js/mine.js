// Mis referencias (privado: grupo de gestión y persona propietaria). Las referencias que quien ha iniciado
// sesión ha dado de alta (campo Creator de la capa; el último editor no cuenta: cambia con cada guardado), con sus
// indicadores, la lista, el calendario y Visión IA. El usuario de ArcGIS de esos campos se traduce a su
// nombre completo. La persona propietaria del servicio ve todo y puede elegir a cualquiera.
import { boot, guard, $, esc, fmt, toast, saveLevel, savedLevel } from './app.js';
import { loadReferences, useEditableLayer, aiLinesOf } from './data.js';
import { auth } from './auth.js';
import { tracking } from './tracking.js';
import { kpi, share } from './kpi.js';
import { levelCard, board, rankPeople, tierOf, levelSummary, levelUp, celebrate, POINTS, TIERS, GOALS } from './levels.js';
import { worlds, aiHero, hexRegion } from './charts.js';
import { cap } from './cap.js';
import { activity, stamps } from './activity.js';
import { peek } from './peek.js';
import { pendingOf, storePending, fillOf, formFields } from './pending.js';
import { matrix } from './matrix.js';
import { ParticleField } from './particles.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter((w) => w.length > 1);
const split = (v) => String(v ?? '').split(/[,;\n]|\s+y\s+/).map((t) => t.trim()).filter(Boolean);

/**
 * ¿Es la misma persona? «Alejandro Pequeño» (en la referencia) coincide con «Alejandro Pequeño Pulleiro»
 * (en ArcGIS) y al revés: todas las palabras del nombre más corto están en el más largo. Hace falta un
 * nombre y un apellido como mínimo, para que un nombre de pila suelto no coincida con media plantilla.
 */
function samePerson(a, b) {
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
if (guard(config, session, { editor: true, reason: 'Mis referencias está reservada al grupo de gestión de las referencias en ArcGIS. Tu sesión sigue abierta para el resto de la web.' })) { wind(); start().catch((e) => { reveal(); toast(e.message, 'err'); }); }
else loaded();

// Retira el indicador de carga y enseña la página (una sola vez)
function reveal() {
  loaded();
  const app = $('#app');
  if (app) { app.hidden = false; app.style.visibility = ''; }
}

async function start() {
  peek(); // las fichas se abren encima, sin salir de la página (js/peek.js)
  // Quien tiene acceso al servicio principal (Insights o Editor) lo lee entero; el resto, la vista
  if (session.insights || session.editor) useEditableLayer();
  const app = $('#app');
  app.hidden = true;
  const data = await loadReferences();
  // Se pinta todo con la página ya en su sitio (los gráficos miden) pero invisible, bajo el indicador de
  // carga; solo al terminar el primer pintado se retira el indicador. Así nunca se ven paneles vacíos.
  app.hidden = false;
  app.style.visibility = 'hidden';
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
    reveal();
    return;
  }

  // Filas del listado por estado (js/tracking.js)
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
    x.ai = { is, lines: new Set(is ? aiLinesOf(x.r, AIC) : []),
      worlds: new Set(is ? WORLDS.filter((w) => yes(rawOf(x.r, w.field))).map((w) => w.key) : []) };
  });

  // Quién creó (Creator) y quién editó por última vez (Editor) cada referencia: usuarios de ArcGIS que se
  // traducen a su nombre completo. Una persona ve las referencias que ha dado de alta (Creator).
  const creatorOf = (x) => stamps(x.r).creator || '', editorOf = (x) => stamps(x.r).editor || '';
  const userName = await auth.fullNames(rows.flatMap((x) => [creatorOf(x), editorOf(x)])).catch(() => new Map());
  const isUser = (u, who) => Boolean(u) && ((session.user?.username && u === session.user.username && samePerson(who, me)) || samePerson(userName.get(u) || u, who));
  // Fotos de perfil de ArcGIS de esas personas (las que la tienen cargada), para medallas y clasificación.
  // Se piden en segundo plano: la página se pinta ya con iniciales y las fotos se colocan cuando llegan.
  let userPhoto = new Map();
  const photoOf = (name) => {
    if (samePerson(name, me) && session.user?.thumbnail) return session.user.thumbnail;
    for (const [u, n] of userName) if (userPhoto.get(u) && samePerson(n, name)) return userPhoto.get(u);
    return '';
  };
  const madeBy = (x, who) => isUser(creatorOf(x), who);
  const editedBy = (x, who) => isUser(editorOf(x), who);

  // Personas: quienes han dado de alta alguna referencia
  const people = [];
  [...new Set(rows.map(creatorOf).filter(Boolean))].map((u) => userName.get(u) || u).forEach((p) => {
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
  whoSel.addEventListener('change', () => { if (!whoSel.value) preview = false; setHash(); render(); });
  const asBtn = $('#mineAs');
  asBtn.addEventListener('click', () => { if (!whoSel.value) return; preview = true; setHash(); render(); scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#minePreviewOff').addEventListener('click', () => { preview = false; setHash(); render(); });


  // --- Nivel de contribución (js/levels.js, config.json → levels): con una persona, su medalla, el camino de
  // Bronce a Platino, de dónde salen sus puntos, logros y próximos pasos; con todo el equipo, la clasificación.
  const card = $('#mineCard');
  const listOf = (v) => (Array.isArray(v) ? v : split(v)).map((t) => String(t).trim()).filter(Boolean);
  const LV = config.levels || {};
  const LV_OPTS = { points: { ...POINTS, ...(LV.points || {}) }, tiers: LV.tiers?.length ? LV.tiers : TIERS, goals: { ...GOALS, ...(LV.goals || {}) } };
  // Lo completa que está cada referencia: campos rellenos frente a los editables que le aplican
  // (los que dependen de otro, insights.quality.when, solo cuentan si se cumple su condición; los de optional, nunca)
  const WHEN = config.insights?.quality?.when || {};
  const FORM = formFields(layer?.all || [], config.insights?.quality?.optional);
  const hasMedia = (r) => Boolean(r.images?.length || r.videos?.length); // cuenta como un campo más
  rows.forEach((x) => { x.fill = fillOf(x.r.rawAttrs || x.r.attrs || {}, FORM, WHEN, hasMedia(x.r)); });
  // Pendientes (js/pending.js): de las referencias que ha dado de alta cada persona. Los propios se guardan
  // para el contador del menú.
  const pendRows = (list) => list.map((x) => ({ id: x.id, title: x.title, sub: x.client, state: x.state, media: hasMedia(x.r), attrs: x.r.rawAttrs || x.r.attrs || {} }));
  const pendFor = (list) => pendingOf(pendRows(list), { fields: layer?.all || [], config, now });
  if (session.user?.username) storePending(session.user.username, pendFor(rows.filter((x) => creatorOf(x) === session.user.username)));
  const lvItem = (x) => ({ role: x.role, client: x.client, fill: x.fill, media: (x.r.images?.length || 0) + (x.r.videos?.length || 0), ai: x.ai.is, fb: x.fbDone, rating: x.rating });
  // Clasificación de todo el equipo (la ven todas las personas con acceso: pestaña «Clasificación»)
  const ranked = rankPeople(people.map((name) => ({ name, thumb: photoOf(name), items: rows.map((x) => ({ ...x, role: roleOf(x, name) })).filter((x) => x.role).map(lvItem) })), LV_OPTS);
  const isMe = (name) => samePerson(name, me);
  // Nivel propio: se guarda para el distintivo de la barra (todas las páginas) y, si ha subido de nivel o de
  // fase desde la última visita, se celebra. Quien aún no ha creado nada está en Bronce I.
  const myRow = ranked.find((x) => isMe(x.name));
  const myLv = myRow?.lv || tierOf(0, LV_OPTS.tiers), myPoints = Number.isFinite(myRow?.sc.points) ? myRow.sc.points : 0;
  {
    const up = levelUp(savedLevel(), myLv);
    saveLevel(levelSummary(myLv, myPoints));
    if (up && !/(?:^|[#&])como=1/.test(location.hash)) {
      const pos = myRow ? ranked.indexOf(myRow) + 1 : ranked.length + 1;
      setTimeout(() => celebrate({ name: me, thumb: session.user?.thumbnail, lv: myLv, points: myPoints, kind: up, sc: myRow?.sc, rank: { pos, of: Math.max(ranked.length, pos) }, ...LV_OPTS,
        onMine: () => card.scrollIntoView({ behavior: 'smooth', block: 'center' }), onHelp: () => card.querySelector('[data-help]')?.click() }), 900);
    }
  }
  const pick = (name) => { whoSel.value = name; whoSel.dispatchEvent(new Event('change')); scrollTo({ top: 0, behavior: 'smooth' }); };
  function drawLevel(mine, who, everyone, boss) {
    if (everyone) {
      board(card, ranked, { ...LV_OPTS, limit: 10, isMe, onPick: boss ? pick : null });
      return;
    }
    const name = who || me, self = samePerson(name, me);
    const k = ranked.findIndex((x) => samePerson(x.name, name));
    const rank = k >= 0 ? { pos: k + 1, of: ranked.length } : { pos: ranked.length + 1, of: ranked.length + 1 };
    levelCard(card, { name, self, rank, thumb: photoOf(name), items: mine.map(lvItem) }, LV_OPTS);
  }
  card.addEventListener('click', (e) => {
    if (!e.target.closest('[data-rank]')) return;
    showView('rank');
    $('#pMineViews').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });


  // --- Vistas con pestañas: una a la vez, sin scroll. Cada vista dice si tiene algo que enseñar.
  const NOTES = { rank: 'Puntos de cada persona por las referencias que ha creado · las 10 primeras y tu puesto', list: 'Por cliente o por estado · pulsa un grupo para desplegarlo · la marca dorada indica el plazo ya transcurrido', cal: 'Cuándo se dio de alta y se actualizó cada referencia' };
  const avail = { list: true, cal: false, ai: false, rank: false };
  const tabBar = $('#mineTabs'), ink = $('.tabs__ink', tabBar), tabBtns = [...tabBar.querySelectorAll('[data-view]')];
  const placeInk = () => { const b = tabBar.querySelector('[aria-selected="true"]'); if (!b) return; ink.style.width = `${b.offsetWidth}px`; ink.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`; };
  // Ampliar la sección de vistas: ocupa la pantalla bajo la navegación (Esc o el mismo botón la devuelven)
  const views = $('#pMineViews');
  const MAXI = { max: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>', min: '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>' };
  views.querySelector('.mine__vhead').insertAdjacentHTML('beforeend', '<span class="panel__ctl mine__ctl"><button type="button" data-do="max" title="Ampliar" aria-pressed="false"></button></span>');
  const maxBtn = views.querySelector('[data-do="max"]');
  const setMax = (on) => {
    const was = views.classList.contains('is-max');
    if (on && !was) scrollTo({ top: scrollY + views.getBoundingClientRect().top - 200, behavior: 'instant' });
    views.classList.toggle('is-max', on);
    document.body.classList.toggle('has-max', on);
    if (on) {
      // Bajo la navegación y la barra de persona, como los paneles ampliados de Insights (antes de ampliar se
      // lleva la página hasta la sección, para que la barra quede fija arriba y se mida en su sitio definitivo)
      const bar = $('.mine__bar'), nav = $('.nav');
      const edge = Math.max(nav?.getBoundingClientRect().bottom || 0, bar && !bar.hidden && bar.offsetParent ? bar.getBoundingClientRect().bottom : 0);
      views.style.setProperty('--top', `${Math.round(edge + 12)}px`);
    }
    maxBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${on ? MAXI.min : MAXI.max}</svg>`;
    maxBtn.title = on ? 'Volver a su tamaño' : 'Ampliar';
    maxBtn.setAttribute('aria-pressed', String(on));
    if (!on && was) views.scrollIntoView({ block: 'nearest' });
    if (on !== was) views.dispatchEvent(new CustomEvent('panelresize', { bubbles: true }));
  };
  setMax(false);
  maxBtn.addEventListener('click', () => setMax(!views.classList.contains('is-max')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && views.classList.contains('is-max') && !document.querySelector('dialog[open]')) setMax(false); });

  function showView(v) {
    view = avail[v] ? v : Object.keys(avail).find((k) => avail[k]) || 'list';
    tabBtns.forEach((b) => { b.hidden = !avail[b.dataset.view]; b.setAttribute('aria-selected', String(b.dataset.view === view)); b.tabIndex = b.dataset.view === view ? 0 : -1; });
    document.querySelectorAll('.mine__pane').forEach((p) => { p.hidden = p.dataset.pane !== view; });
    $('#mineViewNote').textContent = view === 'ai' ? $('#mineAiNote').textContent : NOTES[view];
    $('#mineLv').hidden = view !== 'list';
    $('#mineViewNote').hidden = view === 'list' && lv === 'dafo';
    placeInk();
    placeLv();
    setHash();
  }
  tabBar.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) showView(b.dataset.view); });
  // Listado o cuadrante dentro de la pestaña Referencias (se recuerda en el navegador). El cuadrante se pinta al verse.
  let lv = localStorage.getItem('refs.mine.lv') === 'dafo' ? 'dafo' : 'list', dafoDraw = null;
  const lvBox = $('#mineLv');
  const placeLv = () => {
    const b = lvBox.querySelector(`[data-lv="${lv}"]`), ink = lvBox.querySelector('i');
    if (b && ink && b.offsetWidth) { ink.style.width = `${b.offsetWidth}px`; ink.style.transform = `translateX(${b.offsetLeft}px)`; }
  };
  const setLv = (v) => {
    lv = v;
    localStorage.setItem('refs.mine.lv', v);
    lvBox.querySelectorAll('[data-lv]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lv === v)));
    // En el cuadrante, la lista se queda solo con su barra de filtros: filtran las dos vistas
    $('#chMineList').classList.toggle('is-bare', v !== 'list');
    $('#chMineDafo').hidden = v !== 'dafo';
    $('#mineViewNote').hidden = view === 'list' && v === 'dafo';
    if (v === 'dafo') dafoDraw?.();
    placeLv();
  };
  lvBox.addEventListener('click', (e) => { const b = e.target.closest('[data-lv]'); if (b) setLv(b.dataset.lv); });
  addEventListener('resize', placeLv);
  tabBar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const on = tabBtns.filter((b) => !b.hidden), k = on.findIndex((b) => b.dataset.view === view);
    const next = on[(k + (e.key === 'ArrowRight' ? 1 : -1) + on.length) % on.length];
    showView(next.dataset.view); next.focus();
  });
  addEventListener('resize', placeInk);
  document.fonts?.ready.then(placeInk);

  // --- Filtro desde Visión IA: una línea de IA filtra la lista
  let focus = null;
  const FOCUS = { tech: (x) => listOf(x.r.technologies), serv: (x) => listOf(x.r.services), ai: (x) => [...x.ai.lines], region: (x) => (x.ai.is ? [hexRegion(x.r.region)] : []) };
  const inFocus = (x) => !focus || FOCUS[focus.dim](x).includes(focus.label);
  const focusBox = $('#mineFocus');
  focusBox.addEventListener('click', (e) => { if (e.target.closest('[data-unfocus]')) { focus = null; render(); } });
  $('#chMineAi').addEventListener('click', (e) => {
    const t = e.target.closest('[data-line]');
    if (!t || t.classList.contains('is-empty')) return;
    focus = { dim: 'ai', label: t.dataset.line };
    render();
    showView('list');
  });
  // Un hexágono del mapa con proyectos con IA: la lista con esos proyectos de esa comunidad
  const pickHex = (e) => {
    const h = e.target.closest('.hexmap__t.is-on');
    if (!h) return;
    focus = { dim: 'region', label: h.dataset.code, show: `IA en ${h.dataset.name}` };
    render();
    showView('list');
  };
  $('#mineAiHero').addEventListener('click', pickHex);
  $('#mineAiHero').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickHex(e); } });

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
      { both: both.length, bothTip: `En los dos mundos|${fmt(both.length)} proyectos${names(both)}`, base: { name: GLOBAL.name || 'Acciones globales', note: GLOBAL.note || '', items: globals.map(asLine) } , table: false});
    aiHero($('#mineAiHero'), list.map((x) => ({ ref: x.r, ai: x.ai })), { table: false, summary: false });
    alignAiMap();
    const loose = ai.filter((x) => !x.ai.lines.size).length;
    $('#mineAiNote').textContent = `${fmt(ai.length)} de ${fmt(list.length)} ${list.length === 1 ? 'referencia' : 'referencias'} con IA${loose ? ` · ${fmt(loose)} sin acciones anotadas` : ''} · pulsa una línea o una comunidad para filtrar`;
  }

  // Visión IA: el centro del mapa de hexágonos, a la altura del centro de las circunferencias de los dos mundos
  let mapWatch;
  function alignAiMap() {
    const fit = () => {
      const map = $('#mineAiHero .hexmap'), ring = $('#chMineAi .wd__ring');
      if (!map || !ring || !ring.getBoundingClientRect().height) return; // oculta: se ajusta al mostrarse
      map.style.marginTop = '0px';
      const top = map.getBoundingClientRect().top, r = ring.getBoundingClientRect();
      map.style.marginTop = `${Math.max(0, Math.round(r.top + r.height / 2 - top - map.getBoundingClientRect().height / 2))}px`;
    };
    requestAnimationFrame(fit);
    if (!mapWatch) { mapWatch = new ResizeObserver(() => requestAnimationFrame(fit)); mapWatch.observe($('#chMineAi')); }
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
    $('#mineTitle').innerHTML = everyone ? 'Referencias del <span class="hl">equipo</span>' : boss && !samePerson(who, me) ? `Referencias de <span class="hl">${esc(who)}</span>` : 'Mis <span class="hl">referencias</span>';
    $('#mineLede').textContent = everyone
      ? 'Como propietario del servicio ves todas las referencias. Elige una persona para ver solo las suyas.'
      : boss && !samePerson(who, me) ? `Las referencias que ${who} ha dado de alta.`
        : `Hola, ${first}. Estas son las referencias que has dado de alta.`;

    // Solo las que ha dado de alta (Creator): el último editor cambia con cada guardado y no hace suya una referencia
    const mine = rows.filter((x) => everyone || madeBy(x, who)).map((x) => ({ ...x, role: 'made' }));
    const list = mine;
    document.getElementById('chMineList').classList.toggle('is-solo', !boss);

    const none = !list.length;
    $('#mineNone').hidden = !none;
    if (none) {
      $('#mineNoneSay').innerHTML = `<b>${esc(who || me)}</b> no ha dado de alta ninguna referencia todavía. Empieza en Bronce: cada referencia que dé de alta en el Editor suma puntos y la acerca a Plata.`;
    }
    // Nivel: con una persona siempre (sin referencias, todo vacío y en Bronce); con todo el equipo, la clasificación
    card.hidden = everyone && !ranked.length;
    if (!card.hidden) drawLevel(mine, who, everyone, boss);
    // Clasificación: pestaña para todas las personas (con todo el equipo ya está arriba)
    avail.rank = !everyone && ranked.length > 0;
    if (avail.rank) board($('#chMineRank'), ranked, { ...LV_OPTS, limit: 10, isMe: (n) => samePerson(n, who || me), onPick: boss ? pick : null, flat: true });
    $('#kpisMine').hidden = none;
    $('#pMineViews').hidden = none && !avail.rank;
    if (none) { avail.list = avail.cal = avail.ai = false; showView('rank'); avail.list = true; return; }

    // Indicadores, iguales para todo el equipo y para una persona: con una persona, sobre las referencias que
    // ha creado o editado (las de la página); las altas, solo las que ha creado ella.
    const base = list;
    const rated = base.filter((x) => x.rating !== null);
    const meanR = rated.length ? rated.reduce((s, x) => s + x.rating, 0) / rated.length : null;
    const withAi = base.filter((x) => x.ai.is).length;
    // Indicadores, todos sobre referencias: cuántas y de qué clientes; cuántas con IA (destacado); altas en el
    // mes, el trimestre y el año en curso, repartidas por trimestres; y la valoración de los clientes.
    // Las ediciones no se cuentan: la capa solo guarda la última, y quien edita después borra la de otra persona.
    const aiBoth = base.filter((x) => x.ai.is && WORLDS.length > 1 && WORLDS.slice(0, 2).every((w) => x.ai.worlds.has(w.key))).length;
    // Altas (fecha de alta de la capa; la vista pública no la tiene y entonces la ficha no aparece)
    const born = base.filter((x) => everyone || x.role === 'made').map((x) => stamps(x.r).created).filter(Boolean).map((t) => new Date(t));
    const today = new Date(now), yr = today.getFullYear(), mo = today.getMonth(), q0 = Math.floor(mo / 3) * 3; // trimestre en curso
    const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const perMonth = MON.map((_, k) => born.filter((d) => d.getFullYear() === yr && d.getMonth() === k).length);
    const inYear = perMonth.reduce((s, v) => s + v, 0), inQ = perMonth.slice(q0, q0 + 3).reduce((s, v) => s + v, 0), inMonth = perMonth[mo];
    // Leyenda de un tramo: porcentaje y texto; con short, un texto corto que la tarjeta usa cuando es estrecha
    const pk = share;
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
    if (focus) focusBox.innerHTML = `Filtrado por <b>${esc(focus.show || focus.label)}</b> · ${fmt(shown.length)} de ${fmt(list.length)}<button type="button" class="chip" data-unfocus aria-label="Quitar el filtro">×</button>`;
    const listEl = $('#chMineList');
    // Los filtros de la lista se conservan al cambiar de persona o de papel
    // Pendientes de cada referencia (js/pending.js), en su fila del listado y con su filtro
    const pend = pendFor(shown);
    // Cuadrante de estas mismas referencias (js/matrix.js): la matriz de la ficha con todas a la vez; se pinta al verse
    const SC = config.references?.scores || {}, [MX, MY] = SC.items || [{ field: 'innovacion', name: 'Innovación' }, { field: 'complejidad', name: 'Complejidad' }];
    const sc = (r, f) => { const v = Number(rawOf(r, f)); return v > 0 ? Math.max(1, Math.min(5, Math.round(v))) : null; };
    const ids = new Set(shown.map((x) => x.id));
    let mIds = null; // lo que dejan los filtros del listado (null: todo)
    const mAll = shown.map((x) => ({ id: x.id, title: x.title, client: x.client, x: sc(x.r, MX.field), y: sc(x.r, MY.field),
      href: `referencias.html#ref=${encodeURIComponent(x.id)}`, edit: canEdit ? `editor.html#ref=${encodeURIComponent(x.id)}` : '' }));
    const mRest = everyone ? [] : rows.filter((x) => !ids.has(x.id)).map((x) => ({ id: x.id, title: x.title, x: sc(x.r, MX.field), y: sc(x.r, MY.field) }));
    const dName = everyone ? 'el equipo' : who || me;
    dafoDraw = () => matrix($('#chMineDafo'), mIds ? mAll.filter((m) => mIds.has(m.id)) : mAll, mRest, { X: MX, Y: MY, quadrants: SC.quadrants,
      title: everyone ? 'Las referencias del equipo' : samePerson(dName, me) ? 'Tus referencias' : `Las referencias de ${dName}`,
      file: `cuadrante-${String(dName).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` });
    if (lv === 'dafo') dafoDraw();
    tracking(listEl, shown.map(({ r, role: _, ...x }) => ({ ...x, pend: pend.filter((p) => p.id === x.id) })), { pending: true, onFilter: (l) => { mIds = l.length === shown.length ? null : new Set(l.map((x) => x.id)); if (lv === 'dafo') dafoDraw(); }, states: stNames, locale: config.site.locale, soonDays, feedback: Boolean(fbField), last: satField ? 'rating' : 'fb', hours: hoursField, groups: ['client', 'state'] });
    // Altas y actualizaciones de estas referencias (fechas de alta y de edición que guarda la capa)
    const actRows = shown.map((x) => ({ id: x.id, title: x.title, sub: x.client, href: x.href, ...stamps(x.r) }));
    const hasAct = actRows.some((a) => a.created || a.edited);
    avail.cal = hasAct;
    drawAi(shown);
    $('#mineActBox').hidden = !hasAct;
    if (hasAct) activity($('#chMineAct'), actRows);
    showView(view);
  }
  render();
  setLv(lv);
  requestAnimationFrame(reveal);
  auth.userPhotos([...userName.keys()]).then((m) => {
    userPhoto = m;
    ranked.forEach((x) => { x.thumb = photoOf(x.name); });
    // Sustituye las iniciales por la foto en las medallas ya pintadas (clasificación y tarjeta de nivel)
    const put = (host, name) => {
      const face = host?.querySelector('.medal__face'), src = photoOf(name);
      if (face && src && !face.querySelector('img')) face.innerHTML = `<img src="${esc(src)}" alt="">`;
    };
    document.querySelectorAll('#mineCard [data-person], #chMineRank [data-person]').forEach((b) => put(b, b.dataset.person));
    const who = owner ? whoSel.value : meInTeam;
    if (who && !card.classList.contains('rk')) put(card.querySelector('.lvl__me'), who);
  }).catch(() => { /* sin fotos: se quedan las iniciales */ });
}
