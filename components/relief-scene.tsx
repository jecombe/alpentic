"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

// Un relief de montagne qui s'imprime couche par couche : les courbes de niveau sont les
// couches, la couche en cours est en orange, et le dessus de la coupe apparaît en aplat.
const LAYERS = 120;
const PRINT_SECONDS = 16;
const HOLD_SECONDS = 4;
const RESET_SECONDS = 1.4;
const ALT_MIN = 820; // fond de vallée
const ALT_MAX = 3779; // sommet le plus haut du relief, en mètres

const peaks: [number, number, number, number][] = [
  [-0.15, -0.1, 1.0, 0.26],
  [0.42, 0.22, 0.7, 0.22],
  [-0.52, 0.36, 0.5, 0.2],
  [0.3, -0.48, 0.6, 0.2],
  [-0.55, -0.45, 0.38, 0.18],
  [0.05, 0.55, 0.42, 0.18],
  [0.12, 0.05, 0.55, 0.16],
];

function height(x: number, z: number) {
  const wx = x + 0.1 * Math.sin(2.3 * z + 1);
  const wz = z + 0.1 * Math.sin(2.1 * x + 2);
  let h = 0;
  for (const [px, pz, ph, s] of peaks) h += ph * Math.exp(-((wx - px) ** 2 + (wz - pz) ** 2) / (2 * s * s));
  // Crêtes : sinusoïdes repliées dans plusieurs directions
  let ridge = 0;
  for (let k = 0; k < 4; k++) {
    const a = k * 1.3 + 0.4;
    const f = 4 + k * 3.1;
    ridge += (1 - Math.abs(Math.sin(f * (wx * Math.cos(a) + wz * Math.sin(a)) + k))) / (k + 1.5);
  }
  h += ridge * 0.09 * Math.min(h * 2, 1);
  const r = Math.hypot(x, z);
  const falloff = THREE.MathUtils.smoothstep(r, 0.62, 0.98);
  return h * (1 - falloff);
}

const vertex = /* glsl */ `
  varying float vH;
  varying vec3 vN;
  varying vec2 vXZ;
  void main() {
    vH = position.y;
    vXZ = position.xz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform float uPrint;
  uniform float uLines;
  uniform vec3 uPaper;
  uniform vec3 uShade;
  uniform vec3 uInk;
  uniform vec3 uSignal;
  varying float vH;
  varying vec3 vN;
  varying vec2 vXZ;
  void main() {
    if (length(vXZ) > 1.0 || vH > uPrint) discard;
    if (!gl_FrontFacing) {
      gl_FragColor = vec4(uShade, 1.0);
      #include <colorspace_fragment>
      return;
    }
    float k = vH * uLines;
    float d = abs(fract(k - 0.5) - 0.5) / fwidth(k);
    float line = 1.0 - min(d, 1.0);
    float light = clamp(dot(normalize(vN), normalize(vec3(0.45, 0.8, 0.4))), 0.0, 1.0);
    vec3 col = mix(uShade, uPaper, 0.35 + 0.65 * light);
    col = mix(col, uInk, line * 0.8);
    col = mix(col, uSignal, smoothstep(0.014, 0.0, uPrint - vH));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

// Dessus de la coupe : remplissage croisé, comme dans un logiciel d'impression
const capFragment = /* glsl */ `
  uniform sampler2D uHeight;
  uniform float uPrint;
  uniform vec3 uFill;
  uniform vec3 uInk;
  varying float vH;
  varying vec3 vN;
  varying vec2 vXZ;
  void main() {
    float h = texture2D(uHeight, vXZ * 0.5 + 0.5).r;
    if (length(vXZ) > 1.0 || h < uPrint) discard;
    vec2 g = vec2(vXZ.x + vXZ.y, vXZ.x - vXZ.y) * 16.0;
    vec2 d = abs(fract(g - 0.5) - 0.5) / fwidth(g);
    float line = 1.0 - min(min(d.x, d.y), 1.0);
    gl_FragColor = vec4(mix(uFill, uInk, line * 0.45), 1.0);
    #include <colorspace_fragment>
  }
`;

export default function ReliefScene() {
  const mountRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLSpanElement>(null);
  const altRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);

    // Terrain
    const SEG = 220;
    const geo = new THREE.PlaneGeometry(2, 2, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    let maxH = 0;
    for (let i = 0; i < pos.count; i++) maxH = Math.max(maxH, height(pos.getX(i), pos.getZ(i)));
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)) / maxH);
    geo.computeVertexNormals();

    // Les hauteurs en texture, pour que le dessus de coupe sache où il y a de la matière
    const N = SEG + 1;
    const heightData = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) heightData[i] = Math.round(pos.getY(i) * 255);
    const heightTex = new THREE.DataTexture(heightData, N, N, THREE.RedFormat);
    heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
    heightTex.needsUpdate = true;

    const uniforms = {
      uPrint: { value: 0 },
      uLines: { value: 24 },
      uPaper: { value: new THREE.Color(0xfbf9f5) },
      uShade: { value: new THREE.Color(0xd9d1c2) },
      uInk: { value: new THREE.Color(0x121211) },
      uSignal: { value: new THREE.Color(0xff4d1a) },
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, side: THREE.DoubleSide });
    const relief = new THREE.Group();
    relief.scale.set(1.6, 1.0, 1.6);
    scene.add(relief);
    const terrain = new THREE.Mesh(geo, mat);
    relief.add(terrain);

    const capUniforms = {
      uHeight: { value: heightTex },
      uPrint: uniforms.uPrint,
      uFill: { value: new THREE.Color(0xe8e2d6) },
      uInk: uniforms.uInk,
    };
    const capGeo = new THREE.PlaneGeometry(2, 2);
    capGeo.rotateX(-Math.PI / 2);
    const capMat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: capFragment, uniforms: capUniforms });
    const cap = new THREE.Mesh(capGeo, capMat);
    relief.add(cap);

    // Plateau d'impression : un simple cercle à l'encre
    const plate = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.012, 128), new THREE.MeshBasicMaterial({ color: 0x121211 }));
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = -0.002;
    relief.add(plate);

    const pointer = { x: 0, y: 0, inside: false, moved: false };
    const ndc = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    const onMove = (e: PointerEvent) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      const r = mount.getBoundingClientRect();
      pointer.moved = true;
      pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      if (altRef.current) altRef.current.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
    };
    window.addEventListener("pointermove", onMove);

    let dist = 6;
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      dist = Math.max(1.6 / halfTan, 1.9 / (halfTan * camera.aspect));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    let visible = true;
    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    io.observe(mount);

    const timer = new THREE.Timer();
    timer.connect(document);
    const cycle = PRINT_SECONDS + HOLD_SECONDS + RESET_SECONDS;
    let t = 0;
    let camX = 0, camY = 0;
    let lastLayer = -1;
    let raf = 0;

    const tick = (time: number) => {
      raf = requestAnimationFrame(tick);
      timer.update(time);
      if (!visible) return;
      const dt = Math.min(timer.getDelta(), 0.05);
      t = (t + dt) % cycle;

      // Impression, pause, puis retour rapide à zéro
      let p = 1;
      if (!reduceMotion) {
        if (t < PRINT_SECONDS) p = t / PRINT_SECONDS;
        else if (t > PRINT_SECONDS + HOLD_SECONDS) p = 1 - THREE.MathUtils.smootherstep(t, PRINT_SECONDS + HOLD_SECONDS, cycle);
      }
      uniforms.uPrint.value = p * 1.02 - 0.01;
      cap.position.y = uniforms.uPrint.value;
      const layer = Math.round(p * LAYERS);
      if (layer !== lastLayer && layerRef.current) {
        lastLayer = layer;
        layerRef.current.textContent = String(layer).padStart(3, "0");
      }

      // Caméra en orbite lente, légère parallaxe
      camX += (pointer.x - camX) * 0.04;
      camY += (pointer.y - camY) * 0.04;
      const az = (reduceMotion ? 0 : time * 0.00004) + 0.6 + camX * 0.25;
      const el = 0.62 - camY * 0.08;
      camera.position.set(Math.sin(az) * dist * Math.cos(el), Math.sin(el) * dist, Math.cos(az) * dist * Math.cos(el));
      camera.lookAt(0, 0.15, 0);

      // Altitude sous le curseur
      // (le lancer de rayon ne se refait que si la souris a bougé)
      const alt = altRef.current;
      if (alt && (pointer.moved || !pointer.inside)) {
        pointer.moved = false;
        let shown = false;
        if (pointer.inside) {
          raycaster.setFromCamera(ndc, camera);
          const hit = raycaster.intersectObject(terrain)[0];
          if (hit) {
            const local = terrain.worldToLocal(hit.point.clone());
            if (local.y <= uniforms.uPrint.value && Math.hypot(local.x, local.z) <= 1) {
              const m = Math.round((ALT_MIN + local.y * (ALT_MAX - ALT_MIN)) / 10) * 10;
              alt.textContent = `${m.toLocaleString("fr-FR")} m`;
              shown = true;
            }
          }
        }
        alt.style.opacity = shown ? "1" : "0";
      }

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      ro.disconnect();
      io.disconnect();
      timer.dispose();
      geo.dispose();
      mat.dispose();
      capGeo.dispose();
      capMat.dispose();
      heightTex.dispose();
      plate.geometry.dispose();
      (plate.material as THREE.Material).dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="relative h-full w-full">
      <div
        ref={mountRef}
        role="img"
        aria-label="Animation 3D : un relief de montagne savoyard imprimé couche par couche"
        className="h-full w-full"
      />
      <div ref={altRef} aria-hidden className="t-label pointer-events-none absolute left-0 top-0 bg-ink px-1.5 py-0.5 text-chalk opacity-0 transition-opacity duration-200" />
      <p aria-hidden className="t-label pointer-events-none absolute bottom-3 left-[var(--gutter)] tabular-nums text-muted lg:bottom-auto lg:left-0 lg:top-4">
        Couche <span ref={layerRef} className="text-ink">000</span> / {LAYERS}
      </p>
    </div>
  );
}
