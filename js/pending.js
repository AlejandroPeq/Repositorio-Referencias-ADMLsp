// Pendientes de las referencias de una persona: lo que le falta por hacer en las que ha dado de alta.
// Los usa Mis referencias (aviso con un botón «Completar» por pendiente) y el menú de todas las páginas
// (contador junto a «Mis referencias»). Reglas (config.json → mine.pending):
//   · ficha por debajo del umbral de campos rellenos (minFill, 0–1), contando solo los campos que le aplican
//     (insights.quality.when y optional, igual que los niveles);
//   · feedback del cliente por pedir (estado «Pendiente de envío») o sin respuesta («Pendiente de recibir»);
//   · fecha de fin ya pasada y la referencia sin marcar como finalizada.
// Los pendientes son de quien la dio de alta (Creator): el último editor cambia con cada guardado.

const lc = (s) => String(s ?? '').toLowerCase();
const filled = (v) => v !== null && v !== undefined && String(v).trim() !== '';
const pick = (o, name) => { const k = Object.keys(o || {}).find((x) => lc(x) === lc(name)); return k ? o[k] : null; };

/**
 * Campos que cuentan para lo completa que está una ficha: los editables, sin identificadores, control de ediciones
 * ni opcionales (optional: insights.quality.optional, los que puede ser correcto dejar vacíos).
 */
export const formFields = (all = [], optional = []) => all.filter((f) => !optional.some((n) => lc(n) === lc(f.name)) && f.editable !== false && !/OID|GlobalID|Geometry|Blob|Raster|XML/i.test(f.type)
  && !/^(shape|globalid|creationdate|creator|editdate|editor)/i.test(f.name));

/**
 * Proporción (0–1) de campos rellenos de una ficha frente a los que le aplican (when: insights.quality.when).
 * media: si tiene alguna imagen o vídeo, que cuenta como un campo más; sin el dato (undefined), no se cuenta.
 */
export function fillOf(attrs, form, when = {}, media = undefined) {
  const need = form.filter((f) => { const w = when[f.name] || when[lc(f.name)]; return !w || new RegExp(w[1], 'i').test(String(pick(attrs, w[0]) ?? '')); });
  const all = need.length + (media === undefined ? 0 : 1);
  return all ? (need.filter((f) => filled(pick(attrs, f.name))).length + (media ? 1 : 0)) / all : 0;
}

/**
 * Pendientes de unas referencias. rows: [{ id, title, sub, attrs, media }] (attrs con los nombres reales de los campos; media, si tiene imagen o vídeo).
 * Devuelve [{ id, title, sub, key, label, text, href }], uno por pendiente, en el orden de las reglas.
 */
export function pendingOf(rows, { fields = [], config = {}, now = Date.now() } = {}) {
  const P = config.mine?.pending || {};
  if (P.enabled === false) return [];
  const min = P.minFill ?? 0.8;
  const form = formFields(fields, config.insights?.quality?.optional);
  const when = config.insights?.quality?.when || {};
  const FB = config.feedback?.status || {};
  const fbField = FB.field || 'estado_feedback_cliente';
  const stField = config.fields?.status || 'estado';
  const done = new RegExp(P.doneState || 'finaliz', 'i');
  const has = (name) => fields.some((f) => lc(f.name) === lc(name));
  const edit = (id, extra = '') => `editor.html#ref=${encodeURIComponent(id)}${extra}`;
  const out = [];
  for (const r of rows) {
    const base = { id: r.id, title: r.title, sub: r.sub || '' };
    const fill = form.length ? fillOf(r.attrs, form, when, r.media) : 1;
    if (fill < min) out.push({ ...base, key: 'fill', label: `Ficha al ${Math.round(fill * 100)} %`, text: `Por debajo del ${Math.round(min * 100)} % de campos rellenos`, href: edit(r.id) });
    const fb = String(pick(r.attrs, fbField) ?? '').trim();
    if (has(fbField) && FB.toSend && lc(fb) === lc(FB.toSend)) out.push({ ...base, key: 'fbsend', label: 'Feedback por pedir', text: 'Envía al cliente la petición de valoración', href: edit(r.id, '&paso=feedback') });
    if (has(fbField) && FB.sent && lc(fb) === lc(FB.sent)) out.push({ ...base, key: 'fb', label: 'Feedback sin respuesta', text: 'El cliente aún no ha valorado: recuérdaselo o registra su respuesta', href: edit(r.id, '&paso=feedback') });
    const end = Number(pick(r.attrs, P.endField || 'fecha_fin'));
    const state = String(r.state ?? pick(r.attrs, stField) ?? '').trim();
    if (end > 0 && end < now && !done.test(state)) {
      const day = new Date(end).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
      out.push({ ...base, key: 'end', label: 'Fecha de fin pasada', text: `Terminaba el ${day} y sigue ${state ? `«${state}»` : 'sin estado'}: actualiza el estado o la fecha`, href: edit(r.id) });
    }
  }
  return out;
}

// --- Contador del menú: en todas las páginas, para quien tiene acceso a Mis referencias -----------------
const KEY = 'refs.pending';
const TTL = 10 * 60 * 1000;

/**
 * Guarda los pendientes de la persona y repinta el contador. El contador cuenta referencias con algo pendiente
 * (no tareas: una ficha incompleta y sin feedback pedido es una referencia, dos tareas); el aviso dice ambas cosas.
 */
export function storePending(user, items) {
  const n = new Set(items.map((p) => p.id)).size, tasks = items.length;
  try { sessionStorage.setItem(KEY, JSON.stringify({ u: user, n, tasks, at: Date.now() })); } catch { /* sin almacenamiento */ }
  paintBadge(n, tasks);
}

export function paintBadge(n, tasks = n) {
  document.querySelectorAll('.nav__links a[data-page="mios"]').forEach((a) => {
    let b = a.querySelector('.nav__count');
    if (!n) { b?.remove(); a.removeAttribute('aria-description'); return; }
    if (!b) { b = document.createElement('b'); b.className = 'nav__count mono'; a.append(b); }
    b.textContent = n > 99 ? '99+' : String(n);
    b.title = `${n} ${n === 1 ? 'referencia tuya tiene' : 'referencias tuyas tienen'} algo pendiente (${tasks} ${tasks === 1 ? 'tarea' : 'tareas'})`;
    a.setAttribute('aria-description', b.title);
  });
}

/** Pinta el contador con el último dato guardado de la persona, sea de cuando sea (sin consultar nada). */
export function paintCached(session) {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (c && c.u === session.user?.username) paintBadge(c.n, c.tasks);
  } catch { /* sin dato */ }
}

/** Contador del menú: con el dato guardado si es reciente; si no, consulta las referencias que ha creado la persona. */
export async function pendingBadge(config, session) {
  const user = session.user?.username;
  if (!user || session.demo || !session.editor || config.mine?.pending?.enabled === false) return;
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (c && c.u === user && Date.now() - c.at < TTL) { paintBadge(c.n, c.tasks); return; }
  } catch { /* dato estropeado: se vuelve a calcular */ }
  if (document.body.dataset.page === 'mios') return; // allí lo calcula la propia página con todos sus datos
  const { createdBy } = await import('./data.js');
  const { fields, rows } = await createdBy(user);
  storePending(user, pendingOf(rows, { fields, config }));
}

/** Aviso de pendientes en Mis referencias. */
export function pendingPanel(el, items, { self = true, who = '', limit = 5 } = {}) {
  el.hidden = !items.length;
  if (!items.length) { el.innerHTML = ''; return; }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = items.length, refs = new Set(items.map((x) => x.id)).size;
  const ICO = { fill: '◔', fbsend: '✉', fb: '…', end: '⏱' };
  const open = el.dataset.open === '1';
  const row = (x, k) => `
    <li class="pend__it" style="--k:${k}" data-k="${x.key}">
      <i class="pend__ico" aria-hidden="true">${ICO[x.key] || '•'}</i>
      <span class="pend__txt"><em class="mono">${esc(x.label)}</em><strong>${esc(x.title)}</strong><small>${esc(x.text)}</small></span>
      <a class="btn btn--ghost pend__go" href="${esc(x.href)}">Completar <span>→</span></a>
    </li>`;
  el.innerHTML = `
    <header class="pend__head">
      <span class="pend__n mono" aria-hidden="true">${n}</span>
      <div><p class="eyebrow">Pendientes</p><h2>${self ? 'Tienes' : `${esc(who)} tiene`} ${n} ${n === 1 ? 'pendiente' : 'pendientes'} <span>en ${refs} ${refs === 1 ? 'referencia' : 'referencias'}</span></h2></div>
    </header>
    <ul class="pend__list">${items.slice(0, open ? n : limit).map(row).join('')}</ul>
    ${n > limit ? `<button type="button" class="pend__more mono" data-more>${open ? 'Ver menos' : `Ver los ${n}`}</button>` : ''}`;
  el.querySelector('[data-more]')?.addEventListener('click', () => { el.dataset.open = open ? '0' : '1'; pendingPanel(el, items, { self, who, limit }); });
}
