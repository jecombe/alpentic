"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

// Portrait en relief : une photo + une carte de profondeur (générée par IA) déforment
// un plan, imprimé de bas en haut couche par couche, qui suit la souris.
// Texture : R = profondeur, G = masque de détourage, B = luminance de la photo.
const LAYERS = 160;
const PRINT_SECONDS = 7;

const vertex = /* glsl */ `
  uniform sampler2D uData;
  uniform float uDepth;
  varying vec2 vUv;
  varying vec3 vPos;
  varying float vY;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.z += texture2D(uData, uv).r * uDepth;
    vY = position.y + 0.5;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uData;
  uniform float uPrint;
  uniform float uLines;
  uniform vec3 uPaper;
  uniform vec3 uInk;
  uniform vec3 uSignal;
  varying vec2 vUv;
  varying vec3 vPos;
  varying float vY;
  void main() {
    vec4 data = texture2D(uData, vUv);
    if (data.g < 0.5 || vY > uPrint) discard;
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    float light = clamp(dot(n, normalize(vec3(-0.4, 0.5, 0.8))), 0.0, 1.0);
    float lum = smoothstep(0.06, 0.82, data.b);
    vec3 col = mix(uInk, uPaper, lum) * (0.82 + 0.18 * light);
    // Lignes de couche, comme sur une vraie pièce imprimée
    float k = vY * uLines;
    float d = abs(fract(k) - 0.5) / fwidth(k);
    col = mix(col, uInk, (1.0 - min(d, 1.0)) * 0.12);
    col = mix(col, uSignal, smoothstep(0.008, 0.0, uPrint - vY));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export default function PortraitScene({
  src = "/portrait-data.png",
  label = "Portrait du fondateur en relief 3D, imprimé couche par couche",
}: {
  src?: string;
  label?: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);

    const texture = new THREE.TextureLoader().load(src, () => (loaded = true));
    texture.colorSpace = THREE.NoColorSpace;
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;

    const uniforms = {
      uData: { value: texture },
      uDepth: { value: 0.22 },
      uPrint: { value: reduceMotion ? 1.01 : 0 },
      uLines: { value: LAYERS },
      uPaper: { value: new THREE.Color(0xf8fafb) },
      uInk: { value: new THREE.Color(0x0a1630) },
      uSignal: { value: new THREE.Color(0xffb13b) },
    };
    const geo = new THREE.PlaneGeometry(1, 1, 320, 320);
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms });
    const bust = new THREE.Mesh(geo, mat);
    bust.position.z = -0.12;
    const pivot = new THREE.Group();
    pivot.add(bust);
    scene.add(pivot);

    // Rotation vers la souris, relative au centre du portrait
    const target = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const r = mount.getBoundingClientRect();
      target.x = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 1.5), -1, 1);
      target.y = THREE.MathUtils.clamp((e.clientY - (r.top + r.height / 2)) / (r.height * 1.5), -1, 1);
    };
    window.addEventListener("pointermove", onMove);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const halfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(0, 0, Math.max(0.56 / halfTan, 0.56 / (halfTan * camera.aspect)));
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    // L'impression démarre quand le portrait entre dans l'écran, une seule fois
    let visible = false;
    let started = reduceMotion;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) started = true;
    }, { threshold: 0.35 });
    io.observe(mount);

    let loaded = false;
    let printT = 0;
    let lastLayer = -1;
    let rotX = 0, rotY = 0;
    const timer = new THREE.Timer();
    timer.connect(document);
    let raf = 0;

    const tick = (time: number) => {
      raf = requestAnimationFrame(tick);
      timer.update(time);
      if (!visible || !loaded) return;
      const dt = Math.min(timer.getDelta(), 0.05);

      if (started && printT < PRINT_SECONDS) printT += dt;
      const p = reduceMotion ? 1 : Math.min(printT / PRINT_SECONDS, 1);
      uniforms.uPrint.value = p * 1.01;
      const layer = Math.round(p * LAYERS);
      if (layer !== lastLayer && layerRef.current) {
        lastLayer = layer;
        layerRef.current.textContent = String(layer).padStart(3, "0");
      }

      const sway = reduceMotion ? 0 : Math.sin(time * 0.0004) * 0.08;
      rotY += (target.x * 0.4 + sway - rotY) * 0.06;
      rotX += (target.y * 0.18 - rotX) * 0.06;
      pivot.rotation.set(rotX, rotY, 0);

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
      texture.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [src]);

  return (
    <figure className="relative h-full w-full">
      <div ref={mountRef} role="img" aria-label={label} className="h-full w-full" />
      <figcaption aria-hidden className="t-label pointer-events-none absolute bottom-2 left-0 tabular-nums text-muted">
        Couche <span ref={layerRef} className="text-ink">000</span> / {LAYERS}
      </figcaption>
    </figure>
  );
}
