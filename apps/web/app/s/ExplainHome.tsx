"use client";
import { StartTour } from "@/components/Tour";
import { StudentGuide } from "./StudentGuide";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BookOpenCheck, MessageSquare, SquarePen } from "lucide-react";
import { LeafMeter } from "@/components/LeafMeter";
import { Composer } from "@/components/Composer";
import { timeAgo } from "@/components/ui";
import { chatTitle } from "@/components/AppShell";
import { VideoStrip } from "@/components/VideoStrip";
import type { ExplainMode } from "@/lib/types";
import { sendMessage, useHydrated, useStore } from "@/lib/store";

type Credits = { used: number; cap: number; resetsOn: string };

/** This month's videos against the cap. Refetched when a video is started or the tab comes back. Null when uncapped. */
export function useCredits() {
  const started = useStore((s) => s.videos.filter((v) => v.status !== "queued").length);
  const [credits, setCredits] = useState<Credits | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (live && d) setCredits(d.limits.monthlyVideos == null ? null : { used: d.usage.videos, cap: d.limits.monthlyVideos, resetsOn: d.limits.resetsOn });
    }).catch(() => {});
    void load();
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [started]);
  return credits;
}

export function CreditMeter({ credits, className = "" }: { credits: Credits | null; className?: string }) {
  if (!credits) return null;
  // A cap lowered mid-month can leave more used than allowed.
  const used = Math.min(credits.used, credits.cap);
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <LeafMeter ready={used} total={credits.cap} />
      <p className="t-small text-fg2"><span className="font-medium tabular-nums text-fg">{used} of {credits.cap}</span> videos used this month</p>
    </div>
  );
}

export type StudentProgress = { lessons: number; finished: number; questions: number; answered: number };

function Stat({ label, value, hint, ready, total }: { label: string; value: string; hint: string; ready: number; total: number }) {
  return (
    <div className="rounded-[12px] border border-subtle bg-surface p-4">
      <dt className="t-caption text-fg2">{label}</dt>
      <dd className="mt-1 t-h2 tabular-nums">{value}</dd>
      <dd className="mt-2 flex min-h-5 items-center gap-3 t-caption text-fg3"><LeafMeter ready={ready} total={total} />{hint}</dd>
    </div>
  );
}

/** Student home: quick explanation first, then progress, then everything asked and made before. */
export function ExplainHome({ first, level, starters, progress, children }: { first: string; level: string | null; starters: string[]; /** Lessons and practice, once enrolled with a teacher. */ progress: StudentProgress | null; /** The chapter and the lesson to continue. */ children?: ReactNode }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const threads = useStore((s) => s.threads);
  const videos = useStore((s) => s.videos);
  const credits = useCredits();
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const videoUnavailable = useStore((s) => !!s.caps && (!s.caps.worker || !s.caps.openrouter));
  const out = !!credits && credits.used >= credits.cap;
  const [picked, setPicked] = useState<ExplainMode | null>(null);
  // Text answers are free, so that's where to start once the month's videos are used up.
  const mode = picked ?? (out ? "chat" : "video");
  const ready = videos.filter((v) => v.status === "done").sort((a, b) => b.createdAt - a.createdAt);

  return (
    <>
      <header data-tour="welcome">
        <p className="t-small text-fg2">{[first && `Hi ${first}`, level].filter(Boolean).join(" · ")}</p>
        <h1 className="t-hero mt-1">What are you stuck on?</h1>
        <p className="mt-2 text-fg2">Type a question, or add a photo or PDF of it. {mode === "chat" ? "You’ll get an answer in text, and you can keep asking." : videoUnavailable ? "Switch to Chat for a text explanation." : "You’ll get a short video that explains it step by step."}</p>
        <div className="flex flex-wrap gap-x-2"><StartTour /><StudentGuide /></div>
      </header>

      <section aria-labelledby="quick-ask" className="relative mt-6 rounded-[16px] border border-subtle bg-surface p-4 md:p-6">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[16px]"><div className="absolute -right-16 -top-20 size-64 rounded-full bg-blue/10 blur-3xl" /></div>
        <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="quick-ask" className="flex items-center gap-2 font-medium"><SquarePen size={17} className="text-blue" aria-hidden />Quick explanation</h2>
          <CreditMeter credits={credits} />
        </div>
        {out && (
          <p className="relative mt-3 t-small text-fg2">
            <strong className="font-medium text-fg">You’ve used this month’s videos.</strong> {credits.cap > 0 ? `You get ${credits.cap} more on ${credits.resetsOn}. ` : ""}You can still ask questions in text.
          </p>
        )}
        <div data-tour="explain" className="relative mt-3">
          <Composer seed={seed} mode={mode} onModeChange={setPicked} placeholder={mode === "chat" ? "Ask anything, or share notes, a photo or a PDF" : "Type your question, or attach a photo or PDF"}
            onSend={(text, files, opts) => router.push(`/s/chat/${sendMessage(null, text, files, opts)}`)} />
        </div>
        <div className="relative mt-3 flex flex-wrap gap-2" role="group" aria-label={level ? `Ideas from ${level}` : "Ideas"}>
          {starters.map((name, i) => (
            <button key={name} type="button" onClick={() => setSeed({ text: `Explain the main idea of ${name} with a solved example`, n: i + Date.now() })}
              className="flex min-h-9 items-center gap-2 rounded-full border border-subtle bg-canvas px-3 py-1.5 text-left t-small text-fg2 transition-colors hover:border-fg3 hover:text-fg">
              <BookOpenCheck size={14} strokeWidth={1.75} className="shrink-0 text-blue" aria-hidden />{name}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="progress-h" className="mt-10">
        <h2 id="progress-h" className="t-h2">Your progress</h2>
        <dl className={`mt-3 grid gap-3 sm:grid-cols-2 ${progress ? "lg:grid-cols-4" : ""}`}>
          <Stat label="Videos made" value={hydrated ? String(ready.length) : "–"} hint={ready.length ? "From your questions" : "Ask your first question above"} ready={0} total={0} />
          <Stat label="Questions asked" value={hydrated ? String(threads.length) : "–"} hint={threads.length ? "In video and chat" : "Saved in your history"} ready={0} total={0} />
          {progress && <>
            <Stat label="Lessons finished" value={progress.lessons ? `${progress.finished} of ${progress.lessons}` : "0"} hint={progress.lessons ? "" : "Lessons come from your teachers"} ready={progress.finished} total={progress.lessons} />
            <Stat label="Practice answered" value={progress.questions ? `${progress.answered} of ${progress.questions}` : "0"} hint={progress.questions ? "" : "Practice comes with lessons"} ready={progress.answered} total={progress.questions} />
          </>}
        </dl>
        {children && <div className="mt-5 space-y-5">{children}</div>}
      </section>

      <section aria-labelledby="history-h" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="history-h" className="t-h2">History</h2>
          {hydrated && ready.length > 0 && <Link href="/s/library" className="t-small font-medium text-blue hover:underline">Open library</Link>}
        </div>
        {hydrated && !threads.length && !ready.length && <p className="mt-2 text-fg2">Questions you ask and the videos made for them are saved here.</p>}
        {hydrated && ready.length > 0 && <div className="mt-3"><VideoStrip videos={ready.slice(0, 6)} /></div>}
        {hydrated && threads.length > 0 && (
          <ul className="mt-3 divide-y divide-subtle rounded-[12px] border border-subtle bg-surface">
            {threads.slice(0, 8).map((t) => (
              <li key={t.id}>
                <Link href={`/s/chat/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:underline underline-offset-4">
                  <MessageSquare size={16} strokeWidth={1.75} className="shrink-0 text-fg3" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{chatTitle(t.title)}</span>
                  <span className="shrink-0 t-caption text-fg3">{timeAgo(t.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
