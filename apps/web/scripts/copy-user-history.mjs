// Local dev tool: copy one account's whole history (lessons, uploads, videos, chats, voice, branding,
// exports and their stored files) into another account. The source keeps its originals.
//   node scripts/copy-user-history.mjs demo@local admin@test.local
// Refuses if the target already has lessons, and refuses in production. The DB part is one transaction.
import pg from "pg";
import { randomUUID } from "node:crypto";
import { CopyObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";

const [fromEmail, toEmail] = process.argv.slice(2);
if (!fromEmail || !toEmail) throw new Error("usage: node scripts/copy-user-history.mjs <from-email> <to-email>");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to run in production.");

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const uid = async (email) => {
  const r = (await db.query("select id from users where email=$1", [email])).rows[0];
  if (!r) throw new Error(`No user ${email}`);
  return r.id;
};
const FROM = await uid(fromEmail), TO = await uid(toEmail);
if ((await db.query("select 1 from lessons where user_id=$1 limit 1", [TO])).rowCount) throw new Error(`${toEmail} already has lessons; not copying twice.`);

// 1. Stored files: users/<from>/… → users/<to>/… (idempotent).
const s3 = new S3Client({
  region: process.env.S3_REGION, endpoint: process.env.S3_ENDPOINT || undefined,
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true" || process.env.S3_FORCE_PATH_STYLE === "1",
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY },
});
const Bucket = process.env.S3_BUCKET;
let files = 0, token;
do {
  const page = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: `users/${FROM}/`, ContinuationToken: token }));
  for (const o of page.Contents ?? []) {
    await s3.send(new CopyObjectCommand({ Bucket, CopySource: `${Bucket}/${encodeURI(o.Key)}`, Key: o.Key.replace(`users/${FROM}/`, `users/${TO}/`) }));
    files++;
  }
  token = page.IsTruncated ? page.NextContinuationToken : undefined;
} while (token);

// 2. Rows. Every old id that appears anywhere in a copied row (columns, JSON, storage keys) maps to its new id.
const map = new Map([[FROM, TO]]);
const rows = async (t) => (await db.query(`select row_to_json(x)::jsonb j from "${t}" x where user_id=$1`, [FROM])).rows.map((r) => r.j);
const UUID_TABLES = ["brands", "lessons", "lesson_items", "worksheet_exports", "tutor_sessions"];
const data = {};
for (const t of [...UUID_TABLES, "materials", "problems", "threads", "videos", "render_jobs", "video_costs", "tutor_chats", "voice_profiles", "voice_clips"]) {
  data[t] = await rows(t);
  if (UUID_TABLES.includes(t)) for (const r of data[t]) map.set(r.id, randomUUID());
}
const remap = (row) => {
  let s = JSON.stringify(row);
  for (const [a, b] of map) s = s.split(a).join(b);
  return JSON.parse(s);
};
const insert = async (t, row, drop = []) => {
  const r = remap(row);
  for (const k of drop) delete r[k];
  const cols = Object.keys(r).map((k) => `"${k}"`).join(", ");
  await db.query(`insert into "${t}" (${cols}) select ${cols} from jsonb_populate_record(null::"${t}", $1)`, [r]);
};

const counts = {};
await db.query("begin");
try {
  for (const t of ["brands", "lessons"]) for (const r of data[t]) await insert(t, t === "lessons" ? { ...r, share_token: null } : r);
  // lesson_items point at each other (example_for / exercise_for): insert parents first.
  const done = new Set();
  let left = data.lesson_items;
  while (left.length) {
    const ready = left.filter((r) => [r.example_for, r.exercise_for].every((p) => !p || done.has(p)));
    if (!ready.length) throw new Error("lesson_items has a reference cycle");
    for (const r of ready) { await insert("lesson_items", r); done.add(r.id); }
    left = left.filter((r) => !done.has(r.id));
  }
  for (const t of ["materials", "problems", "threads", "videos", "render_jobs", "tutor_sessions", "voice_profiles", "voice_clips", "worksheet_exports"]) for (const r of data[t]) await insert(t, r);
  for (const t of ["video_costs", "tutor_chats"]) for (const r of data[t]) await insert(t, r, ["id"]);
  // Preferences: take the source's, keep anything the target set that the source doesn't have (e.g. lastSyllabus).
  const pref = async (u) => (await db.query("select data from user_state where user_id=$1 and key='settings'", [u])).rows[0]?.data ?? {};
  const merged = { ...(await pref(TO)), ...(await pref(FROM)) };
  await db.query(`insert into user_state (user_id, key, data, updated_at) values ($1, 'settings', $2, now())
    on conflict (user_id, key) do update set data = excluded.data, updated_at = now()`, [TO, merged]);
  await db.query("commit");
  for (const t in data) counts[t] = data[t].length;
} catch (e) {
  await db.query("rollback");
  throw e;
}
console.log(JSON.stringify({ from: fromEmail, to: toEmail, files, rows: counts }, null, 1));
await db.end();
