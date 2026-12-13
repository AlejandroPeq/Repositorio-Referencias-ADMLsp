// Colecciones: selección guiada de referencias para presentarlas a un cliente.
//  · Se eligen desde las láminas (botón + de cada una) y desde la ficha (botón «Colección»), con los filtros de la
//    página y con las sugerencias de lo más parecido a lo ya elegido (js/similar.js).
//  · La bandeja (abajo a la izquierda) abre el panel: nombre, para quién, texto de portada, el orden (arrastrando
//    o con Alt+↑/↓) y las acciones: presentar, copiar el enlace y guardar.
//  · El enlace lleva la colección dentro (referencias.html#col=…): no se guarda nada en el servicio. Quien lo abre
//    tiene que iniciar sesión; después ve la portada (la ciudad de la portada de la web, con los títulos flotando)
//    y recorre las fichas de siempre con ←/→ y avance automático, que se para mientras se mueve el cursor.
// Guardadas y en curso: en el navegador (refs.cols.<usuario>, refs.col.draft.<usuario>). config.json → collections.

import { $, $$, esc, pad, toast } from './app.js';
import { coverFor } from './data.js';
import { similarToSet } from './similar.js';

const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));

/** Colección que viene en el enlace (#col=…) o null. */
export function fromLink(hash = location.hash) {
  const m = hash.match(/[#&]col=([\w-]+)/);
  if (!m) return null;
  try {
    const o = dec(m[1]);
    return { title: String(o.t || 'Selección de referencias'), client: String(o.c || ''), note: String(o.n || ''), ids: (o.i || []).map(String) };
  } catch { return null; }
}
export const linkOf = (c) => new URL(`referencias.html#col=${enc({ v: 1, t: c.title, c: c.client, n: c.note, i: c.ids.map((x) => (/^\d+$/.test(x) ? Number(x) : x)) })}`, location.href).href;

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* sin portapapeles */ }
    t.remove();
    return ok;
  }
}

/**
 * Bandeja y panel de la colección en curso. all: todas las referencias; visible(): las que dejan los filtros;
 * onChange(ids): para repintar las marcas de las láminas y la ficha. Devuelve { has, toggle, ids }.
 */
export function collector({ config, session, all, visible, onChange }) {
  const user = session.user?.username || 'anon';
  const KD = `refs.col.draft.${user}`, KS = `refs.cols.${user}`;
  const byId = new Map(all.map((r) => [String(r.id), r]));
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
  let col = load(KD, null) || { title: '', client: '', note: '', ids: [] };
  col.ids = col.ids.map(String).filter((id) => byId.has(id));
  const saved = () => load(KS, []);
  const persist = () => { localStorage.setItem(KD, JSON.stringify(col)); paint(); onChange?.(new Set(col.ids)); };

  const tray = document.createElement('button');
  tray.type = 'button';
  tray.className = 'coltray';
  tray.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6.5" width="17" height="13" rx="2.5"/><path d="M7 3.5h10M5.5 5h13"/></svg><span class="mono">Colección</span><b></b>`;
  const panel = document.createElement('aside');
  panel.className = 'colp';
  panel.setAttribute('aria-label', 'Colección');
  panel.inert = true;
  document.body.append(tray, panel);

  const steps = () => {
    const n = col.ids.length;
    const raw = [
      { k: 1, go: 'pick', done: n > 0, t: 'Elige', s: 'Con el + de las láminas, desde la ficha o con las sugerencias' },
      { k: 2, go: 'pick', done: n === 1 || (n > 1 && Boolean(col.sorted)), t: 'Ordena', s: 'Arrastra las fichas al orden en que las vas a contar' },
      { k: 3, go: 'ctx', done: Boolean(col.title.trim()), t: 'Da contexto', s: 'Nombre y cliente: salen en la portada' },
      { k: 4, go: 'foot', done: false, t: 'Presenta o comparte', s: 'El enlace se abre tras iniciar sesión' },
    ];
    let ok = true;
    return raw.map((x) => { ok = ok && x.done; return { ...x, done: ok }; });
  };
  const paint = () => {
    const n = col.ids.length;
    tray.hidden = false;
    $('b', tray).textContent = n;
    tray.classList.toggle('is-empty', !n);
    if (!panel.classList.contains('is-open')) return;
    const list = col.ids.map((id) => byId.get(id)).filter(Boolean);
    const sug = list.length ? similarToSet(list, all, config, { n: 5 }) : [];
    const vis = visible().filter((r) => !col.ids.includes(String(r.id)));
    const st = steps(), next = st.find((x) => !x.done)?.k || 4;
    const mine = saved();
    panel.innerHTML = `
      <header class="colp__head">
        <div><p class="eyebrow">Colección · ${pad(n)} ${n === 1 ? 'referencia' : 'referencias'}</p><h2>Prepara una selección</h2></div>
        <button type="button" class="drawer__close" data-c="close" aria-label="Cerrar"><span></span></button>
      </header>
      <ol class="colp__steps">${st.map((x) => `<li class="${x.done ? 'is-done' : ''}${x.k === next ? ' is-now' : ''}"><button type="button" data-c="goto" data-go="${x.go}"><i class="mono">${x.done ? '✓' : x.k}</i><span><b>${x.t}</b><small>${x.s}</small></span></button></li>`).join('')}</ol>
      <div class="colp__body">
        <section data-part="pick">
          <h3 class="colp__h mono">Selección y orden<small>${n > 1 ? 'Arrastra o usa Alt + ↑/↓' : ''}</small>${n ? '<button type="button" class="colp__clear" data-c="clear" data-tip="Quitar todas de la colección en curso"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>Vaciar</button>' : ''}</h3>
          ${n ? `<ol class="colp__list">${list.map((r, k) => `<li draggable="true" tabindex="0" data-id="${esc(r.id)}" aria-label="${esc(`${k + 1}. ${r.title}`)}">
            <span class="colp__grip" aria-hidden="true">⋮⋮</span><span class="colp__n mono">${pad(k + 1)}</span>
            <img src="${esc(coverFor(r))}" alt="" loading="lazy"><span class="colp__t"><b>${esc(r.title)}</b><small>${esc([r.client, r.year].filter(Boolean).join(' · '))}</small></span>
            <button type="button" data-c="rm" data-id="${esc(r.id)}" aria-label="Quitar ${esc(r.title)}" data-tip="Quitar de la colección"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button></li>`).join('')}</ol>`
            : '<p class="colp__empty">Aún no hay nada. Pulsa el <b>+</b> de una lámina, el botón <b>Colección</b> de una ficha, o filtra la página y añade lo que se ve.</p>'}
        </section>
        ${vis.length && vis.length <= 24 ? `<button type="button" class="colp__bulk mono" data-c="bulk">+ Añadir las ${vis.length} que dejan los filtros</button>` : ''}
        ${sug.length ? `<section><h3 class="colp__h mono">Sugerencias<small>Lo más parecido a lo que has elegido</small></h3>
          <ul class="colp__sug">${sug.map((x) => `<li><button type="button" data-c="add" data-id="${esc(x.r.id)}"><img src="${esc(coverFor(x.r))}" alt="" loading="lazy"><span><b>${esc(x.r.title)}</b><small>${esc(x.why.slice(0, 2).join(' · ') || x.r.client || '')}</small></span><i aria-hidden="true">+</i></button></li>`).join('')}</ul></section>` : ''}
        <section class="colp__ctx" data-part="ctx">
          <h3 class="colp__h mono">Contexto<small>Sale en la portada</small></h3>
          <label><small class="mono">Nombre</small><input class="input" data-f="title" maxlength="80" placeholder="Por ejemplo: Gemelos digitales para ciudades" value="${esc(col.title)}"></label>
          <label><small class="mono">Para</small><input class="input" data-f="client" maxlength="80" placeholder="Cliente o reunión (opcional)" value="${esc(col.client)}"></label>
          <label class="colp__note"><small class="mono">Texto de portada</small><textarea class="input" data-f="note" rows="2" maxlength="280" placeholder="Una o dos frases para abrir la presentación (opcional)">${esc(col.note)}</textarea></label>
        </section>
        ${mine.length ? `<section class="colp__keep"><h3 class="colp__h mono">Guardadas</h3><ul class="colp__saved">${mine.map((c, k) => `<li><button type="button" data-c="load" data-k="${k}"><b>${esc(c.title || 'Sin nombre')}</b><small class="mono">${c.ids.length} · ${new Date(c.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</small></button><button type="button" data-c="del" data-k="${k}" aria-label="Borrar ${esc(c.title)}" data-tip="Borrar de este navegador"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button></li>`).join('')}</ul></section>` : ''}
      </div>
      <footer class="colp__foot" data-part="foot">
        <button type="button" class="btn btn--accent" data-c="play" ${n ? '' : 'disabled'}>Presentar <span>▶</span></button>
        <button type="button" class="btn" data-c="link" ${n ? '' : 'disabled'}>Copiar enlace <span>⧉</span></button>
        <button type="button" class="btn btn--ghost" data-c="save" ${n ? '' : 'disabled'}>Guardar</button>
      </footer>`;
  };
  const openPanel = (on = !panel.classList.contains('is-open')) => {
    panel.classList.toggle('is-open', on);
    panel.inert = !on;
    tray.setAttribute('aria-expanded', String(on));
    paint();
    if (on) panel.querySelector('[data-c="close"]')?.focus();
  };
  const ready = () => {
    if (!col.ids.length) { toast('La colección está vacía', 'err'); return false; }
    if (!col.title.trim()) col.title = 'Selección de referencias';
    return true;
  };
  tray.addEventListener('click', () => openPanel());
  window.refsCols = { open: (on) => openPanel(on) }; // la visita guiada (js/tour.js) enseña el panel
  panel.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    col[f] = e.target.value;
    localStorage.setItem(KD, JSON.stringify(col));
    const st = steps(); // solo los pasos, sin repintar los campos mientras se escribe
    const now = st.find((x) => !x.done)?.k || 4;
    $$('.colp__steps li', panel).forEach((li, k) => { li.classList.toggle('is-done', st[k].done); li.classList.toggle('is-now', st[k].k === now); $('i', li).textContent = st[k].done ? '✓' : st[k].k; });
  });
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    const c = b.dataset.c, id = b.dataset.id;
    if (c === 'close') openPanel(false);
    else if (c === 'goto') {
      const part = $(`[data-part="${b.dataset.go}"]`, panel);
      part?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      part?.querySelector('input, li, .btn:not(:disabled)')?.focus({ preventScroll: true });
    }
    else if (c === 'rm') { col.ids = col.ids.filter((x) => x !== id); persist(); }
    else if (c === 'add') { col.ids.push(id); persist(); }
    else if (c === 'bulk') { visible().forEach((r) => { if (!col.ids.includes(String(r.id))) col.ids.push(String(r.id)); }); persist(); }
    else if (c === 'clear') { if (confirm('¿Vaciar la colección en curso?')) { col = { title: '', client: '', note: '', ids: [] }; persist(); } }
    else if (c === 'save') {
      if (!ready()) return;
      const list = saved().filter((x) => x.title !== col.title);
      list.unshift({ ...col, at: Date.now() });
      localStorage.setItem(KS, JSON.stringify(list.slice(0, 30)));
      persist();
      toast(`Colección guardada en este navegador: ${col.title}`, 'ok');
    } else if (c === 'load') { const s = saved()[Number(b.dataset.k)]; if (s) { col = { title: s.title, client: s.client, note: s.note, sorted: true, ids: s.ids.filter((x) => byId.has(String(x))).map(String) }; persist(); } }
    else if (c === 'del') { const list = saved(); const s = list.splice(Number(b.dataset.k), 1)[0]; localStorage.setItem(KS, JSON.stringify(list)); paint(); toast(`Borrada: ${s?.title || ''}`, 'ok'); }
    else if (c === 'link') { if (!ready()) return; persist(); toast((await copy(linkOf(col))) ? 'Enlace de la colección copiado: quien lo abra tendrá que iniciar sesión' : 'No se ha podido copiar el enlace', 'ok'); }
    else if (c === 'play') { if (!ready()) return; persist(); location.href = linkOf(col); location.reload(); }
  });
  // Orden: arrastrando (HTML5) o con Alt + ↑/↓
  let drag = null;
  panel.addEventListener('dragstart', (e) => { const li = e.target.closest('.colp__list li'); if (!li) return; drag = li.dataset.id; li.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag); });
  panel.addEventListener('dragover', (e) => {
    const li = e.target.closest('.colp__list li');
    if (!drag || !li || li.dataset.id === drag) return;
    e.preventDefault();
    const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2, moving = $(`.colp__list li[data-id="${CSS.escape(drag)}"]`, panel);
    li[after ? 'after' : 'before'](moving);
  });
  panel.addEventListener('dragend', () => {
    if (!drag) return;
    drag = null;
    col.ids = $$('.colp__list li', panel).map((li) => li.dataset.id);
    col.sorted = true;
    persist();
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { openPanel(false); tray.focus(); return; }
    const li = e.target.closest?.('.colp__list li');
    if (!li || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const i = col.ids.indexOf(li.dataset.id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= col.ids.length) return;
    [col.ids[i], col.ids[j]] = [col.ids[j], col.ids[i]];
    col.sorted = true;
    persist();
    $(`.colp__list li[data-id="${CSS.escape(li.dataset.id)}"]`, panel)?.focus();
  });
  paint();
  onChange?.(new Set(col.ids));
  return {
    has: (id) => col.ids.includes(String(id)),
    toggle(id, title) {
      id = String(id);
      const on = !col.ids.includes(id);
      col.ids = on ? [...col.ids, id] : col.ids.filter((x) => x !== id);
      persist();
      tray.classList.remove('is-bump'); void tray.offsetWidth; tray.classList.add('is-bump');
      toast(on ? `Añadida a la colección: ${title}` : `Quitada de la colección: ${title}`, 'ok');
      return on;
    },
    refresh: paint,
  };
}

/**
 * Presentación de una colección: portada y recorrido por las fichas.
 * ctx: { config, col, items, open(k), close(), sheet, current() }. Devuelve { nav(d) } para las flechas de la ficha.
 */
export function presenter(ctx) {
  const { config, col, items, sheet } = ctx;
  const C = config.collections || {}, SECS = (C.autoplay ?? 14) * 1000;
  document.body.classList.add('is-show');
  const cover = document.createElement('section');
  cover.className = 'show';
  cover.setAttribute('aria-label', 'Portada de la colección');
  const sectors = [...new Set(items.map((r) => r.sector).filter(Boolean))];
  const years = items.map((r) => Number(r.year)).filter(Boolean);
  const words = col.title.trim().split(/\s+/), last = words.pop();
  const span = years.length ? (Math.min(...years) === Math.max(...years) ? String(years[0]) : `${Math.min(...years)}–${Math.max(...years)}`) : '';
  cover.innerHTML = `
    <canvas class="show__scene" aria-hidden="true"></canvas>
    <div class="hterms show__terms" aria-hidden="true"></div>
    <div class="show__in">
      <p class="eyebrow"><span data-team>${esc(config.site?.team || 'Equipo')}</span> · Selección de referencias${col.client ? ` · para ${esc(col.client)}` : ''}</p>
      <h1 class="home-title"><span class="line"><span>${esc(words.join(' '))}${words.length ? ' ' : ''}<span class="hl">${esc(last || '')}</span></span></span></h1>
      ${col.note ? `<p class="home-lede">${esc(col.note)}</p>` : `<p class="home-lede">${items.length} ${items.length === 1 ? 'referencia real' : 'referencias reales'} del equipo: lo que hicimos, para quién y con qué tecnología.</p>`}
      <div class="home-actions">
        <button type="button" class="btn btn--accent" data-s="start">Comenzar <span>→</span></button>
        <button type="button" class="btn" data-s="auto" aria-pressed="false">Avance automático <span>▶</span></button>
      </div>
      <ol class="show__idx">${items.map((r, k) => `<li style="--k:${k}"><button type="button" data-s="go" data-k="${k}"><span class="mono">${pad(k + 1)}</span><b>${esc(r.title)}</b><small>${esc(r.client || '')}</small></button></li>`).join('')}</ol>
    </div>
    <footer class="show__foot">
      <p class="show__keys mono">← → para pasar · Espacio pausa · Esc vuelve a la portada${ctx.canLeave ? ' · <a href="referencias.html" data-s="exit">Salir de la presentación</a>' : ''}</p>
    </footer>`;
  document.body.append(cover);

  // La escena de la portada de la web, con los títulos de la colección flotando sobre la ciudad
  let city = null;
  (async () => {
    try {
      const { createCity } = await import('./city.js');
      const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      city = await createCity($('.show__scene', cover), { ...config.scene, colors: { bg: v('--c-bg'), glass: v('--c-glass-tint'), accent: v('--c-accent'), accent2: v('--c-accent-2') } });
      const titles = items.slice(0, 16).map((r) => r.title);
      const box = $('.show__terms', cover);
      city.setTags(titles.length);
      box.innerHTML = titles.map((t) => `<span class="term">${esc(t)}</span>`).join('');
      const els = $$('.term', box);
      city.onTags = (pts) => pts.forEach((p, k) => {
        if (!els[k]) return;
        els[k].style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${(0.82 + p.near * 0.4).toFixed(3)})`;
        els[k].style.opacity = p.visible ? (0.3 + p.near * 0.55).toFixed(3) : '0';
      });
    } catch { /* sin WebGL: la portada se queda con el fondo */ }
  })();

  // Avance automático: barra en la ficha; se para mientras se mueve el cursor (y 2,5 s después) o con Espacio
  const bar = document.createElement('div');
  bar.className = 'show__bar';
  bar.innerHTML = '<i></i>';
  sheet.append(bar);
  // En la barra de la ficha: el conmutador del avance automático; «Cerrar» vuelve a la portada
  const autoBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'show__auto' });
  autoBtn.dataset.s = 'auto';
  sheet.querySelector('.sheet__bar [data-nav="-1"]')?.before(autoBtn);
  const closeBtn = sheet.querySelector('.sheet__bar [data-close]');
  if (closeBtn) closeBtn.innerHTML = 'Portada ✕';
  let auto = false, paused = false, t0 = 0, left = SECS, timer = null, idle = null;
  const tick = () => { clearTimeout(timer); timer = setTimeout(() => nav(1), left); t0 = Date.now(); };
  const paint = () => {
    $$('[data-s="auto"]').forEach((b) => { b.setAttribute('aria-pressed', String(auto)); });
    autoBtn.innerHTML = auto ? (paused ? 'En pausa <i>❚❚</i>' : 'Automático <i>❚❚</i>') : 'Avance automático <i>▶</i>';
    autoBtn.title = auto ? 'Pausar el avance automático (Espacio)' : 'Pasar de ficha sola cada pocos segundos (Espacio)';
    $('[data-s="auto"] span', cover).textContent = auto ? '❚❚' : '▶';
    bar.classList.toggle('is-on', auto);
    bar.classList.toggle('is-paused', auto && paused);
  };
  const restart = () => {
    left = SECS;
    const i = $('i', bar);
    i.style.animation = 'none'; void i.offsetWidth; i.style.animation = '';
    i.style.setProperty('--secs', `${SECS / 1000}s`);
    if (auto && !paused && sheet.open) tick(); else clearTimeout(timer);
  };
  const pause = (on) => {
    if (!auto || paused === on) return;
    paused = on;
    if (on) { clearTimeout(timer); left = Math.max(800, left - (Date.now() - t0)); } else if (sheet.open) tick();
    paint();
  };
  const setAuto = (on) => { auto = on; paused = false; paint(); restart(); };
  sheet.addEventListener('pointermove', () => { pause(true); clearTimeout(idle); idle = setTimeout(() => pause(false), 2500); });
  sheet.addEventListener('pointerleave', () => { clearTimeout(idle); pause(false); });

  const showCover = () => {
    clearTimeout(timer);
    if (sheet.open) ctx.close();
    cover.hidden = false;
    requestAnimationFrame(() => cover.classList.add('is-in'));
    $('[data-s="start"]', cover)?.focus({ preventScroll: true });
  };
  const play = (k = 0) => {
    cover.classList.remove('is-in');
    cover.hidden = true;
    if (!document.fullscreenElement && C.fullscreen !== false) document.documentElement.requestFullscreen?.().catch(() => {});
    ctx.open(k);
    restart();
  };
  function nav(d) {
    const k = ctx.current() + d;
    if (k < 0 || k >= items.length) { showCover(); return true; } // antes de la primera y después de la última: la portada
    ctx.open(k);
    restart();
    return true;
  }
  cover.addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    if (b.dataset.s === 'start') play(0);
    else if (b.dataset.s === 'go') play(Number(b.dataset.k));
    else if (b.dataset.s === 'auto') { setAuto(!auto); if (auto) play(0); }
  });
  autoBtn.addEventListener('click', () => setAuto(!auto));
  sheet.addEventListener('keydown', (e) => {
    if (e.key === ' ' && !e.target.matches?.('input, textarea, button')) { e.preventDefault(); if (!auto) setAuto(true); else { paused = !paused; if (paused) { clearTimeout(timer); left = Math.max(800, left - (Date.now() - t0)); } else tick(); paint(); } }
  }, true);
  document.addEventListener('keydown', (e) => { if (!cover.hidden && e.key === 'ArrowRight' && !e.target.closest?.('input, textarea')) { e.preventDefault(); play(0); } });
  paint();
  showCover();
  return { nav, cover: showCover, onClose: () => { clearTimeout(timer); if (!cover.hidden) return; showCover(); } };
}
