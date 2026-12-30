CREATE TYPE "public"."email_status" AS ENUM('sent', 'skipped_limit', 'failed');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "email_status" "email_status";