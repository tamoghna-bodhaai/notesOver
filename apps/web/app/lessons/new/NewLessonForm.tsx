"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { PRESETS } from "@/lib/presets";
import { useStore } from "@/lib/store";
import { TopicList, chapterKeys, type ChapterItem, type Picker } from "@/app/topics/TopicList";

type Unit = { name: string; marks?: number; chapters: ChapterItem[] };
type InitialSelection = { chapterId: string; key: string; title: string; openTopic?: string };

export function NewLessonForm({ board, grade, subject, units, context, initial }: {
  board: string;
  grade: number;
  subject: string;
  units: Unit[];
  context: React.ComponentProps<typeof TopicList>["context"];
  initial?: InitialSelection;
}) {
  const router = useRouter();
  const settings = useStore((s) => s.settings);
  const cloneReady = useStore((s) => s.voice.status === "ready");
  const [chapter, setChapter] = useState(initial?.chapterId ?? "");
  const [picked, setPicked] = useState(() => new Set(initial ? [initial.key] : []));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [includeExamples, setIncludeExamples] = useState(true);
  const [length, setLength] = useState<string>(settings.length ?? "medium");
  const [style, setStyle] = useState<string>(settings.style ?? "intuitive");
  const [narrator, setNarrator] = useState<string>(settings.narrator && (settings.narrator !== "clone" || cloneReady) ? settings.narrator : "hinglish-f");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announce, setAnnounce] = useState("");
  /** A tick in another chapter while this one has picks: held until the teacher confirms the switch. */
  const [pending, setPending] = useState<{ chapter: ChapterItem; apply: () => void } | null>(null);
  const all = units.flatMap((u) => u.chapters);
  const current = all.find((c) => c.id === chapter);
  // A lesson covers one chapter. Ticking in another chapter asks first, instead of silently dropping the picks.
  const guard = (ch: ChapterItem, apply: () => void) => {
    if (ch.id !== chapter && picked.size > 0) setPending({ chapter: ch, apply });
    else apply();
  };
  const picker: Picker = {
    chapterId: chapter || null, picked,
    toggle: (ch, key) => guard(ch, () => {
      const base = ch.id === chapter ? new Set(picked) : new Set<string>();
      if (base.has(key)) base.delete(key); else base.add(key);
      setChapter(ch.id); setPicked(base);
      setAnnounce(`${base.size} selected from ${ch.name}.`);
    }),
    toggleChapter: (ch) => guard(ch, () => {
      const keys = chapterKeys(ch);
      const everything = ch.id === chapter && keys.every((k) => picked.has(k));
      setChapter(ch.id); setPicked(everything ? new Set() : new Set(keys));
      setAnnounce(`${everything ? 0 : keys.length} selected from ${ch.name}.`);
    }),
  };
  const selection = [...picked].map((k) => {
    if (k.startsWith("topic:")) return { kind: "topic" as const, name: k.slice(6) };
    const [within, name] = k.slice(4).split("\u0000");
    return { kind: "topic" as const, name, within };
  });

  const create = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/lessons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ board, grade, subject, chapterId: chapter, title: title || undefined, settings: { length, style, narrator }, selection }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Couldn't create the lesson");
      router.push(`/lessons/${d.id}${includeExamples ? "?suggestExamples=1" : ""}`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  const select = "h-9 rounded-[7px] border border-subtle bg-surface px-2 t-small";
  return (
    <div className="flex flex-col gap-6">
      <TopicList units={units} context={context} picker={picker} initialTopic={initial?.openTopic} />
      <p className="sr-only" role="status">{announce}</p>

      {pending && current && (
        <div role="alertdialog" aria-labelledby="switch-title" className="sticky bottom-4 z-20 rounded-[10px] border border-yellow bg-surface elev-2 p-4 flex flex-wrap items-center gap-3">
          <p id="switch-title" className="flex-1 min-w-60">
            A lesson covers one chapter. Switch to <b>{pending.chapter.name}</b>? Your {picked.size} pick{picked.size === 1 ? "" : "s"} from <b>{current.name}</b> will be cleared.
          </p>
          <Button variant="secondary" autoFocus onClick={() => setPending(null)}>Keep {current.name}</Button>
          <Button onClick={() => { const p = pending; setPending(null); p.apply(); }}>Switch chapter</Button>
        </div>
      )}

      {current && picked.size > 0 && !pending && (
        <section aria-label="Lesson details" className="sticky bottom-4 rounded-[10px] border border-subtle bg-surface elev-1 p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Title (default: ${current.name})`} aria-label="Lesson title" className="flex-1 min-w-48 h-9 rounded-[7px] border border-subtle bg-surface px-3" />
            <select value={length} onChange={(e) => setLength(e.target.value)} aria-label="Depth" className={select}>
              <option value="short">Quick (~2 min)</option><option value="medium">Standard (~4 min)</option><option value="deep">Deep dive (~7 min)</option>
            </select>
            <select value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Style" className={select}>
              <option value="intuitive">Intuitive</option><option value="rigorous">Rigorous</option>
            </select>
            <select value={narrator} onChange={(e) => setNarrator(e.target.value)} aria-label="Narrator" className={select}>
              {cloneReady && <option value="clone">My voice</option>}
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.languageLabel}</option>)}
            </select>
            <span className="t-small text-fg2">{picked.size} item{picked.size === 1 ? "" : "s"} from {current.name}</span>
            <label className="flex items-center gap-2 t-small text-fg2">
              <input type="checkbox" checked={includeExamples} onChange={(e) => setIncludeExamples(e.target.checked)} className="size-4" />
              Include worked examples
            </label>
            <Button onClick={create} disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy ? "Creating…" : "Create lesson"}</Button>
          </div>
          {error && <p role="alert" className="text-red t-small">{error}</p>}
        </section>
      )}
    </div>
  );
}
