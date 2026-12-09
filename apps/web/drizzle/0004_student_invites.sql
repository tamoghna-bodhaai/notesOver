ALTER TABLE "users" ADD COLUMN "invite_lesson_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "invite_token_hash" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_invite_lesson_id_lessons_id_fk" FOREIGN KEY ("invite_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_invite_lesson_idx" ON "users" USING btree ("invite_lesson_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_invite_token_hash_unique" UNIQUE("invite_token_hash");