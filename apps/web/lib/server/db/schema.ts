/**
 * Postgres schema (Drizzle). Every owned table carries user_id with ON DELETE CASCADE, so deleting a user
 * removes all of their rows. Ids for client-created records (materials, problems, videos, threads) are the
 * short ids the browser generates; they are unique per user, not globally, hence composite primary keys.
 */
import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const created = () => ts("created_at").notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  name: text("name"),
  authProvider: text("auth_provider").notNull().default("demo"),
  authSubject: text("auth_subject"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: created(),
  updatedAt: updated(),
});

/** Reserved for cookie sessions (AUTH_MODE=session). Only a hash of the token is stored. */
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: created(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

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
  finalKey: text("final_key"),
  runKey: text("run_key"), // tarball of the pipeline's cached stages, for resume/regenerate on any worker
  heartbeatAt: ts("heartbeat_at"),
  startedAt: ts("started_at"),
  finishedAt: ts("finished_at"),
  createdAt: created(), updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.videoId] }), index("render_jobs_state_idx").on(t.state)]);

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
}, (t) => [index("video_costs_video_idx").on(t.userId, t.videoId)]);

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
