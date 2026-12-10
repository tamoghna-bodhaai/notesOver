CREATE TABLE "student_lessons" (
	"student_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"source" text DEFAULT 'invite' NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_lessons_student_id_lesson_id_pk" PRIMARY KEY("student_id","lesson_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "claimed_by" uuid;--> statement-breakpoint
ALTER TABLE "student_lessons" ADD CONSTRAINT "student_lessons_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_lessons" ADD CONSTRAINT "student_lessons_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_lessons_lesson_idx" ON "student_lessons" USING btree ("lesson_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_claimed_by_users_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
INSERT INTO "student_lessons" ("student_id", "lesson_id", "source")
SELECT "id", "invite_lesson_id", 'demo' FROM "users"
WHERE "invite_lesson_id" IS NOT NULL AND "auth_provider" <> 'lesson-invite'
ON CONFLICT DO NOTHING;
