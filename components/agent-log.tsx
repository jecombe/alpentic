"use client";

import { useEffect, useState } from "react";
import { nightLog, nightLogEn } from "@/lib/night";
import type { Locale } from "@/lib/i18n";

// Journal qui défile : une ligne arrive toutes les 3 s, les plus anciennes s'éteignent.
const VISIBLE = 4;

export default function AgentLog({ className = "", locale }: { className?: string; locale: Locale }) {
  const log = locale === "en" ? nightLogEn : nightLog;
  const [head, setHead] = useState(VISIBLE - 1);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => !document.hidden && setHead((h) => h + 1), 3000);
    return () => window.clearInterval(id);
  }, []);

  const rows = Array.from({ length: VISIBLE }, (_, k) => {
    const n = head - (VISIBLE - 1 - k);
    return { n, entry: log[((n % log.length) + log.length) % log.length] };
  });

  return (
    <div className={className}>
      <p className="t-label flex items-center gap-2.5 text-glacier">
        <span className="relative flex h-2 w-2">
          <span className="absolute inset-0 animate-ping rounded-full bg-signal opacity-70 motion-reduce:hidden" />
          <span className="relative h-2 w-2 rounded-full bg-signal" />
        </span>
        {locale === "en" ? "Tonight, running on its own (simulation)" : "Cette nuit, en automatique (simulation)"}
      </p>
      <ol className="mt-4 space-y-3" aria-label={locale === "en" ? "Examples of what runs on its own during one night" : "Exemples de ce qui tourne tout seul pendant une nuit"}>
        {rows.map(({ n, entry }, k) => (
          <li
            key={n}
            className="log-row t-log grid grid-cols-[3.4rem_1fr] gap-x-3 border-t border-chalk/10 pt-3"
            style={{ opacity: 0.35 + (k / (VISIBLE - 1)) * 0.65 }}
          >
            <span className="text-signal">{entry.time}</span>
            <span>
              <span className="text-chalk">{entry.who}</span>
              <br />
              <span className="text-glacier">{entry.did}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
