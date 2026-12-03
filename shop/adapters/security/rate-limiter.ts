import type { RateLimiter } from "../../ports/index.ts";

// Limiteur en mémoire, par fenêtre fixe. Suffisant pour un seul serveur ; à remplacer par Redis à plusieurs.
export function memoryRateLimiter(max: number, windowMs: number, now = () => Date.now()): RateLimiter {
  const hits = new Map<string, { n: number; until: number }>();
  return {
    hit(key) {
      const t = now();
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.until <= t) hits.delete(k);
      const h = hits.get(key);
      if (!h || h.until <= t) {
        hits.set(key, { n: 1, until: t + windowMs });
        return true;
      }
      h.n++;
      return h.n <= max;
    },
    reset(key) {
      hits.delete(key);
    },
  };
}
