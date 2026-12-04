ALTER TABLE "shop"."offers" ADD COLUMN "options_fr" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "shop"."offers" ADD COLUMN "options_en" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "shop"."orders" ADD COLUMN "options" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- L'offre sur mesure propose l'automatisation IA en option
UPDATE "shop"."offers" SET "options_fr" = '{"Automatisation IA"}', "options_en" = '{"AI automation"}' WHERE "slug" = 'sur-mesure' AND "options_fr" = '{}';
