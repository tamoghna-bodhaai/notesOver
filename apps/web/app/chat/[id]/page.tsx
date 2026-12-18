"use client";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChatThread } from "@/components/ChatThread";
import { Composer } from "@/components/Composer";
import { VideoStage } from "@/components/VideoStage";
import { ButtonLink, EmptyState, usePageTitle } from "@/components/ui";
import { lengthLabel } from "@/lib/labels";
import { useSuggestions } from "@/lib/useSuggestions";
import { workspacePath } from "@/lib/workspace";
import { sendMessage, setThreadMode, useHydrated, useStore } from "@/lib/store";

export default function ChatPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const thread = useStore((s) => s.threads.find((t) => t.id === id));
  const body = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [seed, setSeed] = useState<{ text: string; n: number }>();
  const suggestions = useSuggestions(thread);
  const count = thread?.messages.length ?? 0;
  // Busy while a reply is being worked out. Chat answers don't wait for a file's questions to be extracted.
  const busy = !!thread?.messages.some((m) => m.status === "thinking");
  const working = useStore((s) => {
    const t = s.threads.find((x) => x.id === id);
    const ids = new Set(t?.messages.flatMap((m) => m.videoIds ?? []) ?? []);
    return s.videos.some((v) => ids.has(v.id) && (v.status === "running" || v.status === "queued"));
  });

  // Every video this chat made, oldest first. Once there is one, the page becomes a stage beside the conversation.
  const videos = useStore((s) => s.videos);
  const versions = useMemo(() => {
    const ids = [...new Set(thread?.messages.flatMap((m) => m.videoIds ?? []) ?? [])];
    return ids.flatMap((vid, i) => {
      const v = videos.find((x) => x.id === vid);
      if (!v) return [];
      const state = v.status === "done" ? "" : v.status === "failed" ? " · failed" : v.status === "paused" ? " · paused" : " · growing";
      return [{ id: vid, label: `v${i + 1} · ${lengthLabel(v.length)}${state}` }];
    });
  }, [thread?.messages, videos]);
  const newest = versions.at(-1)?.id;
  const [picked, setPicked] = useState<string>();
  // ?v= (from an old /videos link or a notification) picks the version; a new version takes the stage when it starts.
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("v"); if (v) setPicked(v); }, [id]);
  const seenNewest = useRef(newest);
  useEffect(() => { if (newest && seenNewest.current && newest !== seenNewest.current) setPicked(newest); seenNewest.current = newest; }, [newest]);
  const selected = versions.some((v) => v.id === picked) ? picked! : newest;

  const [tutorEl, setTutorEl] = useState<HTMLDivElement | null>(null);
  const [historyEl, setHistoryEl] = useState<HTMLDivElement | null>(null);
  const [doubt, setDoubt] = useState(false);

  usePageTitle(thread?.title);
  useEffect(() => { end.current?.scrollIntoView({ behavior: count > 2 ? "smooth" : "auto", block: "end" }); }, [count]);
  // Follow a reply as it streams in or a card opens, unless the reader has scrolled up.
  const shown = hydrated && !!thread;
  const staged = !!selected;
  useEffect(() => {
    if (!shown || !body.current || !end.current) return;
    let following = true;
    const seen = new IntersectionObserver(([e]) => { following = e.isIntersecting; });
    const grown = new ResizeObserver(() => { if (following) end.current?.scrollIntoView({ block: "end" }); });
    seen.observe(end.current); grown.observe(body.current);
    return () => { seen.disconnect(); grown.disconnect(); };
  }, [shown, staged]);

  if (!hydrated) return null;
  if (!thread) return <EmptyState title="We couldn't find that explanation." body="It may have been deleted." cta={<ButtonLink href={workspacePath("/explain")}>Start a new one</ButtonLink>} />;

  const mode = thread.mode ?? "video";
  const started = thread.messages.some((m) => m.lessonVideo || m.videoIds?.length);
  const composer = (
    <>
      <Composer busy={busy} seed={seed} suggestions={suggestions} mode={mode} onModeChange={(m) => setThreadMode(id, m)}
        placeholder={mode === "chat" ? "Ask a follow-up…" : started ? "Ask about the video, or say “make it shorter”, “now explain Q5”…" : "Ask a question, or say what the next video should explain…"} onSend={(text, files, opts) => sendMessage(id, text, files, opts)} />
      {working && <p className="mt-2 text-center t-caption text-fg3 font-normal">Videos take a few minutes. You can leave; we&apos;ll keep working.</p>}
    </>
  );
  const thread_ = (
    <div ref={body} className="pb-1 pt-4 md:pt-0">
      <ChatThread thread={thread} onSuggest={(text) => setSeed({ text, n: Date.now() })} stage={staged ? { selected, onSelect: setPicked } : undefined} />
      <div ref={end} className={staged ? "h-px max-lg:scroll-mb-72" : "h-px md:scroll-mb-52"} />
    </div>
  );

  if (!staged) {
    return (
      <div className="mx-auto w-full max-w-[760px] flex flex-col max-md:h-full md:min-h-[calc(100dvh-3rem)]">
        <h1 className="sr-only">{thread.title}</h1>
        <div className="min-h-0 flex-1 max-md:-mx-4 max-md:overflow-y-auto max-md:px-4">{thread_}</div>
        <div className="relative z-10 shrink-0 bg-canvas pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 max-md:border-t max-md:border-subtle md:sticky md:bottom-0 md:pb-4 md:before:pointer-events-none md:before:absolute md:before:inset-x-0 md:before:-top-2 md:before:h-2 md:before:bg-gradient-to-t md:before:from-canvas md:before:to-transparent md:before:content-['']">
          {composer}
        </div>
      </div>
    );
  }

  // Stage + conversation. Wide screens: two columns of fixed height, each scrolling on its own, so the
  // video never scrolls away from what is being said about it. On narrow screens, reserve space for the conversation and let the stage scroll away on short screens.
  return (
    <div className="chat-stage flex flex-col max-md:h-full max-md:-mx-4 md:h-[calc(100dvh-3rem)] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)] lg:gap-6">
      <h1 className="sr-only">{thread.title}</h1>
      <section aria-label="Video" className="min-w-0 shrink-0 max-lg:[&_.player-transcript]:hidden relative z-20 bg-canvas max-md:px-4 max-lg:pb-3 max-md:pt-3 lg:overflow-y-auto lg:pr-1 max-lg:overflow-y-auto">
        <VideoStage videoId={selected} versions={versions} onSelect={setPicked} rail={{ tutor: tutorEl, history: historyEl, onTutorChange: setDoubt }} />
      </section>
      <aside aria-label={doubt ? "Doubt" : "Conversation"} className="min-h-0 flex-1 flex flex-col lg:rounded-[20px] lg:border lg:border-subtle lg:bg-surface lg:overflow-hidden max-lg:border-t max-lg:border-subtle">
        <div ref={setTutorEl} className={doubt ? "flex-1 min-h-0 max-lg:min-h-[50dvh]" : "hidden"} />
        {/* Below the stage there's no room to spare, so the header only shows there when it holds the tutor conversations. */}
        <div data-menu-bounds className={doubt ? "hidden" : "@container relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-x-2 border-b border-subtle pl-4 pr-2 py-1.5 lg:pl-5 max-lg:[&:not(:has(button,p))]:hidden"}>
          <h2 className="font-semibold leading-9">Conversation</h2>
          <div ref={setHistoryEl} className="min-w-0" />
        </div>
        <div className={doubt ? "hidden" : "chat-messages min-h-0 flex-1 overflow-y-auto px-4 lg:px-5 pt-4"}>{thread_}</div>
        <div className={doubt ? "hidden" : "relative z-10 shrink-0 bg-canvas lg:bg-surface px-4 lg:px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pb-4"}>
          {composer}
        </div>
      </aside>
    </div>
  );
}
