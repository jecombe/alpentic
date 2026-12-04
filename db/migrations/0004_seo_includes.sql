-- Référencement : de base sur la page de lancement, poussé sur le site vitrine et le sur mesure.
-- N'ajoute la ligne que si elle n'y est pas déjà (une offre modifiée dans l'admin garde ses textes).
UPDATE "shop"."offers"
SET "includes_fr" = array_append("includes_fr", 'Référencement de base inclus'),
    "includes_en" = array_append("includes_en", 'Basic SEO included')
WHERE "slug" = 'page-de-lancement' AND NOT ('Référencement de base inclus' = ANY("includes_fr"));
--> statement-breakpoint
UPDATE "shop"."offers"
SET "includes_fr" = array_replace("includes_fr", 'Référencement local et fiche Google', 'Référencement poussé : local, fiche Google, Search Console'),
    "includes_en" = array_replace("includes_en", 'Local SEO and Google Business profile', 'Advanced SEO: local, Google Business profile, Search Console')
WHERE "slug" = 'site-vitrine';
--> statement-breakpoint
UPDATE "shop"."offers"
SET "includes_fr" = array_append("includes_fr", 'Référencement poussé inclus'),
    "includes_en" = array_append("includes_en", 'Advanced SEO included')
WHERE "slug" = 'sur-mesure' AND NOT ('Référencement poussé inclus' = ANY("includes_fr"));
