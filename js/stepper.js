// Botones de paso para las casillas numéricas (<input type="number">): además de teclear, el valor
// se cambia con «−» y «+» a los lados. Mantener pulsado repite cada vez más rápido; con Mayús, de 10 en 10.
// La casilla sigue siendo la de siempre; los botones solo escriben en ella.
const WAIT = 400, EVERY = 70; // ms hasta empezar a repetir y entre repeticiones

// Paso según el tamaño del número: 1 hasta 999, 10 en los miles, 100 en las decenas de millar…
const stepFor = (input, value) => {
  const own = Number(input.step);
  if (Number.isFinite(own) && own > 0 && own !== 1) return own;
  const mag = Math.floor(Math.log10(Math.max(Math.abs(value), 1)));
  return mag >= 3 ? 10 ** (mag - 2) : 1;
};

/** Añade «−» y «+» a cada casilla numérica de `root`. start(input): valor de partida cuando está vacía; step(input): paso fijo, si lo tiene. */
export function steppers(root, { skip = () => false, start = () => 0, step: fixed = () => null } = {}) {
  root.querySelectorAll('input[type="number"]').forEach((input) => {
    if (input.closest('.num') || skip(input)) return;
    const box = document.createElement('span');
    box.className = 'num';
    input.replaceWith(box);
    box.append(input);
    box.insertAdjacentHTML('afterbegin', '<button type="button" class="num__b" data-k="-1" aria-label="Restar" title="Restar · mantén pulsado para repetir"><i></i></button>');
    box.insertAdjacentHTML('beforeend', '<button type="button" class="num__b" data-k="1" aria-label="Sumar" title="Sumar · mantén pulsado para repetir"><i></i></button>');

    const bump = (k, fast) => {
      if (input.readOnly || input.disabled) return;
      const empty = input.value === '';
      const now = empty ? Number(start(input)) || 0 : Number(input.value) || 0;
      const step = (fixed(input) || stepFor(input, now)) * (fast ? 10 : 1);
      // Con la casilla vacía, la primera pulsación deja el valor de partida (si lo hay) en lugar de saltar desde cero
      let next = empty && now ? now : now + k * step;
      const min = input.min !== '' ? Number(input.min) : 0, max = input.max !== '' ? Number(input.max) : Infinity;
      next = Math.min(max, Math.max(min, Math.round(next * 1e6) / 1e6));
      if (String(next) === input.value) return;
      input.value = String(next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      box.classList.remove('is-tick');
      void box.offsetWidth;
      box.classList.add('is-tick');
    };

    box.querySelectorAll('.num__b').forEach((b) => {
      const k = Number(b.dataset.k);
      let wait, loop;
      const stop = () => { clearTimeout(wait); clearInterval(loop); };
      b.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        stop();
        bump(k, e.shiftKey);
        wait = setTimeout(() => { loop = setInterval(() => bump(k, e.shiftKey), EVERY); }, WAIT);
      });
      ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((t) => b.addEventListener(t, stop));
      // Teclado: Intro o espacio dan un paso (el puntero ya lo dio en pointerdown)
      b.addEventListener('click', (e) => { if (e.detail === 0) bump(k, e.shiftKey); });
    });
  });
}
