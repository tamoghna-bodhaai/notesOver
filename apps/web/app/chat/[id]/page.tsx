"use client";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChatThread } from "@/components/ChatThread";
import { Composer } from "@/components/Composer";
import { ButtonLink, EmptyState, usePageTitle } from "@/components/ui";
import { sendMessage, useHydrated, useStore } from "@/lib/store";

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const thread = useStore((s) => s.threads.find((t) => t.id === id));
  const end = useRef<HTMLDivElement>(null);
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const count = thread?.messages.length ?? 0;
  // Busy while any reply is still being worked out or any attachment is still being read.
  const busy = useStore((s) => {
    const t = s.threads.find((x) => x.id === id);
    if (!t) return false;
    const mats = new Set(t.messages.flatMap((m) => m.attachments?.map((a) => a.materialId) ?? []));
    return t.messages.some((m) => m.status === "thinking") || s.materials.some((m) => mats.has(m.id) && m.status === "extracting");
  });
  const working = useStore((s) => {
    const t = s.threads.find((x) => x.id === id);
    const ids = new Set(t?.messages.flatMap((m) => m.videoIds ?? []) ?? []);
    return s.videos.some((v) => ids.has(v.id) && (v.status === "running" || v.status === "queued"));
  });

  usePageTitle(thread?.title);
  useEffect(() => { end.current?.scrollIntoView({ behavior: count > 2 ? "smooth" : "auto", block: "end" }); }, [count]);

  if (!hydrated) return null;
  if (!thread) return <EmptyState title="We couldn't find that explanation." body="It may have been deleted." cta={<ButtonLink href="/explain">Start a new one</ButtonLink>} />;

  return (
    <div className="mx-auto w-full max-w-[760px] flex flex-col min-h-[calc(100dvh-7rem)] md:min-h-[calc(100dvh-5rem)]">
      <h1 className="sr-only">{thread.title}</h1>
      <div className="flex-1 pb-8">
        <ChatThread thread={thread} onSuggest={(text) => setSeed({ text, n: Date.now() })} />
        <div ref={end} />
      </div>
      <div className="sticky bottom-0 z-10 pb-4 pt-3 bg-canvas before:content-[''] before:absolute before:inset-x-0 before:-top-8 before:h-8 before:bg-gradient-to-t before:from-canvas before:to-transparent before:pointer-events-none">
        <Composer busy={busy} seed={seed} placeholder="Ask about this problem, or say “make it shorter”, “now explain Q5”…" onSend={(text, files, opts) => sendMessage(id, text, files, opts)} />
        {working && <p className="mt-2 text-center t-caption text-fg3 font-normal">Videos take a few minutes. You can leave; we&apos;ll keep working.</p>}
      </div>
    </div>
  );
}
