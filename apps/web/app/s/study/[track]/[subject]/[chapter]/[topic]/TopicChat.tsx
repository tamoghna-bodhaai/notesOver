"use client";
import { useEffect, useRef, useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { ChatThread } from "@/components/ChatThread";
import { Composer } from "@/components/Composer";
import { sendMessage, setThreadMode, useHydrated, useStore } from "@/lib/store";
import type { UnitPage } from "@/lib/server/study";
import { studyPath } from "@/lib/study";
import type { ExplainMode } from "@/lib/types";

const STARTERS = ["Explain this in simple words", "Give me a real-life example", "What mistakes do students usually make here?", "What should I remember for the exam?"];

/** Quick explanation's chat, on one topic. It's an ordinary chat, so it's also kept in the sidebar history. */
export function TopicChat({ page, where }: { page: UnitPage; where: { track: string; subject: string; chapter: string; unit: string } }) {
  const hydrated = useHydrated();
  // The school track's address stays the same when a student changes class, so the label is part of the key.
  const key = `${page.track.label}:${studyPath(where.track, where.subject, where.chapter, where.unit)}`;
  const thread = useStore((s) => s.threads.find((t) => t.study?.key === key));
  const [firstMode, setFirstMode] = useState<ExplainMode>("chat");
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const body = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const following = useRef(false);

  // Follow a reply as it arrives, but only after the student sends something: opening the page shouldn't jump past the video.
  useEffect(() => {
    if (!hydrated || !body.current || !end.current) return;
    const seen = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; following.current = true; });
    const stop = () => { following.current = false; };
    const grown = new ResizeObserver(() => { if (following.current) end.current?.scrollIntoView({ block: "nearest" }); });
    seen.observe(end.current); grown.observe(body.current);
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    return () => { seen.disconnect(); grown.disconnect(); window.removeEventListener("wheel", stop); window.removeEventListener("touchmove", stop); };
  }, [hydrated]);

  if (!hydrated) return <p role="status" className="t-small text-fg2">Opening your chat…</p>;

  const mode = thread ? thread.mode ?? "video" : firstMode;
  const study = {
    key,
    topic: `${page.unit.name}${page.unit.within ? ` (part of ${page.unit.within})` : ""}, from the chapter ${page.chapter.name}, ${page.subject.label}, ${page.track.label}`,
    // The token of a student's own chapter is "s-" and its id.
    ...(page.token && page.itemId && { lessonId: page.token.replace(/^s-/, ""), itemId: page.itemId }),
  };

  return (
    <>
      <div ref={body}>
        {thread ? <ChatThread thread={thread} onSuggest={(text) => setSeed({ text, n: Date.now() })} /> : (
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => setSeed({ text: s, n: Date.now() })}
                className="inline-flex min-h-11 items-center gap-2 rounded-[16px] border border-subtle bg-surface px-3.5 py-1.5 text-left t-small text-fg2 hover:border-fg3 hover:text-fg md:min-h-9">
                <MessageCircleQuestion size={14} strokeWidth={1.75} className="shrink-0 text-blue" aria-hidden />{s}
              </button>
            ))}
          </div>
        )}
        <div ref={end} className="h-px scroll-mb-48" />
      </div>
      <div className={`relative z-10 bg-canvas pb-3 pt-3 ${thread ? "sticky bottom-0" : ""}`}>
        <Composer mode={mode} seed={seed} busy={!!thread?.messages.some((m) => m.status === "thinking")}
          onModeChange={(m) => (thread ? setThreadMode(thread.id, m) : setFirstMode(m))}
          placeholder={mode === "chat" ? "Ask anything about this topic…" : "Say what the video should explain…"}
          onSend={(text, files, opts) => { following.current = true; sendMessage(thread?.id ?? null, text, files, opts, page.unit.name, study); }} />
      </div>
    </>
  );
}
