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
import { splitVer } from './techver.js';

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

// Tipos de adjunto que la web sabe mostrar: imágenes, vídeos y documentos PDF. El resto se ignora.
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;
const VIDEO_EXT = /\.(mp4|m4v|webm|mov|ogv)$/i;
const PDF_EXT = /\.pdf$/i;
/** 'image' | 'video' | 'pdf' | null según el tipo MIME o, en su defecto, la extensión. */
export const mediaKind = (type = '', name = '') => (
  /^video\//.test(type) || VIDEO_EXT.test(name) ? 'video'
    : /^image\//.test(type) || IMAGE_EXT.test(name) ? 'image'
      : /^application\/pdf$/i.test(type) || PDF_EXT.test(name) ? 'pdf' : null);

// item.files: todos los adjuntos en el orden de la capa; item.media: los que se ven en el visor (imágenes y vídeos);
// item.images, item.videos e item.docs (PDF): cada tipo por separado.
function setMedia(item, all) {
  const media = all.filter((m) => m.kind !== 'pdf');
  item.files = all;
  item.docs = all.filter((m) => m.kind === 'pdf');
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

// Tiempo máximo de espera de cada petición al servicio y reintentos de las lecturas: si el servicio tarda o
// responde 502/503/504 (pasa de vez en cuando en ArcGIS Online), se reintenta en lugar de dejar la página colgada.
// Las escrituras (applyEdits, adjuntos) no se reintentan: podrían aplicarse dos veces.
const TIMEOUT = 20000, RETRIES = 2;
const isWrite = (url) => /\/(applyEdits|addAttachment|updateAttachment|deleteAttachments|addFeatures|updateFeatures|deleteFeatures)$/.test(url);

async function rest(url, params = {}, body = null) {
  const p = body instanceof FormData ? body : new URLSearchParams();
  p.set('f', 'json');
  Object.entries(params).forEach(([k, v]) => p.set(k, v));
  const token = auth.token();
  if (token) p.set('token', token);
  // Con token siempre por POST: así no viaja en la URL.
  const post = token || body || p.toString().length > 1500;
  const tries = isWrite(url) ? 1 : 1 + RETRIES;
  let r;
  for (let k = 0; k < tries; k += 1) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), isWrite(url) ? TIMEOUT * 3 : TIMEOUT);
    try {
      r = post ? await fetch(url, { method: 'POST', body: p, signal: ctl.signal }) : await fetch(`${url}?${p}`, { signal: ctl.signal });
      if (![502, 503, 504].includes(r.status) || k === tries - 1) break;
    } catch (e) {
      if (k === tries - 1) throw new Error(e.name === 'AbortError' ? 'El servicio no responde. Inténtalo de nuevo en unos minutos.' : e.message);
    } finally { clearTimeout(timer); }
    await new Promise((ok) => setTimeout(ok, 600 * (k + 1)));
  }
  if (!r.ok) throw new Error(r.status === 504 || r.status === 503 ? 'El servicio de ArcGIS está tardando en responder. Inténtalo de nuevo en unos minutos.' : `El servicio respondió ${r.status}`);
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
async function layerUrl(cfg, edit = editable) {
  const { featureLayerUrl, itemId, editItemId, portalUrl, layerIndex } = cfg.arcgis;
  const id = edit && editItemId && auth.token() ? editItemId : itemId;
  if (featureLayerUrl && id === itemId) return featureLayerUrl.replace(/\/+$/, '');
  // Si la sesión ya lo pidió (comprobación de propietario), se reutiliza; si no, o si falló, se pide aquí
  let item = await auth.item(id)?.catch(() => null);
  if (!item?.url) item = await rest(`${portalUrl.replace(/\/+$/, '')}/sharing/rest/content/items/${encodeURIComponent(id)}`);
  if (!item.url) throw new Error('El elemento configurado no es un servicio de entidades');
  const url = item.url.replace(/\/+$/, '');
  return /\/\d+$/.test(url) ? url : `${url}/${layerIndex ?? 0}`;
}

function layerInfo(cfg, url, info) {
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

// technologies: nombres sin versión (con ellos se filtra, se cuenta y se compara). techFull: los literales tal cual
// están guardados («ArcGIS Pro v.3.4»). techVer: versión de cada nombre, solo de las que la tienen.
function splitTech(item, literals) {
  item.techFull = literals;
  item.techVer = {};
  item.technologies = [...new Set(literals.map((t) => { const { name, v } = splitVer(t); if (v) item.techVer[name] = v; return name; }))];
}

function normalize(feature, layer, sep) {
  const a = feature.attributes;
  const item = { id: a[layer.oid], media: [], files: [], docs: [], images: [], videos: [], raw: {} };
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
  splitTech(item, item.technologies);
  if (layer.fields.technologies && item.technologies.length) item.attrs[layer.fields.technologies.name] = item.technologies.join(`${sep} `);
  if (!item.title) item.title = 'Sin título';
  [item.lon, item.lat] = center(feature.geometry);
  return item;
}

async function fromService(cfg) {
  // En cuanto se conoce la dirección de la capa, su descripción, la primera página de registros y los adjuntos
  // se piden a la vez (antes iban uno detrás de otro). Los adjuntos se piden con la misma condición que los
  // registros; si el servicio no la admite o corta la respuesta, se piden por identificadores como antes.
  const url = await layerUrl(cfg);
  const { where, orderByFields, maxRecords } = cfg.arcgis;
  const page = (offset) => rest(`${url}/query`, {
    where: where || '1=1', outFields: '*', returnGeometry: true, outSR: 4326,
    resultOffset: offset, ...(orderByFields ? { orderByFields } : {}),
  });
  const attsAll = rest(`${url}/queryAttachments`, { definitionExpression: where || '1=1', returnUrl: true }, new URLSearchParams()).catch(() => null);
  const [info, first] = await Promise.all([rest(url), page(0)]);
  const layer = layerInfo(cfg, url, info);
  const features = [...(first.features || [])];
  for (let j = first; j.exceededTransferLimit && j.features?.length && features.length < (maxRecords || 2000);) {
    j = await page(features.length);
    features.push(...(j.features || []));
  }
  const items = features.map((f) => normalize(f, layer, cfg.multiValueSeparator || ','));

  if (layer.hasAttachments && items.length) {
    const byId = new Map(items.map((i) => [i.id, i]));
    const put = (j) => {
      for (const g of j.attachmentGroups || []) {
        const item = byId.get(g.parentObjectId);
        if (!item) continue;
        setMedia(item, g.attachmentInfos
          .map((at) => {
            const kind = mediaKind(at.contentType, at.name), href = at.url || `${layer.url}/${g.parentObjectId}/attachments/${at.id}`;
            // Los PDF no llevan el token en la dirección: se descargan con openDoc (token por POST)
            return { id: at.id, name: at.name, type: at.contentType || '', size: at.size, kind, url: kind === 'pdf' ? href.split('?')[0] : withToken(href) };
          })
          .filter((m) => m.kind));
      }
    };
    try {
      const all = await attsAll;
      if (all && !all.exceededTransferLimit) put(all);
      else {
        const ids = [...byId.keys()];
        for (let k = 0; k < ids.length; k += 100) put(await rest(`${layer.url}/queryAttachments`, { objectIds: ids.slice(k, k + 100).join(','), returnUrl: true }, new URLSearchParams()));
      }
    } catch (e) {
      console.warn('No se pudieron leer los adjuntos:', e.message);
    }
  } else attsAll.catch(() => {});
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
    splitTech(item, d.techFull || d.technologies || []);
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

/**
 * Líneas de IA de una referencia (config.json → insights.ai): las del campo de acciones de IA y, además, los
 * servicios prestados que son también una línea de IA (p. ej. «IA Boot Sprint» como servicio cuenta en esa
 * línea aunque no se haya anotado en las acciones). Se compara sin mayúsculas ni tildes y se usa el nombre de
 * la configuración. Solo para referencias que implican IA (quien llama lo decide).
 */
const plain = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export function aiLinesOf(r, aic = {}) {
  const raw = r.rawAttrs || r.attrs || {}, key = Object.keys(raw).find((k) => k.toLowerCase() === String(aic.actions || '').toLowerCase());
  const lines = String((key ? raw[key] : '') ?? '').split(/[,;]/).map((t) => t.trim()).filter(Boolean);
  const known = new Map([...(aic.worlds || []).flatMap((w) => w.actions || []), ...(aic.global?.actions || [])].map((n) => [plain(n), n]));
  const have = new Set(lines.map(plain));
  for (const sv of r.services || []) {
    const name = known.get(plain(sv));
    if (name && !have.has(plain(name))) { lines.push(name); have.add(plain(name)); }
  }
  return lines;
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
    if ('technologies' in values) delete rec.techFull; // se vuelve a separar al leer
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

// --- Autor de una referencia (Creator). Es un campo del control de editores de ArcGIS: el servidor lo rellena
// y no deja cambiarlo. Solo la persona propietaria del servicio puede reasignarlo, por la definición del
// servicio (procedimiento de Esri): 1) desactivar el control de editores, 2) hacer editable el campo,
// 3) guardar el nuevo autor y 4) dejarlo todo como estaba. Los pasos 1, 2 y 4 van a la API de administración
// (…/rest/admin/services/…/updateDefinition), que solo acepta a la propietaria o a un administrador.
async function trackingParts() {
  const { layer, source } = await loadReferences();
  if (source === 'demo') throw new Error('En modo demo no hay servicio que modificar');
  const svc = layer.url.replace(/\/\d+$/, ''), idx = layer.url.match(/\/(\d+)$/)?.[1] ?? '0';
  if (!/\/rest\/services\//.test(svc)) throw new Error('No se reconoce la dirección del servicio');
  const admin = svc.replace('/rest/services/', '/rest/admin/services/');
  const [info, lyr] = await Promise.all([rest(svc), rest(layer.url)]);
  const creator = lyr.editFieldsInfo?.creatorField;
  if (!creator) throw new Error('El servicio no registra quién da de alta cada referencia');
  return { layer, admin, lyrAdmin: `${admin}/${idx}`, tracking: info.editorTrackingInfo || {}, creator };
}
/** Identificadores de las referencias que tienen alguna imagen o vídeo. undefined si no se puede saber. */
async function withMedia(url, info, where) {
  if (!info.hasAttachments) return undefined;
  const j = await rest(`${url}/queryAttachments`, { definitionExpression: where, returnUrl: false }, new URLSearchParams()).catch(() => null);
  if (!j || j.exceededTransferLimit) return undefined;
  return new Set((j.attachmentGroups || []).filter((g) => g.attachmentInfos.some((a) => /^(image|video)$/.test(mediaKind(a.contentType, a.name)))).map((g) => g.parentObjectId));
}
/**
 * Referencias que ha dado de alta una persona (campo Creator), leídas de la capa editable sin tocar la caché
 * ni la fuente de la página. Para el contador de pendientes del menú (js/pending.js).
 * Devuelve { fields, rows: [{ id, title, sub, attrs, media }] }.
 */
export async function createdBy(username) {
  const cfg = await getConfig();
  const url = await layerUrl(cfg, true);
  const info = await rest(url);
  const creator = info.editFieldsInfo?.creatorField;
  if (!creator || !username) return { fields: info.fields || [], rows: [] };
  const oid = info.objectIdField || 'OBJECTID';
  const where = `${creator} = '${String(username).replace(/'/g, "''")}'`;
  const [r, media] = await Promise.all([rest(`${url}/query`, { where, outFields: '*', returnGeometry: 'false' }), withMedia(url, info, where)]);
  const get = (a, name) => { const k = Object.keys(a).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? a[k] : null; };
  return {
    fields: info.fields || [],
    rows: (r.features || []).map(({ attributes: a }) => ({ id: a[oid], title: get(a, cfg.fields.title) || '', sub: get(a, cfg.fields.client) || '', media: media?.has(a[oid]), attrs: a })),
  };
}
/**
 * Todas las referencias de la capa editable con su control de ediciones (quién y cuándo las dio de alta y las
 * editó por última vez), sin tocar la caché ni la fuente de la página. Para las notificaciones (js/notify.js).
 * Devuelve { fields, rows: [{ id, title, sub, attrs, media, creator, created, editor, edited }] }.
 */
export async function editableRows() {
  const cfg = await getConfig();
  const url = await layerUrl(cfg, true);
  const info = await rest(url);
  const ef = info.editFieldsInfo || {};
  const oid = info.objectIdField || 'OBJECTID';
  const [r, media] = await Promise.all([rest(`${url}/query`, { where: '1=1', outFields: '*', returnGeometry: 'false' }), withMedia(url, info, '1=1')]);
  const get = (a, name) => { const k = Object.keys(a).find((x) => x.toLowerCase() === String(name || '').toLowerCase()); return k ? a[k] : null; };
  return {
    fields: info.fields || [],
    rows: (r.features || []).map(({ attributes: a }) => ({
      id: a[oid], title: get(a, 'titulo_corto') || get(a, cfg.fields.title) || '', sub: get(a, cfg.fields.client) || '', media: media?.has(a[oid]), attrs: a,
      creator: ef.creatorField ? a[ef.creatorField] || '' : '', created: ef.creationDateField ? Number(a[ef.creationDateField]) || null : null,
      editor: ef.editorField ? a[ef.editorField] || '' : '', edited: ef.editDateField ? Number(a[ef.editDateField]) || null : null,
    })),
  };
}
const updateDefinition = (url, def) => rest(`${url}/updateDefinition`, { updateDefinition: JSON.stringify(def), async: 'false' });

/** ¿Está desactivado el control de editores del servicio? (por ejemplo, si una reasignación se cortó a medias) */
export async function trackingOff() {
  const { tracking } = await trackingParts();
  return tracking.enableEditorTracking === false;
}

/**
 * Valores de un listado maestro (config.json → editor.masters): tabla alojada de ArcGIS Online que no es pública.
 * Solo se pide con sesión, con el token por POST, y solo se leen la columna del nombre y las de fill (datos que
 * acompañan a cada valor: el sector de cada cliente). Quién puede leerla lo decide cómo está compartido el elemento,
 * no esta página. Queda en memoria: no se guarda en el navegador.
 * Se descarga entera (páginas en paralelo) para poder buscar sin tildes y sin esperar al servicio en cada letra.
 * Devuelve { values: nombres ordenados, extra: Map nombre → { columna: valor } }. Si falta una columna de fill, se
 * avisa en la consola y el listado funciona igual.
 */
export async function masterValues({ itemId, field = 'nombre', where = '1=1', fill = {} }) {
  if (!auth.token()) throw new Error('Hay que iniciar sesión para consultar el listado');
  const { arcgis } = await getConfig();
  const it = await rest(`${arcgis.portalUrl.replace(/\/+$/, '')}/sharing/rest/content/items/${encodeURIComponent(itemId)}`);
  if (!it.url) throw new Error('El elemento del listado no es un servicio');
  let url = it.url.replace(/\/+$/, '');
  if (!/\/\d+$/.test(url)) {
    const svc = await rest(url);
    url += `/${[...(svc.tables || []), ...(svc.layers || [])][0]?.id ?? 0}`;
  }
  // Por identificadores y no por recuento: tras publicar o actualizar la tabla, returnCountOnly puede seguir dando la
  // cifra anterior (0 en una recién publicada) y el listado saldría vacío o cortado.
  const [info, { objectIds }] = await Promise.all([rest(url), rest(`${url}/query`, { where, returnIdsOnly: true })]);
  const column = (n) => info.fields.find((f) => f.name.toLowerCase() === String(n).toLowerCase())?.name;
  const name = column(field);
  if (!name) throw new Error(`El listado no tiene la columna «${field}»`);
  const more = [...new Set(Object.values(fill).map((x) => x.field))].filter((n) => column(n) || console.warn(`El listado no tiene la columna «${n}»`));
  const oid = info.objectIdField || info.fields.find((f) => f.type === 'esriFieldTypeOID').name;
  const size = Math.min(info.maxRecordCount || 1000, 2000);
  const ids = (objectIds || []).sort((a, b) => a - b), out = [];
  const starts = Array.from({ length: Math.ceil(ids.length / size) }, (_, k) => k * size);
  const worker = async () => {
    while (starts.length) {
      const part = ids.slice(starts[0], starts.shift() + size);
      const j = await rest(`${url}/query`, { where: `(${where}) AND ${oid} >= ${part[0]} AND ${oid} <= ${part[part.length - 1]}`, outFields: [name, ...more.map(column)].join(','), returnGeometry: false });
      (j.features || []).forEach((f) => out.push(f.attributes));
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  if (out.length < ids.length) throw new Error('El listado ha llegado incompleto');
  const tidy = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const seen = new Map(), extra = new Map();
  out.forEach((a) => {
    const t = tidy(a[name]), k = t.toLowerCase();
    if (!t) return;
    if (!seen.has(k)) { seen.set(k, t); extra.set(t, {}); }
    const x = extra.get(seen.get(k)); // un nombre repetido se queda con el primer dato que no esté vacío
    more.forEach((n) => { x[n] ||= tidy(a[column(n)]); });
  });
  return { values: [...seen.values()].sort(new Intl.Collator('es', { sensitivity: 'base', numeric: true }).compare), extra };
}

/** Deja el control de editores activo y el campo del autor de solo lectura, como debe estar. */
export async function restoreTracking() {
  const { admin, lyrAdmin, tracking, creator } = await trackingParts();
  await updateDefinition(lyrAdmin, { fields: [{ name: creator, editable: false }] });
  await updateDefinition(admin, { editorTrackingInfo: { ...tracking, enableEditorTracking: true } });
}

/** Cambia el autor (Creator) de una referencia por otro usuario de ArcGIS. Solo para la propietaria del servicio. */
export async function reassignCreator(id, username) {
  const user = String(username || '').trim();
  if (!user) throw new Error('Elige a quién pasa la referencia');
  const { layer, admin, lyrAdmin, tracking, creator } = await trackingParts();
  if (tracking.enableEditorTracking === false) throw new Error('El control de editores ya está desactivado: reactívalo antes de reasignar');
  await updateDefinition(admin, { editorTrackingInfo: { ...tracking, enableEditorTracking: false } });
  let fail = null;
  try {
    await updateDefinition(lyrAdmin, { fields: [{ name: creator, editable: true }] });
    const j = await rest(`${layer.url}/applyEdits`, { updates: JSON.stringify([{ attributes: { [layer.oid]: id, [creator]: user } }]) }, new URLSearchParams());
    const res = j.updateResults?.[0];
    if (!res?.success) throw new Error(res?.error?.description || 'El servicio rechazó el cambio de autor');
  } catch (e) { fail = e; }
  // Pase lo que pase, el servicio vuelve a quedar como estaba
  const left = [];
  try { await updateDefinition(lyrAdmin, { fields: [{ name: creator, editable: false }] }); } catch (e) { left.push(`campo ${creator}: ${e.message}`); }
  try { await updateDefinition(admin, { editorTrackingInfo: { ...tracking, enableEditorTracking: true } }); } catch (e) { left.push(`control de editores: ${e.message}`); }
  cache = null;
  if (left.length) throw new Error(`${fail ? `${fail.message}. ` : ''}No se pudo dejar el servicio como estaba (${left.join(' · ')}). Vuelve a abrir el Editor para reactivarlo.`);
  if (fail) throw fail;
}

// Envío de un adjunto. Un vídeo puede tardar minutos con una conexión normal: en lugar de un tiempo máximo fijo, solo
// se corta si pasa un minuto sin avanzar (o tres, ya enviado todo, sin respuesta). fetch no informa del avance.
function sendFile(url, form, onProgress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    let timer = 0;
    const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => { no(new Error('la subida se ha quedado parada; revisa la conexión e inténtalo de nuevo')); x.abort(); }, ms); };
    x.upload.onprogress = (e) => { wait(60000); if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.upload.onload = () => { wait(180000); onProgress(1); };
    x.onload = () => {
      clearTimeout(timer);
      if (x.status === 413) { no(new Error('pesa demasiado para el servicio')); return; }
      if (x.status < 200 || x.status > 299) { no(new Error(`el servicio respondió ${x.status}`)); return; }
      try {
        const j = JSON.parse(x.responseText);
        if (j.error) no(new Error([j.error.message, ...(j.error.details || [])].filter(Boolean).join(' · '))); else ok(j);
      } catch { no(new Error('respuesta del servicio no válida')); }
    };
    x.onerror = () => { clearTimeout(timer); no(new Error('se ha cortado la conexión')); };
    x.open('POST', url);
    wait(60000);
    x.send(form);
  });
}

/** Adjunta una imagen, un vídeo o un PDF a una referencia. onProgress(0–1): avance del envío. */
export async function addImage(id, file, onProgress = () => {}) {
  const { layer, source } = await loadReferences();
  if (source === 'demo') return; // en demo los adjuntos no se conservan
  const form = new FormData(), token = auth.token();
  form.set('f', 'json');
  if (token) form.set('token', token);
  form.set('attachment', file, file.name);
  const j = await sendFile(`${layer.url}/${id}/addAttachment`, form, onProgress);
  if (!j.addAttachmentResult?.success) throw new Error(j.addAttachmentResult?.error?.description || 'el servicio lo ha rechazado');
  cache = null;
}

/**
 * Descarga un PDF adjunto y devuelve una dirección local (blob:) para verlo o guardarlo. El token va en el cuerpo
 * de una petición POST, nunca en la dirección. Quien llama debe liberar la dirección (URL.revokeObjectURL).
 */
export async function openDoc(doc) {
  if (doc.blob) return URL.createObjectURL(doc.blob);
  const t = auth.token();
  const r = await fetch(doc.url, t ? { method: 'POST', body: new URLSearchParams({ token: t }) } : {});
  if (!r.ok) throw new Error(`No se pudo abrir ${doc.name || 'el documento'}`);
  const blob = await r.blob();
  if (/json/i.test(blob.type)) throw new Error(`No se pudo abrir ${doc.name || 'el documento'}: sin permiso`);
  return URL.createObjectURL(blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }));
}

/**
 * Descarga una imagen adjunta para copiarla. Como en openDoc, el token va en el cuerpo de un POST: se quita de la
 * dirección que usa la etiqueta <img>.
 */
export async function imageBlob(m) {
  const u = new URL(m.url, location.href), t = u.searchParams.get('token');
  u.searchParams.delete('token');
  const r = await fetch(u, t ? { method: 'POST', body: new URLSearchParams({ token: t }) } : {});
  const blob = r.ok ? await r.blob() : null;
  if (!blob || /json|html/i.test(blob.type)) throw new Error('No se pudo descargar la imagen');
  return blob;
}

/** Elimina adjuntos (imágenes, vídeos o PDF) de una referencia. */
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
