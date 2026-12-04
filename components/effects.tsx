"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

// Câble toutes les animations déclarées par attributs data-* dans la page.
export default function Effects() {
  const cursorRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const lenis = reduce ? null : new Lenis({ lerp: 0.09 });
    const raf = (time: number) => lenis?.raf(time * 1000);
    // Liens d'ancre : défilement doux (délégué, car la nav reste montée entre les pages)
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!a || !lenis) return;
      const id = a.getAttribute("href")!;
      e.preventDefault();
      lenis.scrollTo(id === "#" ? 0 : id, { duration: 1.6 });
    };
    if (lenis) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);
      document.addEventListener("click", onClick);
    }

    const ctx = gsap.context(() => {
      if (reduce) return;

      // Lignes de titre qui montent depuis leur masque
      gsap.utils.toArray<HTMLElement>("[data-lines]").forEach((el) => {
        gsap.from(el.querySelectorAll(".line-mask > span"), {
          yPercent: 115,
          rotate: 2,
          duration: 1.3,
          ease: "expo.out",
          stagger: 0.09,
          delay: el.dataset.lines === "now" ? 0.95 : 0,
          scrollTrigger: el.dataset.lines === "now" ? undefined : { trigger: el, start: "top 85%" },
        });
      });

      // Pastilles qui sautent en place après les titres
      gsap.utils.toArray<HTMLElement>("[data-pop]").forEach((el, i) => {
        gsap.from(el, { scale: 0, duration: 0.9, ease: "back.out(2.2)", delay: 0.7 + i * 0.12 });
      });

      // Mots qui s'allument au fil du scroll
      gsap.utils.toArray<HTMLElement>("[data-words]").forEach((el) => {
        gsap.fromTo(
          el.querySelectorAll(".w"),
          { opacity: 0.12 },
          { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: el, start: "top 75%", end: "bottom 45%", scrub: true } },
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-fade]").forEach((el) => {
        gsap.from(el, { y: 40, opacity: 0, duration: 1.1, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 88%" } });
      });

      gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((el) => {
        const amount = parseFloat(el.dataset.parallax || "0.2");
        gsap.to(el, {
          yPercent: amount * 100,
          ease: "none",
          scrollTrigger: { trigger: el.parentElement, start: "top top", end: "bottom top", scrub: true },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-scale-in]").forEach((el) => {
        gsap.fromTo(el, { scale: 1.3 }, { scale: 1, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
      });

      // Bandeau défilant, accéléré par la vitesse de scroll
      gsap.utils.toArray<HTMLElement>("[data-marquee]").forEach((el) => {
        const dir = el.dataset.marquee === "reverse" ? 1 : -1;
        const tween = gsap.to(el, { xPercent: 50 * dir, duration: 28, ease: "none", repeat: -1 });
        if (dir === 1) gsap.set(el, { xPercent: -50 });
        ScrollTrigger.create({
          onUpdate: (self) => {
            const v = Math.min(Math.abs(self.getVelocity()) / 300, 6);
            gsap.to(tween, { timeScale: 1 + v, duration: 0.2, overwrite: true });
            gsap.to(tween, { timeScale: 1, duration: 1.2, delay: 0.2 });
          },
        });
      });

      // Section épinglée qui défile à l'horizontale (desktop uniquement)
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px)", () => {
        gsap.utils.toArray<HTMLElement>("[data-hscroll]").forEach((section) => {
          const track = section.querySelector<HTMLElement>("[data-hscroll-track]")!;
          const distance = () => track.scrollWidth - window.innerWidth;
          gsap.to(track, {
            x: () => -distance(),
            ease: "none",
            scrollTrigger: { trigger: section, start: "top top", end: () => `+=${distance()}`, pin: true, scrub: 1, invalidateOnRefresh: true },
          });
        });
      });
    });

    // Curseur personnalisé
    const cursor = cursorRef.current;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let cleanupCursor = () => {};
    if (cursor && finePointer && !reduce) {
      document.body.classList.add("has-cursor");
      const xTo = gsap.quickTo(cursor, "x", { duration: 0.35, ease: "power3" });
      const yTo = gsap.quickTo(cursor, "y", { duration: 0.35, ease: "power3" });
      const move = (e: PointerEvent) => {
        gsap.set(cursor, { opacity: 1 });
        xTo(e.clientX);
        yTo(e.clientY);
        const target = (e.target as HTMLElement).closest<HTMLElement>("[data-cursor], a, button, summary");
        const label = target?.dataset.cursor ?? "";
        if (labelRef.current) labelRef.current.textContent = label;
        gsap.to(cursor, { scale: target ? (label ? 7 : 3.5) : 1, duration: 0.35, ease: "power3" });
      };
      window.addEventListener("pointermove", move);
      cleanupCursor = () => {
        window.removeEventListener("pointermove", move);
        document.body.classList.remove("has-cursor");
      };
    }

    // Boutons ronds aimantés
    const magnets: (() => void)[] = [];
    if (finePointer && !reduce) {
      document.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((el) => {
        const inner = el.querySelector<HTMLElement>("[data-magnetic-inner]");
        const move = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          const dx = e.clientX - (r.left + r.width / 2);
          const dy = e.clientY - (r.top + r.height / 2);
          gsap.to(el, { x: dx * 0.35, y: dy * 0.35, duration: 0.6, ease: "power3" });
          if (inner) gsap.to(inner, { x: dx * 0.15, y: dy * 0.15, duration: 0.6, ease: "power3" });
        };
        const leave = () => gsap.to([el, inner], { x: 0, y: 0, duration: 1.1, ease: "elastic.out(1, 0.35)" });
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
        magnets.push(() => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerleave", leave);
        });
      });
    }

    // Les polices et images changent les hauteurs : on recalcule une fois tout chargé
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);
    document.fonts?.ready.then(refresh);

    return () => {
      ctx.revert();
      gsap.ticker.remove(raf);
      document.removeEventListener("click", onClick);
      lenis?.destroy();
      cleanupCursor();
      magnets.forEach((off) => off());
      window.removeEventListener("load", refresh);
    };
  }, []);

  return (
    <div
      ref={cursorRef}
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[100] -ml-1.5 -mt-1.5 flex h-3 w-3 items-center justify-center rounded-full bg-chalk opacity-0 mix-blend-difference"
    >
      <span ref={labelRef} className="font-mono text-[1.6px] uppercase tracking-wider text-ink" />
    </div>
  );
}
