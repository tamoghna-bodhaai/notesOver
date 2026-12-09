ALTER TABLE "lesson_items" ADD COLUMN "example_for" uuid;--> statement-breakpoint
ALTER TABLE "lesson_items" ADD COLUMN "example_skipped" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_items" ADD CONSTRAINT "lesson_items_example_for_lesson_items_id_fk" FOREIGN KEY ("example_for") REFERENCES "public"."lesson_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_items_example_for_idx" ON "lesson_items" USING btree ("example_for");