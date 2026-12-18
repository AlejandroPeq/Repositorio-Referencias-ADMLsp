// Versión de una tecnología. En la capa se guarda dentro del propio literal, separado por comas como siempre:
// «ArcGIS Pro v.3.4, ArcGIS Online, Python v.3.11». Aquí se separa y se vuelve a unir; el resto de la web trabaja
// con el nombre a secas, así «ArcGIS Pro v.3.4» y «ArcGIS Pro» cuentan como la misma tecnología.
export const VER_MAX = 6; // 10.9.1

/** «ArcGIS Pro v.3.4» → { name: 'ArcGIS Pro', v: '3.4' }. Sin versión, v es ''. */
export function splitVer(literal) {
  const t = String(literal ?? '').trim(), m = t.match(/^(.*\S)\s+v\.?\s?(\d+(?:\.\d+)*)$/i);
  return m ? { name: m[1], v: m[2] } : { name: t, v: '' };
}
export const joinVer = ({ name, v }) => (v ? `${name} v.${v}` : name);

/** Lo tecleado, reducido a una versión a medio escribir: cifras y hasta dos puntos. La coma del teclado es un punto. */
export const typeVer = (s) => (String(s).replace(/,/g, '.').replace(/[^\d.]/g, '').replace(/\.{2,}/g, '.').replace(/^\./, '').slice(0, VER_MAX).match(/^\d{0,3}(?:\.\d{0,3}){0,2}/) || [''])[0];
/** Versión terminada: sin el punto que haya quedado al final. */
export const cleanVer = (s) => typeVer(s).replace(/\.$/, '');
