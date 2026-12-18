// Página pública de valoración: el cliente llega con un enlace que lleva el código de la referencia
// (?codigo=…), puntúa y comenta. La respuesta se da de alta en un servicio aparte (config.json →
// feedback.itemId) que es público pero SOLO admite altas: no se puede consultar ni modificar.
// No se lee nada del servicio de referencias; la unión posterior se hace por el campo código, desde el Editor.
import { boot, $, $$, toast } from './app.js';
import { ParticleField } from './particles.js';

const { config } = await boot();
new ParticleField($('#field'), { mode: 'flow', max: 220, density: 0.0002 });

const fb = config.feedback || {};
const F = { code: fb.codeField || 'codigo', rating: 'satisfaccion', comment: 'cita_cliente', consent: 'cita_autorizada', author: 'cita_autor', consentDate: 'fecha_autorizacion', sentDate: 'fecha_registro_feedback', client: 'cliente', ...(fb.fields || {}) };
const show = (id) => ['fbAsk', 'fbDone', 'fbBad'].forEach((s) => { $(`#${s}`).hidden = s !== id; });
const bad = (text) => { if (text) $('#fbBadSay').textContent = text; show('fbBad'); };

// El código viaja en la dirección; solo se aceptan letras, números y separadores habituales
const code = (new URLSearchParams(location.search).get(F.code) || '').trim();
// El nombre del cliente viaja junto al código; se guarda tal cual, sin caracteres de control
const client = (new URLSearchParams(location.search).get(F.client) || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const post = async (url, params) => {
  const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ f: 'json', ...params }) });
  if (!r.ok) throw new Error(`El servicio respondió ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error([j.error.message, ...(j.error.details || [])].filter(Boolean).join(' · ') || 'El servicio rechazó la petición');
  return j;
};

let layerUrl = '', fields = new Map();
async function prepare() {
  if (!fb.itemId) throw new Error('Falta feedback.itemId en config.json');
  const portal = config.arcgis.portalUrl.replace(/\/+$/, '');
  const item = await post(`${portal}/sharing/rest/content/items/${encodeURIComponent(fb.itemId)}`, {});
  if (!item.url) throw new Error('El elemento de feedback no es un servicio de entidades');
  const base = item.url.replace(/\/+$/, '');
  layerUrl = /\/\d+$/.test(base) ? base : `${base}/${fb.layerIndex ?? 0}`;
  const info = await post(layerUrl, {});
  fields = new Map((info.fields || []).map((f) => [f.name.toLowerCase(), f]));
  if (!fields.has(F.code.toLowerCase()) || !fields.has(F.rating.toLowerCase())) throw new Error('El servicio de feedback no tiene los campos esperados');
}

if (!code || !/^[\w.\-/ ]{1,40}$/.test(code)) bad();
else {
  try {
    await prepare();
    const maxCode = fields.get(F.code.toLowerCase()).length;
    if (maxCode && code.length > maxCode) throw new Error('code');
    start();
  } catch (e) {
    bad(e.message === 'code' ? undefined : 'Ahora mismo no podemos recoger tu valoración. Inténtalo de nuevo en unos minutos.');
    if (e.message !== 'code') console.warn(e);
  }
}

function start() {
  const form = $('#fbForm'), scale = $('#fbScale'), comment = $('#fbComment'), say = $('#fbSay');
  scale.innerHTML = Array.from({ length: 11 }, (_, n) => `<label class="fb__n"><input type="radio" name="rating" value="${n}"><span>${n}</span></label>`).join('');
  const paint = () => { const v = Number(form.elements.rating.value); $$('.fb__n', scale).forEach((l, n) => l.classList.toggle('is-under', form.elements.rating.value !== '' && n < v)); };
  scale.addEventListener('change', paint);

  const cf = fields.get(F.comment.toLowerCase());
  $('#fbComment').closest('.form__f').hidden = !cf;
  if (cf?.length) {
    comment.maxLength = cf.length;
    const left = () => { $('#fbLeft').textContent = `${comment.value.length} / ${cf.length}`; };
    comment.addEventListener('input', left);
    left();
  }
  $('#fbConsentBox').hidden = !fields.has(F.consent.toLowerCase());
  // El permiso es para usar los trabajos como referencia demostrable: no depende de que haya comentario.
  // Quién lo autoriza se pide solo al decir que sí, y solo si el servicio de feedback tiene ese campo
  const af = fields.get(String(F.author).toLowerCase()), author = $('#fbAuthor');
  if (af?.length) author.maxLength = af.length;
  const consent = () => {
    $('#fbAuthorBox').hidden = !af || form.elements.consent.value !== 'Sí';
  };
  $('#fbConsentBox').addEventListener('change', consent);
  consent();
  show('fbAsk');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.elements.rating.value === '') { say.textContent = 'Elige una nota de 0 a 10'; scale.querySelector('input').focus(); return; }
    const attributes = { [fields.get(F.code.toLowerCase()).name]: code, [fields.get(F.rating.toLowerCase()).name]: Number(form.elements.rating.value) };
    const text = comment.value.trim();
    if (cf && text) attributes[cf.name] = text;
    const clf = fields.get(String(F.client).toLowerCase());
    if (clf && client) attributes[clf.name] = clf.length ? client.slice(0, clf.length) : client;
    const yn = form.elements.consent.value;
    if (fields.has(F.consent.toLowerCase())) attributes[fields.get(F.consent.toLowerCase()).name] = yn || 'Pendiente'; // sin contestar no es un no
    if (af && yn === 'Sí' && author.value.trim()) attributes[af.name] = author.value.trim();
    // Cuándo se envió la valoración: siempre, autorice o no el uso como referencia (si el servicio tiene el campo)
    const now = Date.now(), sf = fields.get(String(F.sentDate).toLowerCase());
    if (sf) attributes[sf.name] = now;
    // Cuándo lo autorizó: el momento del envío, solo si la autoriza (si el servicio tiene el campo)
    const df = fields.get(String(F.consentDate).toLowerCase());
    if (df && yn === 'Sí') attributes[df.name] = now;
    if (af && yn === 'Sí' && !author.value.trim()) { say.textContent = 'Indica el nombre y cargo de quien lo autoriza'; author.focus(); return; }
    const btn = $('#fbSend');
    btn.disabled = true;
    say.textContent = 'Enviando…';
    try {
      const j = await post(`${layerUrl}/addFeatures`, { features: JSON.stringify([{ attributes }]) });
      const res = j.addResults?.[0];
      if (!res?.success) throw new Error(res?.error?.description || 'El servicio rechazó la valoración');
      show('fbDone');
      scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      say.textContent = '';
      btn.disabled = false;
      toast(`No se pudo enviar: ${err.message}`, 'err');
    }
  });
}
