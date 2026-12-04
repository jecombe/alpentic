ALTER TABLE "shop"."offers" ADD COLUMN "launch_price_cents" integer;--> statement-breakpoint
ALTER TABLE "shop"."offers" ADD COLUMN "launch_perk_fr" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "shop"."offers" ADD COLUMN "launch_perk_en" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "shop"."orders" ADD COLUMN "launch" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Offre de lancement : 10 premiers clients, jusqu'au 31 mars 2027 inclus (réglable dans /admin)
INSERT INTO "shop"."settings" ("key", "value") VALUES ('launchEndsOn', '"2027-03-31"'), ('launchSlots', '10') ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "shop"."offers" SET "launch_price_cents" = 35000,
  "launch_perk_fr" = 'Offre de lancement : fiche Google Business et Search Console incluses',
  "launch_perk_en" = 'Launch offer: Google Business profile and Search Console included'
WHERE "slug" = 'page-de-lancement' AND "launch_price_cents" IS NULL;
--> statement-breakpoint
UPDATE "shop"."offers" SET "launch_price_cents" = 69000 WHERE "slug" = 'site-vitrine' AND "launch_price_cents" IS NULL;
--> statement-breakpoint
UPDATE "shop"."offers" SET "launch_price_cents" = 175000 WHERE "slug" = 'sur-mesure' AND "launch_price_cents" IS NULL;
