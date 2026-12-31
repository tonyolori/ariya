ALTER TABLE "search_logs" ADD COLUMN "answer_kind" text;--> statement-breakpoint
ALTER TABLE "search_logs" ADD COLUMN "fallback_reason" text;--> statement-breakpoint
ALTER TABLE "search_logs" ADD COLUMN "is_edit" boolean DEFAULT false;