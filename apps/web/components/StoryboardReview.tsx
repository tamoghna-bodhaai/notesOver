"use client";
import { useEffect, useState } from "react";
import type { Scene, Video } from "@/lib/types";
import { Button, Card } from "@/components/ui";

export function StoryboardReview({ video }: { video: Video }) {
  const fromServer = () => video.scenes.map(({ title, visual, narration }) => ({ title, visual: visual ?? "", narration }));
  const [draft, setDraft] = useState(fromServer);
  const [dirty, setDirty] = useState(false);
  const serverKey = JSON.stringify(video.scenes.map((s) => [s.title, s.visual, s.narration]));
  // Scenes can arrive or be re-planned after this mounts: follow them until the user starts editing.
  useEffect(() => { if (!dirty) setDraft(fromServer()); }, [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const change = (idx: number, key: keyof Pick<Scene, "visual" | "narration">, value: string) =>
    (setDirty(true), setDraft(scenes => scenes.map((scene, i) => i === idx ? { ...scene, [key]: value } : scene)));
  const changed = draft.length !== video.scenes.length || draft.some((s, i) => s.visual !== (video.scenes[i]?.visual ?? "") || s.narration !== video.scenes[i]?.narration);
  // If the job is still waiting for review well after approval, the request didn't take: let the user try again.
  useEffect(() => {
    if (!accepted) return;
    const t = setTimeout(() => { setAccepted(false); setError("The render didn't start. Try approving again."); }, 30_000);
    return () => clearTimeout(t);
  }, [accepted]);
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/videos/${video.id}/approve`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changed ? { scenes: draft } : {}),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Could not approve the storyboard.");
      setAccepted(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not approve the storyboard."); }
    finally { setBusy(false); }
  };
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!busy && !accepted) void submit(); }}>
    <h1 className="t-h1">Review your storyboard</h1>
    <p className="text-fg2">Check the answer, narration and visuals before starting the render.</p>
    {video.verificationIssue && <p role="status" className="text-yellow">{video.verificationIssue} Edit the storyboard before submitting it again.</p>}
    {draft.map((scene, i) => <Card key={i} className="p-4 grid gap-3">
      <h2 className="font-medium">{i + 1}. {scene.title}</h2>
      <label className="t-small">Narration<textarea required value={scene.narration} disabled={busy || accepted} onChange={e => change(i, "narration", e.target.value)} rows={4} className="block w-full p-2 mt-1 rounded bg-raised" /></label>
      <label className="t-small">Visual plan<textarea required value={scene.visual} disabled={busy || accepted} onChange={e => change(i, "visual", e.target.value)} rows={2} className="block w-full p-2 mt-1 rounded bg-raised" /></label>
    </Card>)}
    {!!video.verificationIssue && !changed && !busy && !accepted && <p className="t-small text-fg3">Edit at least one scene to enable rendering.</p>}
    {error && <p role="alert" className="text-red">{error}</p>}
    <Button disabled={busy || accepted || (!!video.verificationIssue && !changed) || !draft.length || draft.some(s => !s.narration.trim() || !s.visual.trim())}>
      {accepted ? "Render requested" : busy ? "Submitting storyboard…" : "Approve and render"}
    </Button>
  </form>;
}
