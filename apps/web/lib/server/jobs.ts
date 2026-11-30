/** Video jobs: one run dir per video under data/videos/<id>, rendered by services/worker/pipeline.py. */
import { execFileSync, spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";
import { appendFile, copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { withJobOperation } from "./db";
import { generateScript, verifyScript, type Script } from "./script";
import { REFERENCE, VIDEOS_DIR, WORKER_DIR, readJSON, writeJSON } from "./paths";
import { presetById } from "../presets";
import { PRESET_TTS_MODEL } from "./tts";

export type JobRequest = { problem: string; answer?: string; length: string; style: string; narrator?: string; instructions?: string; review?: boolean };
type Status = { stage: string; paused?: boolean; failed?: boolean; sub?: string; error?: string | null; pid?: number; token?: string; startedAt?: number; scenes?: { idx: number; status: string; duration: number | null; qualityWarnings?: string[] }[] };

export const runDir = (id: string) => path.join(VIDEOS_DIR, id);

function alive(pid?: number) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function startWorker(id: string) {
  const run = runDir(id);
  const voiceArg = existsSync(path.join(run, "voice.json")) ? path.join(run, "voice.json") : path.join(run, "voice.mp3");
  const log = openSync(path.join(run, "worker.log"), "a");
  try {
    const child = spawn("uv", ["run", "python", "pipeline.py", path.join(run, "problem.json"), path.join(run, "script.json"), voiceArg, "--out", run], {
      cwd: WORKER_DIR, detached: true, stdio: ["ignore", log, log], env: process.env,
    });
    await new Promise<void>((resolve, reject) => { child.once("spawn", resolve); child.once("error", reject); });
    child.unref();
    return child.pid;
  } finally { closeSync(log); }
}

async function launch(id: string) {
  const status = path.join(runDir(id), "status.json");
  try {
    await writeJSON(status, { stage: "voicing", sub: "Starting the renderer", pid: await startWorker(id) });
  } catch (e) {
    await writeJSON(status, { stage: "failed", error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

// A completed model call may arrive after a deletion, restart or retry. Only its original attempt can publish.
async function plan(id: string, req: JobRequest, token: string) {
  const run = runDir(id);
  const file = path.join(run, "status.json");
  let script: Script | undefined;
  let message: string | undefined;
  try {
    script = await generateScript(req.problem, req.answer, req.length, req.style, presetById(req.narrator)?.language ?? "en",
      (u) => { void appendFile(path.join(run, "costs.jsonl"), JSON.stringify({ at: Date.now() / 1000, stage: "script", kind: "llm", model: u.model, cost: u.cost, gen_id: u.genId, tokens_in: u.tokensIn, tokens_out: u.tokensOut }) + "\n").catch(() => {}); }, req.instructions, req.review);
  } catch (e) { message = e instanceof Error ? e.message : String(e); }
  await withJobOperation(id, async () => {
    if ((await readJSON<Status>(file))?.token !== token) return;
    if (!script) return writeJSON(file, { stage: "failed", error: message || "Planning failed." });
    await writeJSON(path.join(run, "script.json"), script);
    if (req.review) return writeJSON(file, { stage: "review", sub: "Review your script before rendering" });
    await launch(id);
  }, true);
}

async function beginPlanning(id: string, req: JobRequest) {
  const token = randomUUID();
  await writeJSON(path.join(runDir(id), "status.json"), { stage: "planning", sub: "Choosing visuals and pacing", token, pid: process.pid, startedAt: Date.now() });
  void plan(id, req, token).catch((e) => console.error("[video] couldn't finish planning", id, e));
}

export async function createJob(id: string, req: JobRequest) {
  await withJobOperation(id, async () => {
    const run = runDir(id);
    const preset = presetById(req.narrator);
    if (req.narrator && req.narrator !== "clone" && !preset) throw new Error("Unknown voice preset.");
    await mkdir(VIDEOS_DIR, { recursive: true });
    await mkdir(run); // reserve this ID; never reuse an existing job's caches
    try {
      if (preset) {
        await writeJSON(path.join(run, "voice.json"), { model: PRESET_TTS_MODEL, voice: preset.voice, instructions: preset.instructions });
      } else {
        await withJobOperation(":voice", async () => {
          if (!existsSync(REFERENCE)) throw new Error("Set up your voice first, or pick a preset voice.");
          await copyFile(REFERENCE, path.join(run, "voice.mp3"));
        });
      }
      await writeJSON(path.join(run, "problem.json"), { text: req.problem, answer: req.answer ?? null });
      await writeJSON(path.join(run, "request.json"), req);
      await beginPlanning(id, req);
    } catch (e) {
      await rm(run, { recursive: true, force: true });
      throw e;
    }
  });
}

function stalePlanning(st: Status) {
  return !alive(st.pid) || !st.startedAt || Date.now() - st.startedAt > 10 * 60_000;
}

async function stateOfRun(run: string) {
  const pre = (await readJSON<Status>(path.join(run, "status.json"))) ?? { stage: "planning" };
  const prog = await readJSON<Status>(path.join(run, "progress.json"));
  const st = (pre.stage === "voicing" && prog) || pre;
  const playable = existsSync(path.join(run, "final.mp4"));
  const done = st.stage === "done" && !st.failed && playable;
  let error = st.error ?? undefined;
  let failed = Boolean(st.failed || st.stage === "failed");
  const paused = !done && !failed && Boolean(pre.paused);
  if (!done && !failed && !paused && st.stage !== "review") {
    const stopped = st.stage === "planning" ? stalePlanning(st) : !alive(st.pid ?? pre.pid);
    if (stopped) { failed = true; error = "Generation was interrupted. Retry to resume."; }
  }
  return { st, done, failed, paused, playable, error };
}

export async function jobState(id: string) {
  const run = runDir(id);
  if (!existsSync(run)) return null;
  const script = await readJSON<Script>(path.join(run, "script.json"));
  const { st, done, failed, paused, playable, error } = await stateOfRun(run);
  const scenes = script?.scenes.map((s, i) => {
    const p = st.scenes?.[i];
    return { idx: s.idx, title: s.title, narration: s.narration, visual: s.visual, duration: p?.duration ?? s.duration, status: done ? "done" : (p?.status ?? "pending"), qualityWarnings: p?.qualityWarnings };
  });
  const cost = await costSummary(id, !done && !failed);
  return {
    cost,
    status: done ? "done" : failed ? "failed" : paused ? "paused" : "running",
    stage: done ? "done" : st.stage === "failed" ? "planning" : st.stage,
    subStatus: st.sub || undefined, error, title: script?.title, scenes, verificationIssue: script?.verificationIssue,
    url: playable ? `/api/videos/${id}/file` : undefined,
  };
}

export async function approveJob(id: string, edits?: unknown) {
  await withJobOperation(id, async () => {
    const run = runDir(id);
    if ((await readJSON<Status>(path.join(run, "status.json")))?.stage !== "review") throw new Error("This script is not awaiting approval.");
    const file = path.join(run, "script.json");
    const script = await readJSON<Script>(file);
    if (!script) throw new Error("Script missing.");
    if (script.verificationIssue && edits === undefined) throw new Error(script.verificationIssue);
    if (edits !== undefined) {
      if (!Array.isArray(edits) || edits.length !== script.scenes.length) throw new Error("Keep one entry for each planned scene.");
      script.scenes = edits.map((edit, idx) => {
        for (const field of ["title", "visual", "narration"]) {
          if (typeof edit?.[field] !== "string" || !edit[field].trim() || edit[field].length > 5000) throw new Error("Each scene needs a title, visual and narration under 5000 characters.");
        }
        return { idx, title: edit.title.trim(), visual: edit.visual.trim(), narration: edit.narration.trim(), duration: Math.max(5, Math.round(edit.narration.trim().split(/\s+/).length / 2.5)) };
      });
      const original = await readJSON<Script>(file);
      if (script.verificationIssue || JSON.stringify(original?.scenes) !== JSON.stringify(script.scenes)) {
        const req = await readJSON<JobRequest>(path.join(run, "request.json"));
        if (!req) throw new Error("Original problem missing.");
        await verifyScript(req.problem, req.answer, script.scenes, (u) => {
          void appendFile(path.join(run, "costs.jsonl"), JSON.stringify({ at: Date.now() / 1000, stage: "script", kind: "llm", model: u.model, cost: u.cost, gen_id: u.genId, tokens_in: u.tokensIn, tokens_out: u.tokensOut }) + "\n").catch(() => {});
        });
        delete script.verificationIssue;
        await writeJSON(file, script);
      }
    }
    await launch(id);
  });
}

export async function regenerateScene(id: string, idx: number, feedback?: string) {
  await withJobOperation(id, async () => {
    const run = runDir(id);
    const script = await readJSON<Script>(path.join(run, "script.json"));
    if (!script?.scenes[idx]) throw new Error("Scene not found");
    const { done, failed, playable } = await stateOfRun(run);
    if (!playable || (!done && !failed)) throw new Error("Wait for a completed video before regenerating a scene.");
    const scene = script.scenes[idx];
    Object.assign(scene, { feedback: feedback?.trim() || undefined });
    const sid = `s${(scene.idx ?? idx) + 1}`;
    await writeJSON(path.join(run, "script.json"), script);
    await rm(path.join(run, "scenes", `${sid}.py`), { force: true });
    await rm(path.join(run, "parts", `${sid}.mp4`), { force: true });
    await rm(path.join(run, "parts", `${sid}.quality.json`), { force: true });
    await rm(path.join(run, "media", "videos", sid), { recursive: true, force: true });
    await rm(path.join(run, "progress.json"), { force: true });
    await launch(id);
  });
}

export async function retryJob(id: string) {
  await withJobOperation(id, async () => {
    const run = runDir(id);
    const req = await readJSON<JobRequest>(path.join(run, "request.json"));
    if (!req) throw new Error("Nothing to retry");
    const { failed, paused, st } = await stateOfRun(run);
    if (!failed && !paused) throw new Error("Only a failed or paused video can be resumed.");
    await rm(path.join(run, "progress.json"), { force: true });
    const script = await readJSON<Script>(path.join(run, "script.json"));
    if (!script) return beginPlanning(id, req);
    if (req.review && (st.stage === "planning" || script.verificationIssue)) {
      await writeJSON(path.join(run, "status.json"), { stage: "review", sub: "Review your script before rendering" });
      return;
    }
    await launch(id);
  });
}

function ownsWorker(pid: number, run: string) {
  if (!alive(pid)) return false;
  try {
    const cmd = process.platform === "linux"
      ? readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")
      : [execFileSync("ps", ["-ww", "-o", "args=", "-p", String(pid)], { encoding: "utf8" }).trim()];
    return cmd.some((v) => v.includes("pipeline.py")) && (process.platform === "linux" ? cmd.includes(run) : cmd[0].includes(run + "/problem.json"));
  } catch { return false; }
}

async function stopWorker(run: string) {
  const prog = await readJSON<Status>(path.join(run, "progress.json"));
  const pre = await readJSON<Status>(path.join(run, "status.json"));
  for (const pid of [pre?.pid, prog?.pid]) {
    if (!pid || !ownsWorker(pid, run)) continue;
    try { process.kill(-pid, "SIGTERM"); } catch { try { process.kill(pid, "SIGTERM"); } catch {} }
  }
}

/** Stop the running stage; finished stages stay cached, so resuming (retryJob) picks up where it stopped. */
export async function pauseJob(id: string) {
  await withJobOperation(id, async () => {
    const run = runDir(id);
    const { done, failed, paused, st } = await stateOfRun(run);
    if (done || failed || paused || st.stage === "review") throw new Error("Only a video that is generating can be paused.");
    await stopWorker(run);
    // "voicing" keeps reading the worker's progress.json, so finished scenes still show as done.
    // A new status without the planning token also makes an in-flight planning call discard its result
    await writeJSON(path.join(run, "status.json"), { stage: st.stage === "planning" ? "planning" : "voicing", paused: true, sub: "Paused" });
  });
}

export async function deleteJob(id: string) {
  await withJobOperation(id, async () => {
    const run = runDir(id);
    await stopWorker(run);
    await rm(run, { recursive: true, force: true });
  });
}

export async function listJobs() { return existsSync(VIDEOS_DIR) ? readdir(VIDEOS_DIR) : []; }

/* ---------------- Cost ledger (data/videos/<id>/costs.jsonl) ---------------- */

export type CostEntry = { at: number; stage: string; kind: "llm" | "tts"; model: string; cost: number | null; gen_id?: string; scene?: string; chars?: number; tokens_in?: number; tokens_out?: number };
export type CostSummary = { total: number; pending: number; calls: number; byStage: Record<string, number>; entries: CostEntry[] };

async function readLedger(id: string): Promise<CostEntry[]> {
  try { return (await readFile(path.join(runDir(id), "costs.jsonl"), "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l)); }
  catch { return []; }
}

const resolving = new Set<string>();
/** Fill in TTS costs the worker couldn't resolve (OpenRouter publishes them a few seconds after the call). Only while the worker is idle, so we never race its writes. */
async function resolvePending(id: string, rows: CostEntry[]) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || resolving.has(id)) return;
  resolving.add(id);
  try {
    let changed = false;
    for (const r of rows) {
      if (r.cost !== null || !r.gen_id || Date.now() / 1000 - r.at < 5) continue;
      const res = await fetch(`https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(r.gen_id)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
      const d = res?.ok ? (await res.json()).data : null;
      const c = d?.total_cost ?? d?.usage;
      if (typeof c === "number") { r.cost = c; changed = true; }
    }
    if (changed) await writeFile(path.join(runDir(id), "costs.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  } finally { resolving.delete(id); }
}

export async function costSummary(id: string, workerBusy: boolean): Promise<CostSummary> {
  const rows = await readLedger(id);
  if (!workerBusy && rows.some((r) => r.cost === null && r.gen_id)) await resolvePending(id, rows);
  const byStage: Record<string, number> = {};
  let total = 0, pending = 0;
  for (const r of rows) {
    if (r.cost === null) { pending++; continue; }
    total += r.cost;
    byStage[r.stage] = (byStage[r.stage] ?? 0) + r.cost;
  }
  return { total, pending, calls: rows.length, byStage, entries: rows };
}
