"use client";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChatThread } from "@/components/ChatThread";
import { Composer } from "@/components/Composer";
import { ButtonLink, EmptyState, usePageTitle } from "@/components/ui";
import { workspacePath } from "@/lib/workspace";
import { sendMessage, setThreadMode, useHydrated, useStore } from "@/lib/store";

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const thread = useStore((s) => s.threads.find((t) => t.id === id));
  const body = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const count = thread?.messages.length ?? 0;
  // Busy while a reply is being worked out. Chat answers don't wait for a file's questions to be extracted.
  const busy = !!thread?.messages.some((m) => m.status === "thinking");
  const working = useStore((s) => {
    const t = s.threads.find((x) => x.id === id);
    const ids = new Set(t?.messages.flatMap((m) => m.videoIds ?? []) ?? []);
    return s.videos.some((v) => ids.has(v.id) && (v.status === "running" || v.status === "queued"));
  });

  usePageTitle(thread?.title);
  useEffect(() => { end.current?.scrollIntoView({ behavior: count > 2 ? "smooth" : "auto", block: "end" }); }, [count]);
  // Follow a reply as it streams in or a card opens, unless the reader has scrolled up.
  const shown = hydrated && !!thread;
  useEffect(() => {
    if (!shown || !body.current || !end.current) return;
    let following = true;
    const seen = new IntersectionObserver(([e]) => { following = e.isIntersecting; });
    const grown = new ResizeObserver(() => { if (following) end.current?.scrollIntoView({ block: "end" }); });
    seen.observe(end.current); grown.observe(body.current);
    return () => { seen.disconnect(); grown.disconnect(); };
  }, [shown]);

  if (!hydrated) return null;
  if (!thread) return <EmptyState title="We couldn't find that explanation." body="It may have been deleted." cta={<ButtonLink href={workspacePath("/explain")}>Start a new one</ButtonLink>} />;

  const mode = thread.mode ?? "video";
  const started = thread.messages.some((m) => m.lessonVideo || m.videoIds?.length);

  return (
    <div className="mx-auto w-full max-w-[760px] flex flex-col max-md:h-full md:min-h-[calc(100dvh-5rem)]">
      <h1 className="sr-only">{thread.title}</h1>
      <div className="min-h-0 flex-1 max-md:-mx-4 max-md:overflow-y-auto max-md:px-4">
        <div ref={body} className="pb-1 pt-4 md:pt-0">
          <ChatThread thread={thread} onSuggest={(text) => setSeed({ text, n: Date.now() })} />
          <div ref={end} className="h-px md:scroll-mb-52" />
        </div>
      </div>
      <div className="relative z-10 shrink-0 bg-canvas pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 max-md:border-t max-md:border-subtle md:sticky md:bottom-0 md:pb-4 md:before:pointer-events-none md:before:absolute md:before:inset-x-0 md:before:-top-2 md:before:h-2 md:before:bg-gradient-to-t md:before:from-canvas md:before:to-transparent md:before:content-['']">
        <Composer busy={busy} seed={seed} mode={mode} onModeChange={(m) => setThreadMode(id, m)}
          placeholder={mode === "chat" ? "Ask a follow-up…" : started ? "Ask about the video, or say “make it shorter”, “now explain Q5”…" : "Ask a question, or say what the next video should explain…"} onSend={(text, files, opts) => sendMessage(id, text, files, opts)} />
        {working && <p className="mt-2 text-center t-caption text-fg3 font-normal">Videos take a few minutes. You can leave; we&apos;ll keep working.</p>}
      </div>
    </div>
  );
}
