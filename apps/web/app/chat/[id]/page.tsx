"use client";
import { useParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { ChatThread } from "@/components/ChatThread";
import { Composer } from "@/components/Composer";
import { ButtonLink, EmptyState } from "@/components/ui";
import { sendMessage, useHydrated, useStore } from "@/lib/store";

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const thread = useStore((s) => s.threads.find((t) => t.id === id));
  const end = useRef<HTMLDivElement>(null);
  const count = thread?.messages.length ?? 0;
  const busy = thread?.messages.at(-1)?.status === "thinking";

  useEffect(() => { end.current?.scrollIntoView({ behavior: count > 2 ? "smooth" : "auto", block: "end" }); }, [count]);

  if (!hydrated) return null;
  if (!thread) return <EmptyState title="We couldn't find that chat." cta={<ButtonLink href="/app">Start a new one</ButtonLink>} />;

  return (
    <div className="mx-auto w-full max-w-[760px] flex flex-col min-h-[calc(100dvh-7rem)] md:min-h-[calc(100dvh-5rem)]">
      <h1 className="sr-only">{thread.title}</h1>
      <div className="flex-1 pb-8">
        <ChatThread thread={thread} />
        <div ref={end} />
      </div>
      <div className="sticky bottom-0 pb-4 pt-6 bg-gradient-to-t from-canvas via-canvas to-transparent">
        <Composer busy={busy} placeholder="Ask a follow-up: “make it shorter”, “now explain Q5”, “redo in Hindi”…" onSend={(text, files, opts) => sendMessage(id, text, files, opts)} />
        <p className="mt-2 text-center t-caption text-fg3 font-normal">Videos take a few minutes. You can leave; we&apos;ll keep working.</p>
      </div>
    </div>
  );
}
