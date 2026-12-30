ALTER TABLE "orders" ADD COLUMN "amount_kobo" integer;--> statement-breakpoint
-- Hand-added backfill, so the NOT NULL below holds on a database that already has orders.
UPDATE "orders" SET "amount_kobo" = "ticket_tiers"."price_kobo" * "orders"."quantity" FROM "ticket_tiers" WHERE "ticket_tiers"."id" = "orders"."tier_id";--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "amount_kobo" SET NOT NULL;
