ALTER TABLE "leads" ADD COLUMN "needs" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
-- Prospects déjà étudiés : besoin déduit de l'offre conseillée, et « site » quand aucun site n'a été trouvé
UPDATE "leads" SET "needs" = array_remove(ARRAY[
  CASE WHEN "offer" ~* '^\s*(page de lancement|site vitrine|site sur mesure)'
         OR ("website" IS NULL AND "researched_at" IS NOT NULL AND ("audit"->>'found')::boolean IS TRUE) THEN 'site' END,
  CASE WHEN "offer" ~* '^\s*(automatisation|mise en place|assistant)' THEN 'automation' END
], NULL)
WHERE "researched_at" IS NOT NULL;
