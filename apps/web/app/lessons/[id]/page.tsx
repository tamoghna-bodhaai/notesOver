"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, Loader2, MonitorPlay, Pause, Pencil, Play, PlayCircle, RotateCcw, Share2, Sparkles, Trash2, Upload, X } from "lucide-react";
import { ActionMenu, Breadcrumbs, Button, ButtonLink, Card, EmptyState, MathText, usePageTitle, type MenuAction } from "@/components/ui";
import { boardLabel, lengthLabel, styleLabel, subjectLabel } from "@/lib/labels";
import { presetById } from "@/lib/presets";
import { VideoOptions } from "@/components/Composer";
import type { Video } from "@/lib/types";

type Item = {
  id: string; kind: "topic" | "concept" | "problem"; conceptId: string | null; text: string; answer: string | null; solution: string | null; pos: number;
  videoId: string | null; status: "idle" | "running" | "paused" | "failed" | "done"; stage?: string; subStatus?: string; error?: string; title?: string; cost?: number; cached?: boolean;
};
type Lesson = {
  id: string; title: string; board: string; grade: number; subject: string; chapterName: string;
  settings: { length: string; style: string; narrator: string }; budget: number | null; shareToken: string | null; spent: number; costPerVideo: number; items: Item[];
};
type Draft = { text: string; answer?: string; solution?: string; keep: boolean };

const money = (n: number) => `$${n.toFixed(2)}`;
const KIND = { topic: { label: "Topic", cls: "border-teal/40 text-teal" }, concept: { label: "Concept visual", cls: "border-purple/40 text-purple" }, problem: { label: "Problem", cls: "border-blue/40 text-blue" } } as const;
const subtopicOf = (it: Item) => it.text.match(/, topic: ([^)]+)\)\.$/)?.[1];
const conceptName = (it: Item) => it.text.match(/^Explain "([^"]+)"/)?.[1] ?? it.text;

async function api<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
  return d as T;
}

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [watching, setWatching] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [extracting, setExtracting] = useState("");
  const [paste, setPaste] = useState("");
  const [streamKey, setStreamKey] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<{ id: string; kind: "remove" | "regen" } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(() => api<Lesson>(`/api/lessons/${id}`).then(setLesson).catch((e) => setError(e.message)), [id]);
  useEffect(() => { void load(); }, [load]);

  // Live progress for every video in the lesson; reopened after a batch so new videos are included at once.
  useEffect(() => {
    const es = new EventSource(`/api/lessons/${id}/events`);
    es.onmessage = (e) => { const d = JSON.parse(e.data); if (d) setLesson(d); };
    return () => es.close();
  }, [id, streamKey]);

  usePageTitle(lesson?.title);

  if (error && !lesson) return (
    <div className="mx-auto max-w-xl">
      <h1 className="sr-only">Lesson unavailable</h1>
      <EmptyState title={/not found/i.test(error) ? "We couldn't find that lesson." : "This lesson didn't load."} body={/not found/i.test(error) ? "It may have been deleted." : error}
        cta={<div className="flex flex-wrap justify-center gap-2">
          {!/not found/i.test(error) && <Button onClick={() => { setError(""); void load(); }}>Try again</Button>}
          <ButtonLink href="/lessons" variant={/not found/i.test(error) ? "primary" : "secondary"}>Back to lessons</ButtonLink>
        </div>} />
    </div>
  );
  if (!lesson) return <div role="status" className="grid place-items-center py-24 text-fg2"><Loader2 className="animate-spin" aria-hidden /><span className="sr-only">Loading lesson…</span></div>;

  const runnable = (it: Item) => it.status === "idle" || it.status === "failed";
  const picked = lesson.items.filter((it) => selected.has(it.id));
  const toRun = picked.filter(runnable);
  const done = lesson.items.filter((it) => it.status === "done").length;
  const running = lesson.items.filter((it) => it.status === "running").length;
  const toggle = (itemId: string) => setSelected((s) => { const n = new Set(s); if (n.has(itemId)) n.delete(itemId); else n.add(itemId); return n; });

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); after?.(); await load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const generate = (ids: string[], force = false) => act(async () => {
    const r = await api<{ started: number; cached: number; skipped: number }>(`/api/lessons/${id}/generate`, "POST", { itemIds: ids, force });
    setSelected(new Set());
    setStreamKey((k) => k + 1);
    const parts = [r.started && `${r.started} started`, r.cached && `${r.cached} reused from the library`, r.skipped && `${r.skipped} already made or in progress`].filter(Boolean);
    setNotice(parts.join(" · ") || "Nothing to run.");
  });

  const move = (idx: number, dir: -1 | 1) => {
    const order = lesson.items.map((i) => i.id);
    const j = idx + dir;
    if (j < 0 || j >= order.length) return;
    [order[idx], order[j]] = [order[j], order[idx]];
    setLesson({ ...lesson, items: order.map((oid) => lesson.items.find((i) => i.id === oid)!) });
    void act(() => api(`/api/lessons/${id}`, "PATCH", { order }));
  };

  const extract = async (files: FileList | null, text?: string) => {
    setError(""); setExtracting(text ? "your text" : files?.[0]?.name ?? "");
    const all: Draft[] = [];
    try {
      const sources: (FormData | { text: string })[] = text ? [{ text }] : Array.from(files ?? []).map((f) => { const fd = new FormData(); fd.append("file", f); return fd; });
      for (const src of sources) {
        const r = await fetch("/api/extract", src instanceof FormData ? { method: "POST", body: src } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(src) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || `Extraction failed (${r.status})`);
        all.push(...(d.problems as Omit<Draft, "keep">[]).map((p) => ({ ...p, keep: true })));
      }
      setDrafts((cur) => [...(cur ?? []), ...all]);
      setPaste("");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setExtracting(""); if (fileRef.current) fileRef.current.value = ""; }
  };

  const voice = presetById(lesson.settings.narrator)?.label ?? (lesson.settings.narrator === "clone" ? "your voice" : lesson.settings.narrator);
  const shareUrl = lesson.shareToken ? `${typeof window !== "undefined" ? window.location.origin : ""}/l/${lesson.shareToken}` : "";

  const lengthName = lengthLabel(lesson.settings.length);
  const last = lesson.items.length - 1;

  return (
    <div className="w-full max-w-[920px] mx-auto pb-24">
      <Breadcrumbs items={[{ label: "Lessons", href: "/lessons" }, { label: lesson.title }]} />
      <div className="mt-2 flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="t-h1">{lesson.title}</h1>
          <p className="t-small text-fg2 mt-1">{boardLabel(lesson.board)} Class {lesson.grade} · {subjectLabel(lesson.subject)} · {lesson.chapterName}</p>
          <p className="t-small text-fg2 mt-0.5">
            <span className="font-medium text-fg">{done} of {lesson.items.length} videos ready</span>
            {running ? ` · ${running} generating` : ""} · {lengthName} · {styleLabel(lesson.settings.style)} · narrated by {voice}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {done
            ? <ButtonLink href={`/lessons/${id}/present`}><MonitorPlay size={16} aria-hidden />Present</ButtonLink>
            : <Button disabled title="Present opens once at least one video is ready"><MonitorPlay size={16} aria-hidden />Present</Button>}
          {confirmDelete ? (
            <span role="alertdialog" aria-label="Delete this lesson?" className="flex items-center gap-2 flex-wrap">
              <span className="t-small text-fg2">Delete lesson? Videos stay in your Library.</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirmDelete(false)}>Cancel</Button>
              <Button variant="destructive-solid" disabled={busy} onClick={() => void act(() => api(`/api/lessons/${id}`, "DELETE"), () => router.push("/lessons"))}>Delete</Button>
            </span>
          ) : <Button variant="ghost" aria-label="Delete lesson" title="Delete lesson" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden /></Button>}
        </div>
      </div>

      {/* Cost and sharing */}
      <Card className="mt-5 p-4 flex flex-wrap items-center gap-x-6 gap-y-3 t-small">
        <span>Spent <b>{money(lesson.spent)}</b></span>
        <span className="text-fg2">About {money(lesson.costPerVideo)} per new video</span>
        <label className="flex items-center gap-2">Budget (USD)
          <input type="number" inputMode="decimal" min={0} step={1} defaultValue={lesson.budget ?? ""} placeholder="No limit" aria-describedby="budget-hint"
            className="w-28 h-9 rounded-[7px] border border-subtle bg-surface px-2"
            onBlur={(e) => { const v = e.target.value ? Number(e.target.value) : null; if (v !== lesson.budget) void act(() => api(`/api/lessons/${id}`, "PATCH", { budget: v }), () => setNotice(v === null ? "Budget removed." : `Budget set to ${money(v)}.`)); }} />
        </label>
        <span id="budget-hint" className="sr-only">Generation stops before spending more than this. Saved when you leave the field.</span>
        <span className="flex-1" />
        {lesson.shareToken ? (
          <span className="flex items-center gap-3 flex-wrap">
            <button className="h-9 flex items-center gap-1.5 text-blue font-medium" onClick={() => { void navigator.clipboard.writeText(shareUrl); setNotice("Student link copied. Students only see finished videos."); }}><Copy size={14} aria-hidden />Copy student link</button>
            <button className="h-9 text-fg2 hover:text-red" onClick={() => void act(() => api(`/api/lessons/${id}/share`, "POST", { on: false }), () => setNotice("Sharing stopped. The old link no longer works."))}>Stop sharing</button>
          </span>
        ) : <button className="h-9 flex items-center gap-1.5 text-blue font-medium" onClick={() => void act(() => api(`/api/lessons/${id}/share`, "POST", { on: true }), () => setNotice("Sharing is on. Copy the student link to send it."))}><Share2 size={14} aria-hidden />Share with students</button>}
      </Card>

      <div aria-live="polite" className="min-h-0">
        {error && <p role="alert" className="mt-4 text-red t-small">{error}</p>}
        {notice && <p className="mt-4 text-green t-small">{notice}</p>}
      </div>

      {/* Add problems */}
      <Card className="mt-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-medium">Add problems</h2>
          <span className="t-small text-fg2">From a worksheet, problem sheet or book exercise: PDF, photo, Word or text. Up to 20 problems per file.</span>
          <span className="flex-1" />
          <input ref={fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md" className="hidden" onChange={(e) => void extract(e.target.files)} />
          <Button variant="secondary" disabled={!!extracting} onClick={() => fileRef.current?.click()}>{extracting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Upload size={16} aria-hidden />}Upload file</Button>
        </div>
        <div className="mt-3 flex gap-2">
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={2} placeholder="…or paste problems here" aria-label="Paste problems" className="flex-1 min-w-0 rounded-[7px] border border-subtle bg-surface p-2 t-small" />
          <Button variant="secondary" disabled={!paste.trim() || !!extracting} onClick={() => void extract(null, paste)}>Read</Button>
        </div>
        {extracting && <p role="status" className="mt-2 t-small text-fg2">Reading {extracting}…</p>}
        {drafts && (
          <div className="mt-4 flex flex-col gap-2">
            <p className="t-small text-fg2" role="status">Found {drafts.length} problem{drafts.length === 1 ? "" : "s"}. Untick any you don&apos;t want, then add them.</p>
            {drafts.map((d, i) => (
              <label key={i} className="flex gap-3 items-start rounded-[8px] border border-subtle p-3">
                <input type="checkbox" checked={d.keep} onChange={() => setDrafts(drafts.map((x, j) => (j === i ? { ...x, keep: !x.keep } : x)))} className="mt-1 size-4" />
                <span className="flex-1 min-w-0">
                  <MathText text={d.text} previewLines={3} />
                  {d.answer && <span className="block t-small text-fg2 mt-1">Answer: {d.answer}</span>}
                </span>
              </label>
            ))}
            <div className="flex gap-2">
              <Button disabled={busy || !drafts.some((d) => d.keep)} onClick={() => void act(() => api(`/api/lessons/${id}`, "POST", { problems: drafts.filter((d) => d.keep) }), () => { setNotice(`Added ${drafts.filter((d) => d.keep).length} problems.`); setDrafts(null); })}>
                Add {drafts.filter((d) => d.keep).length} to lesson
              </Button>
              <Button variant="ghost" onClick={() => setDrafts(null)}>Discard</Button>
            </div>
          </div>
        )}
      </Card>

      {/* Batch bar: sticky on desktop only, so it never covers half a phone screen */}
      <h2 className="sr-only">Lesson outline</h2>
      <div className="md:sticky md:top-2 z-10 mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-subtle bg-surface elev-1 p-3">
        <label className="flex items-center gap-2 t-small min-h-9">
          <input type="checkbox" className="size-4" checked={lesson.items.length > 0 && lesson.items.filter(runnable).every((it) => selected.has(it.id)) && lesson.items.some(runnable)}
            disabled={!lesson.items.some(runnable)}
            onChange={(e) => setSelected(e.target.checked ? new Set(lesson.items.filter(runnable).map((i) => i.id)) : new Set())} />
          Select all not yet made
        </label>
        <span className="flex-1" />
        <div className="flex flex-wrap items-center gap-2" title="Applies to videos you generate from now on">
          <VideoOptions placement="down" narrator={lesson.settings.narrator} length={lesson.settings.length as Video["length"]} style={lesson.settings.style as Video["style"]}
            onChange={(o) => { setLesson({ ...lesson, settings: { ...lesson.settings, ...o } }); void act(() => api(`/api/lessons/${id}`, "PATCH", { settings: o })); }} />
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <span id="gen-hint" className="t-small text-fg2 flex-1 sm:flex-none">
            {toRun.length > 0 ? `Up to ${money(toRun.length * lesson.costPerVideo)} (reused videos are free)` : lesson.items.some(runnable) ? "Tick items to generate" : "Every item has a video"}
          </span>
          <Button disabled={busy || !toRun.length} aria-describedby="gen-hint" onClick={() => void generate(toRun.map((i) => i.id))}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />}Generate{toRun.length ? ` ${toRun.length}` : ""}
          </Button>
        </div>
      </div>

      {/* Outline */}
      <ol className="mt-3 flex flex-col gap-2">
        {lesson.items.map((it, idx) => {
          const name = it.title || (it.kind === "problem" ? `Problem ${idx + 1}` : conceptName(it));
          const asking = confirm?.id === it.id ? confirm.kind : null;
          const actions: MenuAction[] = [
            ...(it.videoId ? [{ label: "Open video page", icon: <ExternalLink size={15} />, href: `/videos/${it.videoId}?from=${encodeURIComponent(`/lessons/${id}`)}`, onSelect: () => {} }] : []),
            ...(it.status === "done" ? [{ label: "Make a fresh video", icon: <Sparkles size={15} />, onSelect: () => setConfirm({ id: it.id, kind: "regen" }) }] : []),
            ...(it.kind === "problem" ? [{ label: "Edit problem", icon: <Pencil size={15} />, disabled: it.status === "running", onSelect: () => setEditing(it.id) }] : []),
            { label: "Move up", icon: <ArrowUp size={15} />, disabled: idx === 0, onSelect: () => move(idx, -1) },
            { label: "Move down", icon: <ArrowDown size={15} />, disabled: idx === last, onSelect: () => move(idx, 1) },
            { label: "Remove from lesson", icon: <Trash2 size={15} />, destructive: true, onSelect: () => setConfirm({ id: it.id, kind: "remove" }) },
          ];
          return (
            <li key={it.id}>
              <Card className="p-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <input type="checkbox" aria-label={`Select ${name}`} checked={selected.has(it.id)} onChange={() => toggle(it.id)} disabled={!runnable(it)}
                    title={runnable(it) ? undefined : "Already made or in progress"} className="size-4" />
                  <span className={`t-caption px-2 py-0.5 rounded-full border ${KIND[it.kind].cls}`}>{KIND[it.kind].label}</span>
                  <span className="t-caption"><Status it={it} /></span>
                  {it.cost ? <span className="t-caption text-fg2">{money(it.cost)}</span> : null}
                  <span className="flex-1" />
                  <div className="flex items-center gap-1">
                    {it.status === "done" && (
                      <button onClick={() => setWatching(watching === it.id ? null : it.id)} aria-expanded={watching === it.id} aria-label={`${watching === it.id ? "Close" : "Watch"} ${name}`}
                        className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-[7px] t-small font-medium text-blue hover:bg-raised">
                        {watching === it.id ? <X size={15} aria-hidden /> : <PlayCircle size={15} aria-hidden />}{watching === it.id ? "Close" : "Watch"}
                      </button>
                    )}
                    {it.videoId && it.status === "running" && <TextBtn label={`Pause ${name}`} onClick={() => void act(() => api(`/api/videos/${it.videoId}/pause`, "POST"))}><Pause size={15} aria-hidden />Pause</TextBtn>}
                    {it.videoId && it.status === "paused" && <TextBtn label={`Resume ${name}`} onClick={() => void act(() => api(`/api/videos/${it.videoId}/retry`, "POST"))}><Play size={15} aria-hidden />Resume</TextBtn>}
                    {it.videoId && it.status === "failed" && <TextBtn label={`Retry ${name} (picks up from finished steps)`} onClick={() => void act(() => api(`/api/videos/${it.videoId}/retry`, "POST"))}><RotateCcw size={15} aria-hidden />Retry</TextBtn>}
                    <ActionMenu label={`More actions for ${name}`} actions={actions} />
                  </div>
                </div>
                {asking && (
                  <div role="alertdialog" aria-label={asking === "remove" ? `Remove ${name}?` : `Make a fresh video for ${name}?`} className="mt-2 flex flex-wrap items-center gap-2 rounded-[8px] bg-raised p-2.5 t-small">
                    <span className="flex-1 min-w-48">{asking === "remove" ? "Remove this item from the lesson? Its video stays in your Library." : `Make a fresh video? It costs another run (about ${money(lesson.costPerVideo)}).`}</span>
                    <Button variant="secondary" autoFocus onClick={() => setConfirm(null)}>Cancel</Button>
                    <Button variant={asking === "remove" ? "destructive-solid" : "primary"} onClick={() => {
                      setConfirm(null);
                      if (asking === "remove") void act(() => api(`/api/lessons/${id}/items/${it.id}`, "DELETE"), () => setNotice(`Removed “${name}”.`));
                      else void generate([it.id], true);
                    }}>{asking === "remove" ? "Remove" : "Make it"}</Button>
                  </div>
                )}
                <div className="mt-2 sm:pl-6">
                  {editing === it.id ? (
                    <EditItem it={it} onCancel={() => setEditing(null)} onSave={(b) => act(() => api(`/api/lessons/${id}/items/${it.id}`, "PATCH", b), () => setEditing(null))} />
                  ) : (
                    <>
                      {it.title && <p className="font-medium">{it.title}</p>}
                      {it.kind !== "problem" ? <p className="text-fg2">{conceptName(it)}{subtopicOf(it) && <span className="text-fg2"> · in {subtopicOf(it)}</span>}</p> : <MathText text={it.text} previewLines={3} className="text-fg2" />}
                      {it.answer && <p className="t-small text-fg2 mt-1">Answer key: {it.answer}</p>}
                      {it.status === "failed" && it.error && <p className="t-small text-red mt-1">{it.error}</p>}
                    </>
                  )}
                  {watching === it.id && it.status === "done" && (
                    <video src={`/api/lessons/${id}/items/${it.id}/file`} controls autoPlay aria-label={name} className="mt-3 w-full rounded-[8px] bg-black aspect-video" />
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ol>
      {!lesson.items.length && <p className="mt-6 text-fg2 text-center">No items yet. Upload a worksheet above.</p>}
    </div>
  );
}


function Status({ it }: { it: Item }) {
  if (it.status === "done") return <span className="flex items-center gap-1 text-green"><Check size={13} />{it.cached ? "Ready (reused)" : "Ready"}</span>;
  if (it.status === "running") return <span className="flex items-center gap-1 text-blue"><Loader2 size={13} className="animate-spin" />{it.subStatus || it.stage || "Generating"}</span>;
  if (it.status === "paused") return <span className="text-yellow">Paused</span>;
  if (it.status === "failed") return <span className="text-red">Failed</span>;
  return <span className="text-fg2">Not made yet</span>;
}

function TextBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button aria-label={label} title={label} onClick={onClick} className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-[7px] t-small font-medium text-fg2 hover:text-fg hover:bg-raised">{children}</button>;
}

function EditItem({ it, onSave, onCancel }: { it: Item; onSave: (b: { text: string; answer: string; solution: string }) => void; onCancel: () => void }) {
  const [text, setText] = useState(it.text);
  const [answer, setAnswer] = useState(it.answer ?? "");
  const [solution, setSolution] = useState(it.solution ?? "");
  const f = "w-full rounded-[7px] border border-subtle bg-surface p-2 t-small";
  return (
    <div className="mt-2 flex flex-col gap-2">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className={f} aria-label="Problem" />
      <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer key (optional, checked against the solution)" className={`${f} h-9`} />
      <textarea value={solution} onChange={(e) => setSolution(e.target.value)} rows={2} placeholder="Worked solution to follow (optional)" className={f} />
      {it.videoId && <p className="t-small text-fg3">Changing the problem unlinks its current video; generate again afterwards.</p>}
      <div className="flex gap-2"><Button onClick={() => onSave({ text, answer, solution })} disabled={!text.trim()}>Save</Button><Button variant="ghost" onClick={onCancel}>Cancel</Button></div>
    </div>
  );
}
