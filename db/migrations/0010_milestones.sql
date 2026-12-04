CREATE TABLE "shop"."order_milestones" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"order_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"pct" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"ready_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_milestones_status" CHECK ("shop"."order_milestones"."status" IN ('pending', 'ready', 'paid')),
	CONSTRAINT "order_milestones_pct" CHECK ("shop"."order_milestones"."pct" BETWEEN 1 AND 99)
);
--> statement-breakpoint
DROP INDEX "shop"."payments_paid_once";--> statement-breakpoint
ALTER TABLE "shop"."payments" ADD COLUMN "milestone_id" bigint;--> statement-breakpoint
ALTER TABLE "shop"."order_milestones" ADD CONSTRAINT "order_milestones_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "shop"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "order_milestones_position" ON "shop"."order_milestones" USING btree ("order_id","position");--> statement-breakpoint
ALTER TABLE "shop"."payments" ADD CONSTRAINT "payments_milestone_id_order_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "shop"."order_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_paid_once" ON "shop"."payments" USING btree ("order_id","kind",coalesce("milestone_id", 0)) WHERE "shop"."payments"."status" = 'paid';