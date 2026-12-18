import type { ProblemFigure } from "./problem-figures";

// Mirrors the API data model (ARCHITECTURE.md §5). Will be generated from OpenAPI into packages/shared.

export type Material = {
  id: string;
  name: string;
  kind: "pdf" | "image" | "docx" | "text";
  createdAt: number;
  status: "extracting" | "ready" | "failed";
  problemIds: string[];
  error?: string;
  /** Pasted text (re-extracted as text rather than as an uploaded file). */
  pasted?: boolean;
  /** Student-facing title of a syllabus topic opened as a quick explanation. */
  studyText?: string;
};

export type Problem = {
  id: string;
  materialId: string;
  text: string; // Markdown with $...$ LaTeX
  answer?: string;
  solution?: string; // worked steps supplied with the problem, if any
  tags: string[];
  figures?: ProblemFigure[];
};

export type VideoStage = "understanding" | "planning" | "review" | "script" | "voicing" | "animating" | "finalizing" | "done";

export type Scene = {
  idx: number;
  title: string;
  narration: string;
  visual?: string; // planned animation, from /api/script
  qualityWarnings?: string[];
  duration: number; // seconds
  status: "pending" | "rendering" | "retrying" | "done";
};

export type Video = {
  id: string;
  problemId: string;
  title: string;
  createdAt: number;
  status: "queued" | "running" | "paused" | "done" | "failed";
  stage: VideoStage;
  storyboardDismissed?: boolean;
  subStatus?: string;
  length: "short" | "medium" | "deep";
  style: "intuitive" | "rigorous" | "eli5";
  /** Example scenes woven in after each idea. ELI5 always has them. */
  examples?: boolean;
  scenes: Scene[];
  startedAt: number;
  etaSeconds: number;
  url?: string;
  /** "server": rendered by the worker and polled from /api/videos/:id. Absent: offline preview simulation. */
  mode?: "server";
  narrator?: string;
  cost?: VideoCost;
  verificationIssue?: string;
  instructions?: string;
  error?: string;
  /** Something the viewer should know about how this video was made (e.g. placeholder narration). */
  notice?: string;
};

export type VoicePrompt = { id: string; text: string; emotion: "Curious" | "Excited" | "Calm" | "Emphatic" | "Questioning" };

export type VoiceProfile = {
  status: "none" | "enrolling" | "ready";
  consent: boolean;
  clipsDone: string[]; // prompt ids
  source?: "clips" | "upload";
  hasPreview?: boolean; // a real cloned sample exists at /api/voice/preview
  previewVersion?: number; // cache-buster: changes every time the clone is rebuilt
};

export type CostEntry = { at: number; stage: string; kind: "llm" | "tts"; model: string; cost: number | null; scene?: string; chars?: number; tokens_in?: number; tokens_out?: number };
/** Real spend from OpenRouter for one video. `pending` = calls whose price OpenRouter hasn't published yet. */
export type VideoCost = { total: number; pending: number; calls: number; byStage: Record<string, number>; entries: CostEntry[] };

/** What the local server can do (GET /api/health). */
export type Caps = { openrouter: boolean; ffmpeg: boolean; worker: boolean; voice: boolean; clone: boolean };

/** narrator: "clone" (the user's own voice) or a preset id from lib/presets.ts. */
export type Settings = { theme: "dark" | "light"; notifications: boolean; pttMode: "hold" | "tap"; narrator?: string; length?: Video["length"]; style?: Video["style"]; examples?: boolean; /** Pause new videos so the teacher can check the script first. Off by default. */ checkScript?: boolean; /** Branding picked first for worksheet downloads. */ brandId?: string | null;
  /** Where the teacher last was in Create lesson, for Home's "Continue" card. */
  lastSyllabus?: { board: string; grade: number; subject: string; chapterName?: string; at: number } };

export type Attachment = { name: string; kind: Material["kind"]; materialId: string };

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  attachments?: Attachment[];
  /** assistant: "thinking" while reading files / routing; "pick" when it asks which problem. */
  status?: "thinking" | "pick" | "done" | "failed";
  /** answer: what is happening before its first words arrive ("Reading notes.pdf…"); `text` is empty until then. */
  stage?: string;
  problemIds?: string[];
  videoIds?: string[];
  lessonVideo?: { lessonId: string; itemId: string; playbackId: string; title: string; length: Video["length"]; style: Video["style"]; examples?: boolean; narrator?: string };
  /** Options the request was made with (used when the user picks a problem from a "pick" message). */
  opts?: SendOpts;
  instructions?: string;
  /** assistant: "answer" is a text reply; "proposal" offers a video to adjust before anything is made. Absent: the video flow. */
  kind?: "answer" | "proposal";
  /** proposal, or an answer whose "Make a video of this" was pressed. */
  proposal?: VideoProposal;
  /** answer: the question was outside this chat's problems; shown as a redirect note with suggestions. */
  offTopic?: boolean;
  /** assistant: messages the user might send next, offered in the composer. Empty when none could be written. */
  next?: string[];
  /** answer: worth explaining as a video, so "Make a video of this" is shown. Decided along with `next`; absent means no. */
  offerVideo?: boolean;
};

/** What a quick explanation does when a message doesn't say: reply in text or make a video. Explicit requests always win. */
export type ExplainMode = "chat" | "video";

export type VideoSuggestion = { id: string; label: string; instruction: string; on: boolean };

/** A video offered in chat: nothing is made until the user presses Create video. */
export type VideoProposal = {
  title: string;
  summary: string;
  /** A problem already in the chat, or else a self-contained statement written from the conversation. */
  problemId?: string;
  problemText?: string;
  /** The video being changed, if any. */
  baseVideoId?: string;
  /** Directive for the script writer, before the chosen suggestions are added. */
  instructions: string;
  suggestions: VideoSuggestion[];
  length: Video["length"];
  style: Video["style"];
  examples?: boolean;
  narrator: string;
  status: "open" | "created" | "dismissed";
};

export type SendOpts = { length: Video["length"]; style: Video["style"]; examples?: boolean; narrator: string; studyText?: string; /** Absent: video. */ mode?: ExplainMode };

/** The Study topic a chat belongs to. The ids let the server read that topic's video; `topic` describes it for the models. */
export type ThreadStudy = { key: string; topic: string; lessonId?: string; itemId?: string };

export type Thread = { id: string; title: string; createdAt: number; messages: Message[]; /** Set when the chat was started on a Study topic. */ study?: ThreadStudy; /** Absent: video. */ mode?: ExplainMode };
