CREATE TYPE "public"."refund_status" AS ENUM('requested', 'failed');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "refund_status" "refund_status";--> statement-breakpoint
CREATE INDEX "orders_event_id_idx" ON "orders" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "tickets_order_id_idx" ON "tickets" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "tickets_event_id_idx" ON "tickets" USING btree ("event_id");