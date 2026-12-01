CREATE TABLE "tutor_chats" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"video_id" text NOT NULL,
	"at" bigint NOT NULL,
	"chat" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tutor_chats" ADD CONSTRAINT "tutor_chats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tutor_chats_user_video_at" ON "tutor_chats" USING btree ("user_id","video_id","at");