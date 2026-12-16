// Optimización de vídeos antes de subirlos (Editor → paso de imágenes y vídeos). Todo ocurre en el navegador, con
// WebCodecs (la codificación del propio equipo) y sin bibliotecas externas: aquí se lee el MP4 o MOV, se vuelve a
// codificar la imagen a H.264 con menos resolución y peso, y se escribe un MP4 nuevo.
//  · El sonido (AAC) se copia tal cual, sin volver a comprimirlo. Se respetan la orientación y los recortes del móvil.
//  · El resultado es un MP4 con el índice al principio, que empieza a verse antes de descargarse entero y funciona en
//    cualquier navegador: también arregla los vídeos HEVC del iPhone. No conserva metadatos (tampoco la ubicación).
//  · Si el vídeo ya es ligero, o no se sabe leer (WebM, AVI, MP4 fragmentado…), se sube el original y se dice por qué.

export const VID_PRESETS = [{ v: 720, label: '720p · recomendado' }, { v: 1080, label: '1080p' }, { v: 0, label: 'Sin optimizar' }];
export const MAX_FILE = 10 * 1048576;       // máximo que indica Esri por adjunto; por encima, el servicio puede rechazarlo
const GOAL = MAX_FILE * 0.95;               // peso al que se intenta llegar
const RATE = { 720: 2.2e6, 1080: 4.2e6 };   // bits por segundo a 30 imágenes por segundo y 16:9
const FLOOR = 0.42;                         // un vídeo largo baja hasta esta parte del valor anterior, no más
const FPS = 30;

/** Segundos de vídeo que caben en el máximo a la calidad más baja que se usa con ese tamaño (con sonido). */
export const fitSeconds = (size) => (GOAL * 8) / (RATE[size] * FLOOR + 128e3);
export const canOptimize = () => Boolean(window.VideoDecoder && window.VideoEncoder && window.OffscreenCanvas);
class Keep extends Error {} // motivo por el que se sube el original
const keepIf = (cond, why) => { if (cond) throw new Keep(why); };

// --- Lectura del MP4 / MOV -----------------------------------------------------------------------------------
const tag = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
const u64 = (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4);
// Cajas que hay entre dos posiciones: [{ type, at (inicio de la caja), from (contenido), to }]
function boxes(v, from, to) {
  const out = [];
  for (let o = from; o + 8 <= to;) {
    let size = v.getUint32(o), head = 8;
    if (size === 1) { size = u64(v, o + 8); head = 16; } else if (size === 0) size = to - o;
    if (size < head || o + size > to) break;
    out.push({ type: tag(v, o + 4), at: o, from: o + head, to: o + size });
    o += size;
  }
  return out;
}
const kid = (v, b, ...path) => path.reduce((p, t) => p && boxes(v, p.from, p.to).find((x) => x.type === t), b);

async function readMoov(file) {
  let moov = null, brand = '';
  for (let o = 0; o + 8 <= file.size;) {
    const v = new DataView(await file.slice(o, o + 16).arrayBuffer());
    let size = v.getUint32(0);
    const type = tag(v, 4);
    if (o === 0) { keepIf(!/^(ftyp|moov|mdat|wide|free|skip)$/.test(type), 'formato que no se puede optimizar'); if (type === 'ftyp') brand = tag(v, 8); }
    if (size === 1) size = u64(v, 8); else if (size === 0) size = file.size - o;
    keepIf(type === 'moof' || size < 8, 'formato que no se puede optimizar');
    if (type === 'moov') moov = new DataView(await file.slice(o, o + size).arrayBuffer());
    o += size;
  }
  keepIf(!moov, 'vídeo incompleto');
  return { v: moov, root: boxes(moov, 0, moov.byteLength)[0], brand };
}

function readTrack(v, trak, movieScale) {
  const mdia = kid(v, trak, 'mdia'), mdhd = kid(v, mdia, 'mdhd'), stbl = kid(v, mdia, 'minf', 'stbl'), tk = kid(v, trak, 'tkhd').from;
  const type = tag(v, kid(v, mdia, 'hdlr').from + 8);
  if (!stbl || !/^(vide|soun)$/.test(type)) return null;
  const at = (t) => kid(v, stbl, t)?.from;
  const stsd = at('stsd'), entry = boxes(v, stsd + 8, kid(v, stbl, 'stsd').to)[0];
  if (!entry) return null;
  const scale = v.getUint32(mdhd.from + (v.getUint8(mdhd.from) ? 20 : 12));
  const mat = tk + (v.getUint8(tk) ? 52 : 40);
  const t = { type, scale, codec: entry.type, entry, matrix: [0, 4, 12, 16].map((o) => v.getInt32(mat + o) / 65536), width: v.getUint32(mat + 36) / 65536, height: v.getUint32(mat + 40) / 65536, skip: 0, span: Infinity, delay: 0 };

  // Lista de edición: retraso inicial, punto de entrada y duración (los recortes que hace el móvil sin recomprimir)
  const elst = kid(v, trak, 'edts', 'elst');
  if (elst) {
    const big = v.getUint8(elst.from) === 1, n = v.getUint32(elst.from + 4), real = [];
    for (let k = 0, o = elst.from + 8; k < n; k += 1, o += big ? 20 : 12) {
      const dur = (big ? u64(v, o) : v.getUint32(o)) / movieScale, start = big ? Number(v.getBigInt64(o + 8)) : v.getInt32(o + 4);
      if (start < 0) t.delay += dur; else real.push({ dur, start, rate: v.getInt16(o + (big ? 16 : 8)) });
    }
    keepIf(real.length > 1 || real.some((e) => e.rate !== 1), 'tiene montajes que no se pueden rehacer');
    if (real[0]) { t.skip = real[0].start; if (real[0].dur > 0) t.span = real[0].dur; }
  }

  // Muestras: posición y tamaño en el fichero, y tiempos en unidades de la pista
  const sz = at('stsz'), sc = at('stsc'), tt = at('stts'), ct = at('ctts'), ss = at('stss'), co = at('stco'), c6 = at('co64');
  keepIf(!sz || !sc || !tt || !(co || c6), 'formato que no se puede optimizar');
  const same = v.getUint32(sz + 4), count = v.getUint32(sz + 8), samples = new Array(count);
  const chunks = v.getUint32((co || c6) + 4), runs = v.getUint32(sc + 4);
  for (let c = 0, r = 0, i = 0; c < chunks && i < count; c += 1) {
    while (r + 1 < runs && v.getUint32(sc + 8 + (r + 1) * 12) <= c + 1) r += 1;
    let off = co ? v.getUint32(co + 8 + c * 4) : u64(v, c6 + 8 + c * 8);
    for (let k = v.getUint32(sc + 8 + r * 12 + 4); k > 0 && i < count; k -= 1, i += 1) {
      const size = same || v.getUint32(sz + 12 + i * 4);
      samples[i] = { off, size, pts: 0, dur: 0, key: !ss };
      off += size;
    }
  }
  keepIf(!count || !samples[count - 1], 'vídeo incompleto');
  for (let e = 0, i = 0, dts = 0, n = v.getUint32(tt + 4); e < n; e += 1) {
    const d = v.getUint32(tt + 12 + e * 8);
    for (let k = v.getUint32(tt + 8 + e * 8); k > 0 && i < count; k -= 1, i += 1) { samples[i].pts = dts; samples[i].dur = d; dts += d; }
  }
  if (ct) for (let e = 0, i = 0, n = v.getUint32(ct + 4); e < n; e += 1) for (let k = v.getUint32(ct + 8 + e * 8); k > 0 && i < count; k -= 1, i += 1) samples[i].pts += v.getInt32(ct + 12 + e * 8);
  if (ss) for (let e = 0, n = v.getUint32(ss + 4); e < n; e += 1) { const s = samples[v.getUint32(ss + 8 + e * 4) - 1]; if (s) s.key = true; }
  t.samples = samples;
  return t;
}

const hex = (n) => n.toString(16).padStart(2, '0');
// Configuración del decodificador a partir de la descripción de la pista (avcC o hvcC)
function decoderOf(v, t) {
  const inner = boxes(v, t.entry.from + 78, t.entry.to), b = (n) => inner.find((x) => x.type === n);
  const bytes = (x) => new Uint8Array(v.buffer, v.byteOffset + x.from, x.to - x.from);
  const base = { codedWidth: v.getUint16(t.entry.from + 24), codedHeight: v.getUint16(t.entry.from + 26) };
  if (/^avc[13]$/.test(t.codec) && b('avcC')) { const d = bytes(b('avcC')); return { ...base, codec: `avc1.${hex(d[1])}${hex(d[2])}${hex(d[3])}`, description: d }; }
  if (/^(hvc1|hev1)$/.test(t.codec) && b('hvcC')) {
    const d = bytes(b('hvcC'));
    let flags = 0;
    for (let k = 0; k < 32; k += 1) if ((d[2 + (k >> 3)] >> (7 - (k & 7))) & 1) flags += 2 ** k;
    const limits = [...d.slice(6, 12)];
    while (limits.length && !limits[limits.length - 1]) limits.pop();
    return { ...base, codec: [t.codec, `${['', 'A', 'B', 'C'][d[1] >> 6]}${d[1] & 31}`, flags.toString(16), `${d[1] & 32 ? 'H' : 'L'}${d[12]}`, ...limits.map((x) => x.toString(16))].join('.'), description: d };
  }
  throw new Keep('códec que no se puede optimizar');
}
// Descripción del sonido AAC (esds). En los MOV puede ir dentro de una caja «wave»
function aacOf(v, t) {
  if (t.codec !== 'mp4a') return null;
  const ver = v.getUint16(t.entry.from + 8), from = t.entry.from + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0);
  const inner = boxes(v, from, t.entry.to), wave = inner.find((x) => x.type === 'wave');
  const es = inner.find((x) => x.type === 'esds') || (wave && kid(v, wave, 'esds'));
  if (!es) return null;
  return { channels: ver === 2 ? 2 : v.getUint16(t.entry.from + 16), rate: ver === 2 ? t.scale : v.getUint32(t.entry.from + 24) >>> 16, esds: new Uint8Array(v.buffer.slice(v.byteOffset + es.at, v.byteOffset + es.to)) };
}

// --- Escritura del MP4 ---------------------------------------------------------------------------------------
const join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const b4 = (...n) => { const v = new DataView(new ArrayBuffer(n.length * 4)); n.forEach((x, k) => v.setUint32(k * 4, x >>> 0)); return new Uint8Array(v.buffer); };
const b2 = (...n) => { const v = new DataView(new ArrayBuffer(n.length * 2)); n.forEach((x, k) => v.setUint16(k * 2, x & 65535)); return new Uint8Array(v.buffer); };
const txt = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const box = (type, ...parts) => { const body = join(parts); return join([b4(body.length + 8), txt(type), body]); };
const fix = (n) => Math.round(n * 65536);
const MT = 90000; // unidades por segundo de la película y de la pista de vídeo

const runsOf = (list) => { const out = []; for (const x of list) { const l = out[out.length - 1]; if (l && l[1] === x) l[0] += 1; else out.push([1, x]); } return out; };
function trakBox(id, t, offsets) {
  const media = t.samples.reduce((n, s) => n + s.dur, 0), dur = Math.round(t.delay * MT) + t.seconds * MT;
  const perChunk = [];
  t.chunks.forEach((c, k) => { if (!perChunk.length || perChunk[perChunk.length - 1][1] !== c.length) perChunk.push([k + 1, c.length]); });
  const stts = runsOf(t.samples.map((s) => s.dur)), keys = t.samples.flatMap((s, k) => (s.key ? [k + 1] : []));
  const edits = [...(t.delay > 0 ? [[Math.round(t.delay * MT), -1]] : []), [Math.round(t.seconds * MT), t.skip]];
  return box('trak',
    box('tkhd', b4(3, 0, 0, id, 0, dur, 0, 0), b2(0, t.video ? 0 : 1, t.video ? 0 : 256, 0), b4(...t.matrix, fix(t.width), fix(t.height))),
    box('edts', box('elst', b4(0, edits.length, ...edits.flatMap(([d, m]) => [d, m, 65536])))),
    box('mdia',
      box('mdhd', b4(0, 0, 0, t.scale, media), b2(0x55c4, 0)),
      box('hdlr', b4(0, 0), txt(t.video ? 'vide' : 'soun'), b4(0, 0, 0), txt(t.video ? 'Video\0' : 'Sound\0')),
      box('minf', t.video ? box('vmhd', b4(1, 0, 0)) : box('smhd', b4(0, 0)), box('dinf', box('dref', b4(0, 1), box('url ', b4(1)))),
        box('stbl', box('stsd', b4(0, 1), t.entry),
          box('stts', b4(0, stts.length, ...stts.flat())),
          ...(t.video ? [box('stss', b4(0, keys.length, ...keys))] : []),
          box('stsc', b4(0, perChunk.length, ...perChunk.flatMap(([first, n]) => [first, n, 1]))),
          box('stsz', b4(0, 0, t.samples.length, ...t.samples.map((s) => s.size))),
          box('stco', b4(0, offsets.length, ...offsets))))));
}
// Índice delante y, detrás, los datos de las pistas alternados por segundos
function writeMp4(tracks) {
  const order = [];
  tracks.forEach((t, k) => {
    t.chunks = [];
    let sec = -1, at = 0;
    for (const s of t.samples) {
      const now = Math.floor(at / t.scale);
      if (now !== sec) { t.chunks.push([]); order.push({ t: k, c: t.chunks.length - 1, sec: now }); sec = now; }
      t.chunks[t.chunks.length - 1].push(s);
      at += s.dur;
    }
  });
  order.sort((a, b) => a.sec - b.sec || a.t - b.t);
  const ftyp = box('ftyp', txt('isom'), b4(512), txt('isomiso2avc1mp41'));
  const total = Math.max(...tracks.map((t) => Math.round((t.delay + t.seconds) * MT)));
  const build = (off) => box('moov', box('mvhd', b4(0, 0, 0, MT, total, 65536), b2(256, 0), b4(0, 0, 65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000, 0, 0, 0, 0, 0, 0, tracks.length + 1)), ...tracks.map((t, k) => trakBox(k + 1, t, off[k])));
  const off = tracks.map((t) => t.chunks.map(() => 0));
  let at = ftyp.length + build(off).length + 8;
  const data = [], start = at;
  for (const o of order) { off[o.t][o.c] = at; for (const s of tracks[o.t].chunks[o.c]) { data.push(s.data); at += s.size; } }
  return new Blob([ftyp, build(off), b4(at - start + 8), txt('mdat'), ...data], { type: 'video/mp4' });
}
const PRIM = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 }, TRC = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, MTX = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };
function avcEntry(w, h, cfg) {
  const cs = cfg.colorSpace, colr = cs && cs.matrix in MTX ? [box('colr', txt('nclx'), b2(PRIM[cs.primaries] || 1, TRC[cs.transfer] || 1, MTX[cs.matrix]), Uint8Array.of(cs.fullRange ? 128 : 0))] : [];
  const d = cfg.description, avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
  return box('avc1', b4(0), b2(0, 1), b4(0, 0, 0, 0), b2(w, h), b4(72 * 65536, 72 * 65536, 0), b2(1), new Uint8Array(32), b2(24, 65535), box('avcC', avcC), ...colr);
}
const aacEntry = (a) => box('mp4a', b4(0), b2(0, 1), b4(0, 0), b2(a.channels, 16, 0, 0), b4(a.rate * 65536), a.esds);

// --- Conversión ----------------------------------------------------------------------------------------------
// Lee muestras seguidas de una vez (hasta 8 MB) para no pedir al disco una a una
async function* reader(file, samples) {
  for (let i = 0; i < samples.length;) {
    const from = samples[i].off;
    let j = i, to = from;
    while (j < samples.length && samples[j].off >= to && samples[j].off - to < 1048576 && samples[j].off + samples[j].size - from <= 8388608) { to = samples[j].off + samples[j].size; j += 1; }
    if (j === i) { to = from + samples[i].size; j = i + 1; }
    const buf = new Uint8Array(await file.slice(from, to).arrayBuffer());
    keepIf(buf.length < to - from, 'vídeo incompleto');
    for (; i < j; i += 1) yield { s: samples[i], data: buf.slice(samples[i].off - from, samples[i].off - from + samples[i].size) };
  }
}
// Espera a que una cola baje sin bloquear la página ni quedarse parado si la pestaña pasa a segundo plano
const drain = (codec, max, size) => new Promise((ok) => {
  // Si el códec falla no avisa con «dequeue»: se mira también cada medio segundo
  const tick = setInterval(() => look(), 500);
  const look = () => { if (codec.state !== 'configured' || codec[size] <= max) { clearInterval(tick); codec.removeEventListener('dequeue', look); ok(); } };
  codec.addEventListener('dequeue', look);
  look();
});
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/**
 * Devuelve { file, before, after, changed, why, w, h, seconds }: file es lo que se subirá y why, por qué se queda el
 * original. size: 720 o 1080 (lado corto). onProgress(0–1). signal: AbortSignal para dejarlo a medias.
 */
export async function optimizeVideo(file, { size = 720, onProgress = () => {}, signal } = {}) {
  const keep = (why) => ({ file, before: file.size, after: file.size, changed: false, why });
  if (!size) return keep('');
  if (!canOptimize()) return keep('este navegador no puede optimizar vídeo');
  try { return await convert(file, { size, onProgress, signal }); } catch (e) {
    if (signal?.aborted) throw e;
    if (!(e instanceof Keep)) console.warn('Vídeo sin optimizar:', e);
    return keep(e instanceof Keep ? e.message : 'no se pudo optimizar');
  }
}

async function convert(file, { size, onProgress, signal }) {
  const { v, root, brand } = await readMoov(file);
  const mvhd = kid(v, root, 'mvhd').from, movieScale = v.getUint32(mvhd + (v.getUint8(mvhd) ? 20 : 12));
  const tracks = boxes(v, root.from, root.to).filter((b) => b.type === 'trak').map((b) => readTrack(v, b, movieScale)).filter(Boolean);
  const vid = tracks.find((t) => t.type === 'vide'), sounds = tracks.filter((t) => t.type === 'soun');
  keepIf(!vid, 'no tiene imagen');
  const snd = sounds.find((t) => aacOf(v, t)), aac = snd && aacOf(v, snd);
  keepIf(sounds.length > 0 && !aac, 'el sonido no es AAC');
  const dec = decoderOf(v, vid);

  // Duración y cadencia de lo que se ve (dentro del recorte, si lo hay)
  const sec = (s) => (s.pts - vid.skip) / vid.scale, shown = vid.samples.filter((s) => sec(s) > -1e-3 && sec(s) < vid.span - 1e-3);
  keepIf(!shown.length, 'vídeo incompleto');
  const first = shown.reduce((m, s) => Math.min(m, sec(s)), Infinity);
  const end = shown.reduce((m, s) => Math.max(m, sec(s) + s.dur / vid.scale), 0), seconds = Math.min(end, vid.span);
  const fps = Math.min(FPS, shown.length / Math.max(0.04, seconds));

  // Medidas: el lado corto, como mucho, el elegido. El giro del móvil va en la matriz, no en los píxeles
  const dw = vid.width || dec.codedWidth, dh = vid.height || dec.codedHeight, k = Math.min(1, size / Math.min(dw, dh));
  const w = even(dw * k), h = even(dh * k);
  const area = (w * h) / (size * size * (16 / 9)), soundBits = snd ? (snd.samples.reduce((n, s) => n + s.size, 0) * 8) / seconds : 0;
  const best = RATE[size] * Math.max(0.25, Math.min(1.5, area)) * Math.max(0.5, fps / FPS);
  const bitrate = Math.round(Math.max(best * FLOOR, Math.min(best, (GOAL * 8) / seconds - soundBits)));

  const plain = /^avc/.test(vid.codec) && !/^qt/.test(brand); // ya se ve en cualquier navegador
  const now = (file.size * 8) / seconds;
  keepIf(plain && k === 1 && now < (bitrate + soundBits) * 1.25, 'ya era ligero');
  keepIf(!(await VideoDecoder.isConfigSupported(dec)).supported, 'este equipo no puede leer su códec');
  const level = w * h > 921600 ? '28' : '1f';
  let enc = null;
  for (const p of ['6400', '4d00', '42e0']) {
    const c = { codec: `avc1.${p}${level}`, width: w, height: h, bitrate, framerate: Math.max(1, Math.round(fps)), latencyMode: 'quality', avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) { enc = c; break; }
  }
  keepIf(!enc, 'este navegador no puede optimizar vídeo');

  const out = [];
  let config = null, fail = null, next = -1, lastKey = -Infinity, seen = 0;
  const canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d', { alpha: false });
  // Reducir a menos de la mitad de una vez pierde nitidez y pedirlo en calidad alta es casi tres veces más lento: se baja
  // primero a la mitad, tantas veces como haga falta, y después al tamaño final
  const steps = [];
  for (let sw = dec.codedWidth, sh = dec.codedHeight; sw / 2 >= w && sh / 2 >= h;) { sw = even(sw / 2); sh = even(sh / 2); const c = new OffscreenCanvas(sw, sh); steps.push({ c, g: c.getContext('2d', { alpha: false }) }); }
  const paint = (f) => {
    let from = f;
    for (const m of steps) { m.g.drawImage(from, 0, 0, m.c.width, m.c.height); from = m.c; }
    g.drawImage(from, 0, 0, w, h);
  };
  const encoder = new VideoEncoder({
    output: (c, meta) => { if (meta?.decoderConfig?.description) config ||= meta.decoderConfig; const data = new Uint8Array(c.byteLength); c.copyTo(data); out.push({ data, size: data.length, at: c.timestamp, key: c.type === 'key' }); },
    error: (e) => { fail ||= e; },
  });
  const decoder = new VideoDecoder({
    output: (f) => {
      try {
        const t = f.timestamp / 1e6;
        seen += 1;
        // Fuera del recorte, o imagen de más en un vídeo de 50 o 60 por segundo
        if (fail || encoder.state !== 'configured' || t < -1e-3 || t >= vid.span - 1e-3 || t + 2e-3 < next) return;
        next = Math.max(next + 1 / FPS, t + 0.5 / FPS);
        paint(f);
        const key = t - lastKey >= 2, still = new VideoFrame(canvas, { timestamp: Math.max(0, Math.round((t - first) * 1e6)) });
        if (key) lastKey = t;
        encoder.encode(still, { keyFrame: key });
        still.close();
        onProgress(Math.min(0.99, seen / vid.samples.length));
      } catch (e) { fail ||= e; } finally { f.close(); }
    },
    error: (e) => { fail ||= e; },
  });
  const check = () => { signal?.throwIfAborted(); if (fail) throw fail; };
  try {
    encoder.configure(enc);
    decoder.configure(dec);
    for await (const { s, data } of reader(file, vid.samples)) {
      check();
      decoder.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(sec(s) * 1e6), duration: Math.round((s.dur / vid.scale) * 1e6), data }));
      await drain(decoder, 12, 'decodeQueueSize');
      await drain(encoder, 12, 'encodeQueueSize');
    }
    await decoder.flush();
    check();
    await encoder.flush();
    check();
  } finally {
    if (decoder.state !== 'closed') decoder.close();
    if (encoder.state !== 'closed') encoder.close();
  }
  if (!out.length || !config || !out[0].key || out.some((s, i) => i && s.at <= out[i - 1].at)) throw new Error('Codificación incompleta');

  // Pista de vídeo nueva y pista de sonido con sus muestras originales
  const len = Math.max(seconds - first, 0.04);
  const ticks = out.map((s) => Math.round((s.at / 1e6) * MT));
  out.forEach((s, i) => { s.dur = i + 1 < out.length ? ticks[i + 1] - ticks[i] : Math.max(1, Math.round(len * MT) - ticks[i]); });
  const [a, b, c, d] = vid.matrix.map(Math.round), one = 65536;
  const tx = a === -1 || c === -1 ? (a === -1 ? w : h) : 0, ty = b === -1 || d === -1 ? (d === -1 ? h : w) : 0;
  const made = [{ video: true, scale: MT, samples: out, seconds: len, skip: 0, delay: vid.delay + first, width: w, height: h, entry: avcEntry(w, h, config), matrix: [a * one, b * one, 0, c * one, d * one, 0, tx * one, ty * one, 0x40000000] }];
  if (aac) {
    const inside = snd.samples.filter((s) => s.pts < snd.skip + snd.span * snd.scale), samples = [];
    for await (const { s, data } of reader(file, inside)) { signal?.throwIfAborted(); samples.push({ data, size: s.size, dur: s.dur }); }
    const media = samples.reduce((n, s) => n + s.dur, 0);
    made.push({ video: false, scale: snd.scale, samples, seconds: Math.min(snd.span, Math.max(0, media - snd.skip) / snd.scale), skip: snd.skip, delay: snd.delay, width: 0, height: 0, entry: aacEntry(aac), matrix: [one, 0, 0, 0, one, 0, 0, 0, 0x40000000] });
  }
  const blob = writeMp4(made);
  keepIf(plain && blob.size > file.size * 0.92, 'ya era ligero');
  onProgress(1);
  return { file: new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.mp4`, { type: 'video/mp4', lastModified: Date.now() }), before: file.size, after: blob.size, changed: true, why: '', w, h, seconds };
}
