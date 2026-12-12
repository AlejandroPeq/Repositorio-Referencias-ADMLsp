// Autenticación OAuth 2.0 con el SDK de ArcGIS Maps para JavaScript.
// El SDK solo se descarga cuando hace falta (página privada o sesión ya iniciada),
// de modo que las páginas públicas siguen siendo ligeras.
import { getConfig } from './config.js';

const FLAG = 'refs.session';
const DEMO = 'refs.demo';

// owner: la persona que ha iniciado sesión es la propietaria del servicio principal (Insights).
// editor: además de la propietaria, quien pertenece al grupo de edición (arcgis.editorsGroupId) — Editor.
// insights: la propietaria o quien pertenece al grupo de Insights (arcgis.insightsGroupId) — Insights.
const state = { configured: false, signedIn: false, demo: false, owner: false, editor: false, insights: false, user: null };
let esriId = null;
let credential = null;
// Quien quiera empezar a pedir datos en cuanto haya token (antes de leer el perfil y los grupos): app.js → boot({ prefetch })
let tokenHook = null;
let sharingUrl = '';

// Desde la versión 5 el SDK se sirve como módulo y expone $arcgis.import() para cargar piezas sueltas.
function loadSdk(version) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.type = 'module';
    s.src = `https://js.arcgis.com/${version}/`;
    s.onload = () => window.$arcgis
      .import(['@arcgis/core/identity/OAuthInfo.js', '@arcgis/core/identity/IdentityManager.js'])
      .then(([OAuthInfo, id]) => resolve({ OAuthInfo, id }), reject);
    s.onerror = () => reject(new Error('No se pudo cargar el SDK de ArcGIS'));
    document.head.append(s);
  });
}

async function ensureSdk() {
  if (esriId) return esriId;
  const { arcgis } = await getConfig();
  const portalUrl = arcgis.portalUrl.replace(/\/+$/, '');
  sharingUrl = `${portalUrl}/sharing`;
  const { OAuthInfo, id } = await loadSdk(arcgis.sdkVersion);
  id.registerOAuthInfos([new OAuthInfo({ appId: arcgis.oauthAppId, portalUrl, popup: false })]);
  esriId = id;
  return id;
}

async function describeUser(cred) {
  const user = { username: cred.userId, fullName: cred.userId, groups: [] };
  try {
    const body = new URLSearchParams({ f: 'json', token: cred.token });
    const r = await fetch(`${sharingUrl}/rest/community/self`, { method: 'POST', body });
    const j = await r.json();
    if (j.fullName) user.fullName = j.fullName;
    user.groups = (j.groups || []).map((g) => g.id); // grupos a los que pertenece, privados incluidos
    // La foto llega en segundo plano: la página no la espera (la cabecera la coloca cuando está)
    if (j.thumbnail) user.photo = avatar(cred, j.thumbnail).then((src) => { user.thumbnail = src; return src; });
  } catch { /* el nombre completo y la foto son opcionales */ }
  return user;
}

// La foto de perfil se pide por POST para que el token no viaje en la dirección de la imagen.
// Peticiones auxiliares (nombres y fotos): nunca esperan más de unos segundos; si fallan, la página sigue sin ellas
const quick = (url, body, ms = 8000) => {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { method: 'POST', body, signal: ctl.signal }).finally(() => clearTimeout(t));
};

async function avatar(cred, file, user = cred.userId) {
  try {
    const url = `${sharingUrl}/rest/community/users/${encodeURIComponent(user)}/info/${file.split('/').map(encodeURIComponent).join('/')}`;
    const r = await quick(url, new URLSearchParams({ token: cred.token }));
    if (!r.ok) return '';
    const blob = await r.blob();
    return /^image\//.test(blob.type) ? URL.createObjectURL(blob) : '';
  } catch { return ''; }
}

// Descripción de un elemento del portal, pedida una sola vez por página (por POST, con el token): la usan
// la comprobación de propietario y la carga de la capa (js/data.js), que así no repite la petición.
const itemCache = new Map();
function itemJson(id) {
  if (!itemCache.has(id)) {
    itemCache.set(id, fetch(`${sharingUrl}/rest/content/items/${encodeURIComponent(id)}`, { method: 'POST', body: new URLSearchParams({ f: 'json', token: credential.token }) })
      .then((r) => r.json())
      .catch((e) => { itemCache.delete(id); throw e; }));
  }
  return itemCache.get(id);
}

// Propietario del servicio principal: la capa editable o, si no hay, la pública.
async function ownsService(cred, cfg) {
  const id = cfg.arcgis.editItemId || cfg.arcgis.itemId;
  if (!id) return false;
  try {
    const j = await itemJson(id);
    return Boolean(j.owner) && j.owner === cred.userId;
  } catch { return false; }
}

/**
 * Resuelve el estado de sesión.
 * @param {boolean} force  true en páginas privadas: carga el SDK aunque no haya sesión previa.
 */
async function init(force = false) {
  const cfg = await getConfig();
  state.configured = Boolean(cfg.arcgis.oauthAppId);

  if (!state.configured) {
    if (cfg.demo?.enabled && sessionStorage.getItem(DEMO)) {
      Object.assign(state, { signedIn: true, demo: true, owner: true, editor: true, insights: true, user: { username: 'demo', fullName: 'Modo demo' } });
    }
    return state;
  }

  const returning = /[?&]code=/.test(location.search) || /access_token=/.test(location.hash);
  if (!force && !returning && !sessionStorage.getItem(FLAG)) return state;

  try {
    const id = await ensureSdk();
    credential = await id.checkSignInStatus(sharingUrl);
    sessionStorage.setItem(FLAG, '1');
    try { tokenHook?.(); } catch { /* adelantar datos es opcional */ }
    const [user, owner] = await Promise.all([describeUser(credential), ownsService(credential, cfg)]);
    const inGroup = (id) => Boolean(id && user.groups.includes(id));
    Object.assign(state, { signedIn: true, owner, editor: owner || inGroup(cfg.arcgis.editorsGroupId), insights: owner || inGroup(cfg.arcgis.insightsGroupId), user });
  } catch {
    sessionStorage.removeItem(FLAG);
  }
  return state;
}

/** Redirige a la pantalla de inicio de sesión de ArcGIS y vuelve a esta misma página. */
async function signIn() {
  const id = await ensureSdk();
  sessionStorage.setItem(FLAG, '1');
  credential = await id.getCredential(sharingUrl);
  location.reload();
}

function signOut() {
  sessionStorage.removeItem(FLAG);
  sessionStorage.removeItem(DEMO);
  esriId?.destroyCredentials();
  location.reload();
}

function enterDemo() {
  sessionStorage.setItem(DEMO, '1');
  location.reload();
}

// Nombre completo de las cuentas de ArcGIS (por ejemplo, las del campo Creator), por POST con el token.
// Las que no se pueden consultar se quedan con su nombre de usuario.
const names = new Map();
async function fullNames(usernames = []) {
  const want = [...new Set(usernames.filter(Boolean))].filter((u) => !names.has(u));
  if (credential && sharingUrl) {
    await Promise.all(want.map(async (u) => {
      try {
        const r = await quick(`${sharingUrl}/rest/community/users/${encodeURIComponent(u)}`, new URLSearchParams({ f: 'json', token: credential.token }));
        const j = await r.json();
        names.set(u, j.fullName || u);
        if (j.thumbnail) thumbFiles.set(u, j.thumbnail);
      } catch { names.set(u, u); }
    }));
  }
  return new Map(usernames.filter(Boolean).map((u) => [u, names.get(u) || u]));
}

// Miembros de un grupo del portal (propietario, administradores y usuarios), por POST con el token.
// Solo se ven los de un grupo al que se pertenece o que se administra; si no, lista vacía.
async function groupMembers(id) {
  if (!id || !credential || !sharingUrl) return [];
  try {
    const r = await quick(`${sharingUrl}/rest/community/groups/${encodeURIComponent(id)}/users`, new URLSearchParams({ f: 'json', token: credential.token }));
    const j = await r.json();
    return j.error ? [] : [...new Set([j.owner, ...(j.admins || []), ...(j.users || [])].filter(Boolean))];
  } catch { return []; }
}

// Fotos de perfil de otras personas (usuarios de ArcGIS): las que tienen foto cargada, como direcciones
// locales (blob:), pedidas por POST con el token. Usa lo que ya trajo fullNames; si no, lo pide.
const thumbFiles = new Map(), photos = new Map();
async function userPhotos(usernames = []) {
  const want = [...new Set(usernames.filter(Boolean))];
  await fullNames(want.filter((u) => !names.has(u)));
  if (credential && sharingUrl) {
    await Promise.all(want.filter((u) => !photos.has(u)).map(async (u) => {
      const file = thumbFiles.get(u);
      photos.set(u, file ? await avatar(credential, file, u) : '');
    }));
  }
  return new Map(want.map((u) => [u, photos.get(u) || '']).filter(([, v]) => v));
}

export const auth = {
  state,
  fullNames,
  groupMembers,
  userPhotos,
  init,
  signIn,
  signOut,
  enterDemo,
  /** Token vigente (el SDK lo renueva por su cuenta) o null. */
  token: () => credential?.token ?? null,
  /** Llama a fn en cuanto hay token, antes de leer el perfil y los grupos. */
  onToken: (fn) => { tokenHook = fn; },
  /** Elemento del portal ya pedido (o pidiéndose) en esta página, o null si no hay sesión. */
  item: (id) => (credential && sharingUrl ? itemJson(id) : null),
};
