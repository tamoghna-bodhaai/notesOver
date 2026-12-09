DROP INDEX "lesson_items_example_for_idx";--> statement-breakpoint
ALTER TABLE "lesson_items" ADD COLUMN "example_type" text;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_items_example_for_pos_idx" ON "lesson_items" USING btree ("example_for","pos");