// Ficha encima de la página: los enlaces a una ficha (referencias.html#ref=…) se abren sobre la página
// actual, sin salir de ella. Así el Atlas conserva su conversación y el mapa, e Insights sus filtros.
// La ficha es la misma de Referencias, cargada en modo incrustado (?embed); el marco se reutiliza:
// la primera vez tarda lo que tarda Referencias en cargar y las siguientes se abre al momento.
// Al cerrar la ficha (botón, Escape) el marco se oculta y avisa con un mensaje de la misma página.
const MATCH = /(?:^|\/)referencias\.html#ref=([^&]+)/;

export function peek(root = document) {
  let frame = null, ready = false, back = null;

  const close = () => {
    if (!frame || frame.hidden) return;
    frame.classList.add('is-closing');
    setTimeout(() => { frame.hidden = true; frame.classList.remove('is-closing'); document.documentElement.classList.remove('is-peeking'); back?.focus?.(); }, 200);
  };
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame?.contentWindow) return;
    if (e.data?.type === 'refs:peek-close') close();
    if (e.data?.type === 'refs:peek-ready') ready = true;
  });

  const open = (id) => {
    back = document.activeElement;
    const url = `referencias.html?embed#ref=${encodeURIComponent(id)}`;
    if (!frame) {
      frame = document.createElement('iframe');
      frame.className = 'peek';
      frame.title = 'Ficha de la referencia';
      document.body.append(frame);
      frame.src = url;
    } else if (ready) {
      frame.contentWindow.location.replace(url); // solo cambia el ancla: abre la ficha sin recargar ni dejar historial
    } else {
      frame.src = url;
    }
    frame.hidden = false;
    document.documentElement.classList.add('is-peeking');
    frame.focus();
  };

  root.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // con modificadores, pestaña nueva como siempre
    const a = e.target.closest('a[href]');
    const m = a && !a.target && a.getAttribute('href').match(MATCH);
    if (!m) return;
    e.preventDefault();
    open(decodeURIComponent(m[1]));
  }, true); // en captura: antes que la transición entre páginas de js/app.js
  return { open, close };
}
