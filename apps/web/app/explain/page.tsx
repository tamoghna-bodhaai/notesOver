"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Composer } from "@/components/Composer";
import { PromptList } from "@/components/PromptList";
import { EXPLAIN_EXAMPLES } from "@/lib/explainExamples";
import { sendMessage } from "@/lib/store";
import type { ExplainMode } from "@/lib/types";

export default function ExplainQuestion() {
  const router = useRouter();
  const [mode, setMode] = useState<ExplainMode>("video");
  const [seed, setSeed] = useState<{ text: string; n: number }>();

  return (
    <section className="mx-auto w-full max-w-[920px] pt-6 md:pt-14">
      <h1 className="t-hero">Quick explanation</h1>
      <p className="mt-3 text-fg2 md:text-[17px]">{mode === "chat" ? "Talk through a question, notes or a topic in text. You can turn any answer into a video." : "A one-off video for a single question, outside any lesson. You can ask about it in text afterwards."}</p>
      <p className="mt-1 t-small text-fg2">Preparing a whole chapter? <Link href="/lessons/new" className="text-blue font-medium hover:underline underline-offset-4">Create a lesson</Link> instead.</p>

      <div className="mt-4">
        <Composer mode={mode} onModeChange={setMode} seed={seed} onSend={(text, files, opts) => router.push(`/chat/${sendMessage(null, text, files, opts)}`)} />
      </div>

      <div className="mt-2 px-2">
        <PromptList columns items={EXPLAIN_EXAMPLES[mode]} onPick={(text) => setSeed({ text, n: Date.now() })} />
      </div>
    </section>
  );
}
