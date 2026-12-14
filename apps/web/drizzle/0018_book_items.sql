ALTER TABLE "corpus_sections" ADD COLUMN "items" jsonb;--> statement-breakpoint
ALTER TABLE "lesson_items" ADD COLUMN "source_ref" jsonb;