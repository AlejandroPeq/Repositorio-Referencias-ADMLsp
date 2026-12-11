// Acceso a los datos: capa de entidades de ArcGIS Online (REST) con sus adjuntos.
// El servicio se fija en config.json: arcgis.itemId (identificador del elemento en el portal)
// o arcgis.featureLayerUrl (dirección directa de la capa, que tiene prioridad). Esa es la capa
// pública, de solo lectura. arcgis.editItemId es la capa editable y privada que usan Insights
// y Editor con sesión iniciada.
// Sin servicio configurado y con demo.enabled se usan datos de ejemplo. El servicio real exige sesión.
import { getConfig } from './config.js';
import { auth } from './auth.js';
import { DEMO } from './demo-data.js';
import { contours } from './topo.js';

/** Campos lógicos de una referencia. config.json → "fields" los asocia a campos reales de la capa. */
export const FIELD_DEFS = [
  { key: 'title', label: 'Nombre del proyecto', type: 'text', required: true, wide: true },
  { key: 'client', label: 'Cliente', type: 'text', suggest: true },
  { key: 'sector', label: 'Sector', type: 'text', suggest: true },
  { key: 'year', label: 'Año', type: 'number' },
  { key: 'status', label: 'Estado', type: 'text', suggest: true },
  { key: 'country', label: 'País', type: 'text', suggest: true },
  { key: 'region', label: 'Comunidad autónoma', type: 'text', suggest: true },
  { key: 'city', label: 'Municipio', type: 'text' },
  { key: 'summary', label: 'Resumen', type: 'textarea', rows: 2, wide: true },
  { key: 'description', label: 'Descripción', type: 'textarea', rows: 6, wide: true },
  { key: 'technologies', label: 'Tecnologías', type: 'list', wide: true },
  { key: 'services', label: 'Servicios prestados', type: 'list', wide: true },
  { key: 'budget', label: 'Importe', type: 'number' },
  { key: 'duration', label: 'Duración (meses)', type: 'number' },
  { key: 'team', label: 'Personas en el equipo', type: 'number' },
  { key: 'url', label: 'Enlace', type: 'url', wide: true },
];

// Tipos de adjunto que la web sabe mostrar. El resto (PDF, documentos…) se ignora.
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;
const VIDEO_EXT = /\.(mp4|m4v|webm|mov|ogv)$/i;
/** 'image' | 'video' | null según el tipo MIME o, en su defecto, la extensión. */
export const mediaKind = (type = '', name = '') => (
  /^video\//.test(type) || VIDEO_EXT.test(name) ? 'video'
    : /^image\//.test(type) || IMAGE_EXT.test(name) ? 'image' : null);

// item.media: todos los medios en el orden de la capa; item.images e item.videos: cada tipo por separado.
function setMedia(item, media) {
  item.media = media;
  item.images = media.filter((m) => m.kind === 'image' && !m.generated);
  item.videos = media.filter((m) => m.kind === 'video');
  return item;
}

const DEMO_KEY = 'refs.demo.data';
let cache = null;
let editable = false;

/**
 * Las páginas privadas (Insights, Editor) la llaman antes de cargar datos: con sesión iniciada
 * trabajan sobre la capa editable (arcgis.editItemId) en lugar de la vista pública.
 */
export function useEditableLayer() {
  editable = true;
  cache = null;
}

async function rest(url, params = {}, body = null) {
  const p = body instanceof FormData ? body : new URLSearchParams();
  p.set('f', 'json');
  Object.entries(params).forEach(([k, v]) => p.set(k, v));
  const token = auth.token();
  if (token) p.set('token', token);
  // Con token siempre por POST: así no viaja en la URL.
  const post = token || body || p.toString().length > 1500;
  const r = post ? await fetch(url, { method: 'POST', body: p }) : await fetch(`${url}?${p}`);
  if (!r.ok) throw new Error(`El servicio respondió ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error([j.error.message, ...(j.error.details || [])].filter(Boolean).join(' · '));
  return j;
}

const withToken = (url) => {
  const t = auth.token();
  return t ? `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(t)}` : url;
};

const hasService = (cfg) => Boolean(cfg.arcgis.featureLayerUrl || cfg.arcgis.itemId);

/** Dirección de la capa: la directa de config.json o la que publica el elemento del portal. */
async function layerUrl(cfg) {
  const { featureLayerUrl, itemId, editItemId, portalUrl, layerIndex } = cfg.arcgis;
  const id = editable && editItemId && auth.token() ? editItemId : itemId;
  if (featureLayerUrl && id === itemId) return featureLayerUrl.replace(/\/+$/, '');
  const item = await rest(`${portalUrl.replace(/\/+$/, '')}/sharing/rest/content/items/${encodeURIComponent(id)}`);
  if (!item.url) throw new Error('El elemento configurado no es un servicio de entidades');
  const url = item.url.replace(/\/+$/, '');
  return /\/\d+$/.test(url) ? url : `${url}/${layerIndex ?? 0}`;
}

async function layerInfo(cfg) {
  const url = await layerUrl(cfg);
  const info = await rest(url);
  const byName = new Map(info.fields.map((f) => [f.name.toLowerCase(), f]));
  const fields = {};
  for (const def of FIELD_DEFS) {
    const f = byName.get(String(cfg.fields[def.key] || '').toLowerCase());
    if (f) fields[def.key] = f;
  }
  const caps = String(info.capabilities || '');
  return {
    url,
    fields,
    all: info.fields,
    oid: info.objectIdField || info.fields.find((f) => f.type === 'esriFieldTypeOID')?.name || 'OBJECTID',
    isPoint: info.geometryType === 'esriGeometryPoint',
    hasAttachments: Boolean(info.hasAttachments),
    canCreate: /Create|Editing/.test(caps),
    canUpdate: /Update|Editing/.test(caps),
  };
}

const toList = (v, sep) => (Array.isArray(v) ? v : String(v ?? '').split(sep)).map((s) => String(s).trim()).filter(Boolean);
const toNum = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const toYear = (v) => {
  const n = toNum(v);
  if (n === null) return null;
  return n > 9999 ? new Date(n).getFullYear() : Math.trunc(n); // campo fecha (epoch) o año entero
};

function center(geom) {
  if (!geom) return [null, null];
  if (Number.isFinite(geom.x)) return [geom.x, geom.y];
  const pts = (geom.rings || geom.paths || []).flat();
  if (!pts.length) return [null, null];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

function normalize(feature, layer, sep) {
  const a = feature.attributes;
  const item = { id: a[layer.oid], media: [], images: [], videos: [], raw: {} };
  for (const def of FIELD_DEFS) {
    const f = layer.fields[def.key];
    let v = f ? a[f.name] : null;
    item.raw[def.key] = v;
    const coded = f?.domain?.codedValues?.find((c) => c.code === v);
    if (coded) v = coded.name;
    if (def.key === 'year') item.year = toYear(v);
    else if (def.type === 'list') item[def.key] = toList(v, sep);
    else if (def.type === 'number') item[def.key] = toNum(v);
    else item[def.key] = v === null || v === undefined ? '' : String(v).trim();
  }
  // attrs: todos los campos de la capa por su nombre real, con los dominios ya traducidos.
  // Lo usan Insights y el agente para explotar campos que no forman parte del modelo lógico.
  item.rawAttrs = a; // valores tal cual están en la capa (códigos de dominio, fechas en milisegundos)
  item.attrs = {};
  for (const f of layer.all) {
    const v = a[f.name];
    item.attrs[f.name] = f.domain?.codedValues?.find((c) => c.code === v)?.name ?? v ?? null;
  }
  if (!item.title) item.title = 'Sin título';
  [item.lon, item.lat] = center(feature.geometry);
  return item;
}

async function fromService(cfg) {
  const layer = await layerInfo(cfg);
  const { where, orderByFields, maxRecords } = cfg.arcgis;
  const features = [];
  for (;;) {
    const j = await rest(`${layer.url}/query`, {
      where: where || '1=1', outFields: '*', returnGeometry: true, outSR: 4326,
      resultOffset: features.length, ...(orderByFields ? { orderByFields } : {}),
    });
    features.push(...(j.features || []));
    if (!j.exceededTransferLimit || !j.features?.length || features.length >= (maxRecords || 2000)) break;
  }
  const items = features.map((f) => normalize(f, layer, cfg.multiValueSeparator || ','));

  if (layer.hasAttachments && items.length) {
    const byId = new Map(items.map((i) => [i.id, i]));
    const ids = [...byId.keys()];
    try {
      for (let k = 0; k < ids.length; k += 100) {
        const j = await rest(`${layer.url}/queryAttachments`, { objectIds: ids.slice(k, k + 100).join(','), returnUrl: true }, new URLSearchParams());
        for (const g of j.attachmentGroups || []) {
          const item = byId.get(g.parentObjectId);
          if (!item) continue;
          setMedia(item, g.attachmentInfos
            .map((at) => ({ id: at.id, name: at.name, type: at.contentType || '', size: at.size, kind: mediaKind(at.contentType, at.name),
              url: withToken(at.url || `${layer.url}/${g.parentObjectId}/attachments/${at.id}`) }))
            .filter((m) => m.kind));
        }
      }
    } catch (e) {
      console.warn('No se pudieron leer los adjuntos:', e.message);
    }
  }
  return { items, layer, source: 'service' };
}

function demoStore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DEMO_KEY));
    if (Array.isArray(saved)) return saved;
  } catch { /* sin datos guardados */ }
  return structuredClone(DEMO);
}

function fromDemo() {
  // En demo no hay adjuntos: cada proyecto recibe tres láminas de relieve generadas para poder probar el visor.
  const items = demoStore().map((d) => {
    const item = { raw: {}, attrs: {}, region: '', ...d };
    const own = (d.images || []).map((im) => ({ kind: mediaKind(im.type, im.name) || 'image', ...im }));
    const drawn = ['', '-b', '-c'].map((s, k) => ({
      id: `g${k}`, kind: 'image', generated: true, name: `Lámina de ejemplo ${k + 1}`,
      url: s ? contours(`${d.id}${s}`, { w: 1280, h: 800, peaks: 2 + k, rings: 18 + k * 4 }) : artFor(`${d.id}-${d.title}`),
    }));
    return setMedia(item, own.length ? own : drawn);
  });
  const fields = Object.fromEntries(FIELD_DEFS.map((d) => [d.key, { name: d.key }]));
  return { items, source: 'demo', layer: { fields, all: [], isPoint: true, hasAttachments: true, canCreate: true, canUpdate: true } };
}

/**
 * Feedback más reciente dado de alta con ese código en el servicio de feedback (config.json → feedback).
 * El servicio es público solo para altas: consultarlo exige la sesión de quien lo administra.
 * Devuelve { record, count, fields } (record nulo si no hay ninguno).
 */
export async function feedbackFor(code) {
  const cfg = await getConfig();
  const fb = cfg.feedback || {};
  if (!fb.itemId) throw new Error('Falta feedback.itemId en config.json');
  const item = await rest(`${cfg.arcgis.portalUrl.replace(/\/+$/, '')}/sharing/rest/content/items/${encodeURIComponent(fb.itemId)}`);
  if (!item.url) throw new Error('El elemento de feedback no es un servicio de entidades');
  const base = item.url.replace(/\/+$/, '');
  const url = /\/\d+$/.test(base) ? base : `${base}/${fb.layerIndex ?? 0}`;
  const info = await rest(url);
  const field = fb.codeField || 'codigo';
  const oid = info.objectIdField || 'OBJECTID';
  // El servicio anuncia solo altas, pero a quien lo administra sí le deja consultar; a los demás les da error
  let j;
  try {
    j = await rest(`${url}/query`, { where: `${field} = '${String(code).replace(/'/g, "''")}'`, outFields: '*', returnGeometry: false, orderByFields: `${oid} DESC` });
  } catch (e) {
    throw new Error(`tu cuenta no puede consultar el servicio de feedback; solo puede hacerlo quien lo administra (${e.message})`);
  }
  const list = j.features || [];
  return { record: list[0]?.attributes || null, count: list.length, fields: info.fields || [], oid };
}

/** Devuelve { items, layer, source } con todas las referencias. source: "service" | "demo". */
export function loadReferences({ fresh = false } = {}) {
  if (fresh) cache = null;
  cache ??= getConfig().then(async (cfg) => {
    if (!hasService(cfg)) {
      if (cfg.demo?.enabled) return fromDemo();
      throw new Error('Falta arcgis.itemId o arcgis.featureLayerUrl en config.json');
    }
    // Con sesión de demostración no hay token: se trabaja siempre sobre los datos de ejemplo.
    if (auth.state.demo) return fromDemo();
    // El servicio es privado: se lee siempre con la sesión de quien ha entrado. Si su cuenta no
    // tiene acceso, el error sube a la página, que lo explica (app.js → blocked).
    if (!auth.token()) throw new Error('Hay que iniciar sesión para consultar las referencias');
    return fromService(cfg);
  });
  cache.catch(() => { cache = null; });
  return cache;
}

function encode(def, value, field, sep) {
  if (def.type === 'list') return toList(value, ',').join(`${sep} `) || null;
  if (def.type === 'number') {
    const n = toNum(value);
    if (n !== null && def.key === 'year' && field?.type === 'esriFieldTypeDate') return Date.UTC(n, 0, 1);
    if (n !== null && field?.type === 'esriFieldTypeString') return String(n);
    return n;
  }
  const s = String(value ?? '').trim();
  if (!s) return null;
  return /Integer|Double|Single/.test(field?.type || '') && Number.isFinite(Number(s)) ? Number(s) : s;
}

/**
 * Crea (id nulo) o actualiza una referencia. values usa las claves lógicas de FIELD_DEFS más lon/lat;
 * extra, el resto de campos de la capa por su nombre real ({ campo: valor del formulario }).
 * Devuelve el identificador del registro.
 */
export async function saveReference(values, id = null, extra = {}) {
  const cfg = await getConfig();
  const { layer, source, items } = await loadReferences();

  if (source === 'demo') {
    const store = items.map(({ raw, attrs, rawAttrs, media, videos, ...rest }) => rest);
    let rec = store.find((r) => r.id === id);
    if (!rec) { rec = { id: Math.max(0, ...store.map((r) => r.id)) + 1, images: [] }; store.push(rec); }
    for (const def of FIELD_DEFS) {
      if (!(def.key in values)) continue;
      const v = values[def.key];
      rec[def.key] = def.type === 'list' ? toList(v, ',') : def.type === 'number' ? toNum(v) : String(v ?? '').trim();
    }
    rec.lon = toNum(values.lon); rec.lat = toNum(values.lat);
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(store.map((r) => ({ ...r, images: r.images.filter((im) => !im.url.startsWith('blob:')) }))));
    cache = null;
    return rec.id;
  }

  const attributes = {};
  for (const def of FIELD_DEFS) {
    const f = layer.fields[def.key];
    if (f && def.key in values) attributes[f.name] = encode(def, values[def.key], f, cfg.multiValueSeparator || ',');
  }
  for (const [name, value] of Object.entries(extra)) {
    const f = layer.all.find((x) => x.name === name);
    if (!f) continue;
    const s = String(value ?? '').trim();
    if (!s) attributes[name] = null;
    else if (/Date/.test(f.type)) { const [y, m, d] = s.split('-').map(Number); attributes[name] = Date.UTC(y, m - 1, d, 12); }
    else if (/Integer|Double|Single/.test(f.type)) attributes[name] = toNum(s);
    else attributes[name] = f.domain?.codedValues && typeof f.domain.codedValues[0]?.code === 'number' ? Number(s) : s;
  }
  const feature = { attributes };
  const lon = toNum(values.lon), lat = toNum(values.lat);
  if (layer.isPoint && lon !== null && lat !== null) feature.geometry = { x: lon, y: lat, spatialReference: { wkid: 4326 } };
  if (id !== null) attributes[layer.oid] = id;

  const j = await rest(`${layer.url}/applyEdits`, { [id !== null ? 'updates' : 'adds']: JSON.stringify([feature]) }, new URLSearchParams());
  const res = (id !== null ? j.updateResults : j.addResults)?.[0];
  if (!res?.success) throw new Error(res?.error?.description || 'El servicio rechazó la edición');
  cache = null;
  return res.objectId ?? id;
}

/**
 * Elimina una referencia (y, con ella, sus adjuntos). Solo se ofrece a la persona propietaria del servicio:
 * las capacidades del servicio no incluyen el borrado, pero ArcGIS deja editar a quien es propietario
 * aunque la capacidad esté desactivada. Si el servicio lo rechaza, se devuelve su mensaje.
 */
export async function deleteReference(id) {
  const { layer, source, items } = await loadReferences();
  if (source === 'demo') {
    const store = items.filter((r) => r.id !== id).map(({ raw, attrs, rawAttrs, media, videos, ...rest }) => rest);
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(store.map((r) => ({ ...r, images: r.images.filter((im) => !im.url.startsWith('blob:')) }))));
    cache = null;
    return;
  }
  const j = await rest(`${layer.url}/applyEdits`, { deletes: String(id) }, new URLSearchParams());
  const res = j.deleteResults?.[0];
  if (!res?.success) throw new Error(res?.error?.description || 'El servicio rechazó la eliminación');
  cache = null;
}

/** Adjunta una imagen o un vídeo a una referencia. */
export async function addImage(id, file) {
  const { layer, source } = await loadReferences();
  if (source === 'demo') return; // en demo los adjuntos no se conservan
  const form = new FormData();
  form.set('attachment', file, file.name);
  const j = await rest(`${layer.url}/${id}/addAttachment`, {}, form);
  if (!j.addAttachmentResult?.success) throw new Error(`No se pudo adjuntar ${file.name}`);
  cache = null;
}

/** Elimina adjuntos (imágenes o vídeos) de una referencia. */
export async function removeImages(id, attachmentIds) {
  const { layer, source } = await loadReferences();
  if (source === 'demo' || !attachmentIds.length) return;
  await rest(`${layer.url}/${id}/deleteAttachments`, { attachmentIds: attachmentIds.join(',') }, new URLSearchParams());
  cache = null;
}

// --- Portadas generadas -----------------------------------------------------
// Cuando una referencia no tiene imágenes se le dibuja un relieve de curvas de nivel propio.
const arts = new Map();
export function artFor(seed) {
  if (!arts.has(seed)) arts.set(seed, contours(seed));
  return arts.get(seed);
}

export const coverFor = (item) => item.images[0]?.url || artFor(`${item.id}-${item.title}`);
