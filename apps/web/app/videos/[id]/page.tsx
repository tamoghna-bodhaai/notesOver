"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, MessageSquare, Share2, Download, Bell, Check, Loader2, Wrench, AlertTriangle, RotateCcw, Pause, Play } from "lucide-react";
import { Button, ButtonLink, Card, EmptyState, MathText, usePageTitle } from "@/components/ui";
import { inStudentApp, workspacePath } from "@/lib/workspace";
import { lengthLabel, safePath, styleWithExamples } from "@/lib/labels";
import { Composer } from "@/components/Composer";
import { StoryboardReview } from "@/components/StoryboardReview";
import { SceneThumb } from "@/components/SceneThumb";
import { Stepper } from "@/components/Stepper";
import { Player } from "@/components/Player";
import { presetById } from "@/lib/presets";
import { formatProblemStatement } from "@/lib/problem-text";
import { deleteVideo, openLessonChat, linkVideoToChat, liveVideo, pauseVideo, persistIfDone, regenerateScene, retryVideo, sendMessage, setThreadMode, useHydrated, useStore } from "@/lib/store";
import { useRouter } from "next/navigation";
import type { ExplainMode } from "@/lib/types";

function ProblemStatement({ text }: { text: string }) {
  return (
    <section aria-label="Problem statement" className="rounded-[10px] border border-subtle bg-surface p-4 text-left">
      <MathText text={formatProblemStatement(text)} className="block t-small leading-6 whitespace-pre-line break-words" />
    </section>
  );
}

export default function VideoPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const raw = useStore((s) => s.videos.find((v) => v.id === id));
  const problem = useStore((s) => s.problems.find((p) => p.id === raw?.problemId));
  const threadId = useStore((s) => s.threads.find((t) => t.messages.some((m) => m.lessonVideo?.playbackId === id || m.videoIds?.includes(id)))?.id);
  const threadMode = useStore((s) => s.threads.find((t) => t.id === threadId)?.mode);
  const [newMode, setNewMode] = useState<ExplainMode>("video");
  const [now, setNow] = useState(() => Date.now());
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  // Lesson pages link here with ?from=/lessons/<id> so Back returns to the lesson.
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => { setFrom(safePath(new URLSearchParams(window.location.search).get("from"))); }, []);
  usePageTitle(raw?.title);

  useEffect(() => {
    if (raw?.status === "done" || raw?.status === "failed" || raw?.status === "paused") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [raw?.status]);

  const video = raw ? liveVideo(raw, now) : undefined;
  useEffect(() => { if (video) persistIfDone(video); }, [video?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hydrated) return null;
  if (!video) return <EmptyState title="We couldn't find that video." cta={<ButtonLink href={workspacePath("/library")}>Back to library</ButtonLink>} />;

  // Back to where the teacher came from (a lesson), else the chat that made it, else its material (not the synthetic "restored" one), else the Library.
  const back = from ?? workspacePath(threadId ? `/chat/${threadId}` : problem && problem.materialId !== "restored" ? `/materials/${problem.materialId}` : "/library");
  const lessonItem = from?.match(/^\/lessons\/([\w-]+)#item-([\w-]+)$/);
  const backLabel = back === "/s" ? "Back to Explain" : back.startsWith("/lessons/") ? "Back to lesson" : /^(\/s)?\/chat\//.test(back) ? "Back to explanation" : /^(\/s)?\/materials\//.test(back) ? "Back to material" : "Back to library";

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setActionError(null);
    try { await fn(); } catch (e) { setActionError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  if (video.status === "failed") {
    return (
      <div className="max-w-2xl mx-auto">
        <Link href={back} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg mb-4 h-11 -mt-3"><ArrowLeft size={16} aria-hidden />{backLabel}</Link>
        <div className="flex flex-col items-center text-center gap-4 py-10">
          <span className="grid place-items-center size-14 rounded-full bg-red/15 text-red"><AlertTriangle size={28} strokeWidth={1.75} /></span>
          <h1 className="t-h1">This video hit a problem</h1>
          {video.url && <div className="w-full"><p>Previous export</p><video controls src={video.url} className="w-full" /></div>}
          {problem && <div className="w-full"><ProblemStatement text={problem.text} /></div>}
          <div className="t-small text-fg2 bg-surface border border-subtle rounded-[8px] p-3 w-full overflow-x-auto text-left leading-6"><MathText text={video.error || "Something went wrong while rendering."} /></div>
          <p role="alert" className="t-small text-red min-h-5">{actionError}</p>
          <div className="flex gap-2 flex-wrap justify-center">
            {video.mode === "server" && <Button disabled={busy} onClick={() => run(() => retryVideo(video.id))}><RotateCcw size={18} />Try again</Button>}
            <Button variant="destructive" disabled={busy} onClick={() => run(async () => { await deleteVideo(video.id); router.replace(back); })}>Delete</Button>
          </div>
          <p className="t-small text-fg3">Finished steps are saved, so trying again picks up where it stopped.</p>
        </div>
      </div>
    );
  }

  if (video.status === "running" && video.stage === "review") {
    return <div className="max-w-3xl mx-auto">
      <Link href={back} className="inline-flex items-center gap-1 t-small text-fg2 mb-4"><ArrowLeft size={16} aria-hidden />{backLabel}</Link>
      {problem && <div className="mb-4"><ProblemStatement text={problem.text} /></div>}
      <StoryboardReview key={video.id} video={video} />
    </div>;
  }

  if (video.status !== "done") {
    const remaining = Math.round(video.etaSeconds - (now - video.startedAt) / 1000);
    const paused = video.status === "paused";
    return (
      <div className="max-w-5xl mx-auto">
        <Link href={back} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg mb-4 h-11 -mt-3"><ArrowLeft size={16} aria-hidden />{backLabel}</Link>
        <h1 className="t-h1">{video.title}</h1>
        {problem && <div className="mt-3"><ProblemStatement text={problem.text} /></div>}
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 md:gap-10 mt-8">
          <div>
            <Stepper video={video} />
            {video.url && <details className="my-3"><summary>Watch previous export</summary><video controls preload="metadata" src={video.url} className="w-full" /></details>}
            <p className="t-small text-fg2 mt-2" aria-live="polite">{paused ? "Paused. Finished steps are saved, so resuming picks up where it stopped." : remaining <= 0 ? "Almost there…" : `About ${remaining < 60 ? `${remaining} s` : `${Math.ceil(remaining / 60)} min`} left`}</p>
            {video.mode === "server" && (
              <div className="mt-4 flex flex-col gap-2">
                <div className="flex gap-2 flex-wrap">
                  {paused
                    ? <Button disabled={busy} onClick={() => run(() => retryVideo(video.id))}><Play size={18} />Resume</Button>
                    : <Button variant="secondary" disabled={busy} onClick={() => run(() => pauseVideo(video.id))}><Pause size={18} />{busy ? "Pausing…" : "Pause"}</Button>}
                  {paused && <Button variant="destructive" disabled={busy} onClick={() => run(async () => { await deleteVideo(video.id); router.replace(back); })}>Delete</Button>}
                </div>
                {actionError && <p role="alert" className="t-small text-red">{actionError}</p>}
              </div>
            )}
            {!paused && <Card className="mt-4 p-4 flex items-center gap-3">
              <Bell size={20} strokeWidth={1.75} className="text-fg2 shrink-0" />
              <p className="t-small text-fg2 flex-1">You can leave this page; the video keeps rendering. Keep xplAIn open in a tab to get a notification when it&apos;s ready.</p>
              <ButtonLink href={back} variant="ghost">{backLabel}</ButtonLink>
            </Card>}
          </div>
          <div>
            <h2 className="t-caption text-fg3 mb-3">Scenes</h2>
            <div className="grid grid-cols-2 gap-3">
              {video.scenes.map((s0) => { const s = paused && s0.status !== "done" ? { ...s0, status: "pending" as const } : s0; return (
                <div key={s.idx} className={`rounded-[10px] border overflow-hidden transition-colors ${s.status === "rendering" ? "border-blue glow-blue" : s.status === "retrying" ? "border-yellow glow-yellow" : "border-subtle"}`}>
                  <div className="aspect-video thumb grid place-items-center relative">
                    {s.status === "done" ? (
                      <SceneThumb idx={s.idx} />
                    ) : s.status === "pending" ? <span className="t-caption text-fg3">{paused ? "Paused" : "Waiting"}</span> : s.status === "retrying" ? <Wrench className="text-yellow" size={20} /> : <Loader2 className="text-blue animate-spin" size={20} />}
                  </div>
                  <div className="px-3 py-2 flex items-center gap-1.5 bg-surface">
                    {s.status === "done" && <Check size={14} className="text-teal shrink-0" aria-label="Done" />}
                    <span className="t-small truncate">{s.idx + 1}. {s.title}</span>
                  </div>
                </div>
              ); })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const share = async () => {
    if (!video.url) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(video.url);
      if (!res.ok) throw new Error("Could not open the export. Try Download.");
      const fileName = video.title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) || "xplain";
      const file = new File([await res.blob()], `${fileName}.mp4`, { type: "video/mp4" });
      if (!navigator.canShare?.({ files: [file] })) throw new Error("File sharing is unavailable in this browser. Use Download to share the MP4.");
      await navigator.share({ title: video.title, files: [file] });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setActionError(error instanceof Error ? error.message : "Could not share this export. Try Download.");
    } finally { setBusy(false); }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <Link href={back} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg mb-4 h-11 -mt-3"><ArrowLeft size={16} aria-hidden />{backLabel}</Link>
      <Player video={video} onRegenerate={inStudentApp() ? undefined : (i, instructions) => regenerateScene(video.id, i, instructions)} />
      {actionError && <p role="alert" className="t-small text-red mt-2">{actionError}</p>}
      {video.notice && <p role="status" className="t-small text-yellow mt-2">{video.notice}</p>}
      <div className="flex flex-col sm:flex-row sm:items-start gap-4 mt-6">
        <div className="flex-1 min-w-0">
          <h1 className="t-h1">{video.title}</h1>
          <p className="t-small text-fg2 mt-1">{lengthLabel(video.length)} · {styleWithExamples(video.style, video.examples)} · {video.scenes.length} scenes{presetById(video.narrator) ? ` · narrated by ${presetById(video.narrator)!.label} (${presetById(video.narrator)!.languageLabel})` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {lessonItem && problem && !inStudentApp() && (
            <Button onClick={() => void run(async () => {
              const tid = await openLessonChat({
                lessonId: lessonItem[1], itemId: lessonItem[2], playbackId: video.id, title: video.title,
                length: video.length, style: video.style, examples: video.examples, narrator: video.narrator,
              }, problem);
              router.push(`/chat/${tid}`);
            })} disabled={busy}><MessageSquare size={18} />Open in chat</Button>
          )}
          {video.url && <Button variant="secondary" disabled={busy} onClick={share}><Share2 size={18} />{busy ? "Preparing…" : "Share MP4"}</Button>}
          {video.url ? (
            <a href={`${video.url}?download=${encodeURIComponent(video.title.slice(0, 50) || "xplain")}`} className="inline-flex items-center justify-center gap-2 rounded-[8px] px-4 h-12 md:h-10 font-medium text-[15px] bg-raised text-fg hover:bg-subtle"><Download size={18} />Download</a>
          ) : (
            <Button variant="secondary" disabled title="Previews can't be downloaded. Only rendered videos can."><Download size={18} />Download</Button>
          )}
        </div>
      </div>
      {/* A new version of a lesson's video wouldn't join that lesson, so lessons keep their own controls. */}
      {problem && !from?.startsWith("/lessons/") && (
        <section aria-labelledby="ask-video" className="mt-10 max-w-[760px]">
          <h2 id="ask-video" className="t-h2">Ask about this video or request a new version</h2>
          <p className="mt-1 mb-3 t-small text-fg2">Get an answer in text, or describe what to change and review it before anything is made.</p>
          <Composer mode={threadMode ?? newMode} onModeChange={(m) => (threadId ? setThreadMode(threadId, m) : setNewMode(m))} placeholder="Why does the second step work? Or: make it slower and more detailed…"
            onSend={(text, files, opts) => {
              const tid = threadId ?? linkVideoToChat(video.id, problem.id);
              sendMessage(tid, text, files, opts);
              router.push(workspacePath(`/chat/${tid}`));
            }} />
        </section>
      )}
    </div>
  );
}
