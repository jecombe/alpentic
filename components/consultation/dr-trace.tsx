// Dr Trace : le logo « La trace » devenu moniteur cardiaque. Les deux crêtes du fond restent,
// la crête de devant bat comme un électrocardiogramme, le phare ambre clignote au rythme du pouls.
// Humeur : calme (au repos), réfléchit (pouls rapide), terminé (pouls lent et posé).
import { MARK } from "@/lib/brand";

export type Mood = "calm" | "thinking" | "done";

const SPEED: Record<Mood, string> = { calm: "2.4s", thinking: "0.85s", done: "3.6s" };

// Crête de devant + battement : la montée, un plat, le pic, le creux, le retour au calme
const ECG = "M4 42 L15 28 L21 35 L25 35 L28 21 L31 44 L34 31 L36.5 35 L44 35";

// `still` : sans animation (avatars des bulles : seul l'en-tête bat)
export function DrTrace({ mood = "calm", className = "", label, still = false }: { mood?: Mood; className?: string; label?: string; still?: boolean }) {
  return (
    <svg
      viewBox={MARK.viewBox}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ ["--ecg" as string]: SPEED[mood] }}
    >
      <g fill="none" stroke="currentColor" strokeWidth={MARK.stroke} strokeLinecap="round" strokeLinejoin="round">
        {MARK.ridges.slice(0, 2).map((r) => (
          <path key={r.d} d={r.d} opacity={r.opacity * 0.8} />
        ))}
        <path d={ECG} opacity={0.22} />
        {still ? <path d={ECG} /> : <path d={ECG} pathLength={100} className="ecg-trace" />}
      </g>
      <circle cx={28} cy={21} r={2.6} className={still ? "fill-signal" : "ecg-beat fill-signal"} />
    </svg>
  );
}

// Grand écran de monitoring : la trace défile en continu, comme sur un moniteur de bloc
const STRIP = "M0 40 L30 40 L42 24 L52 34 L62 34 L67 14 L72 52 L77 30 L81 40 L120 40";

export function Monitor({ mood = "calm", className = "" }: { mood?: Mood; className?: string }) {
  // Deux périodes côte à côte : en glissant de la moitié, la boucle est invisible
  const periods = [0, 120, 240, 360];
  return (
    <svg
      viewBox="0 0 240 60"
      preserveAspectRatio="none"
      className={`[mask-image:linear-gradient(90deg,transparent,black_35%)] ${className}`}
      aria-hidden
      style={{ ["--ecg" as string]: SPEED[mood] }}
    >
      <g className="ecg-scroll">
        {periods.map((x) => (
          <path key={x} d={STRIP} transform={`translate(${x} 0)`} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}
