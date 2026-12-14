ALTER TABLE "lessons" ADD COLUMN "kind" text DEFAULT 'lesson' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "exams" text[];--> statement-breakpoint
CREATE UNIQUE INDEX "lessons_study_chapter_idx" ON "lessons" USING btree ("user_id","chapter_ref","chapter_id") WHERE "lessons"."kind" = 'study';