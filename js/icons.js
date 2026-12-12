// Iconos de los indicadores de Insights y Mis referencias
// Iconos de los indicadores (trazo, 24×24). «d» se dibuja al entrar; el resto de clases dan un gesto suave en bucle.
const P = (d, cls = 'd') => `<path class="${cls}" pathLength="1" d="${d}"/>`;
export const ICONS = {
  layers: `<g class="ico-float">${P('M12 3l9 5-9 5-9-5z')}</g>${P('M3 12.500l9 5 9-5')}${P('M3 17l9 5 9-5')}`,
  cal: `<rect class="d" pathLength="1" x="3.500" y="5" width="17" height="15.500" rx="2.500"/>${P('M3.500 10h17M8 3v4M16 3v4')}<circle class="ico-blink ico-dot" cx="15.500" cy="15" r="1.700"/>`,
  users: `<circle class="d" pathLength="1" cx="9" cy="8" r="3.500"/>${P('M2.500 20c.600-3.800 3.100-6 6.500-6s5.900 2.200 6.500 6')}<g class="ico-float"><circle class="d" pathLength="1" cx="17.500" cy="9" r="2.500"/>${P('M17 14.200c2.600.200 4.200 2 4.600 4.800')}</g>`,
  pin: `<ellipse class="ico-ripple" cx="12" cy="20.500" rx="5" ry="1.600"/><g class="ico-float">${P('M12 20.500s-6.500-5.800-6.500-10.700a6.500 6.500 0 0 1 13 0c0 4.900-6.500 10.700-6.500 10.700z')}<circle class="d" pathLength="1" cx="12" cy="9.800" r="2.300"/></g>`,
  spark: `<g class="ico-twinkle">${P('M12 2.500c.800 5 3.500 7.700 9.500 9.500-6 1.800-8.700 4.500-9.500 9.500-.800-5-3.500-7.700-9.500-9.500 6-1.800 8.700-4.500 9.500-9.500z')}</g><circle class="ico-blink ico-dot" cx="20" cy="4.500" r="1.300"/>`,
  coin: `<g class="ico-flip"><circle class="d" pathLength="1" cx="12" cy="12" r="8.500"/>${P('M15 8.600a4.200 4.200 0 1 0 0 6.800M7.500 10.800h5.500M7.500 13.200h5.500')}</g>`,
  clock: `<circle class="d" pathLength="1" cx="12" cy="12" r="8.500"/><path class="ico-hand" d="M12 12V6.800"/><path d="M12 12l3.200 1.800"/>`,
  gauge: `${P('M4 17a8.500 8.500 0 1 1 16 0')}<path class="ico-needle" d="M12 17l3.800-6.200"/><circle class="ico-dot" cx="12" cy="17" r="1.300"/>`,
  target: `<circle class="d" pathLength="1" cx="12" cy="12" r="8.500"/><circle class="d" pathLength="1" cx="12" cy="12" r="4.600"/><circle class="ico-blink ico-dot" cx="12" cy="12" r="1.600"/>`,
  quote: `${P('M4 5.500h16v11h-9l-4.500 3.500v-3.500H4z')}<path class="ico-blink ico-dots" d="M8.500 11h.010M12 11h.010M15.500 11h.010"/>`,
  image: `<rect class="d" pathLength="1" x="3" y="4.500" width="18" height="15" rx="2.500"/>${P('M3.500 16.500l5-5 4 4 2.500-2.500 5.500 5')}<circle class="ico-blink" cx="15.500" cy="9" r="1.500"/>`,
  chip: `<rect class="d" pathLength="1" x="6.500" y="6.500" width="11" height="11" rx="2"/><g class="ico-blink">${P('M9.500 3v3.500M14.500 3v3.500M9.500 17.500V21M14.500 17.500V21M3 9.500h3.500M3 14.500h3.500M17.500 9.500H21M17.500 14.500H21')}</g>`,
  cloud: `${P('M7 18.500h10.500a4 4 0 0 0 .4-7.980A6 6 0 0 0 6.300 9.300 4.600 4.600 0 0 0 7 18.500z')}<circle class="ico-blink ico-dot" cx="12" cy="13.500" r="1.400"/>`,
  code: `${P('M8.500 7.500 4 12l4.500 4.500M15.500 7.500 20 12l-4.500 4.500')}<g class="ico-blink">${P('M13.500 5.500l-3 13')}</g>`,
  case: `<rect class="d" pathLength="1" x="3" y="7.500" width="18" height="12" rx="2.500"/>${P('M9 7.500V5.500A1.500 1.500 0 0 1 10.500 4h3A1.500 1.500 0 0 1 15 5.500v2M3 13h18')}<circle class="ico-blink ico-dot" cx="12" cy="13" r="1.400"/>`,
};
Object.keys(ICONS).forEach((k) => { ICONS[k] = ICONS[k].replace(/(\.\d)00\b/g, '$1').replace(/\.010/g, '.01'); });
