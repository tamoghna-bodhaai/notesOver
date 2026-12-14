CREATE TABLE "enrollments" (
	"teacher_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "enrollments_teacher_id_student_id_pk" PRIMARY KEY("teacher_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "video_usage" (
	"user_id" uuid NOT NULL,
	"video_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_usage_user_id_video_id_pk" PRIMARY KEY("user_id","video_id")
);
--> statement-breakpoint
ALTER TABLE "student_lessons" ADD COLUMN "seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "board" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "grades" integer[];--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "student_code" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_usage" ADD CONSTRAINT "video_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrollments_student_idx" ON "enrollments" USING btree ("student_id","status");--> statement-breakpoint
CREATE INDEX "video_usage_user_at_idx" ON "video_usage" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_student_code_unique" UNIQUE("student_code");--> statement-breakpoint
UPDATE "users" SET "profile_completed_at" = "created_at" WHERE "auth_provider" <> 'lesson-invite';--> statement-breakpoint
UPDATE "student_lessons" SET "seen_at" = "assigned_at";--> statement-breakpoint
INSERT INTO "video_usage" ("user_id", "video_id", "created_at")
SELECT "user_id", "video_id", "created_at" FROM "render_jobs"
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "enrollments" ("teacher_id", "student_id", "status", "requested_at", "responded_at")
SELECT l."user_id", s."student_id", 'active', min(s."assigned_at"), min(s."assigned_at")
FROM "student_lessons" s JOIN "lessons" l ON l."id" = s."lesson_id"
WHERE l."user_id" <> s."student_id"
GROUP BY l."user_id", s."student_id"
ON CONFLICT DO NOTHING;
