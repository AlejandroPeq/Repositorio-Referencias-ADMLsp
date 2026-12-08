// Escena 3D de la portada: una ciudad de edificios de cristal sobre un relieve de curvas
// de nivel, atravesada por corrientes de viento y con partículas en suspensión.
// La ciudad es amplia y de contorno irregular: un centro y dos barrios con torres, periferia
// baja y rala, avenidas, un río que la cruza, parques y arbolado.
// Todo es procedimental (sin modelos ni texturas) y se dibuja con three.js.
//
// El puntero se proyecta sobre el suelo: ilumina los edificios cercanos, enciende las
// curvas de nivel y arremolina el viento a su alrededor.

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
    return s;
  }
  uniform float uFlat;
  // Meseta plana en el centro (la ciudad) y relieve alrededor.
  float height(vec2 p) {
    float m = smoothstep(uFlat, uFlat + 70.0, length(p));
    return (fbm(p * 0.017 + 7.0) * 42.0 - 8.0) * m;
  }
`;

const FOG = /* glsl */ `
  uniform float uFog;
  float fogF(vec3 world) { float d = distance(cameraPosition, world) * uFog; return exp(-d * d); }
`;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} o  threeUrl, colors {bg, glass, accent, accent2}, radius, cell, windCount, dustCount
 */
export async function createCity(canvas, o) {
  const THREE = await import(o.threeUrl);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const R = o.radius ?? 34;        // radio de la ciudad
  const CELL = o.cell ?? 4;        // tamaño de manzana
  const col = (hex) => new THREE.Color(hex);
  const C = { bg: col(o.colors.bg), glass: col(o.colors.glass), accent: col(o.colors.accent), accent2: col(o.colors.accent2) };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(C.bg);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 900);

  const shared = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector3(999, 0, 999) },
    uFog: { value: 0.0026 },
    uFlat: { value: R + 4 },
  };

  // --- Relieve con curvas de nivel -----------------------------------------
  const groundGeo = new THREE.PlaneGeometry(640, 640, 220, 220).rotateX(-Math.PI / 2);
  const groundMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uBg: { value: C.bg }, uLine: { value: C.accent }, uGlass: { value: C.glass }, uRelief: { value: 1 }, uCell: { value: CELL }, uR: { value: R } },
    vertexShader: /* glsl */ `
      ${NOISE}
      varying vec3 vW;
      void main() {
        vec3 p = position;
        p.y = height(p.xz);
        vW = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      ${FOG}
      uniform vec3 uBg, uLine, uGlass, uPointer;
      uniform float uTime, uRelief, uCell, uR;
      varying vec3 vW;
      void main() {
        float h = height(vW.xz);
        float d = length(vW.xz);
        float f = h / 2.4;
        float minor = 1.0 - smoothstep(0.0, fwidth(f) * 1.5, abs(fract(f) - 0.5));
        float fM = f / 5.0;
        float major = 1.0 - smoothstep(0.0, fwidth(fM) * 2.2, abs(fract(fM) - 0.5));
        float outside = smoothstep(uFlat - 2.0, uFlat + 16.0, d);
        // Trama de calles sobre la meseta
        vec2 gv = vW.xz / uCell;
        vec2 g = abs(fract(gv - 0.5) - 0.5) / fwidth(gv);
        // Río: una banda sinuosa que cruza la ciudad, con un brillo que corre aguas abajo
        float rz = sin(vW.x * 0.05) * uR * 0.2 + vW.x * 0.22 + uR * 0.14;
        float river = (1.0 - smoothstep(1.7, 3.0, abs(vW.z - rz))) * (1.0 - outside);
        float flow = 0.5 + 0.5 * sin(vW.x * 0.8 - uTime * 1.5 + sin(vW.z * 1.1) * 1.3);
        float grid = (1.0 - min(min(g.x, g.y), 1.0)) * (1.0 - outside) * (1.0 - river);
        // Pulso que recorre el relieve desde la ciudad
        float pulse = pow(1.0 - abs(fract(d * 0.011 - uTime * 0.05) - 0.5) * 2.0, 8.0);
        float near = exp(-distance(vW.xz, uPointer.xz) * 0.06);
        float lines = (minor * 0.34 + major * 0.7) * outside * uRelief;
        vec3 c = uLine * lines * (0.7 + pulse * 1.2 + near * 1.6);
        c += mix(uGlass, uLine, near) * grid * (0.1 + near * 0.5);
        c += uGlass * 0.035 * (1.0 - outside);
        c += uLine * river * (0.07 + flow * 0.13 + near * 0.3);
        c += uLine * near * 0.05;
        gl_FragColor = vec4(uBg + c * fogF(vW), 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(groundGeo, groundMat));

  // --- Edificios de cristal --------------------------------------------------
  // Un único InstancedMesh: las aristas, las plantas y el reflejo de borde se calculan
  // en el sombreador a partir de la posición local de cada caja.
  const rand = (() => { let s = 20241207; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296); })();
  // Ruido de valor suave y determinista para el contorno
  const vnoise = (x, z) => {
    const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (h(xi, zi) * (1 - sx) + h(xi + 1, zi) * sx) * (1 - sz) + (h(xi, zi + 1) * (1 - sx) + h(xi + 1, zi + 1) * sx) * sz;
  };
  const edgeAt = (x, z) => { const d = Math.hypot(x, z) || 1; return R * (0.6 + 0.42 * vnoise((x / d) * 1.7 + 7.3, (z / d) * 1.7 + 2.1)); };
  // Centro y dos barrios: de ellos depende la altura; fuera, edificación baja
  const HUBS = [{ x: 0, z: -R * 0.08, r: R * 0.24, k: 1 }, { x: R * 0.46, z: -R * 0.3, r: R * 0.15, k: 0.75 }, { x: -R * 0.44, z: R * 0.4, r: R * 0.14, k: 0.65 }];
  const urbanAt = (x, z) => Math.max(...HUBS.map((h) => h.k * Math.exp(-((x - h.x) ** 2 + (z - h.z) ** 2) / (2 * h.r * h.r))));
  const PARKS = [{ x: -R * 0.24, z: -R * 0.34, r: R * 0.12 }, { x: R * 0.3, z: R * 0.4, r: R * 0.14 }, { x: R * 0.1, z: -R * 0.6, r: R * 0.09 }, { x: -R * 0.62, z: -R * 0.02, r: R * 0.1 }];
  const inPark = (x, z, pad = 0) => PARKS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad);
  const riverZ = (x) => Math.sin(x * 0.05) * R * 0.2 + x * 0.22 + R * 0.14; // la misma curva que dibuja el suelo
  const lots = [];
  const half = Math.ceil(R / CELL);
  for (let i = -half; i <= half; i++) {
    for (let j = -half; j <= half; j++) {
      const x = i * CELL, z = j * CELL, d = Math.hypot(x, z);
      // Contorno irregular: el límite de la ciudad cambia con la dirección
      const edge = edgeAt(x, z);
      if (d > edge || inPark(x, z, 0.5) || Math.abs(z - riverZ(x)) < 3.6) continue;
      if (i % 6 === 0 || j % 7 === 0) continue;                       // avenidas
      const urban = urbanAt(x, z);
      if (rand() < 0.07 + (d / edge) ** 2 * 0.55 * (1 - urban)) continue; // periferia rala
      const tower = rand() < urban * 0.3;
      const h = tower ? 10 + rand() * 20 * urban : 1.2 + rand() * rand() * 9 * (0.25 + urban);
      const w = CELL * (0.5 + rand() * 0.26), dp = CELL * (0.5 + rand() * 0.26);
      lots.push({ x: x + (rand() - 0.5) * 0.5, z: z + (rand() - 0.5) * 0.5, w: tower ? w * 0.85 : w, d: tower ? dp * 0.85 : dp, h, dist: d });
    }
  }
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const seeds = new Float32Array(lots.length), hots = new Float32Array(lots.length);
  lots.forEach((_, i) => { seeds[i] = rand(); });
  boxGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  const hotAttr = new THREE.InstancedBufferAttribute(hots, 1);
  boxGeo.setAttribute('aHot', hotAttr);
  const cityMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uGlass: { value: C.glass }, uAccent: { value: C.accent }, uHot: { value: C.accent2 }, uGrow: { value: reduced ? 1 : 0 }, uOn: { value: 1 }, uR: { value: R } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed, aHot;
      uniform float uGrow, uR;
      varying vec3 vLocal, vHalf, vN, vW;
      varying float vSeed, vHot;
      void main() {
        vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 origin = instanceMatrix[3].xyz;
        // Los edificios crecen desde el centro hacia fuera al cargar
        float g = clamp(uGrow * 1.7 - length(origin.xz) / uR * 0.7, 0.0, 1.0);
        g = 1.0 - pow(1.0 - g, 3.0);
        s.y *= max(g, 0.001);
        vLocal = (position - vec3(0.0, 0.5, 0.0)) * s;
        vHalf = s * 0.5;
        vN = normal;
        vSeed = aSeed;
        vHot = aHot;
        vW = origin + vec3(position.x * s.x, position.y * s.y, position.z * s.z);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG}
      uniform vec3 uGlass, uAccent, uHot, uPointer;
      uniform float uTime, uOn;
      varying vec3 vLocal, vHalf, vN, vW;
      varying float vSeed, vHot;
      void main() {
        vec3 an = abs(vN);
        vec3 d = vHalf - abs(vLocal) + an * 1000.0;
        float e = min(d.x, min(d.y, d.z));
        float edge = 1.0 - smoothstep(0.0, fwidth(e) * 1.3 + 0.015, e);
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(V, vN)), 2.6);
        float y = vLocal.y + vHalf.y;
        float wall = 1.0 - an.y;
        float floors = wall * smoothstep(0.44, 0.5, abs(fract(y / 0.95) - 0.5));
        float grad = y / max(vHalf.y * 2.0, 0.001);
        // Reflejo que barre las fachadas
        float sweep = wall * pow(max(0.0, sin(vW.x * 0.09 + vW.z * 0.06 - y * 0.12 + uTime * 0.35 + vSeed * 2.0)), 14.0);
        float near = exp(-distance(vW.xz, uPointer.xz) * 0.11);
        float lit = max(vHot * 0.55, near);
        vec3 tint = mix(uGlass, mix(uAccent, uHot, vHot), lit);
        vec3 c = tint * (0.045 + fres * 0.34 + grad * 0.07 + floors * 0.06 + an.y * 0.16 + sweep * 0.22 + lit * 0.1);
        c += tint * edge * (0.5 + lit * 0.9);
        c += uHot * vHot * (0.06 + 0.05 * sin(uTime * 2.2 + vSeed * 6.0));
        gl_FragColor = vec4(c * fogF(vW) * uOn, 1.0);
      }`,
  });
  const city = new THREE.InstancedMesh(boxGeo, cityMat, lots.length);
  const m4 = new THREE.Matrix4();
  lots.forEach((l, i) => city.setMatrixAt(i, m4.makeScale(l.w, l.h, l.d).setPosition(l.x, 0, l.z)));
  city.frustumCulled = false;
  scene.add(city);

  // --- Arbolado: parques, riberas del río, avenidas y borde de la ciudad -------------------
  const trees = [];
  const plant = (x, z, big = 1) => { if (Math.hypot(x, z) < R + 6 && Math.abs(z - riverZ(x)) > 2.4) trees.push({ x, z, w: (0.55 + rand() * 0.6) * big, h: (1.6 + rand() * 2.4) * big }); };
  PARKS.forEach((p) => { for (let n = 0; n < p.r * p.r * 1.5; n++) { const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * p.r * 0.95; plant(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 1.15); } });
  for (let x = -R; x <= R; x += 2.2) { [-4.6, 4.6].forEach((o) => { if (rand() < 0.7 && Math.hypot(x, riverZ(x) + o) < edgeAt(x, riverZ(x) + o) + 4) plant(x + (rand() - 0.5), riverZ(x) + o + (rand() - 0.5)); }); }
  for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
    const x = i * CELL, z = j * CELL, d = Math.hypot(x, z), edge = edgeAt(x, z);
    if ((i % 6 === 0 || j % 7 === 0) && d < edge && rand() < 0.4 && !inPark(x, z)) plant(x + (rand() - 0.5) * 1.6, z + (rand() - 0.5) * 1.6, 0.8); // avenidas
    else if (d > edge * 0.9 && d < edge + 7 && rand() < 0.3) plant(x + (rand() - 0.5) * 3, z + (rand() - 0.5) * 3);                                 // borde
  }
  const treeGeo = new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0);
  const treeSeed = new Float32Array(trees.length);
  trees.forEach((_, i) => { treeSeed[i] = rand(); });
  treeGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(treeSeed, 1));
  const treeMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uColor: { value: C.accent.clone().lerp(C.glass, 0.3) }, uGrow: cityMat.uniforms.uGrow, uOn: cityMat.uniforms.uOn, uR: { value: R } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uGrow, uR, uTime;
      varying vec3 vN, vW;
      varying float vY;
      void main() {
        vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 origin = instanceMatrix[3].xyz;
        float g = clamp(uGrow * 1.7 - length(origin.xz) / uR * 0.7, 0.0, 1.0);
        g = 1.0 - pow(1.0 - g, 3.0);
        vec3 p = position * s * max(g, 0.001);
        // Las copas se mecen con el viento
        p.x += sin(uTime * 1.2 + aSeed * 30.0 + origin.x * 0.2) * 0.16 * position.y * s.y;
        p.z += cos(uTime * 0.9 + aSeed * 20.0) * 0.1 * position.y * s.y;
        vY = position.y;
        vN = normal;
        vW = origin + p;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG}
      uniform vec3 uColor, uPointer;
      uniform float uOn;
      varying vec3 vN, vW;
      varying float vY;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(V, normalize(vN))), 1.8);
        float near = exp(-distance(vW.xz, uPointer.xz) * 0.11);
        vec3 c = uColor * (0.07 + fres * 0.34 + (1.0 - vY) * 0.1 + near * 0.35);
        gl_FragColor = vec4(c * fogF(vW) * uOn, 1.0);
      }`,
  });
  const forest = new THREE.InstancedMesh(treeGeo, treeMat, trees.length);
  trees.forEach((t, i) => forest.setMatrixAt(i, m4.makeScale(t.w, t.h, t.w).setPosition(t.x, 0.2, t.z)));
  forest.frustumCulled = false;
  scene.add(forest);

  // --- Viento: estelas que siguen un campo de corrientes ---------------------
  const N = o.windCount ?? 1300, K = 12, B = 120;
  const hist = new Float32Array(N * K * 3), age = new Float32Array(N), life = new Float32Array(N), speed = new Float32Array(N), alt = new Float32Array(N);
  const segPos = new Float32Array(N * (K - 1) * 6), segA = new Float32Array(N * (K - 1) * 2);
  const spawn = (i) => {
    const x = (Math.random() * 2 - 1) * B, z = (Math.random() * 2 - 1) * B;
    alt[i] = 0.8 + Math.random() ** 2 * 26;
    for (let k = 0; k < K; k++) { hist[(i * K + k) * 3] = x; hist[(i * K + k) * 3 + 1] = alt[i]; hist[(i * K + k) * 3 + 2] = z; }
    age[i] = 0;
    life[i] = 160 + Math.random() * 260;
    speed[i] = 0.34 + Math.random() * 0.4;
  };
  for (let i = 0; i < N; i++) { spawn(i); age[i] = Math.random() * life[i]; }
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(segPos, 3).setUsage(THREE.DynamicDrawUsage));
  windGeo.setAttribute('aAlpha', new THREE.BufferAttribute(segA, 1).setUsage(THREE.DynamicDrawUsage));
  const windMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uColor: { value: C.accent }, uOn: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute float aAlpha; varying float vA; varying vec3 vW;
      void main() { vA = aAlpha; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `${FOG} uniform vec3 uColor; uniform float uOn; varying float vA; varying vec3 vW;
      void main() { gl_FragColor = vec4(uColor * vA * 1.1 * fogF(vW) * uOn, 1.0); }`,
  });
  const wind = new THREE.LineSegments(windGeo, windMat);
  wind.frustumCulled = false;
  scene.add(wind);

  function stepWind(dt, t) {
    const p = shared.uPointer.value;
    for (let i = 0; i < N; i++) {
      const b = i * K * 3;
      let x = hist[b], y = hist[b + 1], z = hist[b + 2];
      const a = 0.45 + Math.sin(x * 0.034 + t * 0.3) * 0.75 + Math.cos(z * 0.041 - t * 0.2) * 0.6 + Math.sin((x + z) * 0.019 + t * 0.15) * 0.4;
      let vx = Math.cos(a) * speed[i], vz = Math.sin(a) * speed[i];
      let vy = (alt[i] + Math.sin(t * 0.6 + i) * 1.4 - y) * 0.02;
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < 18 && d > 0.01) {               // remolino alrededor del puntero
        const f = 1 - d / 18;
        vx += (-dz / d) * f * 0.7 + (dx / d) * f * 0.12;
        vz += (dx / d) * f * 0.7 + (dz / d) * f * 0.12;
        vy += f * 0.1;
      }
      x += vx * dt; y += vy * dt; z += vz * dt;
      age[i] += dt;
      if (age[i] > life[i] || Math.abs(x) > B || Math.abs(z) > B) { spawn(i); continue; }
      hist.copyWithin(b + 3, b, b + (K - 1) * 3);
      hist[b] = x; hist[b + 1] = y; hist[b + 2] = z;
    }
    for (let i = 0; i < N; i++) {
      const env = Math.sin(Math.PI * Math.min(1, age[i] / life[i]));
      for (let s = 0; s < K - 1; s++) {
        const src = (i * K + s) * 3, dst = (i * (K - 1) + s) * 6;
        for (let c = 0; c < 6; c++) segPos[dst + c] = hist[src + c];
        const ai = (i * (K - 1) + s) * 2;
        segA[ai] = env * (1 - s / (K - 1));
        segA[ai + 1] = env * (1 - (s + 1) / (K - 1));
      }
    }
    windGeo.attributes.position.needsUpdate = true;
    windGeo.attributes.aAlpha.needsUpdate = true;
  }

  // --- Partículas en suspensión ----------------------------------------------
  const D = o.dustCount ?? 700;
  const dustPos = new Float32Array(D * 3), dustSeed = new Float32Array(D);
  for (let i = 0; i < D; i++) {
    dustPos[i * 3] = (Math.random() * 2 - 1) * 80;
    dustPos[i * 3 + 1] = Math.random() * 44;
    dustPos[i * 3 + 2] = (Math.random() * 2 - 1) * 80;
    dustSeed[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1));
  const dust = new THREE.Points(dustGeo, new THREE.ShaderMaterial({
    uniforms: { ...shared, uColor: { value: C.glass }, uScale: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute float aSeed; uniform float uTime, uScale; uniform vec3 uPointer; varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.25 + aSeed * 0.5), 44.0);
        p.x += sin(uTime * 0.3 + aSeed * 40.0) * 2.0;
        p.z += cos(uTime * 0.25 + aSeed * 30.0) * 2.0;
        vec2 away = p.xz - uPointer.xz;                 // las motas se apartan del puntero
        float f = exp(-length(away) * 0.12);
        p.xz += normalize(away + 0.0001) * f * 6.0;
        p.y += f * 3.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = (0.35 + 0.65 * sin(uTime * 1.5 + aSeed * 60.0)) * smoothstep(0.0, 4.0, p.y) * (1.0 - smoothstep(34.0, 44.0, p.y)) + f * 0.6;
        gl_PointSize = (1.4 + aSeed * 2.4 + f * 3.0) * uScale * 150.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; varying float vA;
      void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uColor * vA * smoothstep(0.5, 0.0, d) * 0.9, 1.0); }`,
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  // --- Balizas: edificios señalados --------------------------------------------
  let beacons = [];
  const beams = new THREE.Group();
  scene.add(beams);
  const beamGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 6, 1, true).translate(0, 0.5, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: C.accent2, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });

  function setBeacons(n) {
    hots.fill(0);
    beams.clear();
    const picked = [];
    [...lots.keys()].sort((a, b) => lots[b].h - lots[a].h).forEach((i) => {
      if (picked.length < n && picked.every((j) => Math.hypot(lots[i].x - lots[j].x, lots[i].z - lots[j].z) > 13)) picked.push(i);
    });
    beacons = picked.map((i) => {
      hots[i] = 1;
      const l = lots[i];
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(l.x, l.h, l.z);
      beam.scale.y = 6;
      beams.add(beam);
      return { index: i, top: new THREE.Vector3(l.x, l.h + 6.8, l.z) };
    });
    hotAttr.needsUpdate = true;
    return beacons.length;
  }

  // --- Términos flotantes: puntos en el aire sobre la ciudad, repartidos en espiral -----------
  let tags = [];
  function setTags(n) {
    tags = Array.from({ length: n }, (_, k) => {
      const a = k * 2.39996, r = R * (0.3 + 0.75 * Math.sqrt((k + 0.5) / n));
      return { x: Math.cos(a) * r, y: 22 + 20 * ((k * 0.618) % 1), z: Math.sin(a) * r, phase: k * 1.7 };
    });
    return tags.length;
  }

  // --- Cámara, puntero y bucle ---------------------------------------------------
  const pointer = { nx: 0, ny: 0, sx: 0, sy: 0, inside: false };
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const ndc = new THREE.Vector2();
  const onMove = (e) => {
    pointer.nx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ny = (e.clientY / innerHeight) * 2 - 1;
    pointer.inside = true;
  };
  const onLeave = () => { pointer.inside = false; };
  addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave);

  let w = 0, h = 0, portrait = false;
  function resize() {
    w = canvas.clientWidth || innerWidth;
    h = canvas.clientHeight || innerHeight;
    portrait = w / h < 0.9;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Desplaza el encuadre: la ciudad queda a la derecha (o arriba en vertical), libre del texto.
    if (portrait) camera.setViewOffset(w, h, 0, h * 0.25, w, h);
    else camera.setViewOffset(w, h, -w * 0.09, h * 0.02, w, h);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const layers = { buildings: cityMat.uniforms.uOn, wind: windMat.uniforms.uOn, relief: groundMat.uniforms.uRelief };
  const target = { buildings: 1, wind: 1, relief: 1 };
  const look = new THREE.Vector3(0, 5, 0), proj = new THREE.Vector3();
  let angle = 0.7, raf = 0, last = 0, onBeacons = null, onTags = null, alive = true;

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt = Math.min(2.5, (now - (last || now)) / 16.67) || 1;
    last = now;
    const t = (shared.uTime.value += 0.016 * dt * (reduced ? 0.25 : 1));

    if (!reduced) angle += 0.0007 * dt;
    pointer.sx += (pointer.nx - pointer.sx) * 0.04 * dt;
    pointer.sy += (pointer.ny - pointer.sy) * 0.04 * dt;
    // La cámara se aleja con el tamaño de la ciudad para que entre entera, con su periferia
    const far = 84 + R * 1.55, rad = portrait ? far * 1.36 : far, a = angle + pointer.sx * 0.22;
    camera.position.set(Math.cos(a) * rad, (portrait ? 62 + R * 0.85 : 46 + R * 0.58) - pointer.sy * 12, Math.sin(a) * rad);
    camera.lookAt(look);

    if (pointer.inside) {
      ray.setFromCamera(ndc.set(pointer.nx, -pointer.ny), camera);
      if (ray.ray.intersectPlane(plane, hit) && hit.length() < 200) shared.uPointer.value.lerp(hit, 0.25);
    } else {
      shared.uPointer.value.lerp(hit.set(999, 0, 999), 0.02);
    }

    cityMat.uniforms.uGrow.value = Math.min(1, cityMat.uniforms.uGrow.value + 0.008 * dt);
    for (const k in layers) layers[k].value += (target[k] - layers[k].value) * 0.08 * dt;
    beams.visible = layers.buildings.value > 0.5;
    if (layers.wind.value > 0.01) stepWind(reduced ? dt * 0.25 : dt, t);
    renderer.render(scene, camera);

    if (onBeacons && beacons.length) {
      onBeacons(beacons.map((b) => {
        proj.copy(b.top).project(camera);
        return { x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h, visible: proj.z < 1 && layers.buildings.value > 0.5 && cityMat.uniforms.uGrow.value > 0.9 };
      }));
    }
    if (onTags && tags.length) {
      const on = layers.buildings.value > 0.5 && cityMat.uniforms.uGrow.value > 0.9;
      onTags(tags.map((g) => {
        proj.set(g.x, g.y + Math.sin(t * 0.45 + g.phase) * 1.8, g.z);
        const d = camera.position.distanceTo(proj);
        proj.project(camera);
        // near: 1 en primer plano, 0 al fondo de la ciudad
        return { x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * h, visible: on && proj.z < 1, near: Math.min(1, Math.max(0, (camera.position.length() + R - d) / (2 * R))) };
      }));
    }
  }
  raf = requestAnimationFrame(frame);

  return {
    /** Enciende o apaga una capa: "buildings" | "wind" | "relief". */
    setLayer(name, on) { if (name in target) target[name] = on ? 1 : 0; },
    /** Señala los n edificios más altos (separados entre sí). Devuelve cuántos ha señalado. */
    setBeacons,
    /** Recibe en cada fotograma la posición en pantalla de las balizas: fn([{x, y, visible}]). */
    set onBeacons(fn) { onBeacons = fn; },
    /** Reparte n puntos flotantes sobre la ciudad. Devuelve cuántos. */
    setTags,
    /** Recibe en cada fotograma su posición en pantalla: fn([{x, y, visible, near}]). */
    set onTags(fn) { onTags = fn; },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', onMove);
      removeEventListener('resize', resize);
      document.removeEventListener('pointerleave', onLeave);
      renderer.dispose();
    },
  };
}
