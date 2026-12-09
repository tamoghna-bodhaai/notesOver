ALTER TABLE "lesson_items" ADD COLUMN "exercise_for" uuid;--> statement-breakpoint
ALTER TABLE "lesson_items" ADD COLUMN "exercise_published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lesson_items" ADD CONSTRAINT "lesson_items_exercise_for_lesson_items_id_fk" FOREIGN KEY ("exercise_for") REFERENCES "public"."lesson_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_items_exercise_for_pos_idx" ON "lesson_items" USING btree ("exercise_for","pos");