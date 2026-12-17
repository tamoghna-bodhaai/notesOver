"use client";
import { styleWithExamples } from "@/lib/labels";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SparkMark } from "@/components/Logo";
import { AlertTriangle, ArrowUpRight, Check, Clapperboard, FileText, FileType, Image as ImageIcon, Loader2, MessageCircleQuestion, Pause, RotateCcw } from "lucide-react";
import { AnswerMarkdown } from "@/components/AnswerMarkdown";
import { useImageUrl } from "@/components/AttachmentThumb";
import { ProblemReview } from "@/components/ProblemReview";
import { MathText } from "@/components/ui";
import { VideoProposalCard } from "@/components/VideoProposalCard";
import { LessonVideo } from "@/components/LessonVideo";
import { Player } from "@/components/Player";
import { useLiveVideo } from "@/components/VideoStage";
import { inStudentApp, workspacePath } from "@/lib/workspace";
import { presetById } from "@/lib/presets";
import { dismissStoryboard, liveVideo, persistIfDone, pickProblem, regenerateScene, retryTurn, STAGES, useStore, videoFromAnswer } from "@/lib/store";
import type { Material, Message, Thread, Video } from "@/lib/types";

const KIND_ICON: Record<Material["kind"], typeof FileText> = { pdf: FileType, image: ImageIcon, docx: FileText, text: FileText };

function ImageAttachment({ id, name }: { id: string; name: string }) {
  const url = useImageUrl(id);
  return (
    <Link href={workspacePath(`/materials/${id}`)} title={name} className="flex flex-col w-[180px] rounded-[12px] bg-surface border border-subtle hover:border-fg3 overflow-hidden">
      <span className="grid place-items-center h-[120px] bg-raised text-fg3">
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImageIcon size={20} aria-hidden />}
      </span>
      <span className="t-caption truncate px-2.5 py-1.5">{name}</span>
    </Link>
  );
}

function UserBubble({ m }: { m: Message }) {
  return (
    <div className="flex flex-col items-end gap-2 fade-up">
      {!!m.attachments?.length && (
        <div className="flex flex-wrap justify-end gap-2">
          {m.attachments.map((a) => a.kind === "image"
            ? <ImageAttachment key={a.materialId} id={a.materialId} name={a.name} />
            : (() => {
            const Icon = KIND_ICON[a.kind];
            return (
              <Link key={a.materialId} href={workspacePath(`/materials/${a.materialId}`)} className="flex items-center gap-2 h-10 pl-2 pr-3 rounded-[10px] bg-surface border border-subtle hover:border-fg3 max-w-[260px]">
                <span className="grid place-items-center size-7 rounded-[6px] bg-blue/15 text-blue shrink-0"><Icon size={15} /></span>
                <span className="t-small truncate">{a.name}</span>
              </Link>
            );
          })())}
        </div>
      )}
      {m.text && <p className="max-w-[90%] rounded-[18px] rounded-br-[6px] bg-raised px-3.5 py-2.5 whitespace-pre-wrap wrap-anywhere max-md:text-[15px] max-md:leading-6 md:max-w-[85%] md:px-4">{m.text}</p>}
    </div>
  );
}

function VideoCard({ raw, narrator, onDismissDraft }: { raw?: Video; narrator?: string; onDismissDraft?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!raw || raw.status === "done" || raw.status === "failed" || raw.status === "paused") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [raw?.id, raw?.status]);
  const v = raw ? liveVideo(raw, now) : undefined;
  useEffect(() => { if (v) persistIfDone(v); }, [v?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <p className="t-small text-fg3">This video was deleted.</p>;

  if (v.status === "done") {
    const voice = v.narrator ?? narrator;
    const length = { short: "Quick", medium: "Standard", deep: "Deep dive" }[v.length];
    return (
      <Player compact video={v}
        onRegenerate={inStudentApp() ? undefined : (idx, instructions) => regenerateScene(v.id, idx, instructions)}
        caption={<>
          <Link href={workspacePath(`/videos/${v.id}`)} className="inline-flex items-start gap-1 text-base leading-6 font-semibold wrap-anywhere hover:text-blue">
            {v.title}<ArrowUpRight className="mt-1 shrink-0" size={16} aria-hidden />
          </Link>
          <p className="mt-1 t-caption text-fg3">{length} · {styleWithExamples(v.style, v.examples)}{voice && ` · ${presetById(voice)?.label ?? "My voice"}`}</p>
        </>}
      />
    );
  }
  if (v.stage === "review" && v.status === "running") {
    if (onDismissDraft) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-subtle px-4 py-2">
          <p className="t-small text-fg2">A video is already ready for this problem.</p>
          <button type="button" onClick={onDismissDraft} className="min-h-9 rounded-[8px] px-3 t-small font-medium text-fg2 hover:bg-raised hover:text-fg">
            Dismiss storyboard
          </button>
        </div>
      );
    }
    return <Link href={workspacePath(`/videos/${v.id}`)} className="rounded-[10px] border border-blue p-4 text-blue font-medium">Review storyboard and approve render <ArrowUpRight className="inline" size={16} /></Link>;
  }
  if (v.status === "failed") {
    return (
      <Link href={workspacePath(`/videos/${v.id}`)} className="flex items-center gap-3 rounded-[10px] border border-red/40 bg-red/5 p-4 hover:bg-red/10">
        <AlertTriangle className="text-red shrink-0" size={20} />
        <span className="min-w-0 flex-1"><span className="block font-medium">This video hit a problem</span><span className="block t-small text-fg2 truncate">{v.error || "Open it to try again."}</span></span>
        <ArrowUpRight size={16} className="text-fg3" />
      </Link>
    );
  }
  const idx = Math.max(0, STAGES.findIndex((s) => s.key === v.stage));
  const pct = Math.round(((idx + (v.stage === "animating" ? v.scenes.filter((s) => s.status === "done").length / Math.max(1, v.scenes.length) : 0.4)) / STAGES.length) * 100);
  return (
    <Link href={workspacePath(`/videos/${v.id}`)} className="block rounded-[10px] border border-subtle bg-surface overflow-hidden hover:border-fg3 transition-colors">
      <div className="aspect-video max-h-56 w-full thumb relative grid place-items-center">
        <svg viewBox="0 0 160 90" className="absolute inset-0 w-full h-full opacity-60" aria-hidden>
          <path className="write-path" pathLength={1} d="M10 70 Q50 70 70 40 T150 15" fill="none" stroke="var(--accent-blue)" strokeWidth="1.2" />
          <line x1="10" y1="75" x2="150" y2="75" stroke="var(--border-subtle)" />
        </svg>
        {v.status === "paused"
          ? <span className="relative flex items-center gap-2 rounded-full bg-canvas/80 border border-subtle px-3 h-8 t-small text-fg2"><Pause size={13} fill="currentColor" />Paused at {STAGES[idx]?.label.toLowerCase() ?? "start"}</span>
          : <span className="relative flex items-center gap-2 rounded-full bg-canvas/80 border border-subtle px-3 h-8 t-small text-blue glow-blue"><Loader2 size={14} className="animate-spin" />{STAGES[idx]?.label ?? "Starting"}</span>}
      </div>
      <div className="p-4">
        <p className="font-medium line-clamp-1">{v.title}</p>
        <p className="t-small text-fg2 mt-0.5 truncate">{v.subStatus || "Getting started"}</p>
        <div className="mt-3 h-1 rounded-full bg-raised overflow-hidden"><div className={`h-full transition-[width] duration-500 ${v.status === "paused" ? "bg-fg3" : "bg-blue"}`} style={{ width: `${pct}%` }} /></div>
      </div>
    </Link>
  );
}

/** The chat's stage shows the selected video; the thread only lists them, so each can be put on the stage. */
export type ThreadStage = { selected?: string; onSelect: (id: string) => void };

function VideoPick({ id, stage }: { id: string; stage: ThreadStage }) {
  const v = useLiveVideo(id);
  if (!v) return <p className="t-small text-fg3">This video was deleted.</p>;
  const on = stage.selected === id;
  const idx = Math.max(0, STAGES.findIndex((s) => s.key === v.stage));
  const status = v.status === "done" ? (on ? "On screen" : "Ready · show it")
    : v.status === "failed" ? "Hit a problem"
    : v.status === "paused" ? "Paused"
    : v.stage === "review" ? "Storyboard ready to review"
    : `Growing · ${STAGES[idx]?.label ?? "Starting"}`;
  return (
    <button type="button" onClick={() => stage.onSelect(id)} aria-pressed={on}
      className={`flex items-center gap-3 rounded-[16px] bg-surface p-2 pr-3 text-left transition-colors ${on ? "ring-2 ring-[var(--marker)]" : "border border-subtle hover:border-fg3"}`}>
      <span className={`grid place-items-center w-16 aspect-video shrink-0 rounded-[8px] ${v.status === "done" ? "bg-black text-white" : v.status === "failed" ? "bg-red/10 text-red" : "thumb text-blue"}`} aria-hidden>
        {v.status === "done" ? <Check size={16} /> : v.status === "failed" ? <AlertTriangle size={16} /> : v.status === "paused" ? <Pause size={14} /> : <Loader2 size={16} className="animate-spin" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block t-small font-medium line-clamp-1">{v.title}</span>
        <span className={`block t-caption ${v.status === "failed" ? "text-red" : "text-fg3"}`}>{status}</span>
      </span>
    </button>
  );
}

function MessageVideos({ threadId, message, stage }: { threadId: string; message: Message; stage?: ThreadStage }) {
  const videos = useStore((s) => s.videos);
  const lesson = message.lessonVideo;
  const cards = (message.videoIds ?? []).map((id) => ({ id, video: videos.find((v) => v.id === id) }));
  const completedProblems = new Set(cards.flatMap(({ video }) => video?.status === "done" ? [video.problemId] : []));
  return (
    <div className={`grid gap-3 grid-cols-1 min-w-0 ${stage ? "" : "md:-ml-11"}`}>
      {lesson && (
        <LessonVideo lessonId={lesson.lessonId} itemId={lesson.itemId} title={lesson.title} expectedId={lesson.playbackId}
          caption={<Link href={`/lessons/${lesson.lessonId}#item-${lesson.itemId}`} className="inline-flex items-start gap-1 font-semibold hover:text-blue">
            {lesson.title}<ArrowUpRight size={16} aria-hidden />
          </Link>} />
      )}
      {stage ? cards.map(({ id }) => <VideoPick key={id} id={id} stage={stage} />) : cards.map(({ id, video }) => (
        <VideoCard key={id} raw={video} narrator={message.opts?.narrator}
          onDismissDraft={video && completedProblems.has(video.problemId) ? () => dismissStoryboard(threadId, message.id, id) : undefined} />
      ))}
    </div>
  );
}

/** Things worth asking next; shown under an off-topic redirect. The first chat turn has nothing to refer back to. */
function suggestionsFor(thread: Thread): string[] {
  return thread.messages.some((m) => m.role === "assistant" && m.status === "done" && !m.offTopic)
    ? ["Explain the key step again, more simply", "Why was this method used here?", "What changes if one of the given values changes?", "What mistakes do students usually make here?"]
    : ["Why does a ball thrown up slow down?", "What does a derivative really tell us?", "How do plants make food?"];
}

const AFTER_VIDEO = ["Make it slower and more detailed", "Make a shorter version", "Explain the key step in text"];

/** Pills that fill the composer, so the user can edit before sending. */
function Suggestions({ items, onSuggest }: { items: string[]; onSuggest?: (text: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s) => (
        <button key={s} type="button" onClick={() => onSuggest?.(s)}
          className="min-h-9 py-1.5 px-3 rounded-full border border-subtle bg-canvas t-small text-left text-fg2 hover:text-fg hover:border-fg3 flex items-center gap-2 transition-colors">
          <MessageCircleQuestion size={14} strokeWidth={1.75} className="text-blue shrink-0" aria-hidden />{s}
        </button>
      ))}
    </div>
  );
}

/** "Make a video of this" under a text answer: plans a video and shows it as a card to adjust. */
function VideoFromAnswer({ threadId, messageId }: { threadId: string; messageId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = async () => {
    setBusy(true); setError("");
    try { await videoFromAnswer(threadId, messageId); } catch (e) { setError(e instanceof Error ? e.message : "I couldn't plan that video right now."); } finally { setBusy(false); }
  };
  return (
    <div>
      <button type="button" onClick={plan} disabled={busy} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] t-small font-medium bg-raised hover:bg-subtle disabled:text-fg2">
        {busy ? <Loader2 size={15} className="animate-spin text-blue" aria-hidden /> : <Clapperboard size={15} className="text-blue" aria-hidden />}{busy ? "Planning the video…" : "Make a video of this"}
      </button>
      {error && <p role="alert" className="mt-2 t-small text-red">{error}</p>}
    </div>
  );
}

function AssistantTurn({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 fade-up md:flex-row md:gap-3">
      <div className="flex items-center gap-2 md:self-start md:mt-0.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue/15 text-blue md:size-8" aria-hidden="true">
          <SparkMark size={18} />
        </span>
        <span className="t-caption text-fg2 md:sr-only">Assistant</span>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-3">{children}</div>
    </div>
  );
}

function AnswerTurn({ thread, m, onSuggest, stage }: { thread: Thread; m: Message; onSuggest?: (text: string) => void; stage?: ThreadStage }) {
  const thinking = m.status === "thinking";
  return (
    <AssistantTurn>
      {m.status === "failed" ? (
        <>
          <p className="pt-1 text-red whitespace-pre-wrap">{m.text}</p>
          <button onClick={() => retryTurn(thread.id, m.id)} className="self-start inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] t-small font-medium bg-raised hover:bg-subtle">
            <RotateCcw size={15} />Try again
          </button>
        </>
      ) : m.offTopic ? (
        <>
          <div className="pt-1 t-small text-fg2 border-l-2 border-subtle pl-3">
            <AnswerMarkdown text={m.text} />
          </div>
          <Suggestions items={suggestionsFor(thread)} onSuggest={onSuggest} />
        </>
      ) : (
        <>
            <div className="min-w-0 overflow-x-auto max-md:text-[15px] leading-6 md:pt-1 md:leading-7" aria-live={thinking ? "polite" : undefined} aria-busy={thinking}>
            {m.text ? <AnswerMarkdown text={m.text} /> : <span className="inline-flex items-center gap-2 text-fg2"><Loader2 size={16} className="animate-spin text-blue" />Thinking…</span>}
            {thinking && m.text && <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-blue animate-pulse" aria-hidden />}
          </div>
          {m.status === "done" && !m.videoIds?.length && m.proposal?.status !== "open" && <VideoFromAnswer threadId={thread.id} messageId={m.id} />}
          {m.proposal && <VideoProposalCard threadId={thread.id} messageId={m.id} proposal={m.proposal} withSummary />}
          {!!m.videoIds?.length && <MessageVideos threadId={thread.id} message={m} stage={stage} />}
        </>
      )}
    </AssistantTurn>
  );
}

function BotTurn({ thread, m, stage }: { thread: Thread; m: Message; stage?: ThreadStage }) {
  const problems = useStore((s) => s.problems);
  const videos = useStore((s) => s.videos);
  const shown = (m.problemIds ?? []).map((id) => problems.find((p) => p.id === id)).filter(Boolean) as typeof problems;
  const hasVideos = !!m.lessonVideo || !!m.videoIds?.length;
  const completed = new Set(videos.filter((v) => v.status === "done" && m.videoIds?.includes(v.id)).map((v) => v.problemId));
  if (m.lessonVideo && m.problemIds?.[0]) completed.add(m.problemIds[0]);
  const narr = m.opts ? presetById(m.opts.narrator)?.label ?? "My voice" : null;
  return (
    <AssistantTurn>
      <p className={`flex items-center gap-2 max-md:text-[15px] max-md:leading-6 md:pt-1 ${m.status === "failed" ? "text-red" : ""}`}>
        {m.status === "thinking" && <Loader2 size={16} className="animate-spin text-blue shrink-0" />}
        <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{m.status === "pick" && shown.length && shown.every((p) => completed.has(p.id)) ? (shown.length === 1 ? "Your video is ready." : "Your videos are ready.") : m.text}</span>
      </p>
      {m.status === "failed" && (
        <button onClick={() => retryTurn(thread.id, m.id)} className="self-start inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] t-small font-medium bg-raised hover:bg-subtle">
          <RotateCcw size={15} />Try again
        </button>
      )}
      {m.proposal && <VideoProposalCard threadId={thread.id} messageId={m.id} proposal={m.proposal} />}

      {m.instructions && m.status === "done" && (
        <p className="t-small text-fg2 border-l-2 border-yellow/60 pl-3">Following your note: {m.instructions}</p>
      )}

      {m.status === "pick" && (
        <div className="grid gap-2 grid-cols-1">
          {shown.map((p, i) => {
            const explanationStarted = hasVideos && videos.some((v) => v.problemId === p.id && v.status !== "failed" && m.videoIds?.includes(v.id));
            if (completed.has(p.id)) return (
              <details key={p.id} className="rounded-[10px] border border-subtle bg-surface">
                <summary className="cursor-pointer px-4 py-3 t-small font-medium hover:text-blue">
                  {shown.length === 1 ? "Original question" : `Problem ${i + 1}`} · Review or edit
                </summary>
                <div className="overflow-x-auto px-4 pb-3"><ProblemReview problem={p} /></div>
              </details>
            );
            return (
              <div key={p.id} className="min-w-0 overflow-x-auto rounded-[10px] border border-subtle bg-surface p-4 flex flex-col gap-2">
                <span className="t-caption text-fg3">Problem {i + 1}</span>
                <ProblemReview problem={p}>
                  {!explanationStarted && (
                    <button type="button" onClick={() => pickProblem(thread.id, m.id, p.id)} className={`mt-auto self-start inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] t-small font-medium transition-colors ${hasVideos ? "bg-raised text-fg hover:bg-subtle" : "bg-blue text-on-accent hover:brightness-110"}`}>
                      Explain this
                    </button>
                  )}
                </ProblemReview>
              </div>
            );
          })}
        </div>
      )}

      {m.status === "done" && !m.proposal && shown.length > 0 && (
        <div className="flex flex-col gap-2">
          {shown.map((p) => <div key={p.id} className="min-w-0 overflow-x-auto rounded-[10px] bg-surface border border-subtle px-4 py-3"><MathText text={p.text} className="t-small leading-6" previewLines={3} /></div>)}
        </div>
      )}

      {hasVideos && <MessageVideos threadId={thread.id} message={m} stage={stage} />}

      {completed.size === 0 && m.opts && !m.kind && m.status !== "thinking" && m.status !== "failed" && (
        <p className="t-caption text-fg3">{({ short: "Quick", medium: "Standard", deep: "Deep dive" })[m.opts.length]} · {styleWithExamples(m.opts.style, m.opts.examples)} · {narr}</p>
      )}
    </AssistantTurn>
  );
}

export function ChatThread({ thread, onSuggest, stage }: { thread: Thread; onSuggest?: (text: string) => void; stage?: ThreadStage }) {
  const last = thread.messages.at(-1);
  // Once the latest turn's video is ready, show what can be done with it.
  const ready = useStore((s) => !!last?.videoIds?.length && s.videos.some((v) => last.videoIds!.includes(v.id) && v.status === "done"));
  return (
    <div className="flex flex-col gap-6">
      {thread.messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} m={m} />
        : m.kind === "answer" ? <AnswerTurn key={m.id} thread={thread} m={m} onSuggest={onSuggest} stage={stage} />
        : <BotTurn key={m.id} thread={thread} m={m} stage={stage} />))}
      {(last?.lessonVideo || ready) && <div className="border-t border-subtle pt-4"><Suggestions items={AFTER_VIDEO} onSuggest={onSuggest} /></div>}
    </div>
  );
}
