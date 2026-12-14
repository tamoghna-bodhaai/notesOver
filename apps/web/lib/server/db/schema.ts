/**
 * Postgres schema (Drizzle). Every owned table carries user_id with ON DELETE CASCADE, so deleting a user
 * removes all of their rows. Ids for client-created records (materials, problems, videos, threads) are the
 * short ids the browser generates; they are unique per user, not globally, hence composite primary keys.
 */
import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { ExerciseFigure } from "../../exerciseFigure";
import type { ExerciseType } from "../../exerciseSettings";
import type { Brand } from "../../brand";
import type { CorpusStyle, LessonSource, SectionKind, BookItem, SourceMatch, SourceRef } from "../../corpus";
import type { StudentProgress } from "../../studentPractice";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const created = () => ts("created_at").notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow();

/** Per-account caps an admin can set. Missing fields fall back to the org's limits, then to the env defaults. */
export type UsageLimits = { monthlyVideos?: number | null; monthlyUsd?: number | null };

export const users = pgTable("users", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").unique(), // null for phone-only accounts
  phone: text("phone").unique(), // E.164, e.g. +919876543210
  name: text("name"),
  avatarUrl: text("avatar_url"),
  authProvider: text("auth_provider").notNull().default("demo"), // demo | clerk | dev | lesson-invite | legacy firebase
  authSubject: text("auth_subject"), // provider user ID
  isDemo: boolean("is_demo").notNull().default(false),
  role: text("role").notNull().default("teacher"), // teacher | student
  status: text("status").notNull().default("active"), // active | suspended
  platformRole: text("platform_role"), // null | admin (operators of the whole deployment)
  limits: jsonb("limits").$type<UsageLimits>(),
  board: text("board"), // cbse | cisce | other, chosen at sign-up
  grades: integer("grades").array(), // students have one class, teachers one or more
  exams: text("exams").array(), // students: competitive exams they study for. null = not asked yet, empty = none
  studentCode: text("student_code").unique(), // 8 characters, shown as XP-XXXX-XXXX; teachers enrol a student with it
  profileCompletedAt: ts("profile_completed_at"), // null until the person has said who they are (/welcome)
  lastSeenAt: ts("last_seen_at"),
  inviteLessonId: uuid("invite_lesson_id").references((): AnyPgColumn => lessons.id, { onDelete: "cascade" }),
  inviteTokenHash: text("invite_token_hash").unique(),
  claimedBy: uuid("claimed_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }), // invite rows: the student account that claimed it
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  index("users_invite_lesson_idx").on(t.inviteLessonId),
  uniqueIndex("users_auth_subject_idx").on(t.authProvider, t.authSubject),
  index("users_created_idx").on(t.createdAt),
]);

/** Cookie sessions (AUTH_MODE=session). Only a SHA-256 hash of the token is stored. */
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  method: text("method"), // clerk | dev | legacy google.com / phone
  userAgent: text("user_agent"),
  ip: text("ip"),
  expiresAt: ts("expires_at").notNull(),
  lastUsedAt: ts("last_used_at"),
  createdAt: created(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

/* ---------- Tenancy: organizations (school, institute, or a teacher's personal workspace) ---------- */

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("personal"), // personal | school | institute
  limits: jsonb("limits").$type<UsageLimits>(),
  createdBy: uuid("created_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  createdAt: created(), updatedAt: updated(),
});

/** role: owner | admin | teacher | student. Owners and admins see the org's people and usage in /admin. */
export const orgMembers = pgTable("org_members", {
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("teacher"),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.orgId, t.userId] }), index("org_members_user_idx").on(t.userId)]);

/** An invitation is claimed by signing in with the matching verified email or phone; no token travels. */
export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  email: text("email"),
  phone: text("phone"),
  role: text("role").notNull().default("teacher"),
  invitedBy: uuid("invited_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  acceptedBy: uuid("accepted_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
}, (t) => [index("invites_email_idx").on(t.email), index("invites_phone_idx").on(t.phone), index("invites_org_idx").on(t.orgId)]);

/** Append-only record of sign-ins and admin actions. actor_id is null for system events. */
export const auditEvents = pgTable("audit_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: ts("at").notNull().defaultNow(),
  actorId: uuid("actor_id").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  action: text("action").notNull(), // auth.sign_in | auth.sign_out | admin.user.suspend | …
  targetType: text("target_type"),
  targetId: text("target_id"),
  orgId: uuid("org_id"),
  ip: text("ip"),
  meta: jsonb("meta"),
}, (t) => [index("audit_events_at_idx").on(t.at), index("audit_events_actor_idx").on(t.actorId, t.at), index("audit_events_target_idx").on(t.targetType, t.targetId)]);

const owner = () => uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

/* ---------- Records the browser edits (synced through /api/state) ---------- */

export const materials = pgTable("materials", {
  userId: owner(), id: text("id").notNull(),
  pos: integer("pos").notNull().default(0),
  name: text("name").notNull().default(""),
  kind: text("kind").notNull().default("text"),
  status: text("status").notNull().default("ready"),
  sourceKey: text("source_key"),
  data: jsonb("data").notNull(),
  createdAt: created(), updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const problems = pgTable("problems", {
  userId: owner(), id: text("id").notNull(),
  pos: integer("pos").notNull().default(0),
  materialId: text("material_id"),
  text: text("text").notNull().default(""),
  data: jsonb("data").notNull(),
  createdAt: created(), updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index("problems_material_idx").on(t.userId, t.materialId)]);

export const threads = pgTable("threads", {
  userId: owner(), id: text("id").notNull(),
  pos: integer("pos").notNull().default(0),
  title: text("title").notNull().default(""),
  data: jsonb("data").notNull(), // includes messages[]
  createdAt: created(), updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

/** The browser's view of a video (library card). The server-owned render state is in `render_jobs`. */
export const videos = pgTable("videos", {
  userId: owner(), id: text("id").notNull(),
  pos: integer("pos").notNull().default(0),
  problemId: text("problem_id"),
  title: text("title").notNull().default(""),
  status: text("status").notNull().default("queued"),
  data: jsonb("data").notNull(),
  createdAt: created(), updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

/** Per-user singletons from the client state (settings, voice summary, flags). */
export const userState = pgTable("user_state", {
  userId: owner(), key: text("key").notNull(),
  data: jsonb("data").notNull(),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.key] })]);

/* ---------- Server-owned ---------- */

export const voiceProfiles = pgTable("voice_profiles", {
  userId: owner().primaryKey(),
  source: text("source"), // clips | upload
  consentKind: text("consent_kind"), // spoken | attested
  consentAt: ts("consent_at"),
  uploadKey: text("upload_key"),
  referenceKey: text("reference_key"),
  previewKey: text("preview_key"),
  builtAt: ts("built_at"),
  updatedAt: updated(),
});

export const voiceClips = pgTable("voice_clips", {
  userId: owner(), promptId: text("prompt_id").notNull(),
  storageKey: text("storage_key").notNull(),
  durationMs: integer("duration_ms"),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.promptId] })]);

/**
 * One render job per video. `state`: planning | review | rendering | done | failed | paused.
 * `attempt` changes on every (re)start; a worker only publishes results for the attempt it was given.
 */
export const renderJobs = pgTable("render_jobs", {
  userId: owner(), videoId: text("video_id").notNull(),
  state: text("state").notNull(),
  stage: text("stage").notNull().default("planning"),
  sub: text("sub"),
  error: text("error"),
  attempt: uuid("attempt").notNull().default(sql`gen_random_uuid()`),
  request: jsonb("request").notNull(),
  voice: jsonb("voice"), // {kind:"clone", key} | {kind:"preset", model, voice, instructions}
  problem: jsonb("problem"), // problem.json given to the pipeline
  script: jsonb("script"),
  progress: jsonb("progress"), // the pipeline's progress.json
  batchId: text("batch_id"), // set when the job was started by a lesson batch run
  finalKey: text("final_key"),
  runKey: text("run_key"), // tarball of the pipeline's cached stages, for resume/regenerate on any worker
  heartbeatAt: ts("heartbeat_at"),
  startedAt: ts("started_at"),
  finishedAt: ts("finished_at"),
  alertDismissedAt: ts("alert_dismissed_at"), // an admin hid this failure from the dashboard's alerts; cleared on every resume
  createdAt: created(), updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.videoId] }), index("render_jobs_state_idx").on(t.state), index("render_jobs_batch_idx").on(t.batchId)]);

/**
 * Admin announcements shown in every matching user's bell: everyone, one organization, or a list of users.
 * Visible from starts_at until ends_at (null = no end). "Ending" one early just sets ends_at to now.
 */
export const announcements = pgTable("announcements", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  kind: text("kind").notNull().default("update"), // update | feature | maintenance | important
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"), // optional "Learn more" link (in-app path or https URL)
  audience: text("audience").notNull(), // all | org | users
  roleFilter: text("role_filter").notNull().default("all"), // all | teacher | student (narrows "all" and "org"; ignored for named users)
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
  userIds: uuid("user_ids").array(),
  startsAt: ts("starts_at").notNull().defaultNow(),
  endsAt: ts("ends_at"),
  createdBy: uuid("created_by").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [index("announcements_window_idx").on(t.startsAt, t.endsAt), index("announcements_org_idx").on(t.orgId)]);

/** Per-user state of an announcement: popup shown once (delivered_at) and opened / marked read (read_at). */
export const announcementReads = pgTable("announcement_reads", {
  announcementId: bigint("announcement_id", { mode: "number" }).notNull().references(() => announcements.id, { onDelete: "cascade" }),
  userId: owner(),
  deliveredAt: ts("delivered_at"),
  readAt: ts("read_at"),
}, (t) => [primaryKey({ columns: [t.announcementId, t.userId] })]);

/**
 * In-app inbox. Written when something happens while the user may be away (a video finished or failed,
 * an admin resumed one), so they get the popup the next time they open the app and can look back at it.
 * delivered_at: the popup was shown once. read_at: opened from the inbox (or "mark all read").
 */
export const notifications = pgTable("notifications", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: owner(),
  kind: text("kind").notNull(), // video_ready | video_failed | video_resumed | enrollment_request | enrollment_accepted | lesson_assigned | exercise_published
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  videoId: text("video_id"),
  createdAt: created(),
  deliveredAt: ts("delivered_at"),
  readAt: ts("read_at"),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

/**
 * Credits: one row per video started, counted against the monthly cap. Kept when the video is deleted, so
 * deleting doesn't refund it; released only when the job never started or failed (see usage.ts).
 */
export const videoUsage = pgTable("video_usage", {
  userId: owner(), videoId: text("video_id").notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.videoId] }), index("video_usage_user_at_idx").on(t.userId, t.createdAt)]);

export const videoCosts = pgTable("video_costs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: owner(), videoId: text("video_id").notNull(),
  at: doublePrecision("at").notNull(), // unix seconds, as the pipeline writes it
  stage: text("stage").notNull(),
  kind: text("kind").notNull(),
  model: text("model").notNull(),
  cost: doublePrecision("cost"),
  genId: text("gen_id"),
  tries: integer("tries").notNull().default(0),
  meta: jsonb("meta"),
}, (t) => [index("video_costs_video_idx").on(t.userId, t.videoId), index("video_costs_user_at_idx").on(t.userId, t.at)]);

/** Single-use tutor sessions: a usage report is accepted once per minted session. */
export const tutorSessions = pgTable("tutor_sessions", {
  id: uuid("id").primaryKey(),
  userId: owner(), videoId: text("video_id").notNull(),
  createdAt: created(),
  reportedAt: ts("reported_at"),
});

/** Finished Ask-tutor conversations, shown under the video. `at` is the client's start time (ms) and dedupes re-sends. */
export const tutorChats = pgTable("tutor_chats", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: owner(), videoId: text("video_id").notNull(),
  at: bigint("at", { mode: "number" }).notNull(),
  chat: jsonb("chat").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("tutor_chats_user_video_at").on(t.userId, t.videoId, t.at)]);

/* ---------- Lessons (teacher-built: syllabus chapter + concept intros + worksheet problems) ---------- */

/** `settings`: {length, style, narrator} used for every batch run. `budget`: optional USD cap across all items. */
export const lessons = pgTable("lessons", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: owner(),
  kind: text("kind").notNull().default("lesson"), // lesson (teacher-built) | study (one chapter a student studies alone, see study.ts)
  title: text("title").notNull(),
  board: text("board").notNull(),
  grade: integer("grade").notNull(),
  subject: text("subject").notNull(),
  chapterId: text("chapter_id").notNull(),
  chapterRef: text("chapter_ref").notNull(),
  settings: jsonb("settings").notNull(),
  budget: doublePrecision("budget"),
  shareToken: text("share_token").unique(),
  brandId: uuid("brand_id").references((): AnyPgColumn => brands.id, { onDelete: "set null" }), // branding last used for its worksheets
  // What scripts are written from. null = AI generated. No foreign key: a deleted or unshared material must be noticed, not silently dropped.
  source: jsonb("source").$type<LessonSource>(),
  createdAt: created(), updatedAt: updated(),
}, (t) => [
  index("lessons_user_idx").on(t.userId),
  uniqueIndex("lessons_study_chapter_idx").on(t.userId, t.chapterRef, t.chapterId).where(sql`${t.kind} = 'study'`),
]);

/**
 * A worked example is a problem attached to an explainer via exampleFor.
 * The visual is the render job (videoUserId, videoId): usually the teacher's own, or another user's finished job on a cache hit.
 */
export const lessonItems = pgTable("lesson_items", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  lessonId: uuid("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  userId: owner(),
  pos: integer("pos").notNull().default(0),
  kind: text("kind").notNull(), // topic | concept (legacy) | problem
  conceptId: text("concept_id"),
  exampleFor: uuid("example_for").references((): AnyPgColumn => lessonItems.id, { onDelete: "cascade" }),
  exampleSkipped: boolean("example_skipped").notNull().default(false),
  exampleType: text("example_type").$type<ExerciseType>(),
  exerciseFor: uuid("exercise_for").references((): AnyPgColumn => lessonItems.id, { onDelete: "cascade" }),
  exercisePublishedAt: ts("exercise_published_at"),
  exerciseType: text("exercise_type").$type<ExerciseType>(),
  exerciseFigure: jsonb("exercise_figure").$type<ExerciseFigure>(),
  text: text("text").notNull(),
  answer: text("answer"),
  solution: text("solution"),
  sourceMatch: jsonb("source_match").$type<SourceMatch>(), // sections of the lesson's material that teach this item
  sourceRef: jsonb("source_ref").$type<SourceRef>(), // set when the question is copied from the lesson's material
  cacheKey: text("cache_key").notNull(),
  videoUserId: uuid("video_user_id"),
  videoId: text("video_id"),
  createdAt: created(), updatedAt: updated(),
}, (t) => [
  index("lesson_items_lesson_idx").on(t.lessonId, t.pos),
  uniqueIndex("lesson_items_example_for_pos_idx").on(t.exampleFor, t.pos),
  uniqueIndex("lesson_items_exercise_for_pos_idx").on(t.exerciseFor, t.pos),
]);

/** Progress follows the invited student even if the invite link is replaced. */
export const studentLessonProgress = pgTable("student_lesson_progress", {
  lessonId: uuid("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  progress: jsonb("progress").$type<StudentProgress>().notNull(),
}, (t) => [primaryKey({ columns: [t.lessonId, t.studentId] })]);

/** Lessons a signed-in student account can open from /s. source: invite (claimed link) | demo | teacher. */
export const studentLessons = pgTable("student_lessons", {
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lessonId: uuid("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  source: text("source").notNull().default("invite"),
  assignedAt: ts("assigned_at").notNull().defaultNow(),
  seenAt: ts("seen_at"), // null = new: highlighted until the student opens it
}, (t) => [primaryKey({ columns: [t.studentId, t.lessonId] }), index("student_lessons_lesson_idx").on(t.lessonId)]);

/** A teacher's student list. The teacher asks by student ID; nothing about the student is shared until they accept. */
export const enrollments = pgTable("enrollments", {
  teacherId: uuid("teacher_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"), // pending | active | declined
  requestedAt: ts("requested_at").notNull().defaultNow(),
  respondedAt: ts("responded_at"),
}, (t) => [primaryKey({ columns: [t.teacherId, t.studentId] }), index("enrollments_student_idx").on(t.studentId, t.status)]);

/** Cross-user reuse: one finished video per cache key (concept+board+language or normalized problem text + settings). */
export const videoCache = pgTable("video_cache", {
  cacheKey: text("cache_key").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  videoId: text("video_id").notNull(),
  createdAt: created(),
});

/** A school's branding for downloaded worksheets: logo, name, masthead, running header/footer, watermark. */
export const brands = pgTable("brands", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: owner(),
  name: text("name").notNull(),
  data: jsonb("data").$type<Brand>().notNull(), // logo is a data URL inside, at most 1.5 MB
  createdAt: created(), updatedAt: updated(),
}, (t) => [index("brands_user_idx").on(t.userId, t.updatedAt)]);

/**
 * A rendered worksheet file (PDF or Word). `hash` covers the questions, solutions, brand and options, so
 * asking for the same worksheet again reuses the file. lessonId is null for brand-editor previews.
 */
export const worksheetExports = pgTable("worksheet_exports", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: owner(),
  lessonId: uuid("lesson_id").references(() => lessons.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  variant: text("variant").notNull(), // worksheet | answer_key | solutions
  format: text("format").notNull(), // pdf | docx
  filename: text("filename").notNull(),
  request: jsonb("request"), // export.py input; cleared once rendered
  status: text("status").notNull().default("queued"), // queued | rendering | done | failed
  key: text("key"), // storage key of the file
  error: text("error"),
  createdAt: created(), updatedAt: updated(),
}, (t) => [uniqueIndex("worksheet_exports_user_hash_idx").on(t.userId, t.hash)]);

/* ---------- Textbooks & notes: a teacher's own material that lessons can be written from ---------- */

/** Owned by one teacher; shared_org_id lets the other teachers of that school use it. `revision` goes up when its content or style changes. */
export const corpora = pgTable("corpora", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: owner(),
  name: text("name").notNull(),
  board: text("board"), grade: integer("grade"), subject: text("subject"), // null = any; only used to suggest it for a lesson
  sharedOrgId: uuid("shared_org_id").references(() => organizations.id, { onDelete: "set null" }),
  style: jsonb("style").$type<CorpusStyle>().notNull(), // what generation follows: detected, then edited by the teacher
  styleDetected: jsonb("style_detected").$type<CorpusStyle>(),
  styleStatus: text("style_status").notNull().default("none"), // none | pending | ready | failed
  revision: integer("revision").notNull().default(0),
  createdAt: created(), updatedAt: updated(),
}, (t) => [index("corpora_user_idx").on(t.userId, t.updatedAt), index("corpora_shared_org_idx").on(t.sharedOrgId)]);

export const corpusFiles = pgTable("corpus_files", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  corpusId: uuid("corpus_id").notNull().references(() => corpora.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  storageKey: text("storage_key").notNull(),
  kind: text("kind").notNull(), // pdf | image | text
  mime: text("mime").notNull().default(""),
  status: text("status").notNull().default("queued"), // queued | reading | ready | failed
  pages: integer("pages"), // known once the worker has opened it
  readPages: integer("read_pages").array().notNull().default(sql`'{}'::integer[]`), // finished pages, so a retry resumes
  error: text("error"),
  createdAt: created(), updatedAt: updated(),
}, (t) => [index("corpus_files_corpus_idx").on(t.corpusId, t.createdAt)]);

export const corpusSections = pgTable("corpus_sections", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  corpusId: uuid("corpus_id").notNull().references(() => corpora.id, { onDelete: "cascade" }),
  fileId: uuid("file_id").notNull().references(() => corpusFiles.id, { onDelete: "cascade" }),
  pos: integer("pos").notNull(), // order within the file
  heading: text("heading").notNull(),
  kind: text("kind").$type<SectionKind>().notNull(),
  continues: boolean("continues").notNull().default(false), // carries on from the previous page group; joined once the file is read
  pageStart: integer("page_start").notNull(),
  pageEnd: integer("page_end").notNull(),
  summary: text("summary").notNull().default(""),
  text: text("text").notNull(),
  figures: jsonb("figures").$type<import("../../corpus").BookFigure[]>(),
  items: jsonb("items").$type<BookItem[]>(), // definitions, examples and questions in this section; null until looked for
}, (t) => [index("corpus_sections_corpus_idx").on(t.corpusId), index("corpus_sections_file_idx").on(t.fileId, t.pos)]);
