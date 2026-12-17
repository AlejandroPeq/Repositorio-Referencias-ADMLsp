// Optimización de imágenes antes de subirlas (Editor → paso de imágenes y vídeos). Todo ocurre en el
// navegador: la imagen se reduce al ancho máximo elegido y se recomprime, así la galería carga mucho antes.
//  · Respeta la orientación de la foto (EXIF) y descarta el resto de metadatos (incluida la ubicación GPS).
//  · JPEG por defecto; si la imagen tiene transparencia, se queda en PNG.
//  · No toca GIF (pueden ser animados) ni SVG, y si el resultado no pesa menos, se sube el original.
//  · Si lleva recorte (js/crop.js), se corta de la original en el mismo paso: solo se comprime una vez.

export const IMG_PRESETS = {
  max: [{ v: 1600, label: '1.600 px · recomendado' }, { v: 1920, label: '1.920 px' }, { v: 2400, label: '2.400 px' }],
  quality: [{ v: 0.82, label: 'Equilibrada' }, { v: 0.9, label: 'Alta' }, { v: 0.72, label: 'Ligera' }],
};
const KEY = 'refs.imgopt';
/** Opciones guardadas en el navegador: {on, max, quality, video}. video: lado corto del vídeo (js/vidopt.js); 0, sin optimizar. */
export function imgOptions() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* valores por defecto */ }
  return { on: o.on !== false, max: Number(o.max) || 1600, quality: Number(o.quality) || 0.82, video: Number(o.video ?? 720) };
}
export const saveImgOptions = (o) => localStorage.setItem(KEY, JSON.stringify(o));

const SKIP = /^image\/(gif|svg\+xml)$/i;

// ¿Tiene píxeles transparentes? Se mira sobre una copia pequeña.
function hasAlpha(bmp) {
  const c = document.createElement('canvas');
  c.width = 48; c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

/**
 * Devuelve {file, before, after, changed, w, h}: file es lo que se subirá (el original si no compensa).
 * @param {File} file
 * @param {{max: number, quality: number, crop?: {x: number, y: number, w: number, h: number}, lossless?: boolean}} opts
 *   crop: parte de la imagen que se sube, en píxeles de la original. Falla si no se puede recortar: nunca devuelve la
 *   original entera en su lugar. lossless: un PNG o WebP sigue en PNG aunque no tenga transparencia.
 */
export async function optimizeImage(file, { max = 1600, quality = 0.82, crop = null, lossless = false } = {}) {
  const keep = (w = 0, h = 0) => ({ file, before: file.size, after: file.size, changed: false, w, h });
  if (!/^image\//.test(file.type) || SKIP.test(file.type)) { if (crop) throw new Error('formato que no se puede recortar'); return keep(); }
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { if (crop) throw e; return keep(); }
  const from = crop || { x: 0, y: 0, w: bmp.width, h: bmp.height };
  const k = Math.min(1, max / Math.max(from.w, from.h));
  const w = Math.max(1, Math.round(from.w * k)), h = Math.max(1, Math.round(from.h * k));
  const png = /png|webp/i.test(file.type) && (lossless || hasAlpha(bmp));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } // JPEG no tiene transparencia
  g.drawImage(bmp, from.x, from.y, from.w, from.h, 0, 0, w, h);
  bmp.close?.();
  const type = png ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((ok) => c.toBlob(ok, type, png ? undefined : quality));
  if (!blob && crop) throw new Error('no se ha podido recortar');
  if (!crop && (!blob || blob.size >= file.size)) return keep(w, h);
  const name = file.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg');
  return { file: new File([blob], name, { type, lastModified: Date.now() }), before: file.size, after: blob.size, changed: true, w, h };
}

/** Tamaño legible: 2,4 MB · 380 KB (coma decimal). */
export const bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024)).toLocaleString('es-ES')} KB`);
