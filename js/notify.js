// Notificaciones de quien ha entrado: la campana del menú de usuario (arriba a la derecha).
// Se calculan con las referencias de la capa editable y su control de ediciones (js/data.js → editableRows):
//   Por completar (de las que ha dado de alta, solo con acceso al Editor):
//     · ficha nueva incompleta (dada de alta en los últimos días y por debajo del umbral) y fichas incompletas;
//     · feedback por pedir y feedback sin respuesta; fecha de fin pasada; fin próximo (vence en soonDays).
//   Novedades (de los últimos días):
//     · referencias nuevas de compañeros; compañeros que han actualizado una referencia suya;
//     · valoraciones de clientes recibidas en sus referencias.
//   Tu nivel: puntos que le faltan para el siguiente (lo guarda Mis referencias, js/levels.js).
// config.json → notifications: { days, soonDays }. Leídas: en el navegador (refs.notif.seen.<usuario>).

import { pendingOf, storePending } from './pending.js';

const lc = (s) => String(s ?? '').toLowerCase();
const pick = (o, name) => { const k = Object.keys(o || {}).find((x) => lc(x) === lc(name)); return k ? o[k] : null; };
const DAY = 864e5;
const CACHE = 'refs.notif', TTL = 5 * 60 * 1000;
const seenKey = (u) => `refs.notif.seen.${u}`;

export function seenIds(user) {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(user)) || '[]')); } catch { return new Set(); }
}
export function markSeen(user, ids) {
  const set = seenIds(user);
  ids.forEach((id) => set.add(id));
  try { localStorage.setItem(seenKey(user), JSON.stringify([...set].slice(-400))); } catch { /* sin almacenamiento */ }
}

/** «hace 3 días», «hoy», «ayer». */
export function ago(t, now = Date.now()) {
  if (!t) return '';
  const d = Math.floor((now - t) / DAY);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
}

/**
 * Lista de notificaciones: [{ id, group, kind, title, text, href, at, tone }], de más a menos importante.
 * tone: 'task' (algo por hacer), 'news' (novedad) o 'info'.
 */
export async function notices(config, session, { fresh = false } = {}) {
  const user = session.user?.username;
  if (!user || session.demo || !(session.editor || session.insights)) return [];
  if (!fresh) {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
      if (c && c.u === user && Date.now() - c.at < TTL) return c.list;
    } catch { /* se vuelve a calcular */ }
  }
  const N = config.notifications || {};
  const days = N.days ?? 7, soonDays = N.soonDays ?? config.insights?.tracking?.soonDays ?? 30;
  const now = Date.now(), since = now - days * DAY;
  const { editableRows } = await import('./data.js');
  const { auth } = await import('./auth.js');
  const { fields, rows } = await editableRows();
  const names = await auth.fullNames([...new Set(rows.flatMap((r) => [r.creator, r.editor]).filter(Boolean))]).catch(() => new Map());
  const who = (u) => names.get(u) || u;
  const first = (u) => String(who(u)).split(/\s+/).slice(0, 2).join(' ');
  const mine = rows.filter((r) => r.creator === user);
  const ficha = (r) => `referencias.html#ref=${encodeURIComponent(r.id)}`;
  const out = [];

  // --- Por completar (solo quien puede editar)
  if (session.editor) {
    const pend = pendingOf(mine, { fields, config, now });
    storePending(user, pend); // el contador junto a «Mis referencias», al día
    const born = new Map(mine.map((r) => [r.id, r.created]));
    const ORDER = { fill: 1, end: 2, fb: 3, fbsend: 4 };
    pend.forEach((p) => {
      const created = born.get(p.id), fresh = p.key === 'fill' && created && created >= since;
      out.push({
        id: `pend:${p.key}:${p.id}`, group: 'Por completar', kind: fresh ? 'new-fill' : p.key, tone: 'task', href: p.href, at: created || 0, rank: fresh ? 0 : ORDER[p.key] || 5,
        title: fresh ? 'Ficha nueva sin completar' : p.label,
        text: fresh ? `Diste de alta «${p.title}» ${ago(created, now)} y está al ${p.label.replace(/\D+/g, '')} %: complétala mientras la tienes fresca` : `«${p.title}» · ${p.text}`,
      });
    });
    // Fin próximo: vence en los próximos días y no está finalizada
    const stField = config.fields?.status || 'estado', endField = config.mine?.pending?.endField || 'fecha_fin';
    const done = new RegExp(config.mine?.pending?.doneState || 'finaliz', 'i');
    mine.forEach((r) => {
      const end = Number(pick(r.attrs, endField));
      if (!(end > now && end - now <= soonDays * DAY) || done.test(String(pick(r.attrs, stField) ?? ''))) return;
      const day = new Date(end).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
      out.push({ id: `soon:${r.id}:${end}`, group: 'Por completar', kind: 'soon', tone: 'task', href: `editor.html#ref=${encodeURIComponent(r.id)}`, at: end, rank: 6,
        title: 'Termina pronto', text: `«${r.title}» acaba el ${day}: revisa el progreso y el estado` });
    });
  }

  // --- Novedades de los últimos días
  rows.filter((r) => r.creator && r.creator !== user && r.created >= since).forEach((r) => {
    out.push({ id: `new:${r.id}`, group: 'Novedades', kind: 'new', tone: 'news', href: ficha(r), at: r.created,
      title: `${first(r.creator)} ha dado de alta una referencia`, text: `«${r.title}»${r.sub ? ` · ${r.sub}` : ''} · ${ago(r.created, now)}` });
  });
  mine.filter((r) => r.editor && r.editor !== user && r.edited >= since && r.edited - (r.created || 0) > 60000).forEach((r) => {
    out.push({ id: `edit:${r.id}:${r.edited}`, group: 'Novedades', kind: 'edit', tone: 'news', href: ficha(r), at: r.edited,
      title: `${first(r.editor)} ha actualizado tu referencia`, text: `«${r.title}» · ${ago(r.edited, now)}` });
  });
  const FB = config.feedback?.status || {}, fbField = FB.field || 'estado_feedback_cliente', rateField = config.feedback?.fields?.rating || 'satisfaccion';
  mine.filter((r) => FB.received && lc(pick(r.attrs, fbField)) === lc(FB.received) && r.edited >= since).forEach((r) => {
    const rate = pick(r.attrs, rateField);
    out.push({ id: `fb:${r.id}:${rate ?? ''}`, group: 'Novedades', kind: 'rated', tone: 'news', href: ficha(r), at: r.edited,
      title: 'Valoración del cliente recibida', text: `«${r.title}»${rate !== null && rate !== '' ? ` · ${String(rate).replace('.', ',')} / 10` : ''}` });
  });

  // --- Tu nivel (lo que guardó Mis referencias en la última visita)
  try {
    const lv = JSON.parse(localStorage.getItem(`refs.level.${user}`) || 'null');
    const tiers = config.levels?.tiers || [];
    const have = Number(lv?.points);
    const next = Number.isFinite(have) && tiers.find((t) => t.from > have);
    if (next) {
      const left = next.from - have;
      out.push({ id: `lvl:${next.key}:${Math.floor(have / 100)}`, group: 'Tu nivel', kind: 'level', tone: 'info', href: 'mis-referencias.html', at: lv.at || 0,
        title: `Te faltan ${left.toLocaleString('es-ES', { useGrouping: 'always' })} pts para ${next.name}`, text: 'Completar fichas, añadir imágenes y conseguir valoraciones suma puntos' });
    }
  } catch { /* sin nivel guardado */ }

  const G = { 'Por completar': 0, Novedades: 1, 'Tu nivel': 2 };
  out.sort((a, b) => G[a.group] - G[b.group] || (a.rank ?? 9) - (b.rank ?? 9) || b.at - a.at);
  try { sessionStorage.setItem(CACHE, JSON.stringify({ u: user, at: Date.now(), list: out })); } catch { /* sin almacenamiento */ }
  return out;
}
