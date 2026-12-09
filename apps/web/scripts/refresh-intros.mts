/**
 * Find finished topic/concept videos whose opening card shows the prompt sent to the model
 * ("Explain "X" for a CBSE Class 10 … student"), and re-render just that card.
 *
 *   npm run db:refresh-intros -w @notesover/web            # list affected videos
 *   npm run db:refresh-intros -w @notesover/web -- --apply # queue the re-renders (worker must be running)
 *
 * A re-render reuses the narration and scenes saved in the run archive, so it makes no model or voice calls.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq, isNotNull } from "drizzle-orm";
import { db, pool, schema } from "../lib/server/db";
import { refreshIntro } from "../lib/server/jobs";
import { jobStudyText } from "../lib/server/lessons";
import * as storage from "../lib/server/storage";

const run = promisify(execFile);
const apply = process.argv.includes("--apply");
const { renderJobs } = schema;
const rows = await db().select().from(renderJobs)
  .where(and(eq(renderJobs.state, "done"), isNotNull(renderJobs.finalKey), isNotNull(renderJobs.runKey)));

const tmp = await mkdtemp(path.join(os.tmpdir(), "refresh-intros-"));
let affected = 0, queued = 0;
try {
  for (const row of rows) {
    const studyText = await jobStudyText(row);
    if (!studyText) continue; // a problem video: its card shows the problem, which is right
    const archive = path.join(tmp, `${row.videoId}.tar.gz`);
    if (!(await storage.download(row.runKey!, archive))) { console.warn(`skip ${row.videoId}: run archive missing`); continue; }
    const { stdout } = await run("tar", ["-tzf", archive], { maxBuffer: 16 << 20 });
    await rm(archive, { force: true });
    if (/(^|\/)parts\/intro-study-[0-9a-f]+\.mp4$/m.test(stdout)) continue; // already has the study card
    affected++;
    console.log(`${apply ? "queue" : "would queue"} ${row.userId}/${row.videoId}: "${studyText}"`);
    if (apply) {
      try { await refreshIntro(row.userId, row.videoId, studyText); queued++; }
      catch (e) { console.warn(`  failed: ${e instanceof Error ? e.message : e}`); }
    }
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
console.log(`${affected} video(s) with the old opening card${apply ? `, ${queued} queued` : ". Run again with --apply to fix them."}`);
await pool().end();
process.exit(0);
