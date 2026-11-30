"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookOpenCheck, ChevronRight, Footprints, ListOrdered, Mic, PlayCircle, Timer, Loader2 } from "lucide-react";
import { Composer } from "@/components/Composer";
import { sendMessage, useHydrated, useStore } from "@/lib/store";

const TRY = [
  { icon: ListOrdered, text: "Only solve question 3 from this sheet" },
  { icon: Timer, text: "Keep it quick, just the key idea" },
  { icon: Footprints, text: "Show every algebra step, I keep getting lost" },
  { icon: BookOpenCheck, text: "I'm new to this topic, start from the basics" },
];

export default function Home() {
  const router = useRouter();
  const hydrated = useHydrated();
  const videos = useStore((s) => s.videos);
  const voice = useStore((s) => s.voice.status);
  const [seed, setSeed] = useState<{ text: string; n: number }>();

  return (
    <div className="relative flex flex-col items-center">
      <section className="relative w-full max-w-[820px] flex flex-col items-center text-center pt-10 md:pt-[12vh]">
        <h1 className="t-hero fade-up">Turn your notes into a video lesson</h1>
        <p className="mt-4 text-fg2 md:text-[17px] max-w-xl fade-up">
          Drop in a worksheet, photo or PDF, then tell us what you need: one question, a quick recap, or every step spelled out.
        </p>

        <div className="w-full mt-9 text-left fade-up">
          <Composer autoFocus seed={seed} onSend={(text, files, opts) => router.push(`/chat/${sendMessage(null, text, files, opts)}`)} />
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {TRY.map(({ icon: Icon, text }, i) => (
            <button key={text} onClick={() => setSeed({ text, n: i + Date.now() })}
              className="h-9 px-3.5 rounded-full border border-subtle bg-surface t-small text-fg2 hover:text-fg hover:border-fg3 flex items-center gap-2 transition-colors">
              <Icon size={15} strokeWidth={1.75} className="text-blue" />{text}
            </button>
          ))}
        </div>
      </section>

      {hydrated && voice !== "ready" && (
        <Link href="/voice" className="relative mt-10 w-full max-w-[760px] flex items-center gap-3 rounded-[10px] border border-subtle bg-surface elev-1 p-3.5 hover:bg-raised transition-colors">
          <span className="grid place-items-center size-9 rounded-full bg-raised text-fg2 border border-subtle shrink-0"><Mic size={18} strokeWidth={1.75} /></span>
          <span className="flex-1 min-w-0 t-small"><span className="font-medium">Want it in your own voice?</span> <span className="text-fg2">Record about 3 minutes and we&apos;ll clone it. Preset narrators work right away.</span></span>
          <ChevronRight className="text-fg3 shrink-0" size={18} />
        </Link>
      )}

      {hydrated && videos.length > 0 && (
        <section className="relative w-full max-w-[1000px] mt-14">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="t-h2">Recent videos</h2>
            <Link href="/library" className="t-small text-fg2 hover:text-fg">View library</Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {videos.slice(0, 3).map((v) => (
              <Link key={v.id} href={`/videos/${v.id}`} className="group rounded-[10px] border border-subtle bg-surface elev-1 overflow-hidden hover:border-fg3 transition-colors">
                <div className="aspect-video thumb relative grid place-items-center">
                  <svg viewBox="0 0 160 90" className="absolute inset-0 w-full h-full opacity-60" aria-hidden>
                    <path d="M10 70 Q50 70 70 40 T150 15" fill="none" stroke="var(--accent-blue)" strokeWidth="1.5" />
                    <line x1="10" y1="75" x2="150" y2="75" stroke="var(--border-subtle)" />
                  </svg>
                  {v.status === "done" ? <PlayCircle className="relative text-fg group-hover:scale-110 transition-transform" size={38} strokeWidth={1.5} />
                    : v.status === "failed" ? <span className="relative t-caption text-red">Failed</span>
                    : v.status === "paused" ? <span className="relative t-caption text-fg2">Paused</span>
                    : <span className="relative t-caption text-blue flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" />Generating</span>}
                </div>
                <p className="p-3.5 t-small font-medium line-clamp-2">{v.title}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
