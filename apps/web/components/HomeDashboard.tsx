"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, BookOpen, BookOpenCheck, Footprints, GraduationCap, Library, ListOrdered, Mic, Pause, PlayCircle, Plus, SquarePen, Stamp, Timer } from "lucide-react";
import { Generate, Lesson } from "@/components/icons/sprout";
import { Composer } from "@/components/Composer";
import { LessonList } from "@/components/LessonList";
import { ButtonLink, timeAgo } from "@/components/ui";
import { sendMessage, useCanClone, useHydrated, useStore } from "@/lib/store";
import { boardLabel, subjectLabel } from "@/lib/labels";

const STAGE_LABEL: Record<string, string> = {
  understanding: "Reading the problem", planning: "Planning", review: "Waiting for your review", script: "Writing the script",
  voicing: "Recording narration", animating: "Animating", finalizing: "Finishing up", done: "Ready",
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const TRY = [
  { icon: ListOrdered, text: "Only solve question 3 from this sheet" },
  { icon: Timer, text: "Keep it short, just the key idea" },
  { icon: Footprints, text: "Show every algebra step" },
  { icon: BookOpenCheck, text: "Start from the basics" },
];

/** Teacher home: what's being made, lessons in progress and ready, and recent quick explanations. */
export function HomeDashboard() {
  const hydrated = useHydrated();
  const videos = useStore((s) => s.videos);
  const threads = useStore((s) => s.threads);
  const last = useStore((s) => s.settings.lastSyllabus);
  // Earlier dismissals only removed the chat link, leaving the draft and its finished sibling in the library.
  const linkedVideoIds = new Set(threads.flatMap((t) => t.messages.flatMap((m) => m.videoIds ?? [])));
  const completedChatProblems = new Set(videos.filter((v) => v.status === "done" && linkedVideoIds.has(v.id)).map((v) => v.problemId));
  const active = videos
    .filter((v) => v.status === "running" || v.status === "queued" || v.status === "paused")
    .filter((v) => {
      if (v.stage !== "review") return true;
      const previouslyDismissed = !linkedVideoIds.has(v.id) && completedChatProblems.has(v.problemId);
      return !v.storyboardDismissed && !previouslyDismissed;
    })
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 4);
  const router = useRouter();
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const voice = useStore((s) => s.voice);
  const canClone = useCanClone();
  const ready = videos.filter((v) => v.status === "done").sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const tiles = [
    { href: "/lessons/new", icon: Generate, title: "Create lesson", body: "Pick a syllabus chapter and build topic videos.", tone: "text-blue bg-blue/10" },
    { href: "/lessons", icon: Lesson, title: "Lessons", body: "Open, present or share your lessons.", tone: "text-teal bg-teal/10" },
    { href: "/library", icon: Library, title: "Library", body: hydrated ? `${videos.filter((v) => v.status === "done").length} finished videos` : "Every video you've made.", tone: "text-yellow bg-yellow/10" },
    canClone
      ? { href: "/voice", icon: Mic, title: "Voice & narrators", body: !hydrated ? "Choose who narrates." : voice.status === "ready" ? "Your voice is ready to narrate." : voice.status === "enrolling" ? "Finish recording your voice." : "Narrate videos in your own voice.", tone: "text-purple bg-purple/10" }
      : { href: "/voice", icon: Mic, title: "Default narrator", body: "Hear the narrators and pick the one new videos start with.", tone: "text-purple bg-purple/10" },
    { href: "/branding", icon: Stamp, title: "School branding", body: "Add your school's logo and colours.", tone: "text-green bg-green/10" },
  ];

  return (
    <div className="mx-auto w-full max-w-[920px] pb-12">
      <header className="pt-6 md:pt-10">
        <p className="t-small text-fg2" suppressHydrationWarning>{hydrated ? greeting() : " "}</p>
        <h1 className="t-hero mt-1">What should your class understand today?</h1>
        <p className="mt-2 text-fg2">Ask about one question for a short video, or build a full lesson from a chapter.</p>
      </header>

      <section aria-labelledby="quick-ask" className="relative mt-6 overflow-hidden rounded-[16px] border border-subtle bg-surface p-4 md:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-blue/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <h2 id="quick-ask" className="font-medium flex items-center gap-2"><SquarePen size={17} className="text-blue" aria-hidden />Quick explanation</h2>
          <Link href="/lessons/new" className="t-small font-medium text-blue hover:underline underline-offset-4 flex items-center gap-1.5"><Plus size={15} aria-hidden />Create lesson instead</Link>
        </div>
        <div className="relative mt-3">
          <Composer seed={seed} placeholder="Type a question, or attach a worksheet photo or PDF" onSend={(text, files, opts) => router.push(`/chat/${sendMessage(null, text, files, opts)}`)} />
        </div>
        <div className="relative mt-3 flex flex-wrap gap-2">
          {TRY.map(({ icon: Icon, text }, i) => (
            <button key={text} type="button" onClick={() => setSeed({ text, n: i + Date.now() })}
              className="min-h-9 py-1.5 px-3 rounded-full border border-subtle bg-canvas t-small text-fg2 hover:text-fg hover:border-fg3 flex items-center gap-2 transition-colors">
              <Icon size={14} strokeWidth={1.75} className="text-blue shrink-0" aria-hidden />{text}
            </button>
          ))}
        </div>
      </section>

      <nav aria-label="Shortcuts" className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-3">
        {tiles.map(({ href, icon: Icon, title, body, tone }) => (
          <Link key={href} href={href} className="group rounded-[12px] border border-subtle bg-surface p-4 hover:bg-raised hover:border-fg3 transition-colors focus-visible:outline-2 focus-visible:outline-blue">
            <span className={`grid place-items-center size-9 rounded-[10px] ${tone}`}><Icon size={18} aria-hidden /></span>
            <span className="mt-3 block font-medium t-small">{title}</span>
            <span className="mt-0.5 block t-caption text-fg3 group-hover:text-fg2">{body}</span>
          </Link>
        ))}
      </nav>

      {hydrated && last && (
        <Link href={`/lessons/new?${new URLSearchParams({ board: last.board, grade: String(last.grade), subject: last.subject })}`}
          className="mt-8 flex items-center gap-4 rounded-[12px] border border-subtle bg-surface px-4 py-4 md:px-5 hover:bg-raised transition-colors group">
          <span className="grid place-items-center size-10 rounded-full bg-blue/10 text-blue shrink-0"><BookOpen size={18} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block t-caption text-fg3">Continue where you left off</span>
            <span className="block font-medium truncate">{last.chapterName ?? subjectLabel(last.subject)}</span>
            <span className="block t-small text-fg2">{boardLabel(last.board)} Class {last.grade}{last.chapterName ? ` · ${subjectLabel(last.subject)}` : ""}</span>
          </span>
          <ArrowRight size={18} className="text-fg3 group-hover:text-fg shrink-0" aria-hidden />
        </Link>
      )}

      {hydrated && active.length > 0 && (
        <section aria-labelledby="making-now" className="mt-8 rounded-[12px] border border-subtle bg-surface p-4 md:p-5">
          <h2 id="making-now" className="font-medium">Being made now</h2>
          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {active.map((v) => (
              <li key={v.id}>
                <Link href={`/videos/${v.id}`} className="flex items-center gap-3 py-2.5 group">
                  {v.status === "paused" ? <Pause size={14} className="text-fg3 shrink-0" aria-hidden /> : <span className="size-2 rounded-full bg-blue shrink-0" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate t-small font-medium group-hover:underline">{v.title}</span>
                  <span className={`t-caption shrink-0 ${v.stage === "review" ? "text-yellow font-medium" : "text-fg3"}`}>
                    {v.status === "paused" ? "Paused" : v.status === "queued" ? "Queued" : STAGE_LABEL[v.stage] ?? "Working"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hydrated && ready.length > 0 && (
        <section aria-labelledby="ready-show" className="mt-10">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="ready-show" className="t-h2">Ready to show</h2>
            <Link href="/library" className="t-small font-medium text-blue hover:underline">Open library</Link>
          </div>
          <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 snap-x">
            {ready.map((v) => (
              <li key={v.id} className="snap-start shrink-0 w-[220px]">
                <Link href={`/videos/${v.id}`} className="group block rounded-[12px] border border-subtle bg-surface p-3 hover:bg-raised transition-colors">
                  <span className="relative grid place-items-center aspect-video overflow-hidden rounded-[8px] bg-canvas text-fg3 group-hover:text-blue transition-colors">
                    {v.url ? (
                      <>
                        <video src={`${v.url}#t=2`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden className="absolute inset-0 size-full object-cover bg-black pointer-events-none" />
                        <span className="relative grid place-items-center size-10 rounded-full bg-black/45 text-white backdrop-blur-sm transition-transform group-hover:scale-110"><PlayCircle size={30} strokeWidth={1.5} aria-hidden /></span>
                      </>
                    ) : <PlayCircle size={30} strokeWidth={1.5} aria-hidden />}
                  </span>
                  <span className="mt-2 block t-small font-medium line-clamp-2">{v.title}</span>
                  <span className="block t-caption text-fg3">{timeAgo(v.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="your-lessons" className="mt-10">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="your-lessons" className="t-h2">Your lessons</h2>
          <Link href="/lessons" className="t-small font-medium text-blue hover:underline">View all lessons</Link>
        </div>
        <LessonList recent />
      </section>

    </div>
  );
}
