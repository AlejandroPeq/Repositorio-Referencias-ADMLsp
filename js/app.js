// Piezas comunes a todas las páginas: arranque, navegación, sesión, utilidades de interfaz.
import { getConfig } from './config.js';
import { auth } from './auth.js';
import { contours } from './topo.js';
import { selects } from './select.js';

// Página cargada dentro de otra (la ficha que se abre encima del Atlas o de Insights, js/peek.js)
export const EMBED = window.parent !== window && new URLSearchParams(location.search).has('embed');
if (EMBED) document.documentElement.classList.add('is-embed');
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const pad = (n, len = 3) => String(n).padStart(len, '0');

let locale = 'es-ES';
// Formato numérico único: punto para los miles (también en cifras de cuatro dígitos) y coma para los decimales
export const fmt = (n, opts) => new Intl.NumberFormat(locale, { useGrouping: 'always', ...opts }).format(n);

// --- Barra de filtros (Referencias, Mis referencias e Insights): al quedar fijada bajo el menú se marca
// con is-docked y el CSS la funde con él. En móvil no se fija (position: static), así que nunca se marca.
{
  const bar = $('.filters, .ibar'), nav = $('.nav');
  if (bar && nav && !EMBED) {
    const sync = () => bar.classList.toggle('is-docked', bar.offsetHeight > 0 && Math.abs(bar.getBoundingClientRect().top - nav.offsetHeight) < 1 && getComputedStyle(bar).position === 'sticky');
    addEventListener('scroll', sync, { passive: true });
    addEventListener('resize', sync);
    new ResizeObserver(sync).observe(bar); // también al mostrarse u ocultarse
  }
}

// --- Cambio de página suavizado. La página que se va se funde antes de navegar y la que llega entra
// con un fundido (css: page-in). Vale para cualquier enlace interno y para go(url).
const LEAVE_MS = 300;
const PAGE_NAMES = { inicio: 'Inicio', referencias: 'Referencias', insights: 'Insights', editor: 'Editor', agente: 'Atlas' };
const leave = (then) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { then(); return; }
  document.documentElement.classList.add('is-leaving');
  setTimeout(then, LEAVE_MS);
  // Si la navegación no llega a producirse (aviso de cambios sin guardar cancelado), la página vuelve
  setTimeout(() => document.documentElement.classList.remove('is-leaving'), LEAVE_MS + 1500);
};
/**
 * Navega a otra página del sitio con el fundido de salida.
 * remember: la página de destino ofrecerá «← Volver a …» hacia esta (por defecto, sí). Los enlaces
 * del menú no lo piden: son cambios de sección, no un ir y volver.
 */
export function go(url, { remember = true, replace = false } = {}) {
  const page = document.body.dataset.page;
  if (remember && PAGE_NAMES[page]) {
    sessionStorage.setItem('refs.from', JSON.stringify({ to: new URL(url, location.href).pathname, url: location.href, page, label: PAGE_NAMES[page], y: Math.round(scrollY) }));
  } else sessionStorage.removeItem('refs.from');
  leave(() => { if (replace) location.replace(url); else location.href = url; });
}
addEventListener('pageshow', () => document.documentElement.classList.remove('is-leaving'));
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]');
  if (!a || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
  if (url.pathname === location.pathname && url.search === location.search) return; // mismo documento: solo cambia el ancla
  e.preventDefault();
  go(url.href, { remember: !a.closest('.nav') });
});

// --- Volver al punto de partida. Si se llega a una página desde el contenido de otra (un gráfico,
// una ficha, una baliza, Atlas), la cabecera ofrece «← Volver a …». Se vuelve por el historial del
// navegador, así que la página de origen reaparece como estaba (pestaña, filtros, desplazamiento)
// sin cargarse de nuevo siempre que el navegador la conserve en memoria.
function restoreScroll() {
  let r = null;
  try { r = JSON.parse(sessionStorage.getItem('refs.restore')); } catch { /* nada que restaurar */ }
  sessionStorage.removeItem('refs.restore');
  if (!r || r.url !== location.href || !r.y) return;
  // El contenido llega después (sesión, datos, gráficos): se espera a que la página deje de montarse
  // (medio segundo sin cambios, sin indicador de carga) y sea lo bastante alta.
  const t0 = performance.now();
  let touched = false, last = performance.now();
  const stop = () => { touched = true; };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => addEventListener(ev, stop, { once: true, passive: true }));
  const mo = new MutationObserver(() => { last = performance.now(); });
  mo.observe(document.body, { childList: true, subtree: true });
  const tick = () => {
    const now = performance.now();
    if (touched || now - t0 > 15000) { mo.disconnect(); return; }
    const quiet = now - last > 500 && !document.querySelector('.loader');
    if (quiet && document.documentElement.scrollHeight - innerHeight >= r.y - 2) { mo.disconnect(); scrollTo({ top: r.y, behavior: 'instant' }); return; }
    setTimeout(tick, 150);
  };
  tick();
}
addEventListener('pageshow', (e) => { if (e.persisted) sessionStorage.removeItem('refs.restore'); });

function backLink() {
  const nav = $('.nav'), page = document.body.dataset.page, key = `refs.back.${location.pathname}`;
  restoreScroll();
  if (!nav || !PAGE_NAMES[page]) return;
  let from = null;
  try { from = JSON.parse(sessionStorage.getItem('refs.from')); } catch { /* sin origen */ }
  sessionStorage.removeItem('refs.from');
  const how = performance.getEntriesByType('navigation')[0]?.type;
  if (from && from.to === location.pathname && from.page !== page) sessionStorage.setItem(key, JSON.stringify(from));
  else if (how === 'navigate') sessionStorage.removeItem(key); // se ha llegado por el menú: no hay a dónde volver
  try { from = JSON.parse(sessionStorage.getItem(key)); } catch { from = null; }
  if (!from) return;
  // En la cabecera y, si la página tiene ficha a pantalla completa (que la tapa), también en su barra
  const hosts = [$('.nav__brand', nav) || nav.firstElementChild, $('.sheet__bar > :first-child')].filter(Boolean);
  hosts.forEach((host) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav__back';
    btn.innerHTML = `<i></i><span>Volver a ${esc(from.label)}</span>`;
    host.after(btn);
    btn.addEventListener('click', back);
  });
  function back() {
    sessionStorage.removeItem(key);
    // Por si el navegador no conserva la página de origen en memoria y tiene que cargarla de nuevo:
    // se anota hasta dónde estaba desplazada para devolverla a ese punto.
    sessionStorage.setItem('refs.restore', JSON.stringify({ url: from.url, y: from.y || 0 }));
    leave(() => {
      const n = window.navigation, cur = n?.currentEntry;
      const hit = cur ? n.entries().slice(0, cur.index).reverse().find((en) => en.url === from.url) : null;
      if (hit) n.traverseTo(hit.key); else location.href = from.url;
    });
  }
}

/**
 * Avisos de las operaciones (guardar, eliminar, exportar, errores…): tarjetas de cristal arriba a la derecha,
 * bajo el menú, con icono según el tipo, título y detalle, botón de cerrar y una línea que marca el tiempo
 * que les queda (se detiene al pasar el cursor o con el foco). Como mucho se ven tres; uno igual a otro
 * visible no se repite, se reinicia.
 * toast('Referencia eliminada: IDE Jaén', 'ok') → título «Referencia eliminada» y detalle «IDE Jaén»: el texto
 * antes de los dos puntos hace de título. kind: ok | err | warn | info. opts: {title, detail, ms, action: {label, href | run}}.
 */
const TOAST_ICON = {
  ok: '<circle cx="12" cy="12" r="9"/><path class="toast__draw" pathLength="1" d="M7.8 12.4l2.9 2.9 5.5-5.9"/>',
  err: '<circle cx="12" cy="12" r="9"/><path d="M12 7.6v5.6"/><circle class="toast__dot" cx="12" cy="16.4" r="1.1"/>',
  warn: '<path d="M12 3.6l9 15.6H3z"/><path d="M12 9.6v4.4"/><circle class="toast__dot" cx="12" cy="16.9" r="1.05"/>',
  info: '<path d="M12 2.8c.8 5 3.5 7.7 9.2 9.2-5.7 1.5-8.4 4.2-9.2 9.2-.8-5-3.5-7.7-9.2-9.2 5.7-1.5 8.4-4.2 9.2-9.2z"/>',
};
const TOAST_LABEL = { ok: 'Hecho', err: 'Error', warn: 'Atención', info: 'Aviso' };
export function toast(message, kind = 'info', opts = {}) {
  if (!TOAST_ICON[kind]) kind = 'info';
  let box = $('.toasts');
  if (!box) {
    box = document.createElement('section');
    box.className = 'toasts';
    box.setAttribute('aria-label', 'Avisos');
    document.body.append(box);
  }
  const text = String(message ?? '');
  const cut = text.indexOf(': ');
  const title = opts.title || (cut > 0 && cut < 60 ? text.slice(0, cut) : text);
  const detail = opts.detail ?? (cut > 0 && cut < 60 && !opts.title ? text.slice(cut + 2) : opts.title ? text : '');
  const key = `${kind}|${title}|${detail}`;
  const ms = opts.ms || (kind === 'err' ? 9000 : kind === 'warn' ? 7000 : 4500);

  const same = [...box.children].find((n) => n.dataset.key === key && !n.classList.contains('is-out'));
  if (same) { same.restart(); return same; }

  const t = document.createElement('div');
  t.className = `toast toast--${kind}`;
  t.dataset.key = key;
  t.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  t.style.setProperty('--ms', `${ms}ms`);
  t.innerHTML = `
    <span class="toast__ico" aria-hidden="true"><svg viewBox="0 0 24 24">${TOAST_ICON[kind]}</svg></span>
    <span class="toast__txt"><span class="toast__k mono">${TOAST_LABEL[kind]}</span><strong>${esc(title)}</strong>${detail ? `<span class="toast__d">${esc(detail)}</span>` : ''}</span>
    ${opts.action ? `<${opts.action.href ? `a href="${esc(opts.action.href)}"` : 'button type="button"'} class="toast__act mono">${esc(opts.action.label)}</${opts.action.href ? 'a' : 'button'}>` : ''}
    <button type="button" class="toast__x" aria-label="Cerrar aviso"><span aria-hidden="true"></span></button>
    <i class="toast__t" aria-hidden="true"></i>`;
  let left = ms, t0 = 0, timer = 0;
  const close = () => {
    if (t.classList.contains('is-out')) return;
    clearTimeout(timer);
    t.classList.add('is-out');
    setTimeout(() => t.remove(), 320);
  };
  const run = () => { t0 = performance.now(); timer = setTimeout(close, left); t.classList.remove('is-held'); };
  const hold = () => { clearTimeout(timer); left = Math.max(800, left - (performance.now() - t0)); t.classList.add('is-held'); };
  t.restart = () => { clearTimeout(timer); left = ms; const bar = $('.toast__t', t); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; t.classList.remove('is-bump'); void t.offsetWidth; t.classList.add('is-bump'); run(); };
  t.addEventListener('mouseenter', hold);
  t.addEventListener('mouseleave', run);
  t.addEventListener('focusin', hold);
  t.addEventListener('focusout', run);
  $('.toast__x', t).addEventListener('click', close);
  if (opts.action?.run) $('.toast__act', t).addEventListener('click', () => { opts.action.run(); close(); });
  box.prepend(t);
  // Como mucho tres a la vez: el más antiguo se va
  [...box.children].filter((n) => !n.classList.contains('is-out')).slice(3).forEach((n) => n.querySelector('.toast__x')?.click());
  run();
  return t;
}

/** Cuenta animada hasta un número. */
export function countUp(node, to, ms = 1400) {
  to = Number(to);
  if (!Number.isFinite(to)) { node.textContent = '—'; return; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = fmt(to); return; }
  const t0 = performance.now();
  // El instante del fotograma puede ser anterior a t0 o faltar (pestaña en segundo plano): se acota a 0–1
  const tick = (now) => {
    const t = Number.isFinite(now) ? now : performance.now();
    const k = Math.max(0, Math.min(1, (t - t0) / ms));
    node.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 4))));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Hace aparecer los elementos .reveal al entrar en pantalla. */
function reveal(root = document) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.15 });
  $$('.reveal:not(.is-in)', root).forEach((n) => io.observe(n));
}

// Tooltip compartido: cualquier elemento con data-tip lo muestra al pasar o al enfocar.
function tooltips() {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  document.body.append(tip);
  const place = (x, y) => {
    const r = tip.getBoundingClientRect();
    tip.style.transform = `translate(${Math.min(x + 14, innerWidth - r.width - 8)}px, ${Math.max(8, y - r.height - 12)}px)`;
  };
  const show = (node, x, y) => {
    const [head, ...rest] = node.dataset.tip.split('|');
    tip.innerHTML = `<b>${esc(head)}</b>${rest.map((l) => `<br>${esc(l)}`).join('')}`;
    tip.hidden = false;
    place(x, y);
  };
  document.addEventListener('pointermove', (e) => {
    const node = e.target.closest?.('[data-tip]');
    if (node) show(node, e.clientX, e.clientY); else tip.hidden = true;
  });
  document.addEventListener('focusin', (e) => {
    const node = e.target.closest?.('[data-tip]');
    if (!node) return;
    const r = node.getBoundingClientRect();
    show(node, r.left + r.width / 2, r.top);
  });
  document.addEventListener('focusout', () => { tip.hidden = true; });
}

// Fondo de curvas de nivel para las páginas con scroll.
function topo() {
  const t = document.createElement('div');
  t.className = 'topo';
  t.setAttribute('aria-hidden', 'true');
  t.style.backgroundImage = `url("${contours(document.body.dataset.page, { w: 1600, h: 1000, peaks: 3, rings: 26, step: 30, stroke: 1, marker: false, fill: false })}")`;
  document.body.prepend(t);
}

// --- Modo presentación: para enseñar la web a un cliente. Oculta lo interno (Editar en la ficha y los
// enlaces a Mis referencias, Insights y Editor). Se activa en el menú de la persona y se recuerda en el navegador.
const PRESENT = 'refs.present';
export const presenting = () => localStorage.getItem(PRESENT) === '1';
function setPresent(on) {
  if (on) localStorage.setItem(PRESENT, '1'); else localStorage.removeItem(PRESENT);
  document.body.classList.toggle('is-present', on);
}
document.body.classList.toggle('is-present', presenting());
// Al cambiarlo, lo siguen al momento las demás pestañas y la ficha abierta encima de la página (js/peek.js), que es
// otra página dentro de un marco: así es la misma experiencia en toda la web sin tener que recargar.
addEventListener('storage', (e) => { if (e.key === PRESENT || e.key === null) document.body.classList.toggle('is-present', presenting()); });

// Menú de la persona (al pulsar su nombre): modo presentación, si tiene algo interno que ocultar, y salir
function userMenu(btn, state, name) {
  let menu = $('#umenu');
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'umenu';
    menu.className = 'umenu';
    menu.popover = 'auto';
    document.body.append(menu);
  }
  const internal = state.editor || state.insights || state.owner;
  const bell = internal && !state.demo && !EMBED;
  menu.classList.toggle('has-nt', bell);
  menu.innerHTML = `
    <p class="umenu__who"><b>${esc(name)}</b><small class="mono">${esc(state.user.username || '')}</small></p>
    ${bell ? `<section class="umenu__nt" data-nt aria-label="Notificaciones">
      <header class="umenu__nth"><button type="button" class="umenu__ntt" data-nt-fold aria-expanded="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg><b>Notificaciones</b><span class="mono" data-nt-n></span><em aria-hidden="true"></em></button><button type="button" class="mono umenu__ntr" data-nt-read hidden>Marcar leídas</button></header>
      <div class="umenu__ntl" data-nt-list><p class="umenu__nte mono">Buscando novedades…</p></div>
    </section>` : ''}
    ${internal ? `<label class="umenu__row"><span><b>Modo presentación</b><small>Oculta Editar y las páginas internas para enseñar la web a un cliente</small></span>
      <input type="checkbox" class="umenu__sw" data-present ${presenting() ? 'checked' : ''}></label>` : ''}
    ${state.demo ? '' : `<button type="button" class="umenu__tour" data-tour><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.9 5.6 3.9 8.6 10.5 10.5-6.6 1.9-9.6 4.9-10.5 10.5C11.1 16.9 8.1 13.9 1.5 12 8.1 10.1 11.1 7.1 12 1.5z"/></svg><span><b>Visita guiada</b><small data-tour-n>Atlas te enseña la web paso a paso</small></span></button>`}
    <button type="button" class="umenu__out" data-out>Cerrar sesión</button>`;
  menu.querySelector('[data-tour]')?.addEventListener('click', () => { menu.hidePopover(); import('./tour.js').then((m) => m.tourIndex()); });
  menu.querySelector('[data-present]')?.addEventListener('change', (e) => {
    setPresent(e.target.checked);
    toast(e.target.checked ? 'Modo presentación activado' : 'Modo presentación desactivado', 'ok');
  });
  menu.querySelector('[data-out]').addEventListener('click', () => auth.signOut());
  if (bell) bellBoot(menu, btn, state);
  btn.setAttribute('aria-haspopup', 'menu');
  btn.popoverTargetElement = menu;
  menu.addEventListener('toggle', (e) => {
    btn.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState !== 'open') return;
    import('./tour.js').then((m) => { const p = m.tourProgress(), n = menu.querySelector('[data-tour-n]'); if (n && p.done) n.textContent = `${p.done} de ${p.total} secciones vistas`; });
    const r = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 8)}px`;
    menu.style.right = `${Math.round(innerWidth - r.right)}px`;
  });
}

// --- Campana de notificaciones (js/notify.js): contador en el botón del usuario y lista en su menú.
// Al abrir el menú, lo que se ve pasa a leído (sigue en la lista mientras siga pendiente).
const NT_ICO = {
  'new-fill': '✦', fill: '◔', fbsend: '✉', fb: '⋯', end: '⏱', soon: '◷', new: '＋', edit: '✎', rated: '★', level: '▲',
};
let ntList = [];
async function bellBoot(menu, btn, state) {
  const user = state.user.username;
  const { notices, seenIds, markSeen } = await import('./notify.js');
  const config = await getConfig();
  // Plegado: la sección entera y cada grupo; se recuerda en el navegador
  // Plegado: cada vez que se abre el menú, los grupos se presentan plegados (con sus nuevas a la vista en la
  // cabecera); se despliega el que interesa. Nada se recuerda entre aperturas.
  let fold = {};
  const shutG = (g) => fold[g] !== false; // de entrada, plegado
  const saveFold = () => {};
  const unreadOf = () => { const seen = seenIds(user); return ntList.filter((x) => !seen.has(x.id)); };
  // Campana en el botón: con número si hay algo sin leer; sin número (tenue) si solo quedan tareas ya vistas
  const badge = () => {
    const n = unreadOf().length, tasks = ntList.filter((x) => x.tone === 'task').length;
    const b = $('[data-bell]', btn);
    if (b) {
      b.hidden = !n && !tasks;
      b.classList.toggle('is-quiet', !n);
      $('b', b).textContent = n ? (n > 9 ? '9+' : String(n)) : '';
      b.title = n ? `${n} ${n === 1 ? 'notificación nueva' : 'notificaciones nuevas'}` : `${tasks} ${tasks === 1 ? 'tarea pendiente' : 'tareas pendientes'}`;
    }
    btn.setAttribute('aria-label', `${state.user.fullName || user} · Menú${n ? ` · ${n} ${n === 1 ? 'notificación nueva' : 'notificaciones nuevas'}` : tasks ? ` · ${tasks} pendientes` : ''}`);
    return n;
  };
  let open = false;
  const draw = () => {
    const box = $('[data-nt-list]', menu);
    if (!box) return;
    const seen = seenIds(user), unread = ntList.filter((x) => !seen.has(x.id)).length;
    $('[data-nt-n]', menu).textContent = ntList.length ? (unread ? `${unread} ${unread === 1 ? 'nueva' : 'nuevas'}` : `${ntList.length}`) : '';
    $('[data-nt-read]', menu).hidden = !unread || fold.all;
    $('[data-nt-fold]', menu).setAttribute('aria-expanded', String(!fold.all));
    box.hidden = Boolean(fold.all);
    if (!ntList.length) { box.innerHTML = '<p class="umenu__nte mono">Todo al día: no hay nada pendiente ni novedades esta semana</p>'; return; }
    const groups = [...new Set(ntList.map((x) => x.group))];
    box.innerHTML = groups.map((g) => {
      const items = ntList.filter((x) => x.group === g), news = items.filter((x) => !seen.has(x.id)).length, shut = shutG(g);
      return `<div class="ntg${shut ? ' is-shut' : ''}">
        <button type="button" class="ntg__h mono" data-nt-g="${esc(g)}" aria-expanded="${!shut}"><span>${esc(g)}</span><small>${items.length}${news ? `<i>${news} ${news === 1 ? 'nueva' : 'nuevas'}</i>` : ''}</small><em aria-hidden="true"></em></button>
        <div class="ntg__b"><div>${items.map((x, k) => `<a class="nt nt--${x.tone}${seen.has(x.id) ? '' : ' is-new'}" href="${esc(x.href)}" data-k="${esc(x.kind)}" style="--k:${k}"${shut ? ' tabindex="-1"' : ''}>
          <i class="nt__ico" aria-hidden="true">${NT_ICO[x.kind] || '•'}</i>
          <span class="nt__txt"><b>${esc(x.title)}</b><small>${esc(x.text)}</small></span>
        </a>`).join('')}</div></div>
      </div>`;
    }).join('');
  };
  // Aviso discreto sin abrir el menú: una burbuja bajo el botón con lo más importante sin leer, una vez por sesión
  // y novedad; se va sola (se para con el cursor encima) y, al pulsarla, abre el menú.
  const hint = () => {
    const fresh = unreadOf(), key = `refs.notif.hint.${user}`;
    if (!fresh.length || open || document.hidden) return;
    const sig = fresh.map((x) => x.id).sort().join('|');
    if (sessionStorage.getItem(key) === sig) return;
    sessionStorage.setItem(key, sig);
    $('.nt-hint')?.remove();
    const top = fresh[0], r = btn.getBoundingClientRect();
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'nt-hint';
    el.style.top = `${Math.round(r.bottom + 10)}px`;
    el.style.right = `${Math.round(innerWidth - r.right)}px`;
    el.innerHTML = `<i class="nt__ico" aria-hidden="true">${NT_ICO[top.kind] || '•'}</i><span><b>${esc(top.title)}</b><small>${fresh.length > 1 ? `y ${fresh.length - 1} ${fresh.length === 2 ? 'aviso más' : 'avisos más'} · ` : ''}Ver notificaciones</small></span><span class="nt-hint__bar" aria-hidden="true"></span>`;
    document.body.append(el);
    let t = setTimeout(bye, 7000), left = 7000, since = Date.now();
    function bye() { el.classList.add('is-out'); setTimeout(() => el.remove(), 300); }
    el.addEventListener('pointerenter', () => { clearTimeout(t); left -= Date.now() - since; el.classList.add('is-paused'); });
    el.addEventListener('pointerleave', () => { since = Date.now(); t = setTimeout(bye, Math.max(1200, left)); el.classList.remove('is-paused'); });
    el.addEventListener('click', () => { clearTimeout(t); el.remove(); menu.showPopover?.(); });
  };
  const load = async (fresh = false) => {
    try { ntList = await notices(config, state, { fresh }); } catch { ntList = []; }
    badge();
    if (open) draw(); else setTimeout(hint, 1600);
  };
  menu.addEventListener('toggle', (e) => {
    open = e.newState === 'open';
    if (!open) return;
    $('.nt-hint')?.remove();
    fold = {};
    draw();
    // Lo que se ha visto queda leído: el número se apaga (las marcas de «nuevo» siguen hasta cerrar)
    if (!fold.all) { markSeen(user, ntList.filter((x) => !shutG(x.group)).map((x) => x.id)); badge(); }
  });
  menu.addEventListener('click', (e) => {
    const g = e.target.closest('[data-nt-g]');
    if (g) { const k = g.dataset.ntG; fold[k] = !shutG(k) ? true : false; saveFold(); draw(); if (!shutG(k)) { markSeen(user, ntList.filter((x) => x.group === k).map((x) => x.id)); badge(); } return; }
    if (e.target.closest('[data-nt-fold]')) { fold.all = !fold.all; saveFold(); draw(); if (!fold.all) { markSeen(user, ntList.map((x) => x.id)); badge(); } return; }
    if (e.target.closest('[data-nt-read]')) { markSeen(user, ntList.map((x) => x.id)); badge(); draw(); return; }
    if (e.target.closest('.nt')) setTimeout(() => menu.hidePopover?.(), 0);
  });
  load();
  // Al volver a la pestaña tras un rato, se recalcula (la caché dura cinco minutos)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
}

function navAuth(state) {
  // Enlaces del menú: los de sesión (Agente) se ven al entrar; Insights, solo si quien entra es la
  // persona propietaria del servicio; Editor, también si pertenece al grupo de edición.
  document.body.classList.add('auth-ready'); // hasta aquí el menú no enseña nada: ni «Acceder» ni enlaces
  document.body.classList.toggle('is-auth', state.signedIn);
  document.body.classList.toggle('is-open', !state.configured);
  document.body.classList.toggle('is-owner', state.signedIn && state.owner);
  document.body.classList.toggle('is-editor', state.signedIn && state.editor);
  document.body.classList.toggle('is-insights', state.signedIn && state.insights);
  const btn = $('[data-auth]');
  if (!btn) return;
  if (state.signedIn) {
    const name = state.user.fullName || state.user.username;
    const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    btn.classList.add('is-on');
    btn.title = `${name} · Salir`;
    btn.innerHTML = `${state.user.thumbnail ? `<img class="nav__avatar" src="${esc(state.user.thumbnail)}" alt="">` : `<b class="nav__avatar">${esc(initials)}</b>`}<span>${esc(name)}</span><i class="nav__bell" data-bell hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg><b></b></i><em class="nav__caret" aria-hidden="true"></em>`;
    btn.title = `${name} · Menú`;
    // La foto de perfil llega en segundo plano: al tenerla, sustituye a las iniciales
    if (!state.user.thumbnail) state.user.photo?.then((src) => { const b = src && $('b.nav__avatar', btn); if (b) b.outerHTML = `<img class="nav__avatar" src="${esc(src)}" alt="">`; });
    btn.onclick = null;
    userMenu(btn, state, name);
  } else {
    btn.innerHTML = '<i></i>Acceder';
    btn.onclick = () => (state.configured ? auth.signIn().catch((e) => toast(e.message, 'err')) : go('insights.html'));
  }
}

// --- Nivel de contribución de quien ha entrado (js/levels.js), guardado en el navegador por Mis referencias para
// saber en la siguiente visita si ha subido de nivel o de fase (y celebrarlo).
const levelKey = () => (auth.state.user?.username ? `refs.level.${auth.state.user.username}` : '');
/** Nivel guardado de quien ha entrado: {key, name, i, phase, points} o null. */
export function savedLevel() {
  try { return JSON.parse(localStorage.getItem(levelKey()) || 'null'); } catch { return null; }
}
/** Guarda el nivel de quien ha entrado. */
export function saveLevel(level) {
  if (level && levelKey()) localStorage.setItem(levelKey(), JSON.stringify(level));
}

/** Dibujo del indicador de carga (curvas de nivel alrededor de una baliza), para reutilizarlo suelto. */
export const loaderMark = () => `
    <svg class="loader__map" viewBox="0 0 120 120" aria-hidden="true">
      ${[[50, 44, -18], [41, 35, 12], [31, 27, -30], [21, 17, 20], [11, 9, -8]].map(([rx, ry, rot], k) =>
        `<ellipse cx="${60 + (k % 2 ? 3 : -2)}" cy="${60 + (k % 3) - 1}" rx="${rx}" ry="${ry}" transform="rotate(${rot} 60 60)" pathLength="100" style="--k:${k}"/>`).join('')}
      <circle class="loader__pin" cx="60" cy="60" r="2.6"/>
    </svg>`;

/**
 * Indicador de carga con curvas de nivel. Devuelve una función que lo retira.
 * @param {Element} host   Dónde se coloca.
 * @param {string} text    Qué se está cargando.
 * @param {{page?: boolean}} opts  page: ocupa la pantalla entera.
 */
export function loading(host, text = 'Cargando', { page = false } = {}) {
  const el = document.createElement('div');
  el.className = `loader${page ? ' loader--page' : ''}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `${loaderMark()}
    <p class="mono">${esc(text)}<span class="loader__dots"><i>.</i><i>.</i><i>.</i></span></p>`;
  host.append(el);
  return () => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 320);
  };
}

// Acceso al agente desde cualquier página: un botón flotante con su caja de pregunta.
function agentLauncher(config) {
  const name = config.agent?.name || 'Agente';
  const box = document.createElement('form');
  box.className = 'ask';
  box.innerHTML = `
    <input class="ask__in" type="text" name="q" placeholder="Pregunta a ${esc(name)} por una referencia…" aria-label="Pregunta para ${esc(name)}" autocomplete="off" tabindex="-1">
    <button class="ask__btn" type="submit" aria-label="Abrir ${esc(name)}"><svg class="ask__star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.9 5.6 3.9 8.6 10.5 10.5-6.6 1.9-9.6 4.9-10.5 10.5C11.1 16.9 8.1 13.9 1.5 12 8.1 10.1 11.1 7.1 12 1.5z"/></svg><i></i><i></i><span class="mono">${esc(name)}</span></button>`;
  const input = box.elements.q;
  // Al abrirse, Atlas propone preguntas hechas con los datos reales (js/ideas.js) y la visita guiada
  const ideas = document.createElement('div');
  ideas.className = 'ask__ideas';
  box.prepend(ideas);
  let items = null;
  const drawIdeas = async () => {
    if (!items) {
      ideas.innerHTML = '<p class="ask__wait mono">Preparando ideas…</p>';
      try { items = (await (await import('./data.js')).loadReferences()).items; } catch { items = []; }
    }
    const { askIdeas } = await import('./ideas.js');
    const list = askIdeas(items, config);
    ideas.innerHTML = `
      <header class="ask__ih"><b>Prueba a preguntar</b>${list.length ? '<button type="button" class="mono" data-more aria-label="Otras ideas" data-tip="Otras ideas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4"/></svg></button>' : ''}</header>
      <ul class="ask__qs">${list.map((x, k) => `<li style="--k:${k}"><button type="button" class="${x.ai ? 'is-ai' : ''}" data-q="${esc(x.q)}"><small class="mono">${esc(x.kind)}</small><span>${esc(x.q)}</span></button></li>`).join('')}</ul>`;
  };
  ideas.addEventListener('pointerdown', (e) => e.preventDefault()); // no quita el foco del campo
  ideas.addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) { drawIdeas(); return; }
    const b = e.target.closest('[data-q]');
    if (b) { input.value = b.dataset.q; box.requestSubmit(); }
  });
  const openBox = (on) => { box.classList.toggle('is-open', on); input.tabIndex = on ? 0 : -1; if (on) { input.focus(); drawIdeas(); } };
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!box.classList.contains('is-open')) { openBox(true); return; }
    // La pregunta viaja en sessionStorage, no en la dirección de la página.
    const q = input.value.trim();
    if (q) sessionStorage.setItem('refs.agent.q', q);
    go('agent_map.html');
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') openBox(false); });
  document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) openBox(false); });
  document.body.append(box);
  nudges(config, box);
}

// Mientras se navega, Atlas asoma de vez en cuando con lo último que se ha hecho y con los
// proyectos destacados (config.json → agent.nudges). Pocos avisos por sesión y se callan al cerrarlos.
async function nudges(config, box) {
  const n = config.agent?.nudges || {};
  if (n.enabled === false || sessionStorage.getItem('refs.nudge.off')) return;
  const seen = () => Number(sessionStorage.getItem('refs.nudge.n') || 0);
  if (seen() >= (n.perSession ?? 6)) return;
  let items = [], coverFor = () => '';
  try { const data = await import('./data.js'); coverFor = data.coverFor; items = (await data.loadReferences()).items; } catch { return; }
  if (!items.length) return;
  const href = (r) => `referencias.html#ref=${encodeURIComponent(r.id)}`;
  const when = (r) => Number(r.attrs?.fecha_fin) || Number(r.attrs?.fecha_inicio) || (r.year || 0) * 4e10;
  const sub = (r) => [r.client, r.city, r.year].filter(Boolean).join(' · ');
  const yes = (v) => /^(s[ií]|true|1|yes)$/i.test(String(v ?? '').trim());
  const latest = [...items].sort((a, b) => when(b) - when(a)).slice(0, 2);
  const starred = items.filter((r) => yes(r.attrs?.[n.featuredField || 'destacado']))
    .sort((a, b) => (Number(a.attrs?.[n.orderField || 'orden_destacado']) || 99) - (Number(b.attrs?.[n.orderField || 'orden_destacado']) || 99)).slice(0, 3);
  const refs = [
    ...latest.map((r, k) => ({ tag: k ? 'También reciente' : 'Lo último que hemos hecho', title: r.title, text: sub(r), href: href(r), img: coverFor(r), sector: r.sector })),
    ...starred.filter((r) => !latest.includes(r)).map((r) => ({ tag: 'Referencia destacada', title: r.title, text: sub(r), href: href(r), img: coverFor(r), sector: r.sector })),
  ];
  // Entre las referencias, Atlas anima a preguntarle (ideas con datos reales, js/ideas.js)
  const { askIdeas } = await import('./ideas.js');
  const asks = askIdeas(items, config, 3).map((x) => ({ ask: x.q, kind: x.kind }));
  const msgs = refs.flatMap((m, k) => (asks[k] ? [m, asks[k]] : [m]));
  msgs.push(...asks.slice(refs.length));
  // Se alternan una referencia (reciente o destacada) y una idea de consulta, empezando por donde se quedó la sesión
  const list = msgs.filter(Boolean);
  if (!list.length) return;
  const tip = document.createElement('div');
  tip.className = 'ask__tip';
  tip.setAttribute('role', 'status');
  tip.inert = true;
  box.append(tip);
  // Cuenta atrás de cada aviso: arranca cuando ya se ve (con la imagen cargada), se detiene mientras el aviso
  // tiene el cursor encima o el foco, o la pestaña está oculta, y sigue desde donde iba al salir.
  let timer = 0, ends = 0, left = 0;
  const STAY = (n.stay ?? 11) * 1000, EVERY = (n.every ?? 45) * 1000;
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  // Oculto, el aviso tampoco se alcanza con el tabulador (inert): antes se podía enfocar un enlace invisible
  const hide = () => { tip.classList.remove('is-in', 'is-paused'); tip.inert = true; ends = 0; };
  const away = () => { hide(); later(show, EVERY); };
  const held = () => tip.matches(':hover') || tip.contains(document.activeElement) || document.hidden;
  const run = () => { tip.inert = false; tip.classList.remove('is-paused'); ends = Date.now() + STAY; later(away, STAY); if (held()) pause(); };
  const pause = () => {
    if (!ends || tip.classList.contains('is-paused')) return;
    clearTimeout(timer);
    left = Math.max(1500, ends - Date.now());
    tip.classList.add('is-paused');
  };
  const resume = () => {
    if (!ends || !tip.classList.contains('is-paused') || held()) return;
    tip.classList.remove('is-paused');
    ends = Date.now() + left;
    later(away, left);
  };
  tip.addEventListener('pointerenter', pause);
  tip.addEventListener('pointerleave', () => setTimeout(resume));
  tip.addEventListener('focusin', pause);
  tip.addEventListener('focusout', () => setTimeout(resume));
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
  // Esc retira el aviso que se ve (sin callar los siguientes)
  tip.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ends) { document.activeElement?.blur?.(); away(); } });
  const show = () => {
    if (seen() >= (n.perSession ?? 6) || sessionStorage.getItem('refs.nudge.off')) return;
    if (document.hidden || box.classList.contains('is-open') || document.body.classList.contains('has-drawer')) { later(show, 8000); return; }
    const m = list[seen() % list.length];
    tip.style.setProperty('--stay', `${STAY / 1000}s`);
    tip.classList.toggle('is-ask', Boolean(m.ask));
    if (m.ask) {
      tip.innerHTML = `
      <button type="button" class="ask__card ask__card--q" data-q="${esc(m.ask)}">
        <small class="mono">Prueba a preguntar · ${esc(m.kind)}</small>
        <strong>«${esc(m.ask)}»</strong>
        <b class="ask__more">Ver la respuesta <i>→</i></b>
      </button>
      <i class="ask__clock"></i>
      <button type="button" class="ask__close" aria-label="No mostrar más avisos" data-tip="No mostrar más avisos">×</button>`;
      sessionStorage.setItem('refs.nudge.n', String(seen() + 1));
      requestAnimationFrame(() => { void tip.offsetWidth; tip.classList.add('is-in'); run(); });
      return;
    }
    tip.innerHTML = `
      <a class="ask__card" href="${esc(m.href)}">
        <span class="ask__pic">${m.img ? `<img src="${esc(m.img)}" alt="">` : ''}<small>${esc(config.agent?.name || 'Agente')} · ${esc(m.tag)}</small></span>
        <span class="ask__txt">${m.sector ? `<em>${esc(m.sector)}</em>` : ''}<strong>${esc(m.title)}</strong>${m.text ? `<span>${esc(m.text)}</span>` : ''}<b>Ver la ficha <i>→</i></b></span>
      </a>
      <i class="ask__clock"></i>
      <button type="button" aria-label="No mostrar más avisos" data-tip="No mostrar más avisos">×</button>`;
    sessionStorage.setItem('refs.nudge.n', String(seen() + 1));
    const pic = $('img', tip);
    const enter = () => { void tip.offsetWidth; tip.classList.add('is-in'); run(); };
    if (pic && !pic.complete) { pic.addEventListener('load', enter, { once: true }); pic.addEventListener('error', enter, { once: true }); } else enter();
  };
  tip.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) { sessionStorage.setItem('refs.agent.q', q.dataset.q); go('agent_map.html'); return; }
    if (!e.target.closest('button')) return;
    clearTimeout(timer);
    hide();
    sessionStorage.setItem('refs.nudge.off', '1');
  });
  later(show, (n.delay ?? 6) * 1000);
}

function fatal(title, text) {
  document.body.insertAdjacentHTML('beforeend',
    `<div class="fatal"><p class="eyebrow">Error de arranque</p><h1>${esc(title)}</h1><p>${text}</p></div>`);
}

/**
 * Arranque común. Devuelve { config, session, loaded }.
 * @param {{gated?: boolean, wait?: string|((config: object) => string), hold?: boolean}} opts
 *   gated: la página exige sesión. wait: texto del indicador de carga. hold: el indicador no se retira
 *   al comprobar la sesión; lo retira la página con loaded() cuando su contenido está listo, de modo
 *   que solo se ve un indicador de principio a fin.
 */
// prefetch: función que empieza a pedir los datos de la página en cuanto hay token (en paralelo con el perfil y los grupos)
export async function boot({ gated = false, wait = 'Comprobando la sesión', hold = false, prefetch = null } = {}) {
  let config;
  try {
    config = await getConfig();
  } catch (e) {
    fatal('Sin configuración', location.protocol === 'file:'
      ? 'Este sitio necesita servirse por HTTP. Lanza un servidor local en la carpeta del proyecto (por ejemplo <code>npx serve</code>) y abre la dirección que indique.'
      : esc(e.message));
    throw e;
  }
  locale = config.site.locale || locale;

  $$('[data-team]').forEach((n) => { n.textContent = config.site.team; });
  // Logotipo de la empresa en la cabecera (config.json → site.logo)
  const nav = $('.nav');
  if (config.site.logo && nav && !$('.nav__logo', nav)) {
    // Lleva a la portada, salvo en la página de feedback (el cliente no navega por el sitio)
    const logo = document.createElement(document.body.dataset.page === 'feedback' ? 'span' : 'a');
    logo.className = 'nav__logo';
    if (logo.tagName === 'A') { logo.href = 'index.html'; logo.setAttribute('aria-label', 'Ir a la portada'); }
    const img = new Image();
    img.alt = config.site.logoAlt || config.site.organization || '';
    img.decoding = 'async';
    img.src = config.site.logo;
    logo.append(img);
    nav.prepend(logo);
  }
  $$('[data-org]').forEach((n) => { n.textContent = config.site.organization || ''; });
  const refLabel = config.references?.label || '';
  if (refLabel) $$('[data-label="references"]').forEach((n) => { n.textContent = refLabel; });
  $$('[data-year]').forEach((n) => { n.textContent = new Date().getFullYear(); });
  const page = document.body.dataset.page;
  $$('.nav__links a').forEach((a) => { if (a.dataset.page === page) a.setAttribute('aria-current', 'page'); });
  // En móvil los enlaces van en una tira deslizable (CSS): se centra la página actual sin mover la página
  const cur = $('.nav__links a[aria-current="page"]'), strip = cur?.parentElement;
  if (strip && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = cur.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2;

  if (page !== 'inicio') topo();
  backLink();
  tooltips();
  reveal();
  selects();

  // En las páginas privadas, comprobar la sesión descarga el SDK: mientras tanto, indicador de carga.
  const ready = gated ? loading(document.body, typeof wait === 'function' ? wait(config) : wait, { page: true }) : null;
  if (prefetch) auth.onToken(prefetch);
  const session = await auth.init(gated).catch(() => auth.state);
  if (!hold) ready?.();
  navAuth(session);
  if (session.signedIn && !session.demo && page !== 'agente' && page !== 'feedback' && !EMBED) agentLauncher(config);
  // Contador de pendientes junto a «Mis referencias» (js/pending.js): con el dato guardado; si no lo hay, lo calcula
  // la campana de notificaciones (js/notify.js), que ya consulta las referencias
  if (session.editor && !session.demo && !EMBED) import('./pending.js').then((m) => m.paintCached?.(session)).catch(() => {});
  if (session.signedIn && !session.demo && page !== 'feedback' && !EMBED) import('./tour.js').then((m) => m.tourBoot(session)).catch(() => {});
  return { config, session, loaded: () => ready?.() };
}

/**
 * Sesión válida, pero la cuenta no puede leer el servicio de referencias (no está compartido con ella).
 * Sustituye el contenido de la página por la explicación y la salida.
 */
export function blocked(error) {
  const app = $('#app');
  if (app) app.hidden = true;
  $('#gate')?.remove();
  const box = document.createElement('section');
  box.className = 'gate';
  box.id = 'gate';
  box.innerHTML = `
    <p class="eyebrow">Sin acceso al servicio</p>
    <h1 class="display">Tu cuenta no <span class="hl">llega</span></h1>
    <p class="lede">Has iniciado sesión, pero tu cuenta de ArcGIS no tiene acceso al servicio de referencias. Pide a la persona propietaria que lo comparta contigo o entra con otra cuenta.</p>
    ${error?.message ? `<p class="mono">${esc(error.message)}</p>` : ''}
    <div class="gate__actions"><button class="btn btn--accent" type="button" data-act="out">Entrar con otra cuenta <span>→</span></button><a class="btn btn--ghost" href="index.html">Volver a la portada</a></div>`;
  box.addEventListener('click', (e) => { if (e.target.closest('[data-act="out"]')) auth.signOut(); });
  (app?.parentNode || document.body).insertBefore(box, app || null);
}

/**
 * Puerta de las páginas privadas. Si hay sesión (y, con insights, si además pertenece al grupo de
 * Insights o es la propietaria del servicio; con editor, si es la propietaria o pertenece al grupo de edición) muestra #app; si no, deja visible #gate con las acciones de acceso.
 * Devuelve true cuando se puede continuar.
 * Es una barrera de interfaz: lo que protege los datos es que la capa editable sea privada.
 */
export function guard(config, session, { insights = false, editor = false, reason = '' } = {}) {
  const gate = $('#gate'), app = $('#app');
  if (session.signedIn && (!insights || session.insights) && (!editor || session.editor)) {
    gate.remove();
    app.hidden = false;
    return true;
  }
  gate.hidden = false;
  const actions = $('.gate__actions', gate);
  if (session.signedIn) {
    // Sesión válida, pero la página está reservada a la persona propietaria del servicio.
    $('.lede', gate).textContent = reason || (editor
      ? 'Esta sección está reservada al equipo que mantiene las referencias (el grupo de edición de ArcGIS). Tu sesión sigue abierta para el resto de la web.'
      : 'Esta sección está reservada al grupo de Insights de la organización en ArcGIS. Tu sesión sigue abierta para el resto de la web.');
    actions.innerHTML = '<a class="btn btn--accent" href="referencias.html">Ir a referencias <span>→</span></a><a class="btn btn--ghost" href="agent_map.html">Abrir el agente</a>';
    return false;
  }
  if (session.configured) {
    actions.innerHTML = '<button class="btn btn--accent" data-act="in">Entrar con ArcGIS <span>→</span></button>';
  } else {
    $('.gate__note', gate).hidden = false;
    actions.innerHTML = config.demo?.enabled
      ? '<button class="btn btn--accent" data-act="demo">Entrar en modo demo <span>→</span></button>'
      : '';
  }
  actions.insertAdjacentHTML('beforeend', '<a class="btn btn--ghost" href="index.html">Volver a la portada</a>');
  actions.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'in') auth.signIn().catch((err) => toast(err.message, 'err'));
    if (act === 'demo') auth.enterDemo();
  });
  return false;
}
