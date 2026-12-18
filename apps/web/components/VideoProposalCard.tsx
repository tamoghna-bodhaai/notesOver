"use client";
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { CheckScriptSwitch } from "@/components/CheckScriptSwitch";
import { VideoOptions } from "@/components/VideoOptions";
import { Button, MathText } from "@/components/ui";
import { canRender, createFromProposal, updateProposal, useStore } from "@/lib/store";
import type { VideoProposal } from "@/lib/types";
import { inStudentApp } from "@/lib/workspace";

/** A video offered in chat: pick suggestions and settings, then create it. Nothing is made before that. */
export function VideoProposalCard({ threadId, messageId, proposal: p, withSummary = false }: { threadId: string; messageId: string; proposal: VideoProposal; /** Show the summary in the card, when the message text is something else. */ withSummary?: boolean }) {
  const caps = useStore((s) => s.caps);
  const [error, setError] = useState("");
  const on = p.suggestions.filter((s) => s.on);

  if (p.status !== "open") {
    // The video itself shows below; a replaced or declined card only leaves a line.
    const picked = on.map((s) => s.label).join(" · ");
    return p.status === "created"
      ? picked ? <p className="t-caption font-normal text-fg3">Made with: {picked}</p> : null
      : <p className="t-caption text-fg3">This video wasn&apos;t created.</p>;
  }

  const create = () => {
    setError("");
    try { createFromProposal(threadId, messageId); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't start the video."); }
  };

  return (
    <section aria-label={`Proposed video: ${p.title}`} className="rounded-[20px] border border-subtle bg-surface p-4 md:p-5 flex flex-col gap-4">
      <div className="min-w-0">
        <p className="t-caption text-fg3">{p.baseVideoId ? "New version" : "New video"}</p>
        <h3 className="t-h2 mt-0.5">{p.title}</h3>
        {withSummary && <p className="mt-1 text-fg2">{p.summary}</p>}
        {p.problemText && <div className="mt-2 overflow-x-auto"><MathText text={p.problemText} className="t-small text-fg2 leading-6" previewLines={3} /></div>}
      </div>
      {p.suggestions.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="t-caption text-fg2 mb-2">Suggestions</legend>
          <div className="flex flex-wrap gap-2">
            {p.suggestions.map((s) => (
              <button key={s.id} type="button" aria-pressed={s.on} title={s.instruction}
                onClick={() => updateProposal(threadId, messageId, { suggestions: p.suggestions.map((x) => (x.id === s.id ? { ...x, on: !x.on } : x)) })}
                className={`min-h-11 md:min-h-9 py-1.5 px-3 rounded-full border t-small font-medium text-left inline-flex items-center gap-1.5 transition-colors ${s.on ? "border-transparent bg-chip text-on-chip" : "border-subtle bg-canvas text-fg2 hover:text-fg hover:border-fg3"}`}>
                {s.on ? <Check size={14} className="shrink-0" aria-hidden /> : <Plus size={14} className="shrink-0" aria-hidden />}{s.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <VideoOptions narrator={p.narrator} length={p.length} style={p.style} examples={p.examples} onChange={(o) => updateProposal(threadId, messageId, o)} />
      </div>
      {!inStudentApp() && <CheckScriptSwitch className="border-y border-subtle" />}
      {caps && !inStudentApp() && !canRender(caps, p.narrator) && <p role="status" className="t-caption text-fg3">Preview only: this video can&apos;t be rendered right now.</p>}
      {error && <p role="alert" className="t-small text-red">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={create}>Create video</Button>
        <Button variant="ghost" onClick={() => updateProposal(threadId, messageId, { status: "dismissed" })}>Not now</Button>
      </div>
    </section>
  );
}
