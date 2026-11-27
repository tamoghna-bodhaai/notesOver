// Mirrors the API data model (ARCHITECTURE.md §5). Will be generated from OpenAPI into packages/shared.

export type Material = {
  id: string;
  name: string;
  kind: "pdf" | "image" | "docx" | "text";
  createdAt: number;
  status: "extracting" | "ready" | "failed";
  problemIds: string[];
  error?: string;
};

export type Problem = {
  id: string;
  materialId: string;
  text: string; // Markdown with $...$ LaTeX
  answer?: string;
  tags: string[];
};

export type VideoStage = "understanding" | "planning" | "script" | "voicing" | "animating" | "finalizing" | "done";

export type Scene = {
  idx: number;
  title: string;
  narration: string;
  visual?: string; // planned animation, from /api/script
  duration: number; // seconds
  status: "pending" | "rendering" | "retrying" | "done";
};

export type Video = {
  id: string;
  problemId: string;
  title: string;
  createdAt: number;
  status: "queued" | "running" | "done" | "failed";
  stage: VideoStage;
  subStatus?: string;
  length: "short" | "medium" | "deep";
  style: "intuitive" | "rigorous";
  scenes: Scene[];
  startedAt: number;
  etaSeconds: number;
  url?: string;
};

export type VoicePrompt = { id: string; text: string; emotion: "Curious" | "Excited" | "Calm" | "Emphatic" | "Questioning" };

export type VoiceProfile = {
  status: "none" | "enrolling" | "ready";
  consent: boolean;
  clipsDone: string[]; // prompt ids
};

export type Settings = { theme: "dark" | "light"; notifications: boolean; pttMode: "hold" | "tap"; onboarded: boolean };
