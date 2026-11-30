/** ffmpeg/ffprobe helpers and tool detection. */
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";

const run = promisify(execFile);

export async function probeDuration(file: string): Promise<number | null> {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    const d = parseFloat(stdout.trim());
    return Number.isFinite(d) ? d : null;
  } catch { return null; }
}

/** Mean/max loudness in dBFS plus decoded duration (works for MediaRecorder webm, which often has no header duration). */
export async function levels(file: string): Promise<{ mean: number; max: number; duration: number } | null> {
  try {
    const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "volumedetect", "-f", "null", "-"], { maxBuffer: 4 << 20 });
    const num = (re: RegExp) => { const m = stderr.match(re); return m ? parseFloat(m[1]) : NaN; };
    const times = [...stderr.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
    const probed = (await probeDuration(file)) ?? 0;
    const duration = times ? +times[1] * 3600 + +times[2] * 60 + +times[3] : probed;
    return { mean: num(/mean_volume:\s*(-?[\d.]+|-inf)/), max: num(/max_volume:\s*(-?[\d.]+|-inf)/), duration: Math.max(duration, probed) };
  } catch { return null; }
}

export async function ffmpeg(args: string[]) {
  await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 16 << 20 });
}

const TRIM = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse";

/** Build a clean voice reference: trim silence, mono 44.1k, loudness-normalize, cap length. */
export async function buildReference(inputs: string[], out: string, maxSeconds = 20) {
  const ins = inputs.flatMap((f) => ["-i", f]);
  const chains = inputs.map((_, i) => `[${i}:a]${TRIM},aresample=44100,aformat=channel_layouts=mono,apad=pad_dur=0.35[a${i}]`).join(";");
  const join = `${inputs.map((_, i) => `[a${i}]`).join("")}concat=n=${inputs.length}:v=0:a=1,loudnorm=I=-18:TP=-1.5[out]`;
  await ffmpeg([...ins, "-filter_complex", `${chains};${join}`, "-map", "[out]", "-t", String(maxSeconds), "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "128k", out]);
}

let tools: { ffmpeg: boolean; uv: boolean } | null = null;
export function hasTools() {
  if (tools) return tools;
  const has = (bin: string) => { try { execFileSync("which", [bin], { stdio: "ignore" }); return true; } catch { return false; } };
  tools = { ffmpeg: has("ffmpeg") && has("ffprobe"), uv: has("uv") };
  return tools;
}

/** Serve a file with HTTP Range support so <audio>/<video> can seek. */
export function serveFile(req: Request, file: string, type: string, download?: string): Response {
  let size: number;
  try { size = statSync(file).size; } catch { return new Response("Not found", { status: 404 }); }
  const headers: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
  if (download) headers["Content-Disposition"] = `attachment; filename="${download.replace(/[^\w.-]+/g, "_")}"`;
  const m = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (m && (m[1] || m[2])) {
    const start = m[1] ? parseInt(m[1]) : Math.max(0, size - parseInt(m[2]));
    const end = m[1] && m[2] ? Math.min(parseInt(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(body, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}
