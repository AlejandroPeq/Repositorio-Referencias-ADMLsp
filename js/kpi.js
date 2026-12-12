// Indicadores con un mismo formato en todo el sitio (Mis referencias e Insights → Tecnología):
// cifras con su etiqueta, icono arriba a la derecha y, al pie, una barra repartida con su leyenda.
import { esc, fmt } from './app.js';
import { ICONS } from './icons.js';
import { robot, mood } from './tracking.js';

/** Texto de un tramo de la leyenda: «67 % destacadas» (short: versión corta para tarjetas estrechas). */
export const share = (n, of, text, short) => `<b>${fmt(Math.round((n / Math.max(1, of)) * 100))} %</b> ${short ? `<span class="kk-l">${text}</span><span class="kk-s">${short}</span>` : text}`;

/**
 * Un indicador. items: [{n, label, note?} | null]; opciones:
 *   ico: icono de js/icons.js, o bot: nota 0–10 | null para la cara del robot
 *   split: tramos de la barra, [{v (peso), key (texto de la leyenda, con <b>), t: 'a' | 'b' | 'c' (intensidad)}]
 *   meter: barra simple 0–1; gold y ai: tono cálido
 */
export function kpi(items, { meter, split, gold, ai, ico, bot } = {}) {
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
}
