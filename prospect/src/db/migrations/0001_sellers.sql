CREATE TABLE "login_tokens" (
	"hash" text PRIMARY KEY NOT NULL,
	"seller_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sellers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"telegram_id" bigint,
	"telegram_username" text,
	"active" boolean DEFAULT true NOT NULL,
	"email" text,
	"rights" text[] DEFAULT ARRAY['prendre']::text[] NOT NULL,
	"invite_hash" text,
	"invite_expires_at" timestamp with time zone,
	"linked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sellers_telegram_id_key" UNIQUE("telegram_id"),
	CONSTRAINT "sellers_email_key" UNIQUE("email"),
	CONSTRAINT "sellers_invite_hash_key" UNIQUE("invite_hash")
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "seller_id" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "assigned_to" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "stage_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "login_tokens" ADD CONSTRAINT "login_tokens_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_seller_idx" ON "events" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "leads_assigned_idx" ON "leads" USING btree ("assigned_to");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_stage_check" CHECK ("leads"."stage" IS NULL OR "leads"."stage" IN ('a_contacter','injoignable','a_rappeler','en_discussion','rdv','devis','gagne','perdu'));