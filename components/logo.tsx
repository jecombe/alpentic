import { BRAND, MARK, WORDMARK } from "@/lib/brand";

// Logo Alpentic « La trace ». Les lignes suivent currentColor ; le phare reste ambre,
// sauf en version mono (utile sous mix-blend-difference, où l'ambre virerait au bleu).

type Props = { className?: string; mono?: boolean; title?: string };

export function LogoMark({ className, mono, title }: Props) {
  return (
    <svg viewBox={MARK.viewBox} className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <g fill="none" stroke="currentColor" strokeWidth={MARK.stroke} strokeLinecap="round" strokeLinejoin="round">
        {MARK.ridges.map((r) => (
          <path key={r.d} d={r.d} opacity={r.opacity} />
        ))}
      </g>
      <circle {...MARK.light} fill={mono ? "currentColor" : BRAND.amber} />
    </svg>
  );
}

// Mot-symbole vectorisé : la hauteur se règle par la classe (h-*), la largeur suit.
export function Wordmark({ className, mono, title }: Props) {
  return (
    <svg
      viewBox={WORDMARK.viewBox}
      className={className}
      style={{ aspectRatio: `${WORDMARK.width} / ${WORDMARK.height}` }}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path d={WORDMARK.d} fill="currentColor" />
      <circle {...WORDMARK.dot} fill={mono ? "currentColor" : BRAND.amber} />
    </svg>
  );
}

// Logotype horizontal : symbole + mot-symbole
export function Logo({ className = "", mono, title = "Alpentic" }: Props) {
  return (
    <span className={`inline-flex items-center gap-[0.32em] ${className}`} role="img" aria-label={title}>
      <LogoMark mono={mono} className="h-[1.25em] w-auto shrink-0 translate-y-[0.04em]" />
      <Wordmark mono={mono} className="h-[0.86em] w-auto" />
    </span>
  );
}
