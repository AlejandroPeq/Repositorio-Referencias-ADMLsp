// Ilustraciones animadas de la visita guiada (js/tour.js). Cada una es una miniatura viva de la pieza que
// se explica, dibujada con las mismas formas de la web: cristal frío, acento cian, toques melocotón de
// Atlas, tipografía mono y curvas de nivel. Solo HTML y CSS (css/style.css → «.ta»), sin imágenes.

// Caja posicionada: x, y, w, h en % del lienzo (300 × 130), clases extra y contenido
const at = (x, y, w, h, cls = 'tb', inner = '', vars = '') => `<i class="${cls}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;${vars}">${inner}</i>`;
const lines = (n, w = [70, 45, 58]) => Array.from({ length: n }, (_, k) => `<u style="width:${w[k % w.length]}%"></u>`).join('');
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.5c.9 5.6 3.9 8.6 10.5 10.5-6.6 1.9-9.6 4.9-10.5 10.5C11.1 16.9 8.1 13.9 1.5 12 8.1 10.1 11.1 7.1 12 1.5z"/></svg>';
const CURSOR = (x, y, cls = '') => `<b class="tcur ${cls}" style="left:${x}%;top:${y}%"><svg viewBox="0 0 16 16"><path d="M2 1l11 6.5-4.6 1.2L6.4 13z"/></svg></b>`;
const TOPO = `<svg class="ttopo" viewBox="0 0 300 130" preserveAspectRatio="none">${[18, 32, 46, 60].map((r, k) =>
  `<ellipse cx="${150 + k * 6}" cy="${68 - k * 2}" rx="${r * 2.4}" ry="${r}" style="--k:${k}"/>`).join('')}</svg>`;
const PINS = [[22, 40], [41, 62], [57, 30], [70, 58], [33, 78], [80, 34]];

const SCENES = {
  // Portada
  menu: () => `${at(4, 30, 92, 34, 'tb tbar')}${[0, 1, 2, 3, 4].map((k) => at(12 + k * 16, 44, 11, 6, 'tl ta-lit', '', `--k:${k}`)).join('')}${at(12, 56, 11, 3, 'tink')}${CURSOR(16, 58, 'ta-walk')}`,
  explore: () => `${[0, 1, 2, 3, 4].map((k) => at(46 + k * 9, 14, 8, 72, 'tb tslat ta-fan', '', `--k:${k}`)).join('')}${at(6, 40, 34, 20, 'tbtn ta-nudge', '<em>Explorar</em><s>→</s>')}${CURSOR(32, 56, 'ta-click')}`,
  latest: () => `${at(6, 40, 30, 20, 'tbtn tbtn--ghost', '<em>Últimas</em><s>+</s>')}${at(42, 8, 54, 84, 'tb tdrawer ta-drawer', [0, 1, 2].map((k) => at(6, 8 + k * 30, 88, 24, 'tb tmini ta-in', lines(2), `--k:${k}`)).join(''))}${CURSOR(28, 56, 'ta-click')}`,
  stats: () => [['08', 'proyectos'], ['04', 'sectores'], ['12', 'tecnologías']].map(([n, l], k) => at(6 + k * 31, 22, 27, 58, 'tb tstat', `<em class="ta-roll" style="--k:${k}">${n}</em><small>${l}</small>`)).join(''),
  ask: () => `${at(36, 6, 58, 62, 'tb tpanel ta-rise', `<small class="tpk">✦ Prueba a preguntar</small>${[0, 1, 2].map((k) => `<u class="ta-in" style="width:${[80, 64, 72][k]}%;--k:${k}"></u>`).join('')}`)}${at(62, 74, 32, 18, 'tpill', `${STAR}<em>Atlas</em>`)}`,
  // Referencias
  search: () => `${at(4, 10, 92, 22, 'tb tinput', '<em class="ta-type">Fuenlabrada</em>')}${[0, 1, 2, 3].map((k) => at(4 + k * 23.5, 42, 21, 48, `tb tcard${k === 1 ? ' is-hit' : ' ta-dim'}`, lines(2))).join('')}`,
  chips: () => `${['Todos', 'Local', 'Autonómica', 'AEC', 'Transporte'].map((t, k) => at([4, 21, 39, 60, 75][k], 14, [15, 16, 19, 13, 21][k], 18, `tchip ${['ta-off', '', 'ta-on1', '', 'ta-on2'][k]}`, `<em>${t}</em>`)).join('')}${[0, 1, 2, 3, 4, 5].map((k) => at(4 + k * 15.6, 46, 14, 44, `tb tcard ${[1, 3, 5].includes(k) ? 'ta-dim2' : ''}`)).join('')}${CURSOR(46, 26, 'ta-tap')}`,
  sort: () => `${at(6, 12, 34, 20, 'tsel', '<em>2025</em><s>⌄</s>')}${at(48, 12, 46, 20, 'tsel is-open', '<em>Más recientes</em><s>⌄</s>')}${at(48, 36, 46, 56, 'tb tlist ta-drop', ['Más recientes', 'Más antiguas', 'Por cliente'].map((t, k) => `<span style="--k:${k}">${t}</span>`).join('') + '<b class="ta-hl"></b>')}`,
  toggle: () => `${[0, 1, 2, 3].map((k) => at(0, 0, 0, 0, 'tb tmorph', '', `--x:${5 + k * 23}%;--ry:${12 + k * 21}%`)).join('')}${at(70, 2, 26, 12, 'tseg', '<em class="ta-segA">Franjas</em><em class="ta-segB">Lista</em>')}`,
  deck: () => `<span class="tdeck">${[0, 1, 2, 3, 4].map((k) => `<i class="tb tslat2" style="--k:${k}"><u></u><u></u></i>`).join('')}</span>${CURSOR(20, 60, 'ta-scan')}`,
  // Atlas
  chat: () => `${at(38, 8, 56, 20, 'tbub tbub--me ta-pop', '<em>¿Qué hemos hecho en Galicia?</em>', '--k:0')}${at(6, 36, 18, 14, 'tdots ta-think', '<i></i><i></i><i></i>')}${at(6, 36, 64, 52, 'tbub ta-pop', `<small class="tpk">✦ Atlas</small>${lines(3, [86, 60, 74])}`, '--k:1')}`,
  map: () => `${TOPO}${PINS.map(([x, y], k) => at(x, y, 0, 0, 'tpin', '', `--k:${k}`)).join('')}${at(58, 62, 38, 30, 'tb tmini ta-up', `<small class="tpk">Viladecans</small>${lines(1)}`)}`,
  styles: () => `${TOPO}<span class="tlayer ta-ph" style="--k:0">${PINS.map(([x, y]) => at(x, y, 0, 0, 'tpin is-still')).join('')}</span><span class="tlayer ta-ph theat" style="--k:1"><i style="left:30%;top:52%"></i><i style="left:62%;top:42%"></i></span><span class="tlayer ta-ph thex" style="--k:2"></span>${['Balizas', 'Densidad', 'Rejilla'].map((t, k) => at(4 + k * 24, 6, 22, 15, 'tchip ta-ph2', `<em>${t}</em>`, `--k:${k}`)).join('')}`,
  modes: () => `${at(4, 8, 0, 84, 'tb tpaneA', TOPO)}${at(0, 8, 0, 84, 'tb tpaneB', `<small class="tpk">✦ Atlas</small>${lines(3)}`)}`,
  // Mis referencias
  level: () => `<svg class="tring" viewBox="0 0 80 80"><circle cx="40" cy="40" r="32"/><circle class="ta-fill" cx="40" cy="40" r="32"/></svg>${at(13, 34, 20, 30, 'tlvl', '<em>Fase 3</em>')}<em class="tplus ta-float">+30</em>${[0, 1, 2].map((k) => at(52 + k * 15, 30, 12, 34, 'tbadge ta-badge', STAR, `--k:${k}`)).join('')}`,
  kpis: () => [0, 1, 2].map((k) => at(5 + k * 31, 14, 28, 72, 'tb tkpi', `<em>${['12', '75%', '3'][k]}</em><b class="ta-grow" style="--k:${k};--w:${[78, 62, 40][k]}%"></b>`)).join(''),
  tabs: (n = 4) => `${(n === 3 ? ['Tecnología', 'Visión IA', 'Datos'] : ['Referencias', 'Calendario', 'Visión IA', 'Clasificación']).map((t, k) => at(4 + k * (92 / n), 6, 92 / n - 2, 14, 'ttab', `<em>${t}</em>`)).join('')}${at(4, 21, 92 / n - 2, 2, `tink ta-tabs${n}`)}${at(4, 30, 92, 62, 'tb tview', `<span class="ta-v${n}" style="--k:0">${lines(4, [90, 70, 80, 55])}</span><span class="ta-v${n} tcal" style="--k:1">${'<i></i>'.repeat(14)}</span><span class="ta-v${n} thex" style="--k:2"></span>${n === 4 ? '<span class="ta-v4 tpod" style="--k:3"><i></i><i></i><i></i></span>' : ''}`)}`,
  rows: () => `${['Fuenlabrada', 'Viladecans'].map((t, g) => `${at(4, 6 + g * 46, 50, 10, 'tgh', `<em>${t}</em>`)}${[0, 1].map((k) => at(4, 18 + g * 46 + k * 15, 92, 12, 'tb trow ta-in', `<u></u><s style="--p:${[70, 30, 100, 55][g * 2 + k]}%"></s>`, `--k:${g * 2 + k}`)).join('')}`).join('')}`,
  preview: () => `${[0, 1, 2, 3].map((k) => at(10 + k * 12, 36, 10, 24, `tav${k === 2 ? ' ta-pick' : ''}`, `<em>${['AP', 'IT', 'LM', 'JR'][k]}</em>`)).join('')}${at(62, 14, 34, 72, 'tb tmini ta-as', `<small class="tpk">Como LM</small>${lines(3)}`)}`,
  // Insights
  filterbar: () => `${at(4, 6, 92, 18, 'tb tbar2', ['Sector', 'Estado', '2024–26'].map((t, k) => `<em class="${k === 1 ? 'ta-on1' : ''}">${t}</em>`).join(''))}${[0, 1, 2].map((c) => at(4 + c * 31, 32, 29, 60, 'tb tchart', [0, 1, 2, 3].map((k) => `<i style="--a:${[60, 85, 40, 70, 30, 55, 90, 45, 75, 50, 35, 65][c * 4 + k]}%;--b:${[30, 50, 70, 40, 60, 25, 45, 80, 35, 70, 55, 30][c * 4 + k]}%"></i>`).join(''))).join('')}`,
  charts: () => `${at(6, 8, 88, 84, 'tb tchart tchart--big', [0, 1, 2, 3, 4, 5].map((k) => `<i style="--a:${[40, 72, 55, 90, 62, 34][k]}%;--k:${k}"></i>`).join(''))}${at(44, 6, 28, 18, 'ttip ta-tip', '<em>GeoIA · 3</em>')}${CURSOR(56, 30, 'ta-tap')}`,
  // Editor
  elist: () => `${[0, 1, 2, 3, 4].map((k) => at(4, 8 + k * 17, 38, 13, 'tb trow2', '<u></u>')).join('')}${at(4, 8, 38, 13, 'tsel2 ta-sel')}${at(48, 8, 48, 84, 'tb tform', lines(4, [80, 50, 66, 40]))}`,
  new: () => `${at(8, 18, 30, 64, 'tb tnew', '<em>+</em>')}${at(46, 10, 50, 80, 'tb tform', [0, 1, 2, 3].map((k) => `<u class="ta-draw" style="--k:${k};--w:${[78, 52, 66, 40][k]}%"></u>`).join(''))}${CURSOR(28, 56, 'ta-click')}`,
  auto: () => `${at(4, 6, 92, 20, 'tb tinput tinput--ai', `${STAR}<em class="ta-type">Gemelo digital ZBE…</em>`)}${['Cliente', 'Sector', 'Tecnologías'].map((t, k) => `${at(4, 36 + k * 20, 24, 14, 'tlab', `<em>${t}</em>`)}${at(30, 36 + k * 20, 66, 14, 'tb tfield ta-fillin', '<u></u>', `--k:${k}`)}`).join('')}`,
  stepper: () => `${at(6, 38, 88, 3, 'ttrack', '<b class="ta-track"></b>')}${[0, 1, 2, 3, 4, 5].map((k) => at(4 + k * 17.6, 30, 4.2, 9.5, 'tdot ta-dot', `<em>${k + 1}</em>`, `--k:${k}`)).join('')}${at(6, 62, 88, 26, 'tb tmini', `<small class="tpk ta-pct">Completa el paso</small>${lines(1)}`)}`,
  save: () => `${at(4, 8, 92, 46, 'tb tform', lines(3, [70, 52, 62]))}${at(38, 64, 30, 22, 'tbtn ta-press', '<em>Guardar</em><s>→</s>')}<svg class="tcheck ta-check" viewBox="0 0 52 52"><circle cx="26" cy="26" r="22"/><path d="M15 27l7 7 15-16"/></svg>${CURSOR(58, 80, 'ta-click2')}`,
  // Cuenta
  account: () => `${at(52, 6, 44, 18, 'tpill tpill--user', '<i class="tav0"></i><em>Tu nombre</em><s>⌄</s>')}${at(48, 30, 48, 64, 'tb tmenu ta-drop2', `<span><em>Visita guiada</em>${STAR}</span><span><em>Modo presentación</em><b class="tsw ta-sw"></b></span><span><em class="is-dim">Cerrar sesión</em></span>`)}${CURSOR(80, 18, 'ta-click')}`,
};

// Colecciones: elegir con el +, la bandeja, los pasos, ordenar, sugerencias, compartir y la presentación
Object.assign(SCENES, {
  colpick: () => `${[0, 1, 2].map((k) => at(6 + k * 31, 12, 27, 76, 'tb tcard', `${lines(2)}<b class="tcolb ${k === 1 ? 'ta-colon' : ''}"><svg viewBox="0 0 24 24"><path class="p" d="M12 6v12M6 12h12"/><path class="o" d="M6.5 12.5l3.6 3.6 7.4-8"/></svg></b>`)).join('')}${CURSOR(62, 26, 'ta-click')}`,
  coltray: () => `${[0, 1, 2].map((k) => at(38 + k * 18, 10, 15, 40, 'tb tcard ta-fly', '', `--k:${k}`)).join('')}${at(6, 66, 40, 22, 'tpill tcoltray', '<em>Colección</em><b class="ta-count">3</b>')}`,
  colsteps: () => `${['Elige', 'Ordena', 'Contexto', 'Presenta'].map((t, k) => `${at(4 + k * 23.5, 22, 21, 3, `tstepl ta-stepl`, '', `--k:${k}`)}${at(4 + k * 23.5, 32, 21, 14, 'tlab', `<em>${t}</em>`)}`).join('')}${at(4, 58, 92, 30, 'tb tmini', lines(2))}`,
  colsort: () => [0, 1, 2].map((k) => at(6, 10 + k * 28, 88, 22, `tb trow ${k === 0 ? 'ta-sortA' : k === 1 ? 'ta-sortB' : ''}`, `<em class="tnum">0${k + 1}</em><u></u>`)).join(''),
  colsug: () => `${at(4, 8, 44, 84, 'tb tmini', `<small class="tpk">Elegidas</small>${lines(3)}`)}${[0, 1, 2].map((k) => at(54, 8 + k * 29, 42, 24, 'tb trow ta-in', '<u></u><b class="tadd">+</b>', `--k:${k}`)).join('')}`,
  colshare: () => `${at(6, 30, 30, 22, 'tbtn ta-press', '<em>Presentar</em><s>▶</s>')}${at(40, 30, 32, 22, 'tbtn tbtn--ghost', '<em>Copiar enlace</em>')}${at(18, 66, 66, 16, 'tb tinput', '<em class="ta-type">…referencias.html#col=…</em>')}`,
  colshow: () => `${at(4, 8, 44, 84, 'tb tcover', `<small class="tpk">Portada</small><em>Gemelos digitales</em>${lines(1)}`)}${at(54, 8, 42, 84, 'tb tmini ta-slide', lines(3))}${at(54, 4, 42, 2, 'tbar3 ta-track')}${at(60, 74, 30, 14, 'tlab', '<em>← · →</em>')}`,
});

/** HTML de la ilustración de un paso (vacío si no tiene). */
export function tourArt(name) {
  const [key, arg] = String(name || '').split(':');
  const draw = SCENES[key];
  return draw ? `<div class="ta ta--${key}" aria-hidden="true">${draw(arg ? Number(arg) : undefined)}</div>` : '';
}
