"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";

// Titre dont les lettres prennent du poids près du curseur (axe wght d'Archivo).
// À l'arrivée, une vague de graisse traverse les lignes une fois.
const LIGHT = 250;
const HEAVY = 780;
const RADIUS = 220;

export default function ProximityTitle({ lines, className = "" }: { lines: string[]; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const chars = Array.from(root.querySelectorAll<HTMLElement>("[data-c]"));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const weights = chars.map(() => ({ w: LIGHT }));
    const apply = () => chars.forEach((c, i) => (c.style.fontVariationSettings = `"wght" ${weights[i].w.toFixed(0)}, "wdth" 125`));
    apply();
    if (reduce) return;

    // Entrée : lignes qui montent, puis une vague de graisse
    const tl = gsap.timeline({ delay: 0.9 });
    tl.fromTo(root.querySelectorAll(".line-mask > span"), { yPercent: 110 }, { yPercent: 0, duration: 1.2, ease: "expo.out", stagger: 0.1 });
    tl.to(weights, {
      keyframes: [{ w: HEAVY, duration: 0.35, ease: "power2.out" }, { w: LIGHT, duration: 0.9, ease: "power2.inOut" }],
      stagger: 0.018,
      onUpdate: apply,
    }, 0.45);

    // Survol : seulement avec une souris
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => { tl.progress(1).kill(); };
    let px = -9999, py = -9999, raf = 0, active = false;
    const frame = () => {
      raf = 0;
      if (tl.isActive()) return;
      let moving = false;
      chars.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
        const f = active ? Math.max(0, 1 - d / RADIUS) : 0;
        const target = LIGHT + (HEAVY - LIGHT) * f * f * (3 - 2 * f);
        const w = weights[i].w + (target - weights[i].w) * 0.22;
        if (Math.abs(w - target) > 0.5) moving = true;
        weights[i].w = w;
      });
      apply();
      if (moving) raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY; active = true; kick(); };
    const leave = () => { active = false; kick(); };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      tl.progress(1).kill();
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <h1 ref={ref} aria-label={lines.join(" ")} className={className}>
      {lines.map((line, i) => (
        <span key={i} aria-hidden className="line-mask">
          <span className="whitespace-nowrap">
            {Array.from(line).map((ch, j) => (
              <span key={j} data-c className="inline-block">
                {ch === " " ? " " : ch}
              </span>
            ))}
          </span>
        </span>
      ))}
    </h1>
  );
}
