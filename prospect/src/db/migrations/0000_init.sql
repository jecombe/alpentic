CREATE TABLE "drafts" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" integer NOT NULL,
	"kind" text DEFAULT 'first' NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"telegram_message_id" bigint,
	"smtp_message_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "drafts_kind_check" CHECK ("drafts"."kind" IN ('first','followup')),
	CONSTRAINT "drafts_status_check" CHECK ("drafts"."status" IN ('pending','approved','sent','rejected','failed'))
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"lead_id" integer,
	"opportunity_id" integer,
	"message" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" serial PRIMARY KEY NOT NULL,
	"siret" text,
	"name" text NOT NULL,
	"legal_name" text,
	"naf" text,
	"commune_code" text,
	"commune" text,
	"address" text,
	"opened_on" date,
	"source" text DEFAULT 'sirene' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"score" integer,
	"offer" text,
	"angle" text,
	"website" text,
	"email" text,
	"phone" text,
	"audit" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pagespeed" integer,
	"research_error" text,
	"researched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"siren" text GENERATED ALWAYS AS (left(siret, 9)) STORED,
	"triage" integer,
	"triage_reason" text,
	"triaged_at" timestamp with time zone,
	CONSTRAINT "leads_siret_key" UNIQUE("siret"),
	CONSTRAINT "leads_status_check" CHECK ("leads"."status" IN ('new','qualified','discarded','draft_ready','contacted','replied','won','lost','do_not_contact'))
);
--> statement-breakpoint
CREATE TABLE "opportunities" (
	"id" serial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"buyer" text,
	"url" text,
	"deadline" timestamp with time zone,
	"summary" text,
	"relevance" integer,
	"status" text DEFAULT 'new' NOT NULL,
	"raw" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunities_source_external_id_key" UNIQUE("source","external_id"),
	CONSTRAINT "opportunities_status_check" CHECK ("opportunities"."status" IN ('new','notified','interested','dismissed'))
);
--> statement-breakpoint
CREATE TABLE "optouts" (
	"email" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drafts_lead_idx" ON "drafts" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "drafts_status_idx" ON "drafts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "events_at_idx" ON "events" USING btree ("at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "events_lead_idx" ON "events" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_siren_key" ON "leads" USING btree ("siren") WHERE "leads"."siren" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "leads_status_idx" ON "leads" USING btree ("status");--> statement-breakpoint
CREATE INDEX "leads_score_idx" ON "leads" USING btree ("score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "leads_new_triage_idx" ON "leads" USING btree ("triage" DESC NULLS LAST) WHERE "leads"."status" = 'new';--> statement-breakpoint
CREATE INDEX "runs_started_idx" ON "runs" USING btree ("started_at" DESC NULLS FIRST);