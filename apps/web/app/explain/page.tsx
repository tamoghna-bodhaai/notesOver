"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookOpenCheck, Footprints, ListOrdered, Timer } from "lucide-react";
import { Composer } from "@/components/Composer";
import { sendMessage } from "@/lib/store";

const TRY = [
  { icon: ListOrdered, text: "Only solve question 3 from this sheet" },
  { icon: Timer, text: "Keep it short, just the key idea" },
  { icon: Footprints, text: "Show every algebra step for students who get lost" },
  { icon: BookOpenCheck, text: "Start from the basics for students new to this topic" },
];

export default function ExplainQuestion() {
  const router = useRouter();
  const [seed, setSeed] = useState<{ text: string; n: number }>();

  return (
    <section className="mx-auto w-full max-w-[820px] pt-6 md:pt-14">
      <h1 className="t-hero">Quick explanation</h1>
      <p className="mt-3 text-fg2 md:text-[17px]">A one-off video for a single question, outside any lesson. Type the question or attach a worksheet, photo or PDF.</p>
      <p className="mt-1 t-small text-fg2">Preparing a whole chapter? <Link href="/lessons/new" className="text-blue font-medium hover:underline underline-offset-4">Create a lesson</Link> instead.</p>

      <div className="mt-4">
        <Composer seed={seed} onSend={(text, files, opts) => router.push(`/chat/${sendMessage(null, text, files, opts)}`)} />
      </div>

      <h2 className="sr-only">Example requests</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {TRY.map(({ icon: Icon, text }, i) => (
          <button key={text} onClick={() => setSeed({ text, n: i + Date.now() })}
            className="min-h-9 py-1.5 text-left px-3.5 rounded-full border border-subtle bg-surface t-small text-fg2 hover:text-fg hover:border-fg3 flex items-center gap-2 transition-colors">
            <Icon size={15} strokeWidth={1.75} className="text-blue shrink-0" aria-hidden />{text}
          </button>
        ))}
      </div>
    </section>
  );
}
