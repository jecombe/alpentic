-- IF NOT EXISTS : le migrateur crée déjà le schéma pour sa table de suivi
CREATE SCHEMA IF NOT EXISTS "shop";
--> statement-breakpoint
CREATE SEQUENCE "shop"."order_number" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "shop"."audit" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"actor_id" bigint,
	"order_id" bigint,
	"action" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop"."email_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop"."jobs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"order_id" bigint,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop"."offers" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"pitch_fr" text DEFAULT '' NOT NULL,
	"pitch_en" text DEFAULT '' NOT NULL,
	"includes_fr" text[] DEFAULT '{}' NOT NULL,
	"includes_en" text[] DEFAULT '{}' NOT NULL,
	"price_cents" integer NOT NULL,
	"quote_only" boolean DEFAULT false NOT NULL,
	"deposit_pct" integer,
	"hosting_monthly_cents" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offers_slug_unique" UNIQUE("slug"),
	CONSTRAINT "offers_price" CHECK ("shop"."offers"."price_cents" > 0),
	CONSTRAINT "offers_deposit" CHECK ("shop"."offers"."deposit_pct" IS NULL OR "shop"."offers"."deposit_pct" BETWEEN 1 AND 100)
);
--> statement-breakpoint
CREATE TABLE "shop"."orders" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"user_id" bigint NOT NULL,
	"offer_id" bigint NOT NULL,
	"offer_name_fr" text NOT NULL,
	"offer_name_en" text NOT NULL,
	"status" text NOT NULL,
	"project_name" text NOT NULL,
	"brief" text DEFAULT '' NOT NULL,
	"domain_mode" text NOT NULL,
	"domain" text,
	"price_cents" integer,
	"deposit_pct" integer NOT NULL,
	"vat_rate" numeric(5, 2) NOT NULL,
	"hosting_monthly_cents" integer DEFAULT 0 NOT NULL,
	"preview_host" text NOT NULL,
	"preview_url" text,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"withdrawal_waiver_at" timestamp with time zone,
	"admin_note" text DEFAULT '' NOT NULL,
	"delivered_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_preview_host_unique" UNIQUE("preview_host"),
	CONSTRAINT "orders_status_check" CHECK ("shop"."orders"."status" IN ('quote_requested', 'pending_deposit', 'in_progress', 'delivered', 'completed', 'cancelled')),
	CONSTRAINT "orders_deposit" CHECK ("shop"."orders"."deposit_pct" BETWEEN 1 AND 100)
);
--> statement-breakpoint
CREATE TABLE "shop"."payments" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"order_id" bigint NOT NULL,
	"kind" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider_session_id" text,
	"provider_payment_id" text,
	"provider_invoice_id" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_provider_session_id_unique" UNIQUE("provider_session_id"),
	CONSTRAINT "payments_amount" CHECK ("shop"."payments"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "shop"."sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop"."settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop"."processed_events" (
	"id" text PRIMARY KEY NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop"."users" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"company" text,
	"siret" text,
	"vat_number" text,
	"phone" text,
	"address" text,
	"locale" text DEFAULT 'fr' NOT NULL,
	"role" text DEFAULT 'client' NOT NULL,
	"email_verified_at" timestamp with time zone,
	"stripe_customer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_stripe_customer_id_unique" UNIQUE("stripe_customer_id"),
	CONSTRAINT "users_kind" CHECK ("shop"."users"."kind" IN ('pro', 'particulier')),
	CONSTRAINT "users_role" CHECK ("shop"."users"."role" IN ('client', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "shop"."audit" ADD CONSTRAINT "audit_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "shop"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."audit" ADD CONSTRAINT "audit_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "shop"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."email_tokens" ADD CONSTRAINT "email_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "shop"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."jobs" ADD CONSTRAINT "jobs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "shop"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "shop"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."orders" ADD CONSTRAINT "orders_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "shop"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."payments" ADD CONSTRAINT "payments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "shop"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "shop"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_order" ON "shop"."audit" USING btree ("order_id","at");--> statement-breakpoint
CREATE INDEX "jobs_pending" ON "shop"."jobs" USING btree ("run_after") WHERE "shop"."jobs"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "orders_user" ON "shop"."orders" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_status" ON "shop"."orders" USING btree ("status");--> statement-breakpoint
CREATE INDEX "payments_order" ON "shop"."payments" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_paid_once" ON "shop"."payments" USING btree ("order_id","kind") WHERE "shop"."payments"."status" = 'paid';--> statement-breakpoint
CREATE INDEX "sessions_user" ON "shop"."sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email" ON "shop"."users" USING btree (lower("email"));