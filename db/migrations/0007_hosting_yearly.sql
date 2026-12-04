-- L'hébergement se facture à l'année (100 € minimum) au lieu de 29 €/mois.
ALTER TABLE "shop"."offers" RENAME COLUMN "hosting_monthly_cents" TO "hosting_yearly_cents";--> statement-breakpoint
ALTER TABLE "shop"."orders" RENAME COLUMN "hosting_monthly_cents" TO "hosting_yearly_cents";--> statement-breakpoint
UPDATE "shop"."offers" SET "hosting_yearly_cents" = 10000 WHERE "hosting_yearly_cents" = 2900;--> statement-breakpoint
UPDATE "shop"."orders" SET "hosting_yearly_cents" = 10000 WHERE "hosting_yearly_cents" = 2900;
