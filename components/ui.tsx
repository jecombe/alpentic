import Link from "next/link";
import { FROM_LABEL, type Offer, type RecurringBlock } from "@/lib/content";

// Primitives du design system (voir DESIGN.md)

export function Lines({ lines, now, className }: { lines: React.ReactNode[]; now?: boolean; className?: string }) {
  return (
    <span data-lines={now ? "now" : ""} className={className}>
      {lines.map((l, i) => (
        <span key={i} className="line-mask">
          <span>{l}</span>
        </span>
      ))}
    </span>
  );
}

export function Label({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`t-label text-muted ${className}`}>{children}</p>;
}

// Filet + étiquette numérotée + compteur, en tête de chaque section
export function SectionHead({ num, label, meta }: { num: string; label: string; meta?: string }) {
  return (
    <div className="flex items-baseline justify-between border-t border-rule pt-3">
      <p className="t-label">
        <span className="text-muted">({num})</span> {label}
      </p>
      {meta && <p className="t-label text-muted">{meta}</p>}
    </div>
  );
}

// Paragraphe d'intention, première ligne en retrait, mots qui s'allument au scroll
export function Statement({ text, className = "" }: { text: string; className?: string }) {
  return (
    <p data-words className={`t-lead indent-[16%] ${className}`}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="w">
          {w}{" "}
        </span>
      ))}
    </p>
  );
}

export function ArrowLink({ href, children, external }: { href: string; children: React.ReactNode; external?: boolean }) {
  const cls = "group inline-flex items-baseline gap-2";
  const inner = (
    <>
      <span className="link-u">{children}</span>
      <span aria-hidden className="transition-transform duration-500 group-hover:-translate-y-0.5 group-hover:translate-x-0.5">↗</span>
    </>
  );
  if (external || href.startsWith("#") || href.startsWith("mailto:"))
    return (
      <a href={href} className={cls} {...(external ? { target: "_blank", rel: "noopener" } : {})}>
        {inner}
      </a>
    );
  return (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  );
}

// Bouton rond magnétique (l'aimantation est câblée dans Effects)
export function RoundButton({ href, children, tone = "ink", size = "md" }: { href: string; children: React.ReactNode; tone?: "ink" | "signal"; size?: "md" | "lg" }) {
  const cls = `group relative flex shrink-0 items-center justify-center rounded-full text-center text-[0.95rem] leading-tight ${
    tone === "ink" ? "bg-ink text-chalk" : "bg-signal text-ink"
  } ${size === "lg" ? "h-40 w-40 sm:h-48 sm:w-48" : "h-28 w-28 sm:h-32 sm:w-32"}`;
  const inner = <span data-magnetic-inner className="px-4">{children}</span>;
  return href.startsWith("/") ? (
    <Link href={href} data-magnetic className={cls}>
      {inner}
    </Link>
  ) : (
    <a href={href} data-magnetic className={cls}>
      {inner}
    </a>
  );
}

// Grille tarifaire : une offre par ligne, séparées par des filets
export function PriceList({ offers, locale = "fr" }: { offers: Offer[]; locale?: "fr" | "en" }) {
  return (
    <ul className="border-b border-rule">
      {offers.map((o, i) => (
        <li key={o.name} data-fade className="grid grid-cols-12 gap-x-[var(--gutter)] gap-y-4 border-t border-rule py-8 sm:py-10">
          <div className="col-span-12 md:col-span-4">
            <p className="t-label text-muted">{String(i + 1).padStart(2, "0")}</p>
            <h3 className="t-h3 mt-3">{o.name}</h3>
            {o.tag && <p className="t-label mt-3 inline-block bg-signal px-1.5 py-0.5">{o.tag}</p>}
          </div>
          <div className="col-span-12 sm:col-span-8 md:col-span-5">
            <p className="max-w-md">{o.pitch}</p>
            <ul className="mt-4 space-y-1.5 text-[0.95rem] text-muted">
              {o.includes.map((inc) => (
                <li key={inc} className="flex gap-3">
                  <span aria-hidden className="text-ink">—</span>
                  {inc}
                </li>
              ))}
            </ul>
          </div>
          <div className="col-span-12 sm:col-span-4 sm:text-right md:col-span-3">
            {o.from && <p className="t-label mb-2 text-muted">{FROM_LABEL[locale]}</p>}
            <p className="whitespace-nowrap font-serif text-[clamp(2rem,3.4vw,3.4rem)] font-light leading-none tracking-[-0.03em]">{o.price}</p>
            {o.example && <p className="mt-3 text-[0.85rem] leading-snug text-muted sm:ml-auto sm:max-w-[16rem]">{o.example}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

// Ce qui se paie après la mise en ligne : des cartes côte à côte, sans jargon
export function RecurringCosts({ block, className = "" }: { block: RecurringBlock; className?: string }) {
  return (
    <section data-fade className={`rounded-[6px] border border-rule p-5 sm:p-7 ${className}`}>
      <h3 className="t-label text-muted">{block.title}</h3>
      <p className="mt-3 max-w-2xl">{block.intro}</p>
      <ul className={`mt-6 grid gap-4 sm:grid-cols-2 ${block.items.length > 2 ? "lg:grid-cols-3" : ""}`}>
        {block.items.map((it) => (
          <li key={it.name} className="rounded-[6px] bg-chalk p-5">
            <div className="flex flex-col gap-1.5">
              <p className="font-medium">{it.name}</p>
              <p className="whitespace-nowrap font-serif text-[1.6rem] font-light leading-none tracking-[-0.02em]">{it.price}</p>
            </div>
            {it.tag && <p className="t-label mt-2 inline-block bg-signal px-1.5 py-0.5">{it.tag}</p>}
            <p className="mt-3 text-[0.95rem] text-muted">{it.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Accordion({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="border-b border-rule">
      {items.map((f) => (
        <details key={f.q} className="group border-t border-rule">
          <summary className="flex list-none items-center justify-between gap-6 py-6 text-lg [&::-webkit-details-marker]:hidden">
            {f.q}
            <span aria-hidden className="font-serif text-3xl font-light leading-none transition-transform duration-500 group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="max-w-2xl pb-7 text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

// En-tête des pages intérieures
export function PageHero({ num, label, title, intro, aside }: { num: string; label: string; title: React.ReactNode[]; intro: string; aside?: React.ReactNode }) {
  return (
    <header className="px-[var(--gutter)] pb-[calc(var(--section)*0.6)] pt-36 sm:pt-44">
      <Label>
        ({num}) {label}
      </Label>
      <h1 className="t-display mt-6">
        <Lines now lines={title} />
      </h1>
      <div className="mt-12 grid grid-cols-12 gap-x-[var(--gutter)] gap-y-8">
        <p data-fade className="col-span-12 max-w-xl text-lg sm:col-span-7 md:col-span-5 md:col-start-5">
          {intro}
        </p>
        {aside && <div data-fade className="col-span-12 sm:col-span-5 md:col-span-3 md:col-start-10">{aside}</div>}
      </div>
    </header>
  );
}
