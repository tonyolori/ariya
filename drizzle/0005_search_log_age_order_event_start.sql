ALTER TABLE "orders" ADD COLUMN "event_starts_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "search_logs_created_at_idx" ON "search_logs" USING btree ("created_at");