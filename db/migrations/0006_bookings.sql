CREATE TABLE "shop"."bookings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"offer_id" bigint,
	"offer_name_fr" text,
	"offer_name_en" text,
	"format" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"duration_min" integer NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'booked' NOT NULL,
	"launch" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shop"."offers" ADD COLUMN "category" text DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "shop"."bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "shop"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."bookings" ADD CONSTRAINT "bookings_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "shop"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_slot_once" ON "shop"."bookings" USING btree ("starts_at") WHERE "shop"."bookings"."status" = 'booked';--> statement-breakpoint
CREATE INDEX "bookings_user" ON "shop"."bookings" USING btree ("user_id","starts_at");--> statement-breakpoint
CREATE INDEX "bookings_starts" ON "shop"."bookings" USING btree ("starts_at");--> statement-breakpoint
-- Offres d'automatisation : on commence par un rendez-vous, pas une commande en ligne.
-- Prix « à partir de », et −30 % pendant l'offre de lancement (places partagées avec les sites).
INSERT INTO "shop"."offers" ("slug", "category", "name_fr", "name_en", "pitch_fr", "pitch_en", "includes_fr", "includes_en", "price_cents", "launch_price_cents", "quote_only", "hosting_monthly_cents", "position") VALUES
  ('mise-en-place', 'automation', 'Mise en place', 'Setup',
   'J''active les fonctions automatiques des logiciels que vous payez déjà.', 'I switch on the automatic features of the software you already pay for.',
   '{"Réglage de vos outils actuels","Vos infos en français et en anglais","Tests avec vous","Prise en main"}',
   '{"Your current tools configured","Your info in English and French","Tested with you","Hands-on training"}',
   29000, 20300, true, 0, 10),
  ('automatisation', 'automation', 'Automatisation', 'Automation',
   'Vos outils se passent l''info tout seuls. Prix par workflow.', 'Your tools pass information to each other. Priced per workflow.',
   '{"Formulaire → devis → relance","Planning, avis, factures","Make, n8n ou Zapier","Documentation claire"}',
   '{"Form → quote → follow-up","Schedule, reviews, invoices","Make, n8n or Zapier","Clear documentation"}',
   49000, 34300, true, 0, 11),
  ('assistant', 'automation', 'Assistant sur votre site', 'Assistant on your website',
   'Il répond à vos clients jour et nuit, à partir de vos documents.', 'It answers your customers day and night, from your own documents.',
   '{"Français et anglais","Basé sur vos infos, pas sur internet","Vous passe la main si besoin","Les questions posées, chaque semaine"}',
   '{"English and French","Based on your info, not the internet","Hands over to you when needed","A weekly summary of the questions asked"}',
   79000, 55300, true, 0, 12)
ON CONFLICT DO NOTHING;
