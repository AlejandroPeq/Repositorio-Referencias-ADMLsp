// Exportar un gráfico como imagen PNG con fondo transparente, lista para pegar en una presentación.
// Sin librerías: se clona el panel con sus estilos ya calculados, se mete en un SVG (foreignObject)
// con las tipografías incrustadas y se pinta en un lienzo. No sale nada del navegador.
import { toast } from './app.js';

// Lo que no forma parte del gráfico: controles, tablas de datos y el propio botón
const SKIP = '.panel__png, .panel__ctl, .panel__tools, .panel__dims, details.data, [data-play], button.mv__tool';
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/></svg>';

let fontCss;
/** Tipografías de la página (Google Fonts, subconjunto latino) como datos incrustados. */
async function fonts() {
  if (fontCss !== undefined) return fontCss;
  fontCss = '';
  try {
    const link = document.querySelector('link[href*="fonts.googleapis.com/css"]');
    if (!link) return fontCss;
    const all = await (await fetch(link.href)).text();
    let css = all.split('/*').filter((b) => /^\s*latin(-ext)?\s*\*\//.test(b)).map((b) => b.replace(/^[^/]*\*\//, '')).join('\n');
    const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]))];
    const data = await Promise.all(urls.map(async (u) => {
      const blob = await (await fetch(u)).blob();
      return new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = ko; fr.readAsDataURL(blob); });
    }));
    urls.forEach((u, k) => { css = css.split(u).join(data[k]); });
    fontCss = css;
  } catch { fontCss = ''; }
  return fontCss;
}

const FIXED = 'animation:none;transition:none;backdrop-filter:none;-webkit-backdrop-filter:none;';

// Copia a la réplica el estilo calculado de cada elemento (y sus ::before / ::after como elementos reales)
function paint(src, dst) {
  const cs = getComputedStyle(src);
  if (cs.display === 'none' || src.matches(SKIP)) { dst.remove(); return; }
  let s = '';
  for (const p of cs) s += `${p}:${cs.getPropertyValue(p)};`;
  dst.setAttribute('style', s + FIXED);
  dst.removeAttribute('class');
  dst.removeAttribute('id');
  dst.removeAttribute('data-tip');
  const pairs = [...src.children].map((c, k) => [c, dst.children[k]]);
  pairs.forEach(([a, b]) => paint(a, b));
  if (!(src instanceof HTMLElement)) return;
  ['::before', '::after'].forEach((ps) => {
    const pc = getComputedStyle(src, ps);
    if (!pc.content || pc.content === 'none' || pc.content === 'normal') return;
    const el = document.createElement('span');
    let t = '';
    for (const p of pc) t += `${p}:${pc.getPropertyValue(p)};`;
    el.setAttribute('style', t + FIXED);
    el.textContent = /^["']/.test(pc.content) ? pc.content.slice(1, -1) : '';
    if (ps === '::before') dst.prepend(el); else dst.append(el);
  });
}

/** Devuelve un PNG (Blob) del nodo, con fondo transparente. */
export async function snap(node, { scale = 3 } = {}) {
  const w = Math.ceil(node.getBoundingClientRect().width);
  const clone = node.cloneNode(true);
  paint(node, clone);
  clone.style.cssText += `;width:${w}px;height:auto;min-height:0;margin:0;background:transparent;border-color:transparent;box-shadow:none;transform:none;opacity:1;`;
  // Se mide fuera de la vista: al quitar los controles el panel queda más bajo
  const probe = document.createElement('div');
  probe.style.cssText = `position:fixed;left:-99999px;top:0;width:${w}px;pointer-events:none;`;
  probe.append(clone);
  document.body.append(probe);
  const h = Math.ceil(clone.getBoundingClientRect().height);
  probe.remove();
  const xml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><style>${await fonts()}</style><foreignObject x="0" y="0" width="${w}" height="${h}">${xml}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  // Los lienzos muy grandes fallan en algunos navegadores: se baja la escala si hace falta
  const k = Math.min(scale, 8000 / w, 8000 / h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const ctx = canvas.getContext('2d');
  // Dos pasadas: en la primera el navegador puede no tener aún lista la tipografía incrustada
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  await new Promise((r) => setTimeout(r, 120));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('No se pudo generar la imagen'))), 'image/png'));
}

const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'grafico';

/** Añade a cada panel el botón «Guardar como imagen». */
export function exportable(root = document) {
  root.querySelectorAll('.panel').forEach((panel) => {
    const head = panel.querySelector('.panel__head');
    if (!head || head.querySelector('.panel__png')) return;
    const title = head.querySelector('h2')?.textContent.trim() || 'Gráfico';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'panel__png';
    b.dataset.tip = 'Guardar como imagen|PNG con fondo transparente, para presentaciones';
    b.setAttribute('aria-label', `Guardar «${title}» como imagen`);
    b.innerHTML = ICON;
    head.append(b);
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (b.classList.contains('is-busy')) return;
      b.classList.add('is-busy');
      try {
        const blob = await snap(panel);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${slug(title)}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast(`Imagen guardada: ${a.download}`);
      } catch (err) {
        toast(`No se pudo exportar la imagen: ${err.message}`, 'err');
      } finally {
        b.classList.remove('is-busy');
      }
    });
  });
}
