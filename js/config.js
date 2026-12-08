// Carga única de config.json. Todo lo configurable vive en ese fichero.
let promise;

export function getConfig() {
  promise ??= fetch('config.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`No se pudo leer config.json (${r.status})`);
    return r.json();
  });
  return promise;
}
