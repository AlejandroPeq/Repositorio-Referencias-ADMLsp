// Editor (privado): alta y modificación de referencias y de sus imágenes adjuntas.
// El formulario se construye con la definición de la capa leída en ese momento: primero los campos
// del modelo (config.json → fields) y después todos los demás campos editables que tenga.
// La ubicación se fija sobre un mapa de ArcGIS (<arcgis-map>), distinguiendo la posición actual de la nueva.
// Los campos se reparten en pasos (config.json → editor.sections); los que no figuren en ninguna
// sección aparecen en «Otros datos», así que un campo nuevo del servicio nunca se queda fuera.
// El autocompletado («Atlas») rellena los campos vacíos a partir de plantillas (editor.templates),
// de lo que reconoce en una descripción o de otra referencia: son reglas locales, sin modelo externo.
// Acceso: la persona propietaria del servicio y quien pertenezca al grupo de edición (arcgis.editorsGroupId).
import { boot, guard, $, $$, esc, toast } from './app.js';
import { datePickers } from './datepicker.js';
import { steppers } from './stepper.js';
import { growAreas } from './grow.js';
import { loadReferences, saveReference, deleteReference, addImage, removeImages, mediaKind, FIELD_DEFS, useEditableLayer, feedbackFor, masterValues, reassignCreator, trackingOff, restoreTracking } from './data.js';
import { stamps } from './activity.js';
import { optimizeImage, imgOptions, saveImgOptions, IMG_PRESETS, bytes } from './imgopt.js';
import { canCrop, cropImages } from './crop.js';
import { optimizeVideo, canOptimize, fitSeconds, MAX_FILE, VID_PRESETS } from './vidopt.js';
import { auth } from './auth.js';
import { combo } from './combo.js';
import { splitVer, joinVer, typeVer, cleanVer, VER_MAX } from './techver.js';

useEditableLayer();

const { config, session, loaded } = await boot({ gated: true, wait: 'Preparando el editor', hold: true, prefetch: () => loadReferences().catch(() => {}) });
if (guard(config, session, { editor: true })) start().catch((e) => toast(e.message, 'err'));
else loaded();

async function start() {
  const form = $('#form'), list = $('#elist');
  const app = $('#app');
  app.hidden = true;
  let data;
  try { data = await loadReferences(); } finally { loaded(); app.hidden = false; }
  let currentId = null;
  let dirty = false;
  let queue = [];          // ficheros nuevos pendientes de subir
  const drop1 = (q) => { q.ctl?.abort(); URL.revokeObjectURL(q.preview); }; // al quitarlo de la cola
  let opt = imgOptions();
  let gone = new Set();    // adjuntos marcados para borrar

  $('#demo').hidden = data.source !== 'demo';
  const { layer } = data;
  const defs = FIELD_DEFS.filter((d) => layer.fields[d.key]);
  // El resto de campos de la capa, tal como están definidos ahora mismo en el servicio
  const used = new Set(defs.map((d) => layer.fields[d.key].name));
  const extras = (layer.all || []).filter((f) => !used.has(f.name) && f.name !== layer.oid && f.editable !== false
    && !/OID|GlobalID|Geometry|Blob|Raster|XML/i.test(f.type) && !/^(shape|globalid|creationdate|creator|editdate|editor)/i.test(f.name));
  const xName = (f) => `x:${f.name}`;
  // Los textos largos son áreas de texto, salvo los campos de lugar del paso de ubicación: siempre casillas cortas
  const placeNames = new Set([...(config.editor?.sections || []).filter((sec) => sec.kind === 'location').flatMap((sec) => sec.fields || []), ...(config.editor?.oneLine || [])].map((n) => String(n).toLowerCase()));
  const xWide = (f) => !f.domain?.codedValues && /String/.test(f.type) && (f.length || 0) > 255 && !placeNames.has(f.name.toLowerCase());
  // Escala corta (entero con dominio de rango o de valores seguidos, hasta 11 niveles): se valora en una barra con paradas
  const scaleOf = (f) => {
    if (!/Integer/.test(f.type) || !f.domain) return null;
    const cv = f.domain.codedValues?.map((c) => Number(c.code)).filter(Number.isFinite).sort((a, b) => a - b);
    const lo = cv?.length ? cv[0] : Number(f.domain.minValue ?? f.domain.range?.[0]), hi = cv?.length ? cv[cv.length - 1] : Number(f.domain.maxValue ?? f.domain.range?.[1]);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi - lo < 2 || hi - lo > 10 || (cv?.length && cv.length !== hi - lo + 1)) return null;
    return { lo, hi };
  };
  const RATE_WORDS = { 5: ['Muy baja', 'Baja', 'Media', 'Alta', 'Muy alta'] };
  const rate = (f, sc) => `
        <div class="rate" data-rate data-lo="${sc.lo}" data-hi="${sc.hi}">
          <input type="hidden" id="x-${esc(f.name)}" name="${esc(xName(f))}">
          <div class="rate__t" role="slider" tabindex="0" aria-label="${esc(f.alias || f.name)}" aria-valuemin="${sc.lo}" aria-valuemax="${sc.hi}"><i></i>${Array.from({ length: sc.hi - sc.lo + 1 }, (_, k) => `<u data-v="${sc.lo + k}" style="--x:${(k / (sc.hi - sc.lo)).toFixed(4)}"><em>${sc.lo + k}</em></u>`).join('')}<b></b></div>
          <span class="rate__say"><b></b><small class="mono"></small></span>
        </div>`;
  // editor.percent: campos numéricos de 0 a 100 que se rellenan con una casilla y una barra que se arrastra
  const isPercent = (f) => (config.editor?.percent || []).some((n) => String(n).toLowerCase() === f.name.toLowerCase());
  const xControl = (f) => {
    const at = `id="x-${esc(f.name)}" name="${esc(xName(f))}"`;
    if (isPercent(f)) return `
        <div class="pbar" data-pbar>
          <span class="pbar__in"><input class="input" ${at} type="number" min="0" max="100" step="1" inputmode="numeric" placeholder="—"><small class="mono">%</small></span>
          <div class="pbar__t" role="slider" tabindex="0" aria-label="${esc(f.alias || f.name)}" aria-valuemin="0" aria-valuemax="100"><i></i><b></b></div>
          <small class="pbar__say mono"></small>
        </div>`;
    const sc = scaleOf(f);
    if (sc) return rate(f, sc);
    // editor.selectFrom: campo de texto que se elige en un desplegable con una de las listas de editor.options
    const pick = Object.entries(config.editor?.selectFrom || {}).find(([n]) => n.toLowerCase() === f.name.toLowerCase())?.[1];
    const choices = pick && (Array.isArray(pick) ? pick : Object.entries(config.editor?.options || {}).find(([n]) => n.toLowerCase() === String(pick).toLowerCase())?.[1]);
    if (choices?.length) return `<select class="select" ${at}><option value=""></option>${choices.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
    if (f.domain?.codedValues) return `<select class="select" ${at}><option value=""></option>${f.domain.codedValues.map((c) => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('')}</select>`;
    if (/Date/.test(f.type)) return `<input class="input" ${at} type="date">`;
    if (/Integer|Double|Single/.test(f.type)) return `<input class="input" ${at} type="number" step="${/Integer/.test(f.type) ? 1 : 'any'}" inputmode="decimal">`;
    if (xWide(f)) return `<textarea class="textarea" ${at} rows="3"${f.length ? ` maxlength="${f.length}"` : ''}></textarea>`;
    return `<input class="input" ${at} type="text"${f.length ? ` maxlength="${f.length}"` : ''} autocomplete="off">`;
  };
  const xValue = (f, v) => (v === null || v === undefined ? '' : /Date/.test(f.type) ? new Date(v).toISOString().slice(0, 10) : String(v));
  let xStart = {}; // valor de partida de cada campo adicional: solo se envían los que cambian

  // --- Formulario
  const control = (d) => {
    const f = layer.fields[d.key];
    const id = `f-${d.key}`;
    const req = d.required ? ' required' : '';
    const max = f.length && d.type !== 'number' ? ` maxlength="${f.length}"` : '';
    if (f.domain?.codedValues) {
      return `<select class="select" id="${id}" name="${d.key}"><option value=""></option>${f.domain.codedValues.map((c) => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('')}</select>`;
    }
    if (d.type === 'textarea') return `<textarea class="textarea" id="${id}" name="${d.key}" rows="${d.rows}"${max}></textarea>`;
    if (d.type === 'number') return `<input class="input" id="${id}" name="${d.key}" type="number" step="any" inputmode="decimal">`;
    const dl = d.suggest ? ` list="dl-${d.key}"` : '';
    return `<input class="input" id="${id}" name="${d.key}" type="${d.type === 'url' ? 'url' : 'text'}"${req}${max}${dl} autocomplete="off">${d.suggest ? `<datalist id="dl-${d.key}"></datalist>` : ''}`;
  };

  // --- Pasos. Cada campo es un bloque identificado por su nombre real en la capa.
  const ed = config.editor || {};
  const norm = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const blocks = new Map();
  // insights.quality.optional: campos que puede ser correcto dejar vacíos; se marcan y no entran en el recuento
  const optional = new Set((config.insights?.quality?.optional || []).map((n) => String(n).toLowerCase()));
  const optCls = (f) => (optional.has(f.name.toLowerCase()) ? ' is-opt' : '');
  // editor.required: campos obligatorios además de los del modelo. Llevan * y hacen falta para guardar
  const must = new Set((ed.required || []).map((n) => String(n).toLowerCase()));
  const star = (f, own) => (own || must.has(f.name.toLowerCase()) ? ' <b>*</b>' : '');
  // Campos que no se rellenan a mano (editor.hidden) y campos con opciones cerradas de selección
  // múltiple (editor.options): así no aparecen duplicados por ortografía.
  const hiddenFields = new Set((ed.hidden || []).map((n) => String(n).toLowerCase()));
  const aiCfg = config.insights?.ai || {};
  const aiActions = [...(aiCfg.worlds || []).flatMap((w) => w.actions || []), ...(aiCfg.global?.actions || [])];
  const optionsOf = (f) => (aiActions.length && f.name.toLowerCase() === String(aiCfg.actions || '').toLowerCase() ? aiActions
    : Object.entries(ed.options || {}).find(([n]) => n.toLowerCase() === f.name.toLowerCase())?.[1] || null);
  const sep = config.multiValueSeparator || ',';
  // editor.versions: campos de selección múltiple en los que cada valor elegido admite su versión (opcional)
  const verNames = new Set((ed.versions || []).map((n) => String(n).toLowerCase()));
  // editor.optionsOpen: selectores que salen ya desplegados, con todas sus opciones a la vista
  const openNames = new Set((ed.optionsOpen || []).map((n) => String(n).toLowerCase()));
  const multi = (id, name, field) => `
        <div class="multi${openNames.has(String(field || '').toLowerCase()) ? ' is-open' : ''}" data-multi${verNames.has(String(field || '').toLowerCase()) ? ' data-ver' : ''}>
          <input type="hidden" id="${id}" name="${esc(name)}">
          <div class="multi__find">
            <input class="input multi__add" type="search" autocomplete="off" placeholder="Buscar una opción…" aria-label="Buscar o añadir una opción">
            <small class="mono multi__hint"></small>
            <button type="button" class="multi__all mono" aria-expanded="false"></button>
          </div>
          <div class="multi__chips" role="group"></div>
        </div>`;
  // Bloque de IA (editor.aiBlock): sus campos Sí/No son conmutadores y el primero gobierna el resto
  const aiNames = (ed.aiBlock?.fields || []).map((n) => String(n).toLowerCase());
  const yesNo = (f) => { const cv = f.domain?.codedValues || []; const y = cv.find((c) => /^s[ií]/i.test(c.name)), n = cv.find((c) => /^no/i.test(c.name)); return cv.length === 2 && y && n ? { y: String(y.code), n: String(n.code) } : null; };
  const toggle = (f) => `
        <div class="tog" data-toggle data-y="${esc(yesNo(f).y)}" data-n="${esc(yesNo(f).n)}">
          <input type="hidden" id="x-${esc(f.name)}" name="${esc(xName(f))}">
          <button type="button" role="switch" aria-checked="false" aria-labelledby="l-${esc(f.name)}"><i></i></button>
          <span id="l-${esc(f.name)}">${esc(f.alias || f.name)}</span>
        </div>`;
  for (const d of defs) {
    const f = layer.fields[d.key];
    if (hiddenFields.has(f.name.toLowerCase())) continue;
    const opts = optionsOf(f);
    blocks.set(f.name.toLowerCase(), { label: d.label, ctl: d.key, field: f, list: d.type === 'list', options: opts, html: `
      <div class="form__f${d.wide || opts ? ' is-wide' : ''}${optCls(f)}">
        <label class="mono" for="f-${d.key}">${d.label}${star(f, d.required)}</label>
        ${opts ? multi(`f-${d.key}`, d.key, f.name) : control(d)}
        ${d.type === 'list' && !opts ? '<small>Separa los valores con comas</small>' : ''}
      </div>` });
  }
  for (const f of extras) {
    if (hiddenFields.has(f.name.toLowerCase())) continue;
    const opts = optionsOf(f);
    if (aiNames.includes(f.name.toLowerCase()) && yesNo(f)) { blocks.set(f.name.toLowerCase(), { label: f.alias || f.name, ctl: xName(f), field: f, toggle: true, html: toggle(f) }); continue; }
    blocks.set(f.name.toLowerCase(), { label: f.alias || f.name, ctl: xName(f), field: f, options: opts, html: `
      <div class="form__f${xWide(f) || opts || isPercent(f) || (scaleOf(f) && scaleOf(f).hi - scaleOf(f).lo > 5) ? ' is-wide' : ''}${optCls(f)}">
        <label class="mono" for="x-${esc(f.name)}" title="${esc(f.name)}">${esc(f.alias || f.name)}${star(f)}</label>
        ${opts ? multi(`x-${esc(f.name)}`, xName(f), f.name) : xControl(f)}
      </div>` });
  }
  const taken = new Set();
  const steps = (ed.sections || []).map((sec) => ({
    name: sec.name, hint: sec.hint || '', kind: sec.kind || '',
    rows: (sec.rows || []).map((r) => r.map((n) => String(n).toLowerCase())), // campos que van juntos en una sola fila
    names: (sec.fields || []).map((n) => String(n).toLowerCase()).filter((n) => blocks.has(n) && !taken.has(n) && taken.add(n)),
  }));
  if (layer.isPoint && !steps.some((st) => st.kind === 'location')) steps.push({ name: 'Ubicación', hint: '', kind: 'location', names: [] });
  if (layer.hasAttachments && !steps.some((st) => st.kind === 'media')) steps.push({ name: 'Imágenes y vídeos', hint: '', kind: 'media', names: [] });
  const rest = [...blocks.keys()].filter((n) => !taken.has(n));
  if (rest.length) {
    const at = steps.findIndex((st) => st.kind === 'media');
    steps.splice(at < 0 ? steps.length : at, 0, { name: 'Otros datos', hint: 'Campos de la capa que no están asignados a ninguna sección.', kind: '', names: rest });
  }
  for (let k = steps.length - 1; k >= 0; k--) {
    const st = steps[k];
    if ((st.kind === 'location' && !layer.isPoint) || (st.kind === 'media' && !layer.hasAttachments)) st.kind = '';
    if (!st.names.length && !st.kind) steps.splice(k, 1);
  }

  const locHtml = `
      <fieldset class="loc" id="loc">
        <div class="loc__bar">
          <span class="loc__state mono" id="locState"></span>
          <span class="loc__found mono" id="locFound" role="status" hidden></span>
          <span class="loc__keys mono"><i></i>Posición actual <i class="is-b"></i>Nueva posición</span>
          <button type="button" class="btn btn--small" id="locMove">Cambiar la posición</button>
          <button type="button" class="btn btn--small btn--ghost" id="locCancel" hidden>Mantener la actual</button>
        </div>
        <div class="loc__map calcite-mode-dark" id="locmap" hidden></div>
        <div class="pair">
          <div class="form__f"><label class="mono" for="f-lon">Longitud</label><input class="input" id="f-lon" name="lon" type="number" step="any" min="-180" max="180"></div>
          <div class="form__f"><label class="mono" for="f-lat">Latitud</label><input class="input" id="f-lat" name="lat" type="number" step="any" min="-90" max="90"></div>
        </div>
      </fieldset>`;
  const mediaHtml = `
      <fieldset>
        <div class="shots" id="shots"></div>
        <p class="croptip" id="cropTip" hidden><button type="button" class="chip" data-crop><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2.5V17h14.5M2.5 7H17v14.5"/></svg><span></span></button><small>Opcional: elige qué parte de cada imagen se sube.</small></p>
        <label class="drop" id="drop"><input type="file" id="files" accept="image/*,video/mp4,video/webm,video/quicktime,.m4v,.ogv,application/pdf,.pdf" multiple>
          <span>Arrastra imágenes, vídeos o PDF aquí, o pulsa para elegirlos</span><small class="mono">Hasta ${bytes(MAX_FILE)} cada uno · se suben al guardar · vídeo en MP4, MOV o WebM · los PDF salen en la ficha como documentos</small></label>
        <div class="imgopt" id="imgopt">
          <p class="imgopt__lim"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17a8.5 8.5 0 1 1 16 0M12 15l4-5"/><circle cx="12" cy="15.5" r="1.4"/></svg><span><b>Límite: ${bytes(MAX_FILE)} por adjunto</b><small id="optLim"></small></span></p>
          <label class="imgopt__on"><input type="checkbox" class="umenu__sw" id="optOn"><span><b>Optimizar imágenes y vídeos al subir</b><small>Se reducen y recomprimen en tu navegador para que suban sin problemas y la galería cargue rápido.</small></span></label>
          <label class="imgopt__f"><small class="mono">Ancho máximo</small><select class="input" id="optMax">${IMG_PRESETS.max.map((o) => `<option value="${o.v}">${o.label}</option>`).join('')}</select></label>
          <label class="imgopt__f"><small class="mono">Calidad</small><select class="input" id="optQ">${IMG_PRESETS.quality.map((o) => `<option value="${o.v}">${o.label}</option>`).join('')}</select></label>
          <label class="imgopt__f"><small class="mono">Vídeo</small><select class="input" id="optV">${VID_PRESETS.map((o) => `<option value="${o.v}">${o.label}</option>`).join('')}</select></label>
          <p class="imgopt__say mono" id="optSay" role="status"></p>
          <ul class="imgopt__warn" id="optWarn" role="alert" hidden></ul>
        </div>
      </fieldset>`;

  // --- Feedback del cliente: enlace a la página pública con el código de la referencia y consolidación
  // de lo recibido (config.json → feedback). El bloque va en el paso que tiene el estado del feedback.
  const fbCfg = config.feedback || {};
  const fbCode = blocks.get(String(fbCfg.codeField || 'codigo').toLowerCase());
  const fbState = blocks.get(String(fbCfg.status?.field || '').toLowerCase());
  const fbStep = fbCfg.itemId && fbCode && data.source !== 'demo'
    ? steps.find((st) => fbState && st.names.includes(fbState.field.name.toLowerCase())) || steps.find((st) => st.names.includes(String(fbCfg.fields?.rating || 'satisfaccion').toLowerCase())) || null
    : null;
  const FB_DEFAULT = { toSend: 'Pendiente de envío', sent: 'Pendiente de recibir', received: 'Recibido' };
  // Valor del campo de estado para cada momento: el del dominio de la capa que coincida con el configurado
  const fbStateValue = (kind) => {
    const want = norm(fbCfg.status?.[kind] || FB_DEFAULT[kind]);
    const cv = fbState?.field.domain?.codedValues;
    if (!cv) return fbCfg.status?.[kind] || FB_DEFAULT[kind];
    const hit = cv.find((c) => norm(c.name) === want || norm(c.code) === want) || cv.find((c) => norm(c.name).endsWith(want.split(' ').pop()));
    return hit ? String(hit.code) : null;
  };
  const fbHtml = `
      <aside class="fbbox" id="fbbox">
        <header><small class="mono">Feedback del cliente</small><b class="fbbox__st mono" id="fbSt"></b></header>
        <ol class="fbflow" id="fbFlow">
          <li><i>1</i><div><strong>Genera el enlace</strong><p id="fbSay1"></p>
            <button type="button" class="btn btn--small" id="fbMake">Generar enlace</button></div></li>
          <li><i>2</i><div><strong>Envíaselo al cliente</strong><p id="fbSay2"></p>
            <div class="fbbox__out" id="fbOut" hidden><input class="input" id="fbUrl" type="text" readonly aria-label="Enlace de valoración para el cliente"><button type="button" class="btn btn--small" id="fbCopy">Copiar</button></div></div></li>
          ${session.owner ? `<li><i>3</i><div><strong>Consolida su respuesta</strong><p id="fbSay3"></p>
            <button type="button" class="btn btn--small btn--accent" id="fbPull">Consolidar feedback <span>↓</span></button></div></li>` : ''}
        </ol>
        <p class="fbbox__res" id="fbRes" role="status" hidden></p>
      </aside>`;

  // Los campos de IA de un paso se agrupan en una sola caja: conmutadores arriba, acciones debajo
  const stepHtml = (st) => {
    const mine = st.names.filter((n) => aiNames.includes(n));
    return st.names.map((n) => {
      const row = st.rows?.map((r) => r.filter((x) => st.names.includes(x))).find((r) => r.includes(n));
      if (row) return n === row[0] ? `<div class="step__row" style="--n:${row.length}">${row.map((x) => blocks.get(x).html).join('')}</div>` : '';
      if (!aiNames.includes(n)) return blocks.get(n).html;
      if (n !== mine[0]) return '';
      const togs = mine.filter((x) => blocks.get(x).toggle), more = mine.filter((x) => !blocks.get(x).toggle);
      return `
      <fieldset class="aibox" id="aibox">
        <legend>${esc(ed.aiBlock.title || 'Inteligencia artificial')}</legend>
        <div class="aibox__togs">${togs.map((x, k) => (k ? `<span class="aibox__dep">${blocks.get(x).html}</span>` : blocks.get(x).html)).join('')}</div>
        <div class="aibox__dep aibox__more">${more.map((x) => blocks.get(x).html).join('')}</div>
      </fieldset>`;
    }).join('');
  };
  const aiMaster = blocks.get(aiNames.find((n) => blocks.get(n)?.toggle));
  const aiOn = () => Boolean(aiMaster) && /^s[ií]/i.test(form.elements[aiMaster.ctl]?.value || '');
  // Qué campos cuentan en el recuento, con el mismo criterio que Insights y los niveles: fuera los opcionales y
  // los que dependen de otro (insights.quality.when) mientras no se cumpla su condición.
  const when = new Map(Object.entries(config.insights?.quality?.when || {}).map(([n, [c, re]]) => [n.toLowerCase(), { on: blocks.get(String(c).toLowerCase()), re: new RegExp(re, 'i') }]));
  const counts = (b) => {
    const name = b.field.name.toLowerCase(), w = when.get(name);
    if (optional.has(name) || (aiMaster && b !== aiMaster && aiNames.includes(name) && !aiOn())) return false;
    if (!w?.on) return true;
    const v = form.elements[w.on.ctl]?.value ?? '', coded = w.on.field.domain?.codedValues?.find((c) => String(c.code) === v);
    return w.re.test(v) || w.re.test(coded?.name ?? '');
  };
  // Un conmutador siempre tiene estado
  const filled = (b) => b.toggle || form.elements[b.ctl]?.value !== '';

  form.innerHTML = `
    <nav class="steps" id="steps" aria-label="Pasos del formulario"><div class="tl" style="--n:${steps.length}">
      <span class="tl__rail" aria-hidden="true"><b class="tl__fill"></b><b class="tl__spark"></b></span>
      ${steps.map((st, k) => `<button type="button" data-go="${k}" style="--k:${k}"><i><b>${k + 1}</b></i><span>${esc(st.name)}</span><em class="mono"></em></button>`).join('')}
    </div>
    </nav>
    ${steps.map((st, k) => `
      <section class="step${st.kind === 'location' ? ' step--loc' : ''}" data-step="${k}" hidden>
        <header class="step__head"><h3>${esc(st.name)}</h3>${st.hint ? `<p>${esc(st.hint)}</p>` : ''}</header>
        ${stepHtml(st)}
        ${st.kind === 'location' ? locHtml : ''}${st.kind === 'media' ? mediaHtml : ''}${st === fbStep ? fbHtml : ''}
      </section>`).join('')}
    <div class="form__foot">
      <button class="btn btn--small btn--ghost" type="button" id="prev">← Anterior</button>
      <button class="btn btn--small" type="button" id="next">Siguiente →</button>
      <button class="btn btn--small btn--accent" type="submit" id="save">Guardar <span>→</span></button>
      <button class="btn btn--small btn--ghost" type="button" id="discard" title="Descartar los cambios sin guardar">Descartar</button>
      <button class="btn btn--small btn--danger" type="button" id="del" hidden title="Eliminar esta referencia del servicio">Eliminar</button>
      <span class="sv" id="sv" data-state="locked" role="status">
        <span class="sv__ic" aria-hidden="true">
          <svg class="sv__ring" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/></svg>
          <svg class="sv__check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8 12.4l2.8 2.8L16.2 9.6"/></svg>
          <svg class="sv__lock" viewBox="0 0 24 24"><path class="sv__bow" d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><rect x="6.5" y="10.5" width="11" height="8.5" rx="2"/></svg>
        </span>
        <span class="mono" id="status"></span>
      </span>
      <div class="prog" id="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Campos completados">
        <span class="prog__say mono" id="progSay"></span>
        <span class="prog__t"><i id="progBar"></i></span>
        <b id="progPct">0 %</b>
      </div>
    </div>`;
  for (const n of must) { const el = form.elements[blocks.get(n)?.ctl]; if (el) el.required = true; }
  const fitAreas = growAreas(form, { floor: () => $('.form__foot', form).getBoundingClientRect().top });
  datePickers(form, { locale: config.site?.locale || 'es-ES' });
  // Botones de paso (− y +) en todas las casillas numéricas menos las coordenadas y los porcentajes; el año arranca en el actual
  const isYear = (el) => /(^|:)(anio|year)$/i.test(el.name);
  steppers(form, { skip: (el) => el.name === 'lon' || el.name === 'lat' || Boolean(el.closest('[data-pbar]')), start: (el) => (isYear(el) ? new Date().getFullYear() : 0), step: (el) => (isYear(el) ? 1 : null) });

  // Estado de los cambios en la barra fija: en curso (hay cambios), guardando, hecho (visto) y candado
  // (todo guardado). Sustituye al aviso emergente de «Referencia guardada».
  const SAY = { locked: 'Guardado', dirty: 'Cambios sin guardar', saving: 'Guardando…', saved: 'Guardado', error: 'No se pudo guardar' };
  let svTimer = 0;
  function mark(state, text) {
    clearTimeout(svTimer);
    $('#sv').dataset.state = state;
    $('#status').textContent = text || (state === 'locked' && currentId === null ? 'Sin cambios' : SAY[state]);
    if (state === 'saved') svTimer = setTimeout(() => mark('locked'), 1700);
  }
  let step = 0, mapAsked = false;
  const panes = $$('.step', form), tabs = $$('#steps button', form);
  const stepOf = (el) => Number(el.closest('.step')?.dataset.step ?? 0);
  function go(k) {
    const was = step;
    step = Math.max(0, Math.min(steps.length - 1, k));
    panes.forEach((pn, i) => { pn.hidden = i !== step; });
    tabs.forEach((t, i) => { t.setAttribute('aria-current', i === step ? 'step' : 'false'); t.classList.toggle('is-past', i < step); });
    // Línea de tiempo: la barra avanza hasta el paso actual y el paso entra desde el lado hacia el que se va
    $('.tl', form).style.setProperty('--p', steps.length > 1 ? step / (steps.length - 1) : 0);
    const pn = panes[step];
    pn.dataset.dir = step < was ? 'back' : 'fwd';
    pn.classList.remove('is-in'); void pn.offsetWidth; pn.classList.add('is-in');
    fitAreas();
    tabs[step].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    $('#prev').disabled = step === 0;
    $('#next').hidden = step === steps.length - 1;
    // El mapa se monta la primera vez que se abre su paso: oculto no puede medir su tamaño
    if (steps[step].kind === 'location') { if (!mapAsked) { mapAsked = true; mountMap(); } else setTimeout(lookAt, 60); }
  }
  // Selección múltiple: el valor vive en un campo oculto (lista separada por comas) y las opciones se
  // pintan como botones. Lo que ya tenga la referencia y no esté entre las opciones se conserva.
  const parts = (v) => String(v ?? '').split(sep).map((x) => x.trim()).filter(Boolean);
  const canon = (opts, v) => opts.find((o) => norm(o) === norm(v)) || v;
  const blockOf = (box) => [...blocks.values()].find((b) => b.ctl === $('input[type="hidden"]', box).name);
  // Valores elegidos: [{ name, v }]. v es la versión («3.4»), solo en los campos de editor.versions
  const picks = (box) => {
    const opts = blockOf(box).options, out = new Map();
    parts($('input[type="hidden"]', box).value).forEach((x) => {
      const t = 'ver' in box.dataset ? splitVer(x) : { name: x, v: '' }, name = canon(opts, t.name);
      if (!out.get(name)?.v) out.set(name, { name, v: t.v });
    });
    return [...out.values()];
  };
  function syncMulti() {
    for (const box of $$('[data-multi]', form)) {
      const input = $('input[type="hidden"]', box);
      if (box.dataset.sig === input.value && box.dataset.ready) continue;
      box.dataset.sig = input.value;
      box.dataset.ready = '1';
      const opts = blockOf(box).options, sel = picks(box), on = sel.map((x) => x.name);
      const all = [...opts, ...on.filter((v) => !opts.includes(v))];
      const chip = (o) => `<button type="button" class="chip" data-opt="${esc(o)}" aria-pressed="${on.includes(o)}">${esc(o)}</button>`;
      // Con versiones, cada valor elegido lleva al lado su casilla. Se puede dejar vacía y no toma el foco al elegir:
      // se siguen marcando varias seguidas y las versiones se completan después (Intro pasa a la siguiente).
      $('.multi__chips', box).innerHTML = all.map((o) => (!('ver' in box.dataset) || !on.includes(o) ? chip(o)
        : `<span class="vchip">${chip(o)}<label><input type="text" inputmode="decimal" autocomplete="off" maxlength="${VER_MAX}" placeholder="versión" data-tver="${esc(o)}" value="${esc(sel.find((x) => x.name === o).v)}" aria-label="Versión de ${esc(o)} (opcional)" title="Versión, opcional. Solo el número: 12.2, 5.2, 5…"></label></span>`)).join('');
      sift(box);
    }
  }
  // Buscador: deja a la vista solo las opciones que contienen lo escrito
  function sift(box) {
    const q = norm($('.multi__add', box).value), chips = $$('[data-opt]', box);
    let seen = 0;
    const open = box.classList.contains('is-open');
    chips.forEach((c) => {
      const picked = c.getAttribute('aria-pressed') === 'true';
      c.hidden = q ? !norm(c.dataset.opt).includes(q) : !(open || picked);
      if (!c.hidden) seen += 1;
    });
    const on = chips.filter((c) => c.getAttribute('aria-pressed') === 'true').length;
    const all = $('.multi__all', box);
    all.hidden = Boolean(q);
    all.setAttribute('aria-expanded', String(open));
    all.textContent = open ? 'Recoger' : `Ver las ${chips.length} opciones`;
    $('.multi__chips', box).hidden = seen === 0;
    const vers = $$('[data-tver]', box).filter((x) => x.value).length;
    $('.multi__hint', box).textContent = !q ? (on ? `${on} ${on === 1 ? 'elegida' : 'elegidas'}${vers ? ` · ${vers} con versión` : ''}` : 'Ninguna elegida')
      : seen === 0 ? 'Sin coincidencias · Intro para añadirla como valor nuevo'
        : seen === 1 ? 'Intro para marcarla' : `${seen} coincidencias`;
  }
  const setMulti = (box, list, typing = false) => {
    const input = $('input[type="hidden"]', box);
    const next = list.map(joinVer).join(`${sep} `), max = blockOf(box).field.length;
    // La capa rechazaría el guardado entero: se avisa al elegir y no se añade
    if (max && next.length > max && next.length > input.value.length) { toast(`No cabe más en este campo: admite ${max} caracteres`, 'err'); return false; }
    input.value = next;
    // Al escribir una versión no se repintan los botones: la casilla perdería el foco
    if (typing) box.dataset.sig = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('[data-tver]')) return;
    const at = el.selectionStart, was = el.value, box = el.closest('[data-multi]');
    el.value = typeVer(was);
    if (el.value !== was) el.setSelectionRange(Math.min(at, el.value.length), Math.min(at, el.value.length));
    const ok = setMulti(box, picks(box).map((x) => (x.name === el.dataset.tver ? { ...x, v: cleanVer(el.value) } : x)), true);
    if (!ok) el.value = picks(box).find((x) => x.name === el.dataset.tver)?.v || '';
    sift(box);
  });
  form.addEventListener('focusout', (e) => { if (e.target.matches?.('[data-tver]')) e.target.value = cleanVer(e.target.value); });
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches?.('[data-tver]')) return;
    e.preventDefault(); // Intro no guarda: pasa a la versión de la siguiente elegida
    const all = $$('[data-tver]', e.target.closest('[data-multi]')), next = all[all.indexOf(e.target) + 1];
    if (next) { next.focus(); next.select(); } else e.target.blur();
  });
  form.addEventListener('click', (e) => {
    const more = e.target.closest('.multi__all');
    if (more) { const b = more.closest('[data-multi]'); b.classList.toggle('is-open'); sift(b); return; }
    const chip = e.target.closest('[data-multi] [data-opt]');
    if (!chip) return;
    const box = chip.closest('[data-multi]'), on = picks(box), name = chip.dataset.opt;
    setMulti(box, on.some((x) => x.name === name) ? on.filter((x) => x.name !== name) : [...on, { name, v: '' }]);
  });
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('.multi__add')) return;
    e.preventDefault();
    const box = e.target.closest('[data-multi]'), v = e.target.value.trim();
    if (!v) return;
    const on = picks(box);
    // Una sola coincidencia a la vista: se marca esa. Ninguna: se añade lo escrito como valor nuevo.
    const seen = $$('[data-opt]', box).filter((c) => !c.hidden);
    const pick = seen.length === 1 ? seen[0].dataset.opt : seen.find((c) => norm(c.dataset.opt) === norm(v))?.dataset.opt ?? (seen.length ? null : v);
    if (!pick) return;
    e.target.value = '';
    if (on.some((x) => x.name === pick)) sift(box); else setMulti(box, [...on, 'ver' in box.dataset ? splitVer(pick) : { name: pick, v: '' }]);
    sift(box);
  });
  form.addEventListener('input', (e) => { if (e.target.matches?.('.multi__add')) sift(e.target.closest('[data-multi]')); });

  // Adjuntos que tendrá la referencia al guardar, y si hay entre ellos alguna imagen o vídeo (un PDF no basta)
  const kept = () => [...stored().filter((m) => !gone.has(m.id)), ...queue];
  const hasMedia = () => kept().some((m) => m.kind !== 'pdf');
  // Progreso de la ficha: campos rellenos sobre los del servicio que cuentan para esta referencia
  function progress() {
    // Tener alguna imagen o vídeo cuenta como un campo más
    const all = [...blocks.values()].filter(counts), pics = steps.some((st) => st.kind === 'media') ? 1 : 0;
    const total = all.length + pics, done = all.filter(filled).length + (pics && hasMedia() ? 1 : 0);
    const pct = total ? Math.round((done / total) * 100) : 0;
    const box = $('#prog');
    box.setAttribute('aria-valuenow', pct);
    box.dataset.tip = `${done} de ${total} campos completados · sin contar los opcionales`;
    box.classList.toggle('is-full', pct === 100);
    $('#progBar').style.width = `${pct}%`;
    $('#progPct').textContent = `${pct} %`;
    $('#progSay').textContent = pct === 100 ? 'Ficha completa ✦' : pct >= 75 ? `Casi está · faltan ${total - done}` : pct >= 45 ? 'Va tomando forma' : pct >= 15 ? 'Buen comienzo' : 'Empieza por lo esencial';
  }
  // Barra de progreso: se pulsa o se arrastra sobre ella; con el teclado, flechas (Mayús: de 10 en 10)
  const pbarSet = (box, v) => {
    const input = $('input', box), next = String(Math.max(0, Math.min(100, Math.round(v))));
    if (input.value === next) return;
    input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const pbarAt = (track, e) => { const r = track.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; };
  form.addEventListener('pointerdown', (e) => {
    const track = e.target.closest('.pbar__t');
    if (!track || e.button > 0) return;
    e.preventDefault();
    track.focus();
    track.setPointerCapture(e.pointerId);
    track.classList.add('is-drag');
    pbarSet(track.closest('[data-pbar]'), pbarAt(track, e));
  });
  form.addEventListener('pointermove', (e) => { const track = e.target.closest?.('.pbar__t.is-drag'); if (track) pbarSet(track.closest('[data-pbar]'), pbarAt(track, e)); });
  ['pointerup', 'pointercancel'].forEach((t) => form.addEventListener(t, (e) => e.target.closest?.('.pbar__t')?.classList.remove('is-drag')));
  form.addEventListener('keydown', (e) => {
    const track = e.target.closest?.('.pbar__t');
    if (!track) return;
    const box = track.closest('[data-pbar]'), now = Number($('input', box).value) || 0, step = e.shiftKey ? 10 : 1;
    const to = { ArrowRight: now + step, ArrowUp: now + step, ArrowLeft: now - step, ArrowDown: now - step, Home: 0, End: 100, PageUp: now + 10, PageDown: now - 10 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pbarSet(box, to);
  });
  function syncPbars() {
    $$('[data-pbar]', form).forEach((box) => {
      const raw = $('input', box).value, v = raw === '' || !Number.isFinite(Number(raw)) ? null : Math.max(0, Math.min(100, Number(raw)));
      box.style.setProperty('--v', v === null ? 0 : v / 100);
      box.classList.toggle('is-set', v !== null);
      box.classList.toggle('is-full', v !== null && v >= 100);
      const track = $('.pbar__t', box);
      track.setAttribute('aria-valuenow', v ?? 0);
      track.setAttribute('aria-valuetext', v === null ? 'Sin anotar' : `${v} %`);
      $('.pbar__say', box).textContent = v === null ? 'Sin anotar · pulsa o arrastra sobre la barra' : v >= 100 ? 'Completado' : v >= 75 ? 'En la recta final' : v >= 40 ? 'En marcha' : v > 0 ? 'Arrancando' : 'Sin empezar';
    });
  }
  // Escalas cortas: se pulsa o se arrastra hasta una parada; pulsar la que ya está marcada la quita.
  // Con el teclado: flechas, Inicio y Fin; Supr o Retroceso dejan el campo sin valorar.
  const rateSet = (box, v) => {
    const input = $('input', box), next = v === null ? '' : String(v);
    if (input.value === next) return;
    input.value = next;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const rateAt = (track, e) => {
    const box = track.closest('[data-rate]'), lo = Number(box.dataset.lo), hi = Number(box.dataset.hi), r = track.getBoundingClientRect();
    return Math.max(lo, Math.min(hi, lo + Math.round(((e.clientX - r.left) / r.width) * (hi - lo))));
  };
  let rateDrag = null;
  form.addEventListener('pointerdown', (e) => {
    const track = e.target.closest('.rate__t');
    if (!track || e.button > 0) return;
    e.preventDefault();
    track.focus();
    track.setPointerCapture(e.pointerId);
    track.classList.add('is-drag');
    const box = track.closest('[data-rate]'), v = rateAt(track, e);
    rateDrag = { was: $('input', box).value, first: String(v), moved: false };
    rateSet(box, v);
  });
  form.addEventListener('pointermove', (e) => {
    const track = e.target.closest?.('.rate__t.is-drag');
    if (!track || !rateDrag) return;
    const v = rateAt(track, e);
    if (String(v) !== rateDrag.first) rateDrag.moved = true;
    rateSet(track.closest('[data-rate]'), v);
  });
  ['pointerup', 'pointercancel'].forEach((t) => form.addEventListener(t, (e) => {
    const track = e.target.closest?.('.rate__t');
    if (!track) return;
    track.classList.remove('is-drag');
    if (t === 'pointerup' && rateDrag && !rateDrag.moved && rateDrag.was === rateDrag.first) rateSet(track.closest('[data-rate]'), null);
    rateDrag = null;
  }));
  form.addEventListener('keydown', (e) => {
    const track = e.target.closest?.('.rate__t');
    if (!track) return;
    const box = track.closest('[data-rate]'), lo = Number(box.dataset.lo), hi = Number(box.dataset.hi), raw = $('input', box).value;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); rateSet(box, null); return; }
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp', down = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    const to = e.key === 'Home' ? lo : e.key === 'End' ? hi : up ? (raw === '' ? lo : Number(raw) + 1) : down ? (raw === '' ? lo : Number(raw) - 1) : null;
    if (to === null) return;
    e.preventDefault();
    rateSet(box, Math.max(lo, Math.min(hi, to)));
  });
  function syncRates() {
    $$('[data-rate]', form).forEach((box) => {
      const v = $('input', box).value === '' ? null : Number($('input', box).value), lo = Number(box.dataset.lo), hi = Number(box.dataset.hi);
      box.style.setProperty('--v', v === null ? 0 : (v - lo) / (hi - lo));
      $$('[data-v]', box).forEach((u) => { const n = Number(u.dataset.v); u.classList.toggle('is-on', v !== null && n <= v); u.classList.toggle('is-now', n === v); });
      const track = $('.rate__t', box), words = RATE_WORDS[hi - lo + 1];
      track.setAttribute('aria-valuenow', v ?? lo);
      track.setAttribute('aria-valuetext', v === null ? 'Sin valorar' : `${v} de ${hi}${words ? `, ${words[v - lo]}` : ''}`);
      $('.rate__say b', box).textContent = v === null ? '—' : String(v);
      $('.rate__say small', box).textContent = v === null ? 'Sin valorar' : `de ${hi}${words ? ` · ${words[v - lo]}` : ''}`;
      box.classList.toggle('is-set', v !== null);
    });
  }
  function syncToggles() {
    $$('[data-toggle]', form).forEach((t) => $('button', t).setAttribute('aria-checked', String($('input', t).value === t.dataset.y)));
    $('#aibox')?.classList.toggle('is-on', aiOn());
  }
  form.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]');
    if (!t) return;
    const input = $('input', t);
    input.value = input.value === t.dataset.y ? t.dataset.n : t.dataset.y;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  function tally() {
    syncMulti();
    syncToggles();
    syncRates();
    syncPbars();
    fitAreas();
    progress();
    fbSync();
    if (dirty && /^(locked|saved|error)$/.test($('#sv').dataset.state)) mark('dirty');
    steps.forEach((st, k) => {
      const need = st.names.map((n) => blocks.get(n)).filter(counts), done = need.filter(filled).length;
      const bits = [];
      if (need.length) bits.push(`${done}/${need.length}`);
      else if (st.names.length) bits.push('opcional');
      if (st.kind === 'location') bits.push(loc.next || loc.saved ? 'situada' : 'sin situar');
      if (st.kind === 'media') { const n = kept().length; bits.push(`${Number(hasMedia())}/1${n ? ` · ${n}` : ''}`); }
      $('em', tabs[k]).textContent = bits.join(' · ');
      // El círculo de cada paso se rellena con lo completado (campos, posición o al menos una imagen o vídeo)
      const r = need.length ? done / need.length : st.names.length ? 1 : st.kind === 'location' ? Number(Boolean(loc.next || loc.saved)) : st.kind === 'media' ? Number(hasMedia()) : 0;
      $('i', tabs[k]).style.setProperty('--r', r.toFixed(3));
      tabs[k].classList.toggle('is-done', r === 1);
    });
  }

  const suggestions = () => defs.filter((d) => d.suggest && !layer.fields[d.key].domain).forEach((d) => {
    const dl = $(`#dl-${d.key}`);
    if (!dl) return; // campo con listado maestro: su desplegable no sale de las referencias
    const values = [...new Set(data.items.map((r) => r[d.key]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
    dl.innerHTML = values.map((v) => `<option value="${esc(v)}">`).join('');
  });
  // Listados maestros del CRM (config.json → editor.masters, tablas alojadas y no públicas de ArcGIS Online): el campo
  // pasa a ser un desplegable con buscador que solo admite valores de la lista. Si el listado no se puede leer, el
  // campo sigue como estaba (texto con sugerencias de las referencias) para no bloquear el trabajo, y se avisa debajo.
  // editor.masters.*.fill: al elegir un valor del listado se rellenan otros campos con sus columnas (Cliente → Sector).
  // Solo al elegir, nunca al abrir una referencia, y después se puede corregir a mano. Manda el
  // listado: los valores del dominio deben llamarse igual y, mientras alguno falte, se pone el texto del listado.
  const fillReset = [];
  // Pone un valor en un control. Un desplegable admite también uno que no esté entre sus opciones (guardado antes de
  // cambiar el dominio, o del listado maestro y aún sin dar de alta en él): se añade solo mientras está en uso.
  function setCtl(el, value) {
    const v = String(value ?? '');
    if (el.tagName === 'SELECT') {
      el.querySelectorAll('option[data-off]').forEach((o) => { if (o.value !== v) o.remove(); });
      if (v && ![...el.options].some((o) => o.value === v)) { const o = new Option(v, v); o.dataset.off = ''; el.add(o); }
    }
    el.value = v;
  }
  function masterFill(input, m, extra) {
    const byName = new Map([...extra].map(([n, x]) => [norm(n), x]));
    const outs = Object.entries(m.fill).map(([k, x]) => ({ ...x, el: form.elements[k], f: layer.fields[k], auto: '' })).filter((o) => o.el && o.f);
    // Con dominio se guarda el código del valor que se llama exactamente igual. Si aún no está, el texto del listado tal cual
    const match = (o, text) => String(o.f.domain?.codedValues?.find((c) => c.name.trim() === text)?.code ?? text);
    const say = (o, text) => {
      const box = o.el.closest('.form__f');
      box.querySelector('.combo__off')?.remove();
      if (text) box.insertAdjacentHTML('beforeend', `<small class="combo__off" role="status">${esc(text)}</small>`);
    };
    let last = norm(input.value);
    fillReset.push(() => { last = norm(input.value); outs.forEach((o) => { o.auto = ''; say(o, ''); }); });
    outs.forEach((o) => o.el.addEventListener('input', () => { o.auto = ''; say(o, ''); }));
    input.addEventListener('change', () => {
      const now = norm(input.value), row = byName.get(now);
      if (!row || now === last) return;
      last = now;
      outs.forEach((o) => {
        const text = row[o.field] || '', code = text && match(o, text), long = o.f.length && code.length > o.f.length, v = long ? '' : code, box = o.el.closest('.form__f');
        if (v) {
          if (o.el.value !== v) { setCtl(o.el, v); box.classList.add('is-auto'); }
          o.auto = v;
          say(o, '');
        } else {
          // Sin dato en el CRM: lo que puso el cliente anterior se quita; lo elegido a mano se respeta
          if (o.auto && o.el.value === o.auto) { o.el.value = ''; box.classList.remove('is-auto'); }
          o.auto = '';
          say(o, long ? `El CRM indica «${text}», pero no cabe en este campo (${o.f.length} caracteres). Complétalo a mano.` : `El CRM no indica este dato para el ${m.one} elegido. Complétalo a mano.`);
        }
      });
      tally();
    });
  }
  const masters = () => Object.entries(ed.masters || {}).forEach(async ([key, m]) => {
    const input = form.elements[key];
    if (!(input instanceof HTMLInputElement) || layer.fields[key]?.domain) return;
    try {
      const { values, extra } = await masterValues(m);
      if (!values.length) throw new Error('El listado está vacío');
      combo(input, values, { strict: m.strict !== false, noun: m.noun, one: m.one });
      if (m.fill) masterFill(input, m, extra);
    } catch (e) {
      console.warn(`Listado maestro de ${m.noun}: ${e.message}`);
      input.insertAdjacentHTML('afterend', `<small class="combo__off">No se ha podido leer el maestro de ${esc(m.noun)}. Escribe el nombre tal como figura en el CRM.</small>`);
    }
  });

  const item = () => data.items.find((r) => r.id === currentId) || null;

  // --- Ubicación sobre el mapa. saved: posición guardada de la referencia; next: la nueva, aún sin
  // guardar. En una referencia existente el mapa no cambia nada hasta que se pide «Cambiar la posición».
  const loc = { saved: null, next: null, moving: false };
  const locBox = $('#locmap');
  let locMap = null, Graphic = null;
  const cssRgb = (n) => { const h = getComputedStyle(document.documentElement).getPropertyValue(n).trim().replace('#', ''); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)); };
  function drawLoc() {
    if (!form.elements.lon) return;
    const it = item();
    $('#locState').textContent = !it
      ? (loc.next ? 'Nueva ubicación · se insertará al guardar' : 'Pulsa en el mapa para situar la nueva referencia')
      : loc.moving ? (loc.next ? 'Nueva posición · sustituirá a la actual al guardar' : 'Pulsa en el mapa para elegir la nueva posición')
        : loc.saved ? 'Posición actual · sin cambios' : 'Esta referencia aún no tiene ubicación';
    $('#locMove').hidden = !it || loc.moving;
    $('#locMove').textContent = loc.saved ? 'Cambiar la posición' : 'Situar en el mapa';
    $('#locCancel').hidden = !(it && loc.moving);
    form.elements.lon.readOnly = form.elements.lat.readOnly = Boolean(it) && !loc.moving;
    $('#loc').classList.toggle('is-moving', loc.moving);
    if (!locMap) return;
    const g = locMap.view.graphics, a = cssRgb('--c-accent'), b = cssRgb('--c-accent-2'), dark = [6, 10, 17];
    const point = (p) => ({ type: 'point', longitude: p[0], latitude: p[1] });
    g.removeAll();
    if (loc.saved && loc.next) g.add(new Graphic({ geometry: { type: 'polyline', paths: [[loc.saved, loc.next]], spatialReference: { wkid: 4326 } }, symbol: { type: 'simple-line', color: [...b, 0.8], width: 1.5, style: 'short-dash' } }));
    if (loc.saved) g.add(new Graphic({ geometry: point(loc.saved), symbol: { type: 'simple-marker', size: loc.next ? 12 : 17, color: [...a, loc.next ? 0.45 : 1], outline: { color: loc.next ? [...a, 0.9] : dark, width: 2 } } }));
    if (loc.next) g.add(new Graphic({ geometry: point(loc.next), symbol: { type: 'simple-marker', size: 19, color: [...b, 1], outline: { color: dark, width: 2.5 } } }));
  }
  const setNext = (lon, lat) => {
    loc.next = [lon, lat];
    form.elements.lon.value = lon.toFixed(6);
    form.elements.lat.value = lat.toFixed(6);
    dirty = true;
    drawLoc();
    tally();
  };
  // Al situar el punto se rellenan país, región, provincia y municipio consultando qué límite lo contiene
  // en las capas públicas de config.json → editor.locate. Es una consulta espacial a capas de entidades:
  // no usa el geocodificador y no consume créditos. Las capas son públicas, así que no viaja el token.
  const locLayers = (config.editor?.locate?.layers || []).filter((l) => l.itemId || l.url);
  const locUrls = new Map();
  const locUrl = async (l) => {
    const key = l.url || l.itemId;
    if (!locUrls.has(key)) {
      locUrls.set(key, l.url ? Promise.resolve(l.url) : fetch(`${String(config.arcgis.portalUrl).replace(/\/+$/, '')}/sharing/rest/content/items/${encodeURIComponent(l.itemId)}?f=json`)
        .then((r) => r.json()).then((it) => { if (!it.url) throw new Error('capa de límites no disponible'); return `${it.url.replace(/\/+$/, '')}/${l.layerIndex || 0}`; }));
    }
    return locUrls.get(key);
  };
  let locAsk = 0;
  const locSay = (text, kind) => { const n = $('#locFound'); if (!n) return; n.textContent = text; n.dataset.k = kind || ''; n.hidden = !text; };
  async function locFill(lon, lat) {
    if (!locLayers.length) return;
    const ask = ++locAsk;
    locSay('Buscando municipio…', 'busy');
    const hits = await Promise.all(locLayers.map(async (l) => {
      try {
        const q = new URLSearchParams({ f: 'json', geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
          outFields: [...new Set([...Object.values(l.fields || {}), ...Object.values(l.ifEmpty || {})])].join(',') || '*', returnGeometry: 'false', resultRecordCount: '1' });
        const res = await (await fetch(`${await locUrl(l)}/query?${q}`)).json();
        return { l, a: res.features?.[0]?.attributes || null };
      } catch { return { l, a: null }; }
    }));
    if (ask !== locAsk) return; // ya se ha pulsado en otro sitio
    const clean = (v) => String(v ?? '').split('/')[0].trim();
    const put = (name, value, onlyEmpty) => {
      const b = blocks.get(String(name).toLowerCase()), el = b && form.elements[b.ctl];
      if (!el || !value || (onlyEmpty && el.value.trim()) || el.value === value) return false;
      el.value = el.maxLength > 0 ? value.slice(0, el.maxLength) : value;
      el.closest('.form__f')?.classList.add('is-auto');
      return true;
    };
    const found = [];
    for (const { l, a } of hits) {
      if (!a) continue;
      for (const [name, src] of Object.entries(l.fields || {})) { const v = clean(a[src]); if (v) { put(name, v); found.push(v); } }
      for (const [name, src] of Object.entries(l.ifEmpty || {})) put(name, clean(a[src]), true);
      for (const [name, v] of Object.entries(l.values || {})) put(name, String(v));
    }
    if (!found.length) { locSay('Sin límites para este punto: rellena los campos a mano', 'warn'); return; }
    locSay(`${found.join(' · ')}`, 'ok');
    tally();
  }
  const lookAt = () => {
    const p = loc.next || loc.saved, ed = config.editor || {};
    locMap?.view.goTo(p ? { center: p, zoom: ed.pointZoom || 12 } : { center: ed.center || [-3.7, 40.2], zoom: ed.zoom || 5 }, { duration: 900 }).catch(() => {});
  };
  // El mapa es el componente <arcgis-map> del SDK (plantilla en editor.html). Sin SDK (modo demo)
  // quedan solo las casillas de longitud y latitud.
  async function mountMap() {
    if (!locBox || !window.$arcgis) return;
    const el = $('#tplLocMap').content.firstElementChild.cloneNode(true);
    el.setAttribute('basemap', config.editor?.basemap || 'dark-gray-vector');
    locBox.hidden = false;
    locBox.append(el);
    try {
      await Promise.race([customElements.whenDefined('arcgis-map'), new Promise((_, ko) => setTimeout(() => ko(new Error('El SDK no ha cargado el mapa')), 20000))]);
      await el.componentOnReady?.();
      await el.viewOnReady();
      [Graphic] = await window.$arcgis.import(['@arcgis/core/Graphic.js']);
      locMap = el;
      el.addEventListener('arcgisViewClick', (e) => { const p = e.detail?.mapPoint; if (loc.moving && p) { setNext(p.longitude, p.latitude); locFill(p.longitude, p.latitude); } });
      drawLoc();
      lookAt();
    } catch (e) {
      locBox.hidden = true;
      toast(`No se pudo abrir el mapa de ubicación: ${e.message}`, 'err');
    }
  }

  // Adjuntos ya guardados de la referencia (las láminas generadas del modo demo no cuentan).
  const stored = () => (item()?.files || item()?.media || []).filter((m) => !m.generated);
  const thumb = (kind, url, name) => (kind === 'video'
    ? `<video src="${esc(url)}#t=0.1" preload="metadata" muted playsinline></video><em class="mono">Vídeo</em>`
    : kind === 'pdf' ? `<span class="shot__doc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg><b class="mono">PDF</b><small>${esc(name || '')}</small></span>`
      : `<img src="${esc(url)}" alt="${esc(name || '')}">`);

  // Lo que dice la miniatura de algo en cola: avance de la optimización o de la subida, o el peso antes y después
  const shotSay = (q) => (q.sent ? 'Subido ✓' : q.up ? `Subiendo ${Math.round((q.p || 0) * 100)} %`
    : q.busy ? (q.kind === 'video' ? (q.p ? `Optimizando ${Math.round(q.p * 100)} %` : 'En espera…') : 'Optimizando…')
      : q.res?.changed ? `${bytes(q.res.before)} → ${bytes(q.res.after)}` : bytes(q.file.size));
  const CROP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2.5V17h14.5M2.5 7H17v14.5"/></svg>';
  const cuttable = (q) => q.kind === 'image' && !q.sent && !q.up && canCrop(q.orig);
  // Solo cambia el texto y la barra: repintar todo volvería a cargar los vídeos
  const shotTick = (q) => {
    const el = $(`#shots [data-q="${queue.indexOf(q)}"]`);
    if (!el) return;
    const say = $('.shot__opt', el);
    if (say) say.textContent = shotSay(q);
    $('.shot__bar', el).style.setProperty('--p', q.p || 0);
  };

  function shots() {
    const box = $('#shots');
    if (!box) return;
    const it = item();
    box.innerHTML = [
      ...stored().map((m) => `<div class="shot${gone.has(m.id) ? ' is-gone' : ''}" data-kind="${m.kind}" title="${esc(m.name || '')}">${thumb(m.kind, m.url, m.name)}<button type="button" data-gone="${esc(m.id)}" title="${gone.has(m.id) ? 'Conservar' : 'Eliminar'}">${gone.has(m.id) ? '↺' : '✕'}</button></div>`),
      ...queue.map((q, k) => `<div class="shot is-new${q.sent ? ' is-sent' : ''}${!q.sent && !q.busy && q.file.size > MAX_FILE ? ' is-heavy' : ''}" data-q="${k}" data-kind="${q.kind}" title="${esc(q.orig?.name || q.file.name)}">${thumb(q.kind, q.preview, q.file.name)}${q.kind !== 'pdf' || q.up || q.sent || q.file.size > MAX_FILE ? `<em class="mono shot__opt${q.res?.changed ? ' is-ok' : ''}">${shotSay(q)}</em>` : ''}<i class="shot__bar" style="--p:${q.busy || q.up ? q.p || 0 : 0}"></i>${q.sent ? '' : `<button type="button" data-unqueue="${k}" title="Quitar">✕</button>`}${cuttable(q) ? `<button type="button" class="shot__crop${q.crop ? ' is-on' : ''}" data-crop="${k}" aria-label="${q.crop ? 'Ajustar el recorte' : 'Recortar'}" title="${q.crop ? 'Recortada: pulsa para ajustarla' : 'Recortar'}">${CROP}</button>` : ''}</div>`),
    ].join('');
    const cuts = queue.filter(cuttable).length;
    $('#cropTip').hidden = !cuts;
    $('#cropTip span').textContent = cuts === 1 ? 'Recortar imagen' : `Recortar imágenes (${cuts})`;
  }

  function fill() {
    const it = item();
    for (const d of defs) {
      const input = form.elements[d.key];
      if (!input) continue;
      const v = !it ? '' : layer.fields[d.key].domain?.codedValues ? it.raw[d.key] : d.type === 'list' ? (d.key === 'technologies' ? it.techFull : it[d.key]).join(', ') : it[d.key];
      setCtl(input, v);
    }
    xStart = {};
    for (const f of extras) {
      const input = form.elements[xName(f)];
      if (!input) continue;
      const xv = it ? xValue(f, it.rawAttrs?.[f.name]) : '';
      // Un desplegable conserva el valor guardado aunque ya no esté entre sus opciones
      if (input.tagName === 'SELECT' && xv && ![...input.options].some((o) => o.value === xv)) input.add(new Option(xv, xv));
      input.value = xv;
      xStart[f.name] = input.value;
      // Referencia nueva: valor por defecto de la configuración (editor.defaults). No cuenta como valor de
      // partida, así que se guarda con el alta aunque no se toque.
      const preset = it ? undefined : config.editor?.defaults?.[f.name];
      if (preset !== undefined && preset !== null) {
        if (input.tagName === 'SELECT' && ![...input.options].some((o) => o.value === String(preset))) input.add(new Option(preset, preset));
        input.value = preset;
      }
    }
    if (form.elements.lon) {
      form.elements.lon.value = it && Number.isFinite(it.lon) ? it.lon : '';
      form.elements.lat.value = it && Number.isFinite(it.lat) ? it.lat : '';
      loc.saved = it && Number.isFinite(it.lon) && Number.isFinite(it.lat) ? [it.lon, it.lat] : null;
      loc.next = null;
      loc.moving = !it; // una referencia nueva se sitúa directamente; una existente, solo si se pide
    }
    queue.forEach(drop1);
    queue = [];
    optSay();
    gone = new Set();
    dirty = false;
    $('#kicker').textContent = it ? `Editando · registro ${it.id}` : 'Nueva referencia';
    $('#heading').innerHTML = it ? esc(it.title) : 'Nueva <span class="hl">referencia</span>';
    mark('locked');
    $$('.is-auto', form).forEach((n) => n.classList.remove('is-auto'));
    fillReset.forEach((f) => f());
    $$('.is-bad', form).forEach(unflag);
    autoUndo = [];
    if ($('#autoOut')) $('#autoOut').hidden = true;
    if (fbStep) $('#fbRes').hidden = true;
    locAsk += 1;
    if ($('#locFound')) $('#locFound').hidden = true;
    // Eliminar: solo la persona propietaria del servicio y con una referencia ya guardada
    $('#del').hidden = !(session.owner && it);
    showBy(it);
    const allowed = it ? layer.canUpdate : layer.canCreate;
    $('#readonly').hidden = allowed;
    $('#save').disabled = !allowed;
    shots();
    drawLoc();
    lookAt();
    tally();
    $$('button', list).forEach((b) => b.setAttribute('aria-current', String(b.dataset.id === String(currentId))));
  }

  function renderList() {
    const q = $('#eq').value.trim().toLowerCase();
    const rows = data.items
      .filter((r) => !q || `${r.title} ${r.client}`.toLowerCase().includes(q))
      .sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title));
    list.innerHTML = rows.map((r) => `
      <button type="button" data-id="${esc(r.id)}" aria-current="${r.id === currentId}">
        <strong>${esc(r.title)}</strong><span class="mono">${esc(r.client)}</span><em class="mono">${esc(r.year ?? '')}</em>
      </button>`).join('') || '<p class="mono" style="padding:16px 24px">Sin resultados.</p>';
  }

  const leave = () => !dirty || confirm('Hay cambios sin guardar. ¿Descartarlos?');
  const select = (id) => { if (leave()) { currentId = id; fill(); if (id === null) go(0); } };

  // --- Autocompletado («Atlas»). Solo escribe en campos vacíos y deja marcado lo que ha puesto.
  let autoUndo = [];
  const templates = ed.templates || [];
  const hasWord = (text, w) => new RegExp(`(^|[^a-z0-9])${norm(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(text);
  const today = () => new Date().toISOString().slice(0, 10);
  // plan: nombre de campo → valor (las listas se van sumando; en el resto manda el primero)
  const plan = () => {
    const m = new Map();
    return { m, add(name, v) {
      const k = String(name).toLowerCase();
      if (v === null || v === undefined || v === '' || !blocks.has(k)) return;
      if (Array.isArray(v)) m.set(k, [...new Set([...(Array.isArray(m.get(k)) ? m.get(k) : []), ...v])]);
      else if (!m.has(k)) m.set(k, v);
    } };
  };
  function apply(pl, source) {
    const filled = [];
    for (const [k, value] of pl.m) {
      const b = blocks.get(k), el = form.elements[b.ctl];
      if (!el || el.value !== '') continue;
      let v = value;
      const cv = b.field.domain?.codedValues;
      if (cv) {
        const hit = cv.find((c) => norm(c.name) === norm(v) || String(c.code) === String(v));
        if (!hit) continue;
        v = hit.code;
      } else if (/Date/.test(b.field.type)) v = typeof v === 'number' ? new Date(v).toISOString().slice(0, 10) : v === 'hoy' ? today() : v;
      else if (Array.isArray(v)) v = v.join(', ');
      // Al partir de otra referencia se copian las tecnologías, no sus versiones: son propias de cada proyecto
      if (verNames.has(k)) v = parts(v).map((x) => splitVer(x).name).join(`${sep} `);
      el.value = String(v);
      if (el.value === '') continue;
      el.closest('.form__f')?.classList.add('is-auto');
      autoUndo.push(el);
      filled.push(b.label);
    }
    const out = $('#autoOut');
    const left = (ed.review || []).map((n) => blocks.get(String(n).toLowerCase())).filter((b) => b && form.elements[b.ctl]?.value === '').map((b) => b.label);
    out.hidden = false;
    out.innerHTML = filled.length
      ? `<b>${esc(source)}</b> · ${filled.length} ${filled.length === 1 ? 'campo completado' : 'campos completados'}: ${esc(filled.slice(0, 8).join(', '))}${filled.length > 8 ? '…' : ''}.${left.length ? ` <span>Te queda por rellenar: ${esc(left.join(', '))}.</span>` : ''} <button type="button" id="autoUndo">Deshacer</button>`
      : `<b>${esc(source)}</b> · no había nada que completar: los campos que cubre ya tienen valor${templates.length ? '' : ' o no hay plantillas configuradas'}.`;
    if (filled.length) dirty = true;
    tally();
  }
  const fromTemplate = (pl, t) => Object.entries(t.values || {}).forEach(([k, v]) => pl.add(k, v));
  function fromText(text) {
    const t = norm(text), pl = plan();
    if (!t) return null;
    // 1. Valores de las listas cerradas que se mencionan tal cual («ArcGIS Enterprise», «Administración local»…)
    for (const [k, b] of blocks) {
      const hit = (b.field.domain?.codedValues || []).filter((c) => norm(c.name).length >= 5 && hasWord(t, c.name)).sort((x, y) => String(y.name).length - String(x.name).length)[0];
      if (hit) pl.add(k, hit.code);
    }
    // 2. Lo que ya se conoce por otras referencias: clientes, lugares y tecnologías
    const known = (key) => [...new Set(data.items.flatMap((r) => r[key] ?? []).filter(Boolean).map(String))].filter((v) => norm(v).length >= 4 && hasWord(t, v)).sort((x, y) => y.length - x.length);
    for (const key of ['client', 'region', 'city', 'country']) { const v = known(key)[0]; if (v && layer.fields[key]) pl.add(layer.fields[key].name, v); }
    for (const key of ['technologies', 'services']) { const v = known(key); if (v.length && layer.fields[key]) pl.add(layer.fields[key].name, v); }
    const year = (t.match(/\b(?:19|20)\d{2}\b/) || [])[0];
    if (year && layer.fields.year) pl.add(layer.fields.year.name, year);
    // 3. Plantillas cuyas palabras clave aparecen, de más a menos coincidencias
    const scored = templates.map((tp) => ({ tp, n: (tp.keywords || []).filter((w) => hasWord(t, w)).length })).filter((x) => x.n).sort((x, y) => y.n - x.n);
    scored.forEach((x) => fromTemplate(pl, x.tp));
    if (text.trim().length >= 60 && layer.fields.summary) pl.add(layer.fields.summary.name, text.trim().replace(/^./, (ch) => ch.toUpperCase()));
    return { pl, names: scored.map((x) => x.tp.name) };
  }
  const autoBox = $('#auto');
  if (autoBox) {
    autoBox.hidden = false;
    autoBox.innerHTML = `
      <button type="button" class="auto__toggle" id="autoToggle" aria-expanded="false" aria-controls="autoBody">
        <small>${esc(config.agent?.name || 'Atlas')} · Autocompletado</small>
        <span>Rellena lo previsible con una frase o una plantilla</span><i></i>
      </button>
      <div class="auto__body" id="autoBody" inert><div>
      <p class="auto__lede">Describe el proyecto en una frase o elige una plantilla: se rellena todo lo previsible y tú completas el resto. Nunca se pisa lo que ya esté escrito.</p>
      <div class="auto__ask">
        <input class="input" id="autoText" type="text" autocomplete="off" aria-label="Describe el proyecto" placeholder="${esc(ed.autoPlaceholder || 'Visor web de urbanismo para un ayuntamiento en ArcGIS Online')}">
        <button type="button" class="btn btn--small btn--accent" id="autoGo">Autocompletar <span>✦</span></button>
      </div>
      <div class="auto__row">
        ${templates.map((tp, k) => `<button type="button" class="chip" data-tpl="${k}" title="${esc(tp.hint || '')}">${esc(tp.name)}</button>`).join('')}
        <select class="select" id="autoFrom" aria-label="Partir de otra referencia"><option value="">Partir de una referencia parecida…</option></select>
      </div>
      <p class="auto__out" id="autoOut" hidden></p>
      </div></div>`;
    $('#autoToggle').addEventListener('click', () => {
      const open = !autoBox.classList.contains('is-open');
      autoBox.classList.toggle('is-open', open);
      $('#autoToggle').setAttribute('aria-expanded', String(open));
      $('#autoBody').inert = !open;
      if (open) setTimeout(() => $('#autoText').focus({ preventScroll: true }), 250);
    });
    const run = () => {
      const r = fromText($('#autoText').value);
      if (!r) { $('#autoText').focus(); return; }
      apply(r.pl, r.names.length ? `Plantilla ${r.names.join(' + ')}` : 'Sin plantilla: solo lo reconocido en el texto');
    };
    $('#autoGo').addEventListener('click', run);
    $('#autoText').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    autoBox.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-tpl]');
      if (chip) { const tp = templates[Number(chip.dataset.tpl)], pl = plan(); fromTemplate(pl, tp); apply(pl, `Plantilla ${tp.name}`); }
      if (e.target.closest('#autoUndo')) {
        autoUndo.forEach((el) => { el.value = ''; el.closest('.form__f')?.classList.remove('is-auto'); });
        autoUndo = [];
        $('#autoOut').hidden = true;
        tally();
      }
    });
    // Copia de otra referencia los campos genéricos (editor.copyFields): nunca nombre, cliente ni importes
    $('#autoFrom').addEventListener('change', (e) => {
      const from = data.items.find((r) => String(r.id) === e.target.value);
      e.target.value = '';
      if (!from) return;
      const pl = plan();
      (ed.copyFields || []).forEach((n) => { const key = Object.keys(from.rawAttrs || {}).find((k) => k.toLowerCase() === String(n).toLowerCase()); if (key) pl.add(n, from.rawAttrs[key]); });
      apply(pl, `Como «${from.title}»`);
    });
  }
  const autoSources = () => {
    const sel = $('#autoFrom');
    if (!sel) return;
    sel.innerHTML = '<option value="">Partir de una referencia parecida…</option>' + [...data.items].sort((a, b) => a.title.localeCompare(b.title))
      .map((r) => `<option value="${esc(r.id)}">${esc(r.title)}</option>`).join('');
  };

  // --- Eventos
  // Móvil: la lista es un panel lateral (CSS); se abre con el botón «Referencias» y se cierra al elegir
  const listOn = (on) => { document.body.classList.toggle('is-elist', on); $('#elistOpen').setAttribute('aria-expanded', String(on)); if (on) $('#eq').focus({ preventScroll: true }); };
  $('#elistOpen').addEventListener('click', () => listOn(true));
  [$('#elistX'), $('#elistVeil')].forEach((b) => b.addEventListener('click', () => listOn(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('is-elist')) listOn(false); });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (b) { listOn(false); select(data.items.find((r) => String(r.id) === b.dataset.id).id); }
  });
  $('#new').addEventListener('click', () => { listOn(false); select(null); form.elements.title?.focus(); });
  $('#discard').addEventListener('click', () => { if (leave()) fill(); });
  $('#eq').addEventListener('input', renderList);
  form.addEventListener('input', (e) => {
    if (e.target.matches?.('.multi__add')) return; // la casilla de «añadir otro» no es un dato
    dirty = true;
    e.target.closest?.('.form__f')?.classList.remove('is-auto');
    fbAuto(e.target);
    countSync(e.target);
    datesSync(e.target);
    tally();
  });
  $('#steps').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(Number(b.dataset.go)); });
  $('#prev').addEventListener('click', () => go(step - 1));
  $('#next').addEventListener('click', () => go(step + 1));

  // editor.fromDates: el año y la duración en meses se rellenan solos al cambiar la fecha de inicio o la de fin.
  // El año es el de la fecha indicada en `yearOf` (si falta, el de la otra); la duración, los meses entre ambas
  // (como poco 1). Después se pueden corregir a mano.
  function datesSync(target) {
    const D = config.editor?.fromDates;
    if (!D) return;
    const ctl = (name) => { const b = blocks.get(String(name || '').toLowerCase()); return b ? form.elements[b.ctl] : null; };
    const start = ctl(D.start), end = ctl(D.end);
    if (target !== start && target !== end) return;
    const time = (el) => { const t = el?.value ? Date.parse(el.value) : NaN; return Number.isFinite(t) ? t : null; };
    const s = time(start), e = time(end);
    const put = (name, value) => {
      const out = ctl(name);
      if (!out || value === null || out.value === String(value)) return;
      out.value = String(value);
      out.closest('.form__f')?.classList.add('is-auto');
    };
    const first = D.yearOf === 'start' ? s ?? e : e ?? s;
    put(D.year, first === null ? null : new Date(first).getUTCFullYear());
    put(D.months, s !== null && e !== null && e >= s ? Math.max(1, Math.round((e - s) / (30.4375 * 864e5))) : null);
  }
  // editor.countFrom: un campo numérico que se rellena solo con cuántos valores hay elegidos en otro
  // (personas en el equipo ← equipo). Se actualiza al cambiar la lista; después se puede corregir a mano.
  function countSync(target) {
    for (const [numName, listName] of Object.entries(config.editor?.countFrom || {})) {
      const src = blocks.get(String(listName).toLowerCase()), dst = blocks.get(String(numName).toLowerCase());
      if (!src || !dst || target.name !== src.ctl) continue;
      const out = form.elements[dst.ctl], n = parts(target.value).length;
      if (!out || out.value === (n ? String(n) : '')) continue;
      out.value = n ? String(n) : '';
      out.closest('.form__f')?.classList.add('is-auto');
    }
  }

  // --- Feedback del cliente
  const fbCodeNow = () => (fbStep ? String(form.elements[fbCode.ctl]?.value || '').trim() : '');
  const fbStCtl = () => (fbStep && fbState ? form.elements[fbState.ctl] : null);
  // La dirección sale del código y de config.json → feedback.publicUrl, así que se puede consultar siempre
  const fbUrlOf = (code) => {
    const base = fbCfg.publicUrl ? `${String(fbCfg.publicUrl).replace(/\/+$/, '')}/feedback.html` : new URL('feedback.html', location.href).href.split(/[?#]/)[0];
    // Junto al código viaja el nombre del cliente, para que la respuesta quede identificada también por él
    const client = String(form.elements.client?.value || item()?.client || '').trim();
    const q = new URLSearchParams({ [fbCfg.codeField || 'codigo']: code });
    if (client) q.set(fbCfg.fields?.client || 'cliente', client);
    return `${base}?${q.toString().replace(/\+/g, '%20')}`;
  };
  // ¿Está ya generado el enlace? Lo dice el estado: pendiente de recibir o recibido
  const fbIssued = () => { const v = fbStCtl()?.value; return Boolean(v) && (v === fbStateValue('sent') || v === fbStateValue('received')); };
  const fbSet = (value) => {
    const st = fbStCtl();
    if (!st || value === null || st.value === value) return false;
    st.value = value;
    st.dispatchEvent(new Event('change', { bubbles: true })); // refresca el desplegable
    return true;
  };
  // Con la nota, el comentario y el permiso rellenos a mano, el feedback se da por recibido
  const fbInputs = () => ['rating', 'comment', 'consent'].map((k) => blocks.get(String(fbCfg.fields?.[k] || '').toLowerCase())).filter(Boolean).map((b) => form.elements[b.ctl]).filter(Boolean);
  function fbAuto(target) {
    if (!fbStep || !fbState) return;
    const ins = fbInputs();
    if (ins.length < 3 || !ins.includes(target)) return;
    const full = ins.every((n) => { const v = String(n.value || '').trim(); return v && !/^pendiente/i.test(v); });
    if (full && fbSet(fbStateValue('received'))) {
      toast('Nota, comentario y permiso rellenos: el feedback pasa a «Recibido».');
    }
  }
  function fbSync() {
    if (!fbStep) return;
    const code = fbCodeNow(), saved = currentId !== null, issued = Boolean(code) && fbIssued();
    $('#fbMake').disabled = !code;
    $('#fbMake').hidden = issued;
    const pull = $('#fbPull');
    if (pull) pull.disabled = !code || !saved;
    // Consolidar: solo con el enlace ya generado y solo la persona propietaria del servicio (el servicio de
    // feedback es de solo altas: nadie más puede leer las respuestas). Para el resto, el paso 3 no existe.
    if (pull) pull.hidden = !issued;
    $('#fbbox').classList.toggle('is-off', !code);
    $('#fbOut').hidden = !issued;
    if (issued) $('#fbUrl').value = fbUrlOf(code);
    const st = fbStCtl();
    const label = st ? (fbState.field.domain?.codedValues?.find((c) => String(c.code) === st.value)?.name || st.value) : '';
    $('#fbSt').textContent = label || (fbState ? 'Sin estado' : '');
    $('#fbSt').dataset.k = /recibido/i.test(label) ? 'done' : /recibir/i.test(label) ? 'wait' : 'todo';
    // En qué paso está esta referencia: 1 generar, 2 enviado y a la espera, 3 recibido (todo hecho)
    const got = Boolean(st) && st.value === fbStateValue('received');
    const at = got ? 4 : issued ? 2 : 1;
    $$('#fbFlow > li').forEach((li, k) => {
      li.classList.toggle('is-done', k + 1 < at);
      li.classList.toggle('is-now', k + 1 === at);
      li.classList.toggle('is-ready', k === 2 && at === 2); // consolidar ya está disponible
    });
    $('#fbSay1').textContent = !code ? `Rellena antes el campo «${fbCode.label}» en el paso Identificación.`
      : issued ? `Enlace creado con el código ${code}.`
        : 'Crea la dirección de valoración con el código de esta referencia.';
    $('#fbSay2').textContent = got ? 'El cliente ya ha respondido. El enlace sigue aquí por si hay que reenviarlo.'
      : issued ? 'Copia el enlace y mándaselo. A la espera de su respuesta.'
        : 'Aquí quedará el enlace para copiarlo y mandárselo.';
    if (pull) $('#fbSay3').textContent = got ? 'Feedback recibido. Puedes volver a consolidar si llega otra respuesta.'
      : issued && !saved ? 'Guarda la referencia para poder traer su respuesta.'
        : 'Cuando el cliente responda, puedes consolidar el feedback desde este botón.';
  }
  const fbResult = (text, kind) => { const n = $('#fbRes'); n.textContent = text; n.dataset.k = kind; n.hidden = false; };
  if (fbStep) {
    // Generar el enlace deja el feedback en «pendiente de recibir». Si la referencia está guardada y sin
    // cambios pendientes, el estado se guarda en ese momento; si no, viaja con el resto al guardar.
    $('#fbMake').addEventListener('click', async () => {
      const code = fbCodeNow(), btn = $('#fbMake');
      if (!code) return;
      const next = fbStateValue('sent'), clean = currentId !== null && !dirty;
      if (!fbState || next === null) { $('#fbUrl').value = fbUrlOf(code); $('#fbOut').hidden = false; return; }
      if (!clean) {
        fbSet(next);
        dirty = true;
        tally();
        fbResult('Enlace generado. El estado «Pendiente de recibir» se guardará con el resto de cambios al pulsar Guardar.', 'warn');
        return;
      }
      btn.disabled = true;
      fbResult('Guardando el estado del feedback…', 'busy');
      try {
        const id = await saveReference({}, currentId, { [fbState.field.name]: next });
        data = await loadReferences({ fresh: true });
        currentId = data.items.find((r) => String(r.id) === String(id))?.id ?? null;
        renderList();
        fill();
        fbResult('Enlace generado y estado guardado: pendiente de recibir.', 'ok');
        toast('Enlace generado', 'ok');
      } catch (err) {
        fbResult(`No se pudo guardar el estado: ${err.message}`, 'err');
      } finally {
        fbSync();
      }
    });
    $('#fbCopy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('#fbUrl').value); toast('Enlace copiado', 'ok'); }
      catch { $('#fbUrl').select(); toast('Selecciona el enlace y cópialo a mano', 'err'); }
    });
    // Consolidar: busca en el servicio de feedback la respuesta más reciente con este código y pasa a la
    // referencia los campos que se llaman igual en los dos servicios; el estado queda en «recibido».
    $('#fbPull')?.addEventListener('click', async () => {
      const code = fbCodeNow(), btn = $('#fbPull');
      if (!code || currentId === null) return;
      if (dirty) { fbResult('Guarda o descarta los cambios pendientes antes de consolidar.', 'warn'); return; }
      btn.disabled = true;
      fbResult('Buscando el feedback de este código…', 'busy');
      try {
        const { record, count, fields, oid } = await feedbackFor(code);
        if (!record) { fbResult(`No hay ningún feedback registrado con el código ${code}. El cliente aún no ha respondido.`, 'warn'); return; }
        const skip = new Set([String(fbCfg.codeField || 'codigo').toLowerCase(), String(oid).toLowerCase(), String(fbCfg.fields?.client || 'cliente').toLowerCase()]);
        const extra = {}, moved = [];
        // Día en hora local (AAAA-MM-DD): una respuesta enviada a las 00:30 cuenta en su día, no en el anterior
        const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
        for (const f of fields) {
          const name = f.name.toLowerCase(), v = record[f.name];
          if (skip.has(name) || /^(globalid|creationdate|creator|editdate|editor)$/i.test(name) || v === null || v === undefined || v === '') continue;
          const target = (layer.all || []).find((x) => x.name.toLowerCase() === name && x.editable !== false);
          if (!target) continue;
          // Las fechas viajan como milisegundos; la referencia las guarda como día (AAAA-MM-DD)
          extra[target.name] = /Date/.test(f.type) && Number.isFinite(Number(v)) ? dayOf(Number(v)) : String(v);
          moved.push(target.alias || target.name);
        }
        // Fecha de autorización: el día en que el cliente autorizó usar los trabajos como referencia (la anota la página pública al enviar).
        // Si no lo autoriza, la fecha y el autor de la referencia se vacían.
        const fbF = { consent: 'cita_autorizada', consentDate: 'fecha_autorizacion', author: 'cita_autor', ...(fbCfg.fields || {}) };
        const consentKey = fields.find((x) => x.name.toLowerCase() === String(fbF.consent).toLowerCase())?.name;
        const dateTarget = (layer.all || []).find((x) => x.name.toLowerCase() === String(fbF.consentDate).toLowerCase() && x.editable !== false);
        if (consentKey && dateTarget) {
          const yes = /^s[ií]$/i.test(String(record[consentKey] ?? '').trim());
          // Orden de preferencia: la fecha que anotó la página al enviar, la fecha de alta del registro, hoy
          const own = fields.find((x) => x.name.toLowerCase() === String(fbF.consentDate).toLowerCase());
          const made = fields.find((x) => /^(creationdate|created_date|fecha_alta)$/i.test(x.name));
          const when = [own, made].map((x) => (x ? Number(record[x.name]) : NaN)).find((t) => Number.isFinite(t) && t > 0) ?? Date.now();
          const had = dateTarget.name in extra;
          extra[dateTarget.name] = yes ? dayOf(when) : '';
          if (yes && !had) moved.push(dateTarget.alias || dateTarget.name);
          // Sin autorización no puede quedar un autor de una respuesta anterior
          const authorTarget = (layer.all || []).find((x) => x.name.toLowerCase() === String(fbF.author).toLowerCase() && x.editable !== false);
          if (!yes && authorTarget) extra[authorTarget.name] = '';
        }
        if (!moved.length) { fbResult('Se ha encontrado la respuesta, pero no trae ningún campo que exista en el servicio de referencias.', 'warn'); return; }
        const done = fbStateValue('received');
        if (fbState && done !== null) extra[fbState.field.name] = done;
        const id = await saveReference({}, currentId, extra);
        data = await loadReferences({ fresh: true });
        currentId = data.items.find((r) => String(r.id) === String(id))?.id ?? null;
        renderList();
        fill();
        fbResult(`Feedback cargado correctamente en la referencia: ${moved.join(', ')}${count > 1 ? ` (había ${count} respuestas; se ha tomado la última)` : ''}.`, 'ok');
        toast('Feedback consolidado', 'ok');
      } catch (err) {
        fbResult(`No se pudo consolidar: ${err.message}`, 'err');
      } finally {
        fbSync();
      }
    });
  }
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

  if (form.elements.lon) {
    $('#locMove').addEventListener('click', () => { loc.moving = true; drawLoc(); });
    $('#locCancel').addEventListener('click', () => {
      loc.moving = false;
      loc.next = null;
      form.elements.lon.value = loc.saved ? loc.saved[0] : '';
      form.elements.lat.value = loc.saved ? loc.saved[1] : '';
      drawLoc();
      lookAt();
    });
    // También se puede escribir la posición a mano mientras se está situando o cambiando
    ['lon', 'lat'].forEach((k) => form.elements[k].addEventListener('input', () => {
      const lon = Number(form.elements.lon.value), lat = Number(form.elements.lat.value);
      loc.next = form.elements.lon.value !== '' && form.elements.lat.value !== '' && Number.isFinite(lon) && Number.isFinite(lat) ? [lon, lat] : null;
      drawLoc();
    }));
  }

  // --- Optimización de imágenes (js/imgopt.js) y vídeos (js/vidopt.js): al añadirlos se reducen a lo elegido; lo que se
  // sube al guardar es la versión optimizada (q.file). Cambiar las opciones rehace los que están en cola.
  // Los vídeos van de uno en uno (vidLine): cada uno ocupa el codificador del equipo. Quitarlo de la cola lo cancela.
  let vidLine = Promise.resolve();
  const prepareVideo = (q) => {
    q.ctl?.abort();
    q.file = q.orig; q.res = null; q.p = 0;
    const size = opt.on ? opt.video : 0;
    if (!size) { q.busy = false; q.ready = Promise.resolve(q.file); return; }
    const ctl = new AbortController();
    q.ctl = ctl;
    q.busy = true;
    const job = vidLine.then(() => (ctl.signal.aborted ? null : optimizeVideo(q.orig, { size, signal: ctl.signal, onProgress: (p) => { if (q.ctl === ctl) { q.p = p; shotTick(q); } } }))).catch(() => null);
    vidLine = job;
    q.ready = job.then((r) => {
      if (q.ctl !== ctl) return q.ready; // ya se pidió otra versión
      q.busy = false; q.p = 0;
      if (r) { q.res = r; q.file = r.file; if (r.changed) { URL.revokeObjectURL(q.preview); q.preview = URL.createObjectURL(r.file); } }
      if (queue.includes(q)) { shots(); optSay(); }
      return q.file;
    });
  };
  const prepare = (q) => {
    if (q.sent) return;
    if (q.kind === 'video') { prepareVideo(q); return; }
    if (q.kind !== 'image') { q.ready = Promise.resolve(q.file); return; }
    q.file = q.orig;
    q.res = null;
    const look = (file) => { if (q.seen !== file) { URL.revokeObjectURL(q.preview); q.preview = URL.createObjectURL(file); q.seen = file; } };
    q.ask = null;
    if (!opt.on && !q.crop) { q.busy = false; look(q.orig); q.ready = Promise.resolve(q.file); return; }
    q.busy = true;
    // Sin optimizar, el recorte conserva el tamaño y casi toda la calidad
    const ask = q.ask = { ...(opt.on ? { max: opt.max, quality: opt.quality } : { max: Infinity, quality: 0.95, lossless: true }), crop: q.crop };
    q.ready = optimizeImage(q.orig, ask).catch(() => null).then((r) => {
      if (q.ask !== ask) return q.ready; // ya se pidió otra versión
      // Si el recorte falla no se sube la imagen entera a escondidas: se quita y se avisa
      if (!r && q.crop) {
        if (queue.includes(q)) { drop1(queue.splice(queue.indexOf(q), 1)[0]); toast(`«${q.orig.name}» no se ha podido recortar y se ha quitado de la lista.`, 'err'); shots(); optSay(); tally(); }
        return q.file;
      }
      q.busy = false;
      if (r) { q.res = r; q.file = r.file; }
      look(q.crop ? q.file : q.orig);
      shots(); optSay();
      return q.file;
    });
  };
  function optSay() {
    const box = $('#optSay');
    if (!box) return;
    const all = queue.filter((q) => q.kind !== 'pdf' && !q.sent);
    const done = all.filter((q) => q.res?.changed), busy = all.filter((q) => q.busy);
    const saved = Math.max(0, done.reduce((s, q) => s + q.res.before - q.res.after, 0)), cut = all.some((q) => q.crop);
    // Vídeos que se suben tal cual por algo que conviene saber, y los que siguen pesando mucho
    const heavy = queue.filter((q) => !q.sent && !q.busy && q.file.size > MAX_FILE);
    const asIs = all.filter((q) => !heavy.includes(q)).filter((q) => q.kind === 'video' && q.res && !q.res.changed && q.res.why && !/ligero/.test(q.res.why)).map((q) => `«${q.orig.name}» se subirá tal cual: ${q.res.why}.`);
    const why = (q) => (q.kind === 'pdf' ? 'Redúcelo o divídelo antes de subirlo.'
      : q.kind === 'image' ? (opt.on ? 'Prueba con un ancho menor.' : 'Activa la optimización para reducirla.')
        : !opt.on || !opt.video ? 'Activa la optimización para reducirlo.'
          : q.res?.changed ? (opt.video > 720 ? 'Elige 720p o recorta el vídeo.' : 'Recorta el vídeo o súbelo en dos partes.')
            : `No se ha podido reducir: ${q.res?.why || 'formato que no se puede optimizar'}. Conviértelo a MP4 o recórtalo.`);
    $('#optWarn').hidden = !heavy.length;
    $('#optWarn').innerHTML = heavy.map((q) => `<li><b>«${esc(q.orig.name)}» pesa ${bytes(q.file.size)} y supera el límite.</b> ArcGIS puede rechazarlo. ${esc(why(q))}</li>`).join('');
    const clip = Math.round(fitSeconds(opt.video || 720) / 5) * 5, span = clip >= 60 ? `${Math.floor(clip / 60)} min${clip % 60 ? ` ${clip % 60} s` : ''}` : `${clip} segundos`;
    $('#optLim').textContent = opt.on && opt.video && canOptimize()
      ? `Los vídeos MP4 y MOV se reducen solos al añadirlos para no pasarse. A ${opt.video}p cabe cerca de ${span}; si alguno sigue pesando más, lo verás aquí antes de guardar.`
      : `Los vídeos se subirán con su peso original. Si alguno pasa de ${bytes(MAX_FILE)}, ArcGIS puede rechazarlo.`;
    box.textContent = [!opt.on ? `Las imágenes y los vídeos se subirán tal cual${cut ? ', con los recortes que has hecho' : ''}.`
      : busy.length ? (busy.some((q) => q.kind === 'video') ? 'Optimizando… Puedes seguir rellenando la ficha.' : 'Optimizando imágenes…')
        : done.length ? `${done.length} ${done.length === 1 ? 'optimizado' : 'optimizados'} · ${bytes(saved)} menos que subir.`
          : all.length ? (asIs.length || heavy.length ? '' : 'Ya eran ligeros: se subirán tal cual.') : 'Se aplicará a las imágenes y vídeos que añadas.', ...asIs].filter(Boolean).join(' ');
  }
  const enqueue = (files) => {
    const ok = [...files].map((file) => ({ file, orig: file, kind: mediaKind(file.type, file.name) })).filter((f) => f.kind);
    if (ok.length < files.length) toast('Solo se admiten imágenes, vídeos y PDF: el resto de ficheros se ha descartado.', 'err');
    ok.forEach((f) => { const q = { ...f, preview: URL.createObjectURL(f.file), seen: f.file, crop: null }; queue.push(q); prepare(q); });
    dirty = true;
    shots();
    optSay();
    tally();
  };
  if ($('#imgopt')) {
    $('#optOn').checked = opt.on;
    $('#optMax').value = String(opt.max);
    $('#optQ').value = String(opt.quality);
    $('#optV').value = String(opt.video);
    const sync = () => { $$('.imgopt__f', $('#imgopt')).forEach((f) => f.classList.toggle('is-off', !opt.on)); };
    const change = () => {
      const was = opt;
      opt = { on: $('#optOn').checked, max: Number($('#optMax').value), quality: Number($('#optQ').value), video: Number($('#optV').value) };
      // Solo se rehace lo que cambia: volver a codificar un vídeo cuesta
      const vids = was.on !== opt.on || was.video !== opt.video, imgs = was.on !== opt.on || was.max !== opt.max || was.quality !== opt.quality;
      saveImgOptions(opt);
      sync();
      queue.forEach((q) => { if (q.kind === 'video' ? vids : imgs) prepare(q); });
      shots();
      optSay();
    };
    ['optOn', 'optMax', 'optQ', 'optV'].forEach((id) => $(`#${id}`).addEventListener('change', change));
    sync();
    optSay();
  }
  // Recorte opcional (js/crop.js): se abre con todas las imágenes en cola, por la que se haya pulsado
  async function cropQueue(first) {
    const list = queue.filter(cuttable);
    if (!list.length) return;
    const got = await cropImages(list.map((q) => ({ file: q.orig, crop: q.crop })), Math.max(0, list.indexOf(first)));
    if (got) {
      list.forEach((q, i) => { if (JSON.stringify(got[i]) !== JSON.stringify(q.crop)) { q.crop = got[i]; prepare(q); } });
      dirty = true;
      shots(); optSay();
    }
    (first ? $(`#shots [data-crop="${queue.indexOf(first)}"]`) : $('#cropTip button'))?.focus({ preventScroll: true });
  }
  const drop = $('#drop');
  if (drop) {
    $('#cropTip button').addEventListener('click', () => cropQueue());
    $('#files').addEventListener('change', (e) => { enqueue(e.target.files); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => enqueue(e.dataTransfer.files));
    $('#shots').addEventListener('click', (e) => {
      const c = e.target.closest('[data-crop]');
      if (c) { cropQueue(queue[Number(c.dataset.crop)]); return; }
      const g = e.target.closest('[data-gone]'), u = e.target.closest('[data-unqueue]');
      if (g) { const id = stored().find((m) => String(m.id) === g.dataset.gone).id; gone.has(id) ? gone.delete(id) : gone.add(id); }
      if (u) drop1(queue.splice(Number(u.dataset.unqueue), 1)[0]);
      if (g || u) { dirty = true; shots(); optSay(); tally(); }
    });
  }

  // --- Eliminar una referencia (persona propietaria del servicio). Confirmación integrada: un diálogo con lo
  // que se va a borrar, que pide escribir ELIMINAR antes de habilitar el botón. No se puede deshacer.
  // --- Autor de la referencia (Creator): solo la persona propietaria del servicio lo ve y puede cambiarlo.
  // ArcGIS no deja editarlo: data.js desactiva un momento el control de editores, lo cambia y lo reactiva.
  const names = new Map();
  const userOf = (it) => (it ? stamps(it).creator : '');
  const nameOf = (u) => names.get(u) || u || 'Sin registrar';
  async function showBy(it) {
    const box = $('#by');
    box.hidden = !(session.owner && it);
    if (box.hidden) return;
    const u = userOf(it);
    $('#byName').textContent = nameOf(u);
    if (u && !names.has(u)) {
      const got = await auth.fullNames([u]).catch(() => new Map());
      got.forEach((v, k) => names.set(k, v));
      if (item() === it) $('#byName').textContent = nameOf(u);
    }
  }
  if (session.owner) {
    trackingOff().then((off) => { $('#trackOff').hidden = !off; }).catch(() => {});
    $('#trackFix').addEventListener('click', async () => {
      const b = $('#trackFix');
      b.disabled = true;
      try { await restoreTracking(); $('#trackOff').hidden = true; toast('Control de editores reactivado', 'ok'); }
      catch (ex) { toast(`No se pudo reactivar: ${ex.message}`, 'err'); }
      finally { b.disabled = false; }
    });
  }
  const byDlg = document.createElement('dialog');
  byDlg.className = 'del by__dlg';
  byDlg.setAttribute('aria-labelledby', 'byTitle');
  document.body.append(byDlg);
  $('#byEdit').addEventListener('click', async () => {
    const it = item();
    if (!it || !session.owner) return;
    if (dirty) { toast('Guarda o descarta los cambios pendientes antes de cambiar el autor', 'err'); return; }
    // Miembros del grupo de gestión (el que da acceso al Editor), más quien ya aparece como autor o editor
    // de alguna referencia y la sesión actual
    const team = await auth.groupMembers(config.arcgis.editorsGroupId);
    const users = [...new Set([...team, ...data.items.flatMap((r) => [stamps(r).creator, stamps(r).editor]), session.user?.username].filter(Boolean))];
    const got = await auth.fullNames(users.filter((u) => !names.has(u))).catch(() => new Map());
    got.forEach((v, k) => names.set(k, v));
    const now = userOf(it);
    const opts = users.filter((u) => u !== now).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
    byDlg.innerHTML = `
      <form method="dialog" class="del__box">
        <span class="del__ico by__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 8h5M18.5 5.5 21 8l-2.5 2.5"/></svg></span>
        <p class="eyebrow">Cambiar autor · registro ${esc(it.id)}</p>
        <h2 id="byTitle">${esc(it.title)}</h2>
        <p class="del__sub">Ahora: <b>${esc(nameOf(now))}</b>${now && nameOf(now) !== now ? ` <span class="mono">(${esc(now)})</span>` : ''}</p>
        <label class="del__type"><span class="mono">Pasa a</span>
          <select class="input" name="to">${opts.map((u) => `<option value="${esc(u)}">${esc(nameOf(u))}${nameOf(u) !== u ? ` · ${esc(u)}` : ''}</option>`).join('')}<option value="">Otro usuario de ArcGIS…</option></select></label>
        <label class="del__type" data-other hidden><span class="mono">Nombre de usuario de ArcGIS</span>
          <input class="input" name="other" autocomplete="off" spellcheck="false" placeholder="nombre.apellido_org"></label>
        <ul class="del__what by__what">
          <li>Desde ahora la referencia cuenta como suya en Mis referencias, sus niveles y la clasificación.</li>
          <li>Para cambiarlo, el control de editores del servicio se desactiva unos segundos y vuelve a activarse solo.</li>
          <li>Mientras tanto, lo que guarde otra persona no queda registrado con su nombre.</li>
        </ul>
        <p class="del__err" role="alert" hidden></p>
        <div class="del__foot">
          <button class="btn btn--small btn--ghost" value="cancel" type="submit">Cancelar</button>
          <button class="btn btn--small btn--accent" type="button" data-go>Cambiar autor</button>
        </div>
      </form>`;
    const sel = byDlg.querySelector('[name="to"]'), other = byDlg.querySelector('[name="other"]'), otherBox = byDlg.querySelector('[data-other]');
    const goBtn = byDlg.querySelector('[data-go]'), err = byDlg.querySelector('.del__err');
    const pick = () => { otherBox.hidden = sel.value !== ''; if (!otherBox.hidden) other.focus(); };
    sel.addEventListener('change', pick);
    pick();
    goBtn.addEventListener('click', async () => {
      const to = (sel.value || other.value).trim();
      if (!to) { err.textContent = 'Escribe el nombre de usuario de ArcGIS.'; err.hidden = false; return; }
      if (to === now) { err.textContent = 'Esa persona ya es la autora.'; err.hidden = false; return; }
      goBtn.disabled = true;
      goBtn.textContent = 'Cambiando…';
      err.hidden = true;
      try {
        await reassignCreator(it.id, to);
        byDlg.close();
        data = await loadReferences({ fresh: true });
        renderList();
        fill();
        toast(`Autor cambiado: ${nameOf(to)}`, 'ok');
      } catch (ex) {
        err.textContent = `No se pudo cambiar: ${ex.message}`;
        err.hidden = false;
        goBtn.disabled = false;
        goBtn.textContent = 'Cambiar autor';
        trackingOff().then((off) => { $('#trackOff').hidden = !off; }).catch(() => {});
      }
    });
    byDlg.showModal();
  });

  const delDlg = document.createElement('dialog');
  delDlg.className = 'del';
  delDlg.setAttribute('aria-labelledby', 'delTitle');
  document.body.append(delDlg);
  $('#del').addEventListener('click', () => {
    const it = item();
    if (!it || !session.owner) return;
    const media = (it.images?.length || 0) + (it.videos?.length || 0);
    delDlg.innerHTML = `
      <form method="dialog" class="del__box">
        <span class="del__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7M10 11v6M14 11v6"/></svg></span>
        <p class="eyebrow">Eliminar referencia · registro ${esc(it.id)}</p>
        <h2 id="delTitle">${esc(it.title)}</h2>
        <p class="del__sub">${esc([it.client, it.year].filter(Boolean).join(' · '))}</p>
        <ul class="del__what">
          <li>Se borra la referencia del servicio${media ? ` junto con sus <b>${media}</b> ${media === 1 ? 'adjunto' : 'adjuntos'}` : ''}.</li>
          <li>Deja de verse en Referencias, Mis referencias, Insights y el Atlas.</li>
          <li>Las valoraciones del cliente guardadas en el servicio de feedback se conservan.</li>
          <li><b>No se puede deshacer.</b></li>
        </ul>
        <label class="del__type"><span class="mono">Escribe ELIMINAR para confirmar</span>
          <input class="input" name="sure" autocomplete="off" spellcheck="false" aria-describedby="delTitle"></label>
        <p class="del__err" role="alert" hidden></p>
        <div class="del__foot">
          <button class="btn btn--small btn--ghost" value="cancel" type="submit">Cancelar</button>
          <button class="btn btn--small btn--danger" type="button" data-go disabled>Eliminar definitivamente</button>
        </div>
      </form>`;
    const sure = delDlg.querySelector('[name="sure"]'), goBtn = delDlg.querySelector('[data-go]'), err = delDlg.querySelector('.del__err');
    sure.addEventListener('input', () => { goBtn.disabled = sure.value.trim().toUpperCase() !== 'ELIMINAR'; });
    goBtn.addEventListener('click', async () => {
      goBtn.disabled = true;
      sure.disabled = true;
      goBtn.textContent = 'Eliminando…';
      err.hidden = true;
      try {
        await deleteReference(it.id);
        delDlg.close();
        dirty = false;
        data = await loadReferences({ fresh: true });
        currentId = null;
        renderList();
        suggestions();
        autoSources();
        fill();
        go(0);
        toast(`Referencia eliminada: ${it.title}`, 'ok');
      } catch (ex) {
        err.textContent = `No se pudo eliminar: ${ex.message}`;
        err.hidden = false;
        goBtn.textContent = 'Eliminar definitivamente';
        sure.disabled = false;
        goBtn.disabled = sure.value.trim().toUpperCase() !== 'ELIMINAR';
      }
    });
    delDlg.showModal();
    sure.focus();
  });

  // Aviso de un campo obligatorio o mal escrito, debajo del propio campo. Se quita en cuanto se corrige.
  const unflag = (box) => {
    if (!box?.classList.contains('is-bad')) return;
    box.classList.remove('is-bad');
    $('.form__err', box)?.remove();
    $$('[aria-invalid]', box).forEach((el) => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  };
  function flag(el) {
    $$('.is-bad', form).forEach(unflag);
    const box = el.closest('.form__f');
    if (!box) { el.reportValidity(); return; }
    const name = [...blocks.values()].find((b) => b.ctl === el.name)?.label || 'Este campo', v = el.validity;
    const say = v.valueMissing ? `«${name}» es obligatorio. Rellénalo para guardar.`
      : v.typeMismatch && el.type === 'url' ? 'No parece un enlace completo. Tiene que empezar por https://' : el.validationMessage;
    box.classList.add('is-bad');
    box.insertAdjacentHTML('beforeend', `<p class="form__err" id="formErr" role="alert"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16.2v.2"/></svg>${esc(say)}</p>`);
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', 'formErr');
    mark('error', 'Revisa el campo marcado');
    el.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  form.addEventListener('input', (e) => { const box = e.target.closest?.('.form__f'); if (box && e.target.validity?.valid) unflag(box); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // Si falta algo obligatorio, se abre el paso donde está antes de avisar
    const bad = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
    if (bad) { go(stepOf(bad)); flag(bad); return; }
    const values = Object.fromEntries(new FormData(form));
    delete values.files;
    // Campos adicionales de la capa: solo los que se han tocado
    const extra = {};
    for (const f of extras) {
      const v = values[xName(f)];
      delete values[xName(f)];
      if (v !== undefined && v !== xStart[f.name]) extra[f.name] = v;
    }
    const save = $('#save');
    save.disabled = true;
    let savedId = null;
    try {
      mark('saving');
      const id = savedId = await saveReference(values, currentId, extra);
      await removeImages(id, [...gone]);
      const todo = queue.filter((q) => !q.sent);
      for (const [k, q] of todo.entries()) {
        const nth = todo.length > 1 ? `${k + 1} de ${todo.length}` : '';
        if (q.busy) mark('saving', q.kind === 'video' ? `Optimizando vídeo ${nth}…` : 'Optimizando…');
        const file = await q.ready;
        if (!queue.includes(q)) continue; // se ha quitado mientras tanto
        q.up = true; q.p = 0;
        mark('saving', `Subiendo ${nth}…`);
        try { await addImage(id, file, (p) => { q.p = p; shotTick(q); }); } catch (err) { throw new Error(`«${q.orig.name}» no se ha podido subir: ${err.message}`); } finally { q.up = false; q.p = 0; }
        q.sent = true;
        shots();
      }
      data = await loadReferences({ fresh: true });
      currentId = data.items.find((r) => String(r.id) === String(id))?.id ?? null;
      renderList();
      suggestions();
      autoSources();
      fill();
      mark('saved');
    } catch (err) {
      mark('error', savedId !== null ? 'Falta subir adjuntos' : '');
      // Los datos ya están guardados y solo ha fallado un adjunto: se sigue con esa misma referencia, para que volver a
      // guardar suba lo que falta y no dé de alta otra
      if (savedId !== null) {
        const fresh = await loadReferences({ fresh: true }).catch(() => null);
        if (fresh) data = fresh;
        currentId = data.items.find((r) => String(r.id) === String(savedId))?.id ?? savedId;
        queue = queue.filter((q) => { if (q.sent && fresh) drop1(q); return !(q.sent && fresh); });
        gone = new Set([...gone].filter((g) => stored().some((m) => m.id === g)));
        $('#kicker').textContent = `Editando · registro ${currentId}`;
        renderList();
        shots(); optSay();
        toast(`Los datos se han guardado, pero ${err.message}. Pulsa Guardar para reintentarlo.`, 'err');
      } else toast(err.message, 'err');
    } finally {
      save.disabled = false;
    }
  });

  renderList();
  suggestions();
  masters();
  autoSources();
  // Llegada desde Insights, Mis referencias o las notificaciones: editor.html#ref=<id> abre esa referencia;
  // &paso=feedback, en su paso de feedback. También estando ya en el Editor (la campana cambia solo el #).
  const arrive = (first) => {
    const want = new URLSearchParams(location.hash.slice(1));
    const asked = want.has('ref') ? data.items.find((r) => String(r.id) === want.get('ref')) : null;
    if (!first && !asked) return;
    if (!first && asked && !leave()) { history.replaceState(null, '', location.pathname + location.search); return; }
    if (asked) currentId = asked.id;
    fill();
    go(asked && want.get('paso') === 'feedback' && fbStep ? steps.indexOf(fbStep) : 0);
    if (asked) {
      history.replaceState(null, '', location.pathname + location.search);
      $('#elist [aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
      if (!first) toast(`Editando «${asked.title}»`, 'ok');
    }
  };
  arrive(true);
  addEventListener('hashchange', () => arrive(false));
}
