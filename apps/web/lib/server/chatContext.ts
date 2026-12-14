import { getJob } from "./jobs";
import type { Msg } from "./openrouter";
import { solutionText, type Solution } from "./solver";

type InProblem = { text?: unknown; answer?: unknown; solution?: unknown };
type Script = { title?: string; scenes?: { idx: number; title: string; narration: string }[]; solution?: Solution };
export type ChatProblem = { text: string; answer: string; solution: string };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** The parts of a chat request shared by /api/chat/answer and /api/chat/propose, cut to size. */
export function parseChat(b: Record<string, unknown>) {
  const problems: ChatProblem[] = (Array.isArray(b.problems) ? b.problems : []).slice(0, 20)
    .map((p: InProblem) => ({ text: str(p?.text, 4000), answer: str(p?.answer, 500), solution: str(p?.solution, 4000) }))
    .filter((p) => p.text);
  const current = typeof b.current === "number" && Number.isInteger(b.current) && b.current >= 0 && b.current < problems.length ? b.current : 0;
  const videoIds: string[] = (Array.isArray(b.videoIds) ? b.videoIds : []).filter((v: unknown) => typeof v === "string").slice(-3);
  const history: Msg[] = (Array.isArray(b.history) ? b.history : []).slice(-16)
    .filter((h: { role?: unknown; text?: unknown }) => (h?.role === "user" || h?.role === "assistant") && typeof h.text === "string" && h.text)
    .map((h: { role: "user" | "assistant"; text: string }) => ({ role: h.role, content: h.text.slice(0, 3000) }));
  return { message: str(b.message, 2000).trim(), problems, current, videoIds, history };
}

/** Only include narration available through the teacher's own lesson. */
async function lessonNarration(userId: string, ref: unknown) {
  if (!ref || typeof ref !== "object") return "";
  const { lessonId, itemId, playbackId } = ref as Record<string, unknown>;
  if (typeof lessonId !== "string" || typeof itemId !== "string" || typeof playbackId !== "string") return "";
  const { itemVideoJob, itemTutorId } = await import("./lessons");
  const job = await itemVideoJob({ userId, lessonId }, itemId).catch(() => null);
  if (!job || itemTutorId(userId, itemId, job) !== playbackId) return "";
  const script = job.script as Script | null;
  return script ? `Video "${script.title ?? "explainer"}"\nWhat the video says:\n${sceneText(script)}` : "";
}

/** The Study topic the chat is on, with its video once there is one. Only the user's own study chapter is readable. */
async function studyContext(userId: string, ref: unknown) {
  if (!ref || typeof ref !== "object") return "";
  const { topic, lessonId, itemId } = ref as Record<string, unknown>;
  const name = str(topic, 400).trim();
  if (!name) return "";
  let script: Script | null = null;
  if (typeof lessonId === "string" && typeof itemId === "string") {
    const { itemVideoJob } = await import("./lessons");
    script = ((await itemVideoJob({ userId, lessonId }, itemId).catch(() => null))?.script as Script | null) ?? null;
  }
  return `TOPIC BEING STUDIED: ${name}\nTake "this", "this topic" and short questions to mean this topic unless the message says otherwise.${script ? `\nThe topic's video, "${script.title ?? "explainer"}", says:\n${sceneText(script)}` : ""}`;
}

function sceneText(script: Script | null) {
  return (script?.scenes ?? []).map((sc) => `[Scene ${sc.idx + 1}: ${sc.title}] ${sc.narration}`).join("\n").slice(0, 6000);
}

/** Problems and videos as reference text. Solutions and narration come from the user's own render jobs, never from the client. */
export async function chatContext(userId: string, problems: ChatProblem[], current: number, videoIds: string[], lessonVideo?: unknown, study?: unknown): Promise<string> {
  const jobs = (await Promise.all(videoIds.map((id) => getJob(userId, id).catch(() => null)))).filter(Boolean);
  const videos = jobs.map((j) => {
    const s = j!.script as Script | null;
    const req = j!.request as { problem?: string; length?: string; style?: string } | null;
    const problem = (j!.problem as { text?: string } | null)?.text ?? req?.problem ?? "";
    const solution = s?.solution ? solutionText(s.solution) : "";
    const scenes = sceneText(s);
    return `Video "${s?.title ?? "explainer"}" (${req?.length ?? "medium"}, ${req?.style ?? "intuitive"}) for: ${problem.slice(0, 300)}${solution ? `\nVerified solution:\n${solution}` : ""}${scenes ? `\nWhat the video says:\n${scenes}` : ""}`;
  });
  const lesson = await lessonNarration(userId, lessonVideo);
  if (lesson) videos.unshift(lesson);
  const topic = await studyContext(userId, study);
  return [
    ...(topic ? [topic] : []),
    ...(problems.length ? ["PROBLEMS:"] : []),
    ...problems.map((p, i) =>
      `${problems.length > 1 ? `Q${i + 1}${i === current ? " (current)" : ""}: ` : ""}${p.text}${p.answer ? `\nGiven answer: ${p.answer}` : ""}${p.solution ? `\nSolution from the sheet:\n${p.solution}` : ""}`),
    ...(videos.length ? ["VIDEOS ALREADY MADE (reference, do not recite; the last one is the latest):", ...videos] : []),
  ].join("\n\n");
}
