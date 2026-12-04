-- Options payantes (prix aligné sur options_fr), grille du 4 décembre 2026.
ALTER TABLE "shop"."offers" ADD COLUMN "options_price_cents" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
UPDATE "shop"."offers" SET "options_price_cents" = array_fill(0, ARRAY[cardinality("options_fr")]) WHERE cardinality("options_fr") > 0;--> statement-breakpoint
-- Site vitrine : 1 290 € (le prix de lancement reste à 690 €), option « formulaire relié à votre CRM » à 190 €
UPDATE "shop"."offers" SET "price_cents" = 129000 WHERE "slug" = 'site-vitrine' AND "price_cents" = 99000;--> statement-breakpoint
UPDATE "shop"."offers" SET "options_fr" = '{"Formulaire relié à votre CRM"}', "options_en" = '{"Form linked to your CRM"}', "options_price_cents" = '{19000}'
WHERE "slug" = 'site-vitrine' AND "options_fr" = '{}';--> statement-breakpoint
UPDATE "shop"."offers" SET "includes_fr" = array_replace("includes_fr", 'Espace client', 'Espace client ou CRM sur mesure'),
  "includes_en" = array_replace("includes_en", 'Customer area', 'Customer area or custom CRM')
WHERE "slug" = 'sur-mesure';--> statement-breakpoint
-- Le bilan hebdomadaire des questions passe dans la maintenance de l'assistant ; garantie de 30 jours après livraison
UPDATE "shop"."offers" SET "includes_fr" = array_replace("includes_fr", 'Les questions posées, chaque semaine', 'Garantie 30 jours'),
  "includes_en" = array_replace("includes_en", 'A weekly summary of the questions asked', '30-day guarantee')
WHERE "slug" = 'assistant';--> statement-breakpoint
UPDATE "shop"."offers" SET "includes_fr" = array_append("includes_fr", 'Garantie 30 jours'), "includes_en" = array_append("includes_en", '30-day guarantee')
WHERE "slug" = 'automatisation' AND NOT ('Garantie 30 jours' = ANY("includes_fr"));
