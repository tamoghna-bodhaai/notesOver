"use client";
import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, Card, MathText } from "@/components/ui";
import { presetById } from "@/lib/presets";
import { approveScript } from "@/lib/store";
import type { Scene, Video } from "@/lib/types";

/**
 * The script as one readable page. Shown only when the teacher asked to check it, or when the answer couldn't be
 * confirmed; then what appears on screen can be edited too, since that may be what's wrong.
 */
export function ScriptCheck({ video }: { video: Video }) {
  const fromServer = () => video.scenes.map(({ title, visual, narration }) => ({ title, visual: visual ?? "", narration }));
  const [draft, setDraft] = useState(fromServer);
  const [dirty, setDirty] = useState(false);
  const serverKey = JSON.stringify(video.scenes.map((s) => [s.title, s.visual, s.narration]));
  // Scenes can arrive or be re-planned after this mounts: follow them until the user starts editing.
  useEffect(() => { if (!dirty) setDraft(fromServer()); }, [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const change = (idx: number, key: keyof Pick<Scene, "visual" | "narration">, value: string) => {
    setDirty(true);
    setDraft((scenes) => scenes.map((scene, i) => (i === idx ? { ...scene, [key]: value } : scene)));
  };
  const changed = draft.length !== video.scenes.length || draft.some((s, i) => s.visual !== (video.scenes[i]?.visual ?? "") || s.narration !== video.scenes[i]?.narration);
  // If the video is still waiting well after this was sent, the request didn't take: let the user try again.
  useEffect(() => {
    if (!accepted) return;
    const t = setTimeout(() => { setAccepted(false); setError("The video didn't start. Try again."); }, 30_000);
    return () => clearTimeout(t);
  }, [accepted]);
  const submit = async () => {
    setBusy(true); setError("");
    try { await approveScript(video.id, changed ? draft : undefined); setAccepted(true); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't start the video. Try again."); }
    finally { setBusy(false); }
  };
  // The server words this for a log ("Script needs correction: …"); the heading already says it.
  const issue = video.verificationIssue?.replace(/^Script needs correction:\s*(.)/i, (_, first: string) => first.toUpperCase());
  const locked = busy || accepted;
  const narrator = presetById(video.narrator)?.label;
  const field = "block w-[calc(100%+24px)] -mx-3 px-3 py-1.5 rounded-[8px] bg-transparent resize-none [field-sizing:content] hover:bg-raised focus:bg-raised disabled:hover:bg-transparent transition-colors";
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!locked) void submit(); }}>
      <Card className="p-5 md:px-9 md:py-8 flex flex-col gap-6">
        <header>
          <h1 className="t-h1">{issue ? "Can you check the answer?" : narrator ? `Here’s what ${narrator} will say` : "Here’s what your video will say"}</h1>
          <p className="mt-1 text-fg2">{issue ? "We couldn’t confirm it ourselves, so we stopped before making the video. Change the script and we’ll check it again." : "Click any line to change it. We’ll check your changes before making the video."}</p>
        </header>
        {issue && (
          <div role="status" className="flex items-start gap-3 rounded-[16px] border border-yellow/50 p-4">
            <AlertTriangle size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-yellow" aria-hidden />
            <div className="min-w-0 overflow-x-auto"><MathText text={issue} /></div>
          </div>
        )}
        {draft.map((scene, i) => (
          <section key={i}>
            <label>
              {/* Numbered only with an issue, which refers to scenes by number. */}
              <span className="t-caption text-fg3">{issue ? `Scene ${i + 1} · ` : ""}{scene.title}</span>
              <textarea required value={scene.narration} disabled={locked} rows={Math.max(2, Math.ceil(scene.narration.length / 72))} onChange={(e) => change(i, "narration", e.target.value)} className={`${field} mt-1 text-[16px] leading-7`} />
            </label>
            {issue && (
              <details className="mt-1 t-small">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-blue md:min-h-8">What’s on screen</summary>
                <textarea required aria-label={`What’s on screen: ${scene.title}`} value={scene.visual} disabled={locked} rows={3} onChange={(e) => change(i, "visual", e.target.value)} className={`${field} text-fg2`} />
              </details>
            )}
          </section>
        ))}
        <footer className="flex flex-col gap-3 border-t border-subtle pt-5">
          {error && <div role="alert" className="text-red overflow-x-auto"><MathText text={error} /></div>}
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={locked || (!!issue && !changed) || !draft.length || draft.some((s) => !s.narration.trim() || !s.visual.trim())}>
              {accepted ? "Starting…" : busy ? (changed ? "Checking your changes…" : "Starting…") : "Make the video"}
            </Button>
            {issue && !changed && <p className="t-small text-fg3">Change the script to carry on.</p>}
          </div>
        </footer>
      </Card>
    </form>
  );
}
