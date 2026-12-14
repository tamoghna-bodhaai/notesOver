CREATE TABLE "corpora" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"board" text,
	"grade" integer,
	"subject" text,
	"shared_org_id" uuid,
	"style" jsonb NOT NULL,
	"style_detected" jsonb,
	"style_status" text DEFAULT 'none' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "corpus_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"corpus_id" uuid NOT NULL,
	"name" text NOT NULL,
	"storage_key" text NOT NULL,
	"kind" text NOT NULL,
	"mime" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"pages" integer,
	"read_pages" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "corpus_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"corpus_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"pos" integer NOT NULL,
	"heading" text NOT NULL,
	"kind" text NOT NULL,
	"continues" boolean DEFAULT false NOT NULL,
	"page_start" integer NOT NULL,
	"page_end" integer NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"text" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lesson_items" ADD COLUMN "source_match" jsonb;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "source" jsonb;--> statement-breakpoint
ALTER TABLE "corpora" ADD CONSTRAINT "corpora_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corpora" ADD CONSTRAINT "corpora_shared_org_id_organizations_id_fk" FOREIGN KEY ("shared_org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corpus_files" ADD CONSTRAINT "corpus_files_corpus_id_corpora_id_fk" FOREIGN KEY ("corpus_id") REFERENCES "public"."corpora"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corpus_sections" ADD CONSTRAINT "corpus_sections_corpus_id_corpora_id_fk" FOREIGN KEY ("corpus_id") REFERENCES "public"."corpora"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corpus_sections" ADD CONSTRAINT "corpus_sections_file_id_corpus_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."corpus_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "corpora_user_idx" ON "corpora" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "corpora_shared_org_idx" ON "corpora" USING btree ("shared_org_id");--> statement-breakpoint
CREATE INDEX "corpus_files_corpus_idx" ON "corpus_files" USING btree ("corpus_id","created_at");--> statement-breakpoint
CREATE INDEX "corpus_sections_corpus_idx" ON "corpus_sections" USING btree ("corpus_id");--> statement-breakpoint
CREATE INDEX "corpus_sections_file_idx" ON "corpus_sections" USING btree ("file_id","pos");