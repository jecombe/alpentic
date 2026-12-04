"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/*
  Une seule nuée de points qui change de forme au fil du scroll :
    0. un massif savoyard, la nuit, parcouru par des agents (phares ambre de dameuses)
    1. un flux d'automatisation qui passe par un agent (le cœur du métier, en premier)
    2. un réseau d'agents IA (les réponses aux clients)
    3. la fenêtre d'un site web
  Les chapitres de la page portent data-chapter="1|2|3" : la forme suit leur position.
*/

const FOV = 35;

// ── Relief ────────────────────────────────────────────────────────────────
function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function ridged(x: number, y: number) {
  let v = 0, amp = 0.55, f = 1;
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise(x * f, y * f) * 2 - 1);
    v += n * n * amp;
    f *= 2.03;
    amp *= 0.5;
  }
  return v;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const W = 1.75; // demi-largeur du massif
const D = 0.95; // demi-profondeur
function terrain(x: number, z: number) {
  const z0 = 0.14 * Math.sin(x * 1.8 + 0.4);
  const spine = Math.exp(-((z - z0) ** 2) / (2 * 0.33 ** 2));
  const peaks =
    0.95 * Math.exp(-((x + 0.38) ** 2 + (z - 0.04) ** 2) / 0.16) +
    0.62 * Math.exp(-((x - 0.82) ** 2 + (z + 0.12) ** 2) / 0.11) +
    0.4 * Math.exp(-((x + 1.15) ** 2 + (z + 0.2) ** 2) / 0.08);
  const n = ridged(x * 1.35 + 3.1, z * 1.35 + 7.7);
  const edge = smooth(W, W - 0.45, Math.abs(x)) * smooth(D, D - 0.35, Math.abs(z));
  return (spine * 0.42 + peaks * 0.6) * (0.45 + 0.75 * n) * edge;
}

// ── Échantillonneurs de formes ─────────────────────────────────────────────
type Sampler = { w: number; fn: () => [number, number, number]; accent?: number };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

function rectLine(x0: number, y0: number, x1: number, y1: number): Sampler {
  const len = Math.hypot(x1 - x0, y1 - y0);
  return { w: len, fn: () => { const t = Math.random(); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rnd(-0.012, 0.012)]; } };
}
function rectFill(x: number, y: number, w: number, h: number, density = 1, accent = 0): Sampler {
  return { w: w * h * density, accent, fn: () => [x + Math.random() * w, y - Math.random() * h, rnd(-0.015, 0.015)] };
}
function rectOutline(x: number, y: number, w: number, h: number): Sampler[] {
  return [rectLine(x, y, x + w, y), rectLine(x + w, y, x + w, y - h), rectLine(x + w, y - h, x, y - h), rectLine(x, y - h, x, y)];
}
function disc(cx: number, cy: number, r: number, accent = 0): Sampler {
  return { w: r * 2.2, accent, fn: () => { const a = Math.random() * Math.PI * 2, rr = r * Math.sqrt(Math.random()); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 0]; } };
}

// La fenêtre d'un site : barre, titre, image, texte, bouton (ambre)
function browserSamplers(): Sampler[] {
  const L = -1.3, T = 0.85, Wd = 2.6, H = 1.7;
  const s: Sampler[] = [
    ...rectOutline(L, T, Wd, H),
    rectLine(L, T - 0.17, L + Wd, T - 0.17),
    disc(L + 0.1, T - 0.085, 0.025),
    disc(L + 0.18, T - 0.085, 0.025),
    disc(L + 0.26, T - 0.085, 0.025),
    ...rectOutline(L + 0.55, T - 0.045, 1.4, 0.08),
    rectFill(L + 0.16, T - 0.36, 1.1, 0.11, 2.4),
    rectFill(L + 0.16, T - 0.53, 0.8, 0.11, 2.4),
    rectFill(L + 0.16, T - 0.78, 0.95, 0.018, 3),
    rectFill(L + 0.16, T - 0.85, 1.0, 0.018, 3),
    rectFill(L + 0.16, T - 0.92, 0.7, 0.018, 3),
    rectFill(L + 0.16, T - 1.12, 0.42, 0.13, 3, 1),
    rectFill(L + 1.45, T - 0.36, 1.0, 0.72, 0.9),
    ...rectOutline(L + 1.45, T - 0.36, 1.0, 0.72),
    rectFill(L + 0.16, T - 1.4, 0.7, 0.13, 0.5),
    rectFill(L + 0.96, T - 1.4, 0.7, 0.13, 0.5),
    rectFill(L + 1.76, T - 1.4, 0.7, 0.13, 0.5),
  ];
  return s;
}

function pick(samplers: Sampler[]) {
  const total = samplers.reduce((a, s) => a + s.w, 0);
  return () => {
    let r = Math.random() * total;
    for (const s of samplers) {
      r -= s.w;
      if (r <= 0) return s;
    }
    return samplers[samplers.length - 1];
  };
}

// Réseau d'agents : nœuds sur une sphère, reliés à leurs voisins
function networkPoints(n: number) {
  const nodes: THREE.Vector3[] = [];
  const count = 44;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.399963;
    nodes.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r).multiplyScalar(rnd(0.82, 1.08)));
  }
  const edges: [number, number][] = [];
  nodes.forEach((a, i) => {
    nodes
      .map((b, j) => [j, a.distanceTo(b)] as const)
      .filter(([j]) => j !== i)
      .sort((p, q) => p[1] - q[1])
      .slice(0, 3)
      .forEach(([j]) => i < j && edges.push([i, j]));
  });
  const pos = new Float32Array(n * 3);
  const acc = new Float32Array(n);
  const v = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    if (Math.random() < 0.42) {
      const i = Math.floor(Math.random() * count);
      const agent = i % 6 === 0;
      const sig = agent ? 0.05 : 0.03;
      v.copy(nodes[i]).add(new THREE.Vector3(gauss() * sig, gauss() * sig, gauss() * sig));
      acc[k] = agent ? 1 : 0;
    } else {
      const [i, j] = edges[Math.floor(Math.random() * edges.length)];
      v.lerpVectors(nodes[i], nodes[j], Math.random()).add(new THREE.Vector3(rnd(-0.008, 0.008), rnd(-0.008, 0.008), rnd(-0.008, 0.008)));
    }
    pos.set([v.x * 0.95, v.y * 0.95, v.z * 0.95], k * 3);
  }
  return { pos, acc };
}

// ── Shaders ────────────────────────────────────────────────────────────────
const vertex = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uSize;
  uniform float uPixel;
  uniform vec2 uMouse;
  uniform float uMouseOn;
  uniform float uAspect;
  attribute vec3 aB;
  attribute vec3 aC;
  attribute vec3 aFlow;
  attribute vec3 aRand;
  attribute vec3 aMeta; // x : hauteur relative, y : accent du site, z : accent du réseau
  varying vec3 vColor;
  varying float vAlpha;

  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec3 uSnow;
  uniform vec3 uAmber;

  float stagger(float m, float r) {
    return smoothstep(r * 0.45, r * 0.45 + 0.55, clamp(m, 0.0, 1.0));
  }
  mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

  void main() {
    float r = aRand.x;
    vec3 A = position;
    A.y += sin(uTime * 0.9 + r * 40.0) * 0.004;

    vec3 B = aB;
    B.z += sin(uTime * 0.6 + B.x * 2.0) * 0.03;

    vec3 C = aC;
    C.xz = rot(uTime * 0.12) * C.xz;
    C.yz = rot(0.35) * C.yz;
    C *= 1.0 + 0.02 * sin(uTime * 1.4 + r * 6.0);

    // Flux : des voies qui convergent vers un agent au centre, puis repartent
    float fx = fract(aFlow.z + uTime * 0.055) * 3.6 - 1.8;
    float squeeze = 0.12 + 0.88 * smoothstep(0.0, 1.5, abs(fx));
    vec3 Dp = vec3(fx, aFlow.x * squeeze, aFlow.y * squeeze);
    float hub = smoothstep(0.32, 0.0, abs(fx));
    Dp += vec3(0.0, sin(uTime * 2.0 + r * 30.0), cos(uTime * 2.0 + r * 30.0)) * hub * 0.06;

    float t1 = stagger(uMorph, aRand.y);
    float t2 = stagger(uMorph - 1.0, aRand.y);
    float t3 = stagger(uMorph - 2.0, aRand.y);
    vec3 p = mix(A, Dp, t1);
    p = mix(p, C, t2);
    p = mix(p, B, t3);

    // Tourbillon pendant les transitions
    float tr = sin(3.14159 * t1) + sin(3.14159 * t2) + sin(3.14159 * t3);
    p += tr * 0.22 * vec3(sin(uTime * 0.7 + r * 21.0), cos(uTime * 0.5 + r * 13.0), sin(uTime * 0.6 + r * 7.0));

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * mv;

    // Le curseur écarte les points
    vec2 ndc = clip.xy / clip.w;
    vec2 dlt = (ndc - uMouse) * vec2(uAspect, 1.0);
    float dist = length(dlt);
    float push = smoothstep(0.28, 0.0, dist) * uMouseOn;
    mv.xy += normalize(dlt + 1e-5) * push * 0.16 * (-mv.z / 4.0);
    gl_Position = projectionMatrix * mv;

    // Couleurs : relief en courbes de niveau, formes en neige, agents en ambre
    float h = aMeta.x;
    float contour = smoothstep(0.08, 0.0, abs(fract(h * 11.0) - 0.5) - 0.42);
    vec3 cA = mix(uLow, uHigh, smoothstep(0.0, 0.9, h));
    cA = mix(cA, uSnow, contour * 0.6);
    float aA = mix(0.28, 0.95, smoothstep(0.02, 0.6, h)) + contour * 0.2;

    vec3 cB = mix(uSnow, uAmber, aMeta.y);
    vec3 cC = mix(uSnow * 0.9, uAmber, aMeta.z);
    vec3 cD = mix(uSnow * 0.85, uAmber, hub);
    float aD = smoothstep(1.8, 1.35, abs(fx));

    vec3 col = mix(cA, cD, t1);
    col = mix(col, cC, t2);
    col = mix(col, cB, t3);
    float alpha = mix(aA, aD, t1);
    alpha = mix(alpha, 0.85, t2);
    alpha = mix(alpha, 0.9, t3);

    vColor = col + push * 0.4;
    vAlpha = alpha;
    float accent = max(aMeta.z * t2 * (1.0 - t3), aMeta.y * t3);
    gl_PointSize = uSize * uPixel * (0.55 + aRand.z * 0.9) * (1.0 + accent * 0.6 + push) / -mv.z;
  }
`;

const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.15, d) * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;

const agentVertex = /* glsl */ `
  uniform float uSize;
  uniform float uPixel;
  attribute float aFade;
  varying float vFade;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vFade = aFade;
    gl_PointSize = uSize * uPixel * (0.35 + aFade * aFade * 1.6) / -mv.z;
  }
`;
const agentFragment = /* glsl */ `
  uniform vec3 uAmber;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float core = smoothstep(0.22, 0.0, d);
    float halo = smoothstep(0.5, 0.0, d) * 0.35;
    float a = (core + halo) * vFade * uOpacity;
    gl_FragColor = vec4(mix(uAmber, vec3(1.0), core * vFade * 0.5), a);
  }
`;

// Trajets des dameuses : des boucles qui épousent le relief
const AGENTS = 9;
const TRAIL = 34;
const routes = Array.from({ length: AGENTS }, (_, i) => ({
  ax: 1.25 - (i % 3) * 0.12,
  az: 0.55 + (i % 4) * 0.06,
  fa: 0.7 + (i % 5) * 0.13,
  fb: 1.1 + (i % 3) * 0.21,
  ph: i * 1.7,
  sp: 0.11 + (i % 4) * 0.025,
}));

export default function NightScene({ trackId }: { trackId: string }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    const track = document.getElementById(trackId);
    if (!mount || !track) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.matchMedia("(max-width: 767px)").matches;
    const N = small ? 15000 : 28000;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
    } catch {
      return; // Pas de WebGL : le fond nuit suffit
    }
    const dpr = Math.min(window.devicePixelRatio, small ? 2 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
    const group = new THREE.Group();
    scene.add(group);

    // ── Géométrie des points
    const A = new Float32Array(N * 3);
    const Bp = new Float32Array(N * 3);
    const flow = new Float32Array(N * 3);
    const rand = new Float32Array(N * 3);
    const meta = new Float32Array(N * 3);

    // Relief : tirage pondéré par l'altitude, pour que le fond de vallée reste clairsemé
    let maxH = 0;
    for (let x = -W; x <= W; x += 0.02) for (let z = -D; z <= D; z += 0.02) maxH = Math.max(maxH, terrain(x, z));
    const hs = new Float32Array(N);
    for (let k = 0; k < N; ) {
      const x = rnd(-W, W);
      const z = rnd(-D, D);
      const h = terrain(x, z);
      const keep = 0.04 + 0.96 * Math.min(1, (h / maxH) * 3.2);
      if (Math.random() > keep) continue;
      hs[k] = h;
      A.set([x, h, z], k * 3);
      k++;
    }
    for (let k = 0; k < N; k++) meta[k * 3] = hs[k] / maxH;

    const browserPick = pick(browserSamplers());
    for (let k = 0; k < N; k++) {
      const s = browserPick();
      const [x, y, z] = s.fn();
      Bp.set([x, y, z], k * 3);
      meta[k * 3 + 1] = s.accent ?? 0;
    }

    const net = networkPoints(N);
    for (let k = 0; k < N; k++) meta[k * 3 + 2] = net.acc[k];

    const lanes = 7;
    for (let k = 0; k < N; k++) {
      const lane = Math.floor(Math.random() * lanes);
      const ly = (lane / (lanes - 1) - 0.5) * 1.5 + gauss() * 0.018;
      const lz = (Math.random() - 0.5) * 0.3 + gauss() * 0.01;
      flow.set([ly, lz, Math.random()], k * 3);
      rand.set([Math.random(), Math.random(), Math.random()], k * 3);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(A, 3));
    geo.setAttribute("aB", new THREE.BufferAttribute(Bp, 3));
    geo.setAttribute("aC", new THREE.BufferAttribute(net.pos, 3));
    geo.setAttribute("aFlow", new THREE.BufferAttribute(flow, 3));
    geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 3));
    geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);

    const uniforms = {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uSize: { value: small ? 7 : 8 },
      uPixel: { value: dpr },
      uMouse: { value: new THREE.Vector2(9, 9) },
      uMouseOn: { value: 0 },
      uAspect: { value: 1 },
      uLow: { value: new THREE.Color(0x2b4a78) },
      uHigh: { value: new THREE.Color(0xc9d8ea) },
      uSnow: { value: new THREE.Color(0xeef3f8) },
      uAmber: { value: new THREE.Color(0xffb13b) },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    group.add(points);

    // ── Agents (dameuses)
    const agentPos = new Float32Array(AGENTS * TRAIL * 3);
    const agentFade = new Float32Array(AGENTS * TRAIL);
    for (let i = 0; i < AGENTS; i++) for (let k = 0; k < TRAIL; k++) agentFade[i * TRAIL + k] = 1 - k / TRAIL;
    const agentGeo = new THREE.BufferGeometry();
    agentGeo.setAttribute("position", new THREE.BufferAttribute(agentPos, 3));
    agentGeo.setAttribute("aFade", new THREE.BufferAttribute(agentFade, 1));
    agentGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    const agentUniforms = {
      uSize: { value: small ? 26 : 30 },
      uPixel: { value: dpr },
      uAmber: { value: new THREE.Color(0xffb13b) },
      uOpacity: { value: 1 },
    };
    const agentMat = new THREE.ShaderMaterial({
      vertexShader: agentVertex,
      fragmentShader: agentFragment,
      uniforms: agentUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const agents = new THREE.Points(agentGeo, agentMat);
    group.add(agents);

    const updateAgents = (t: number) => {
      for (let i = 0; i < AGENTS; i++) {
        const r = routes[i];
        for (let k = 0; k < TRAIL; k++) {
          const s = t * r.sp - k * 0.011 + r.ph;
          const x = r.ax * Math.sin(s * r.fa);
          const z = r.az * Math.sin(s * r.fb + r.ph);
          agentPos.set([x, terrain(x, z) + 0.012, z], (i * TRAIL + k) * 3);
        }
      }
      agentGeo.attributes.position.needsUpdate = true;
    };

    // ── Taille et cadrage
    let width = 1, height = 1, portrait = false;
    const resize = () => {
      width = mount.clientWidth;
      height = mount.clientHeight;
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      uniforms.uAspect.value = camera.aspect;
      portrait = camera.aspect < 1.05;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // ── Scroll : position des chapitres → forme
    const chapters = Array.from(track.querySelectorAll<HTMLElement>("[data-chapter]"));
    let morphTarget = 0;
    const readScroll = () => {
      const vh = window.innerHeight;
      morphTarget = chapters.reduce((sum, el) => {
        const top = el.getBoundingClientRect().top;
        return sum + Math.min(Math.max((vh * 0.92 - top) / (vh * 0.6), 0), 1);
      }, 0);
    };
    readScroll();
    window.addEventListener("scroll", readScroll, { passive: true });

    // ── Pointeur
    const mouse = new THREE.Vector2(9, 9);
    let mouseOn = 0;
    let lastMove = 0;
    const onMove = (e: PointerEvent) => {
      const r = mount.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      lastMove = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    // ── Boucle (coupée hors écran et onglet caché)
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0 });
    io.observe(mount);

    let morph = morphTarget;
    const camPos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const smoothMouse = new THREE.Vector2();
    let last = performance.now();
    let time = reduce ? 4 : 0;
    let frame = 0;

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!visible || document.hidden) return;
      if (!reduce) time += dt;
      morph += (morphTarget - morph) * (reduce ? 1 : Math.min(dt * 3.2, 1));

      const idle = performance.now() - lastMove > 1800;
      mouseOn += ((idle ? 0 : 1) - mouseOn) * Math.min(dt * 4, 1);
      smoothMouse.lerp(mouse, Math.min(dt * 6, 1));
      uniforms.uMouse.value.copy(smoothMouse);
      uniforms.uMouseOn.value = reduce ? 0 : mouseOn;
      uniforms.uTime.value = time;
      uniforms.uMorph.value = morph;

      // Caméra : de haut sur le massif, puis de face pour les autres formes
      const m1 = smooth(0, 1, morph);
      const dist = 4.3;
      camPos.set(0, THREE.MathUtils.lerp(1.55, 0.05, m1), THREE.MathUtils.lerp(3.85, dist, m1));
      look.set(0, THREE.MathUtils.lerp(0.12, 0, m1), 0);
      if (!reduce) {
        camPos.x += smoothMouse.x * 0.18 * (mouse.x < 5 ? 1 : 0);
        camPos.y += smoothMouse.y * 0.08 * (mouse.y < 5 ? 1 : 0);
      }
      camera.position.copy(camPos);
      camera.lookAt(look);

      // Cadrage selon l'écran : à droite sur ordinateur, en haut sur téléphone
      const visW = 2 * dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * camera.aspect;
      if (portrait) {
        const sHero = Math.min(1.1, (visW * 1.75) / (2 * W));
        const sForm = Math.min(1, (visW * 0.9) / 2.8);
        group.scale.setScalar(THREE.MathUtils.lerp(sHero, sForm, m1));
        group.position.set(0, THREE.MathUtils.lerp(0.36, 0.48, m1), 0);
      } else {
        const sForm = Math.min(0.8, (visW * 0.46) / 2.8);
        group.scale.setScalar(THREE.MathUtils.lerp(0.92, sForm, m1));
        group.position.set(THREE.MathUtils.lerp(0.62, visW * 0.24, m1), THREE.MathUtils.lerp(-0.08, 0.05, m1), 0);
      }
      group.rotation.y = THREE.MathUtils.lerp(-0.12 + Math.sin(time * 0.08) * 0.05, 0, m1);

      agentUniforms.uOpacity.value = 1 - smooth(0, 0.6, morph);
      if (agentUniforms.uOpacity.value > 0.001) updateAgents(time);
      agents.visible = agentUniforms.uOpacity.value > 0.001;

      renderer.render(scene, camera);
    };
    tick();
    mount.dataset.ready = "true";

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", readScroll);
      window.removeEventListener("pointermove", onMove);
      geo.dispose();
      mat.dispose();
      agentGeo.dispose();
      agentMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [trackId]);

  return <div ref={mountRef} aria-hidden className="absolute inset-0" />;
}
