"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

type Service = { href: string; title: string; text: string; from: string; points: string[] };

// Index des services : grandes lignes, et une fiche qui suit la souris au survol
export default function ServiceIndex({ services }: { services: Service[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const list = listRef.current;
    const card = cardRef.current;
    if (!list || !card || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const xTo = gsap.quickTo(card, "x", { duration: 0.6, ease: "power3" });
    const yTo = gsap.quickTo(card, "y", { duration: 0.6, ease: "power3" });
    const move = (e: PointerEvent) => {
      xTo(e.clientX);
      yTo(e.clientY);
    };
    list.addEventListener("pointermove", move);
    return () => list.removeEventListener("pointermove", move);
  }, []);

  return (
    <>
      <ul ref={listRef} onPointerLeave={() => setActive(-1)} className="border-b border-rule">
        {services.map((s, i) => (
          <li key={s.href} onPointerEnter={() => setActive(i)}>
            <Link
              href={s.href}
              className="row-fill group grid grid-cols-12 items-baseline gap-x-[var(--gutter)] gap-y-2 border-t border-rule px-[var(--gutter)] py-7 sm:py-9"
            >
              <span className="t-label col-span-2 text-muted transition-colors group-hover:text-ink sm:col-span-1">({String(i + 1).padStart(2, "0")})</span>
              <span className="col-span-10 font-serif text-[clamp(2.6rem,7vw,7rem)] font-light leading-[0.9] tracking-[-0.04em] transition-transform duration-700 ease-[var(--ease-out)] group-hover:translate-x-4 sm:col-span-7">
                {s.title}
              </span>
              <span className="col-span-10 col-start-3 max-w-xs text-muted transition-colors group-hover:text-ink sm:col-span-3 sm:col-start-auto">{s.text}</span>
              <span className="t-label col-span-12 text-right sm:col-span-1">{s.from}</span>
            </Link>
          </li>
        ))}
      </ul>

      {/* Fiche flottante (desktop) */}
      <div ref={cardRef} aria-hidden className="pointer-events-none fixed left-0 top-0 z-40 hidden lg:block">
        <div
          className={`ml-8 mt-8 w-72 origin-top-left bg-ink p-5 text-chalk transition-[opacity,scale,rotate] duration-500 ease-[var(--ease-out)] ${
            active >= 0 ? "rotate-0 scale-100 opacity-100" : "-rotate-6 scale-75 opacity-0"
          }`}
        >
          {services.map((s, i) => (
            <div key={s.href} className={active === i ? "block" : "hidden"}>
              <p className="t-label text-chalk/60">Au programme</p>
              <ul className="mt-3 space-y-1.5 text-[0.95rem]">
                {s.points.map((p) => (
                  <li key={p} className="flex gap-2">
                    <span className="text-signal">—</span>
                    {p}
                  </li>
                ))}
              </ul>
              <p className="mt-5 font-serif text-3xl font-light italic">{s.from}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
