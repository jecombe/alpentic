import { sql } from "drizzle-orm";
import type { SalesTeam } from "../../ports/index.ts";
import type { Db } from "./client.ts";

// Lit l'équipe commerciale dans la table `public.sellers`, tenue par le service de prospection
// (prospect/src/db/schema.ts) dans la même base. Lecture seule : le site ne modifie jamais l'équipe.
// Sans la table (base sans prospection, tests), personne n'a le droit de faire des devis.
export function drizzleSalesTeam(db: Db): SalesTeam {
  return {
    async quoterByEmail(email) {
      try {
        const rows = await db.execute<{ name: string }>(sql`
          SELECT name FROM public.sellers
          WHERE email = ${email.trim().toLowerCase()} AND active AND 'devis' = ANY(rights)
          LIMIT 1`);
        const row = rows[0];
        return row ? { name: row.name } : null;
      } catch (err) {
        // Table absente (Drizzle range l'erreur PostgreSQL dans `cause`)
        const e = err as { code?: string; cause?: { code?: string } };
        if ((e.code ?? e.cause?.code) === "42P01") return null;
        throw err;
      }
    },
  };
}
