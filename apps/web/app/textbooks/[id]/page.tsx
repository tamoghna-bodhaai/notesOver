"use client";
/** One textbook or set of notes: its files and what was read from them, the teaching style, and who can use it. */
import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronRight, FileText, Loader2, RotateCcw, Trash2, Users } from "lucide-react";
import { CorpusDropzone, CorpusFields } from "@/components/CorpusFields";
import { Breadcrumbs, Button, ButtonLink, Card, EmptyState, MathText, usePageTitle } from "@/components/ui";
import { ApiError } from "@/lib/brandClient";
import { pageLabel, STYLE_FIELDS, type CorpusDetail, type CorpusFile, type CorpusSection, type CorpusStyle, type StyleField } from "@/lib/corpus";
import { corpusApi, uploadAll, type CorpusDetails } from "@/lib/corpusClient";
import { corpusScope } from "@/lib/labels";

const KIND: Record<CorpusSection["kind"], string> = { concept: "Concept", example: "Solved example", exercise: "Questions", activity: "Activity", summary: "Summary" };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function TextbookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [corpus, setCorpus] = useState<CorpusDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null); // "all" or a file id
  usePageTitle(corpus?.name ?? "Textbooks & notes");

  const load = useCallback(() => corpusApi.get(id).then(setCorpus, (e) => { if (e instanceof ApiError && e.status === 404) setMissing(true); else setError(message(e)); }), [id]);
  useEffect(() => {
    void load();
    const key = `corpus-upload:${id}`;
    const problems = sessionStorage.getItem(key);
    if (problems) { setError(problems); sessionStorage.removeItem(key); }
  }, [id, load]);
  const reading = corpus?.status === "reading";
  useEffect(() => {
    if (!reading) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [reading, load]);

  if (missing) return <EmptyState title="This material isn't available" body="It was deleted, or it's no longer shared with you." cta={<ButtonLink href="/textbooks">See all textbooks & notes</ButtonLink>} />;
  if (!corpus) return error ? <p role="alert" className="text-red">{error}</p>
    : <div className="max-w-3xl mx-auto grid gap-4" aria-busy="true"><div className="h-8 w-60 rounded bg-raised animate-pulse" /><div className="h-72 rounded-[20px] bg-raised animate-pulse" /></div>;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError("");
    try { await fn(); await load(); return true; } catch (e) { setError(message(e)); return false; } finally { setBusy(false); }
  };
  const upload = async (files: File[]) => {
    setError("");
    const problems = await uploadAll(id, files, (i) => { setUploading(`Uploading ${i + 1} of ${files.length}…`); void load(); });
    setUploading("");
    if (problems.length) setError(problems.join("\n"));
    await load();
  };
  const lessonHref = corpus.board && corpus.grade && corpus.subject ? `/lessons/new?board=${corpus.board}&grade=${corpus.grade}&subject=${corpus.subject}&source=${id}` : `/lessons/new?source=${id}`;

  return (
    <div className="max-w-3xl mx-auto pb-16 grid gap-8">
      <div>
        <Breadcrumbs items={[{ label: "Textbooks & notes", href: "/textbooks" }, { label: corpus.name }]} />
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="t-h1">{corpus.name}</h1>
            <p className="mt-1 t-small text-fg2">{[corpusScope(corpus) || "Any class and subject", corpus.pages ? `${corpus.pages} pages read` : "", !corpus.mine ? `Shared by ${corpus.owner ?? "a colleague"}` : "", corpus.lessons ? `Used in ${corpus.lessons} lesson${corpus.lessons === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</p>
          </div>
          {corpus.status === "ready" && <ButtonLink href={lessonHref}>Create lesson from this</ButtonLink>}
        </div>
        {!corpus.mine && <p className="mt-3 rounded-[16px] bg-raised px-4 py-3 t-small text-fg2">You can write lessons from this material. Only the teacher who added it can change it.</p>}
        <div aria-live="polite">{error && <p role="alert" className="mt-3 whitespace-pre-line t-small text-red">{error}</p>}</div>
      </div>

      <section aria-labelledby="files-heading" className="grid gap-3">
        <h2 id="files-heading" className="t-h2">Files</h2>
        {corpus.files.map((f) => (
          <FileCard key={f.id} corpusId={id} file={f} sections={corpus.sections.filter((s) => s.fileId === f.id)} mine={corpus.mine} busy={busy}
            confirming={confirm === f.id} onConfirm={(on) => setConfirm(on ? f.id : null)}
            onRetry={() => void act(() => corpusApi.retryFile(id, f.id))}
            onRemove={() => { setConfirm(null); void act(() => corpusApi.removeFile(id, f.id)); }} />
        ))}
        {uploading && <p role="status" className="flex items-center gap-2 t-small text-fg2"><Loader2 size={16} className="animate-spin text-blue" aria-hidden />{uploading}</p>}
        {corpus.mine && <CorpusDropzone onFiles={(f) => void upload(f)} disabled={!!uploading} />}
      </section>

      <StyleEditor key={id} corpus={corpus} onChange={setCorpus} />

      {corpus.mine && <>
        <Details key={`details-${id}`} corpus={corpus} onChange={setCorpus} />
        <section aria-labelledby="share-heading" className="grid gap-3">
          <h2 id="share-heading" className="t-h2">Sharing</h2>
          <Card className="p-4 flex items-center gap-3">
            <Users size={20} strokeWidth={1.75} className="shrink-0 text-fg2" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{corpus.school ? `Share with ${corpus.school}` : "Share with your school"}</p>
              <p className="t-small text-fg2">{corpus.school ? "Other teachers can read it and write lessons from it, but not change it. Students never see it." : "Available once your account belongs to a school."}</p>
            </div>
            <button type="button" role="switch" aria-checked={corpus.shared} aria-label="Share with your school" disabled={busy || (!corpus.school && !corpus.shared)}
              onClick={() => void act(() => corpusApi.update(id, { shared: !corpus.shared }))}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${corpus.shared ? "bg-blue" : "bg-raised border border-subtle"}`}>
              <span className={`absolute left-0 top-1/2 size-5 -translate-y-1/2 rounded-full bg-surface elev-1 transition-transform ${corpus.shared ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </Card>
        </section>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {confirm === "all" ? (
            <span role="alertdialog" aria-label={`Delete ${corpus.name}?`} className="flex flex-wrap items-center gap-2">
              <span className="t-small text-fg2">{corpus.lessons ? `${corpus.lessons} lesson${corpus.lessons === 1 ? " uses" : "s use"} this and will need another script source for new videos. ` : ""}Delete it and its files? This can&apos;t be undone.</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirm(null)}>Cancel</Button>
              <Button variant="destructive-solid" disabled={busy} onClick={() => { setBusy(true); corpusApi.remove(id).then(() => router.push("/textbooks"), (e) => { setError(message(e)); setBusy(false); setConfirm(null); }); }}>Delete</Button>
            </span>
          ) : <Button variant="destructive" onClick={() => setConfirm("all")}><Trash2 size={16} aria-hidden />Delete material</Button>}
        </div>
      </>}
    </div>
  );
}

function FileCard({ corpusId, file: f, sections, mine, busy, confirming, onConfirm, onRetry, onRemove }: {
  corpusId: string; file: CorpusFile; sections: CorpusSection[]; mine: boolean; busy: boolean; confirming: boolean; onConfirm: (on: boolean) => void; onRetry: () => void; onRemove: () => void;
}) {
  const active = (f.status === "queued" || f.status === "reading") && !f.stuck;
  return (
    <Card className="p-4 grid gap-3">
      <div className="flex items-center gap-3">
        <FileText size={20} strokeWidth={1.75} className="shrink-0 text-fg2" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{f.name}</p>
          <p className="t-small text-fg2">
            {f.status === "ready" ? <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-teal" aria-hidden />{f.kind === "pdf" ? `${f.pages} page${f.pages === 1 ? "" : "s"}, ` : ""}{sections.length} section{sections.length === 1 ? "" : "s"}</span>
              : active ? <span className="inline-flex items-center gap-1.5"><Loader2 size={14} className="animate-spin text-blue" aria-hidden />{f.status === "queued" ? "Waiting to be read" : f.pages ? `Read ${f.pagesRead} of ${f.pages} pages` : "Opening the file"}</span>
              : <span className="inline-flex items-start gap-1.5 text-yellow"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />{f.error ?? "Reading stopped. Try again to carry on from there."}</span>}
          </p>
        </div>
        {mine && (f.status === "failed" || f.stuck) && <Button variant="secondary" disabled={busy} onClick={onRetry}><RotateCcw size={15} aria-hidden />Try again</Button>}
        {mine && <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onConfirm(true)} className="size-11 md:size-9 grid shrink-0 place-items-center rounded-full text-fg2 hover:bg-raised hover:text-red"><Trash2 size={16} aria-hidden /></button>}
      </div>
      {active && f.pages ? <div role="progressbar" aria-label={`Reading ${f.name}`} aria-valuemin={0} aria-valuemax={f.pages} aria-valuenow={f.pagesRead} className="h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-blue transition-[width]" style={{ width: `${(f.pagesRead / f.pages) * 100}%` }} /></div> : null}
      {confirming && (
        <div role="alertdialog" aria-label={`Remove ${f.name}?`} className="flex flex-wrap items-center gap-2 rounded-[16px] bg-raised p-3 t-small">
          <span className="min-w-48 flex-1">Remove this file? New lessons won&apos;t use its pages. Finished videos stay.</span>
          <Button variant="secondary" autoFocus onClick={() => onConfirm(false)}>Cancel</Button>
          <Button variant="destructive-solid" disabled={busy} onClick={onRemove}>Remove</Button>
        </div>
      )}
      {sections.length > 0 && (
        <details className="group">
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 t-small font-medium text-blue"><ChevronRight size={15} className="transition-transform group-open:rotate-90" aria-hidden />Contents</summary>
          <SectionOutline sections={sections} corpusId={corpusId} />
        </details>
      )}
    </Card>
  );
}

function SectionOutline({ sections, corpusId }: { sections: CorpusSection[]; corpusId: string }) {
  const groups: { title?: string; rows: CorpusSection[] }[] = [];
  for (const section of sections) {
    const topic = /^\d+(?:\.\d+)+\s+\S/.test(section.heading);
    if (!groups.length || topic) groups.push({ title: topic ? section.heading : undefined, rows: [] });
    groups[groups.length - 1].rows.push(section);
  }
  return <div className="grid min-w-0 gap-3">{groups.map(({ title, rows }) => {
    const list = <ul className="divide-y divide-[var(--border-subtle)]">{rows.map((s) =>
      <SectionRow key={s.id} corpusId={corpusId} section={s} label={title && s === rows[0] && rows.length > 1 ? "Overview" : s.heading} />
    )}</ul>;
    return title && rows.length > 1 ? (
      <details key={rows[0].id} className="group/topic min-w-0 rounded-xl border border-subtle">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-raised px-4 py-3 font-semibold">
          <ChevronRight size={16} className="shrink-0 group-open/topic:rotate-90" aria-hidden />
          <span className="flex-1">{title}</span><span className="t-caption text-fg2">{rows.length} sections</span>
        </summary>
        <div className="px-3 sm:px-5">{list}</div>
      </details>
    ) : <div key={rows[0].id}>{list}</div>;
  })}</div>;
}

function SectionBody({ text, kind }: { text: string; kind: CorpusSection["kind"] }) {
  // Apply breaks only to prose so multiline formulas stay intact.
  const formatted = text.split(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g).map((part, index) => {
    if (index % 2) return part;
    let prose = part.replace(/[ \t]+(?=\((?:[ivx]+|[a-h])\)\s)/g, "\n");
    if (kind === "exercise") prose = prose.replace(/[ \t]+(?=\d+\.\s+[A-Z])/g, "\n\n");
    if (kind === "example") prose = prose.replace(/(^|\s)Solution\b[:.]?[ \t]*/g, "\n\nSolution\n");
    return prose;
  }).join("").trim();
  return <div className="mb-3 mt-2 min-w-0 [contain:inline-size] overflow-x-auto border-l-2 border-subtle py-2 pl-4 text-base leading-7 whitespace-pre-line">
    <MathText text={formatted} />
  </div>;
}

function SectionRow({ corpusId, section: s, label }: { corpusId: string; label: string; section: CorpusSection }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const toggle = () => {
    setOpen(!open);
    if (!open && text === null) { setError(""); corpusApi.section(corpusId, s.id).then((r) => setText(r.text), (e) => setError(message(e))); }
  };
  return (
    <li className="py-2">
      <button type="button" aria-expanded={open} onClick={toggle} className="flex min-h-9 w-full flex-wrap items-center gap-x-2 gap-y-1 text-left t-small hover:text-blue">
        <ChevronRight size={14} aria-hidden className={open ? "shrink-0 rotate-90 text-blue" : "shrink-0 text-fg3"} />
        <span className="min-w-0 flex-1 font-medium">{label}</span>
        <span className="rounded-full bg-chip px-2 py-0.5 t-caption text-on-chip">{KIND[s.kind]}</span>
        {pageLabel(s) && <span className="t-caption text-fg3">{pageLabel(s)}</span>}
      </button>
      {open && (error ? <p role="alert" className="t-small text-red">{error}</p>
        : text === null ? <p className="t-small text-fg2">Loading…</p>
        : <SectionBody text={text} kind={s.kind} />)}
    </li>
  );
}

function StyleEditor({ corpus, onChange }: { corpus: CorpusDetail; onChange: (c: CorpusDetail) => void }) {
  const [draft, setDraft] = useState<Partial<CorpusStyle>>({}); // only what the teacher has typed, so a newly detected style still shows
  const [editingField, setEditingField] = useState<StyleField | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: boolean }>({});
  const style = { ...corpus.style, ...draft };
  const dirty = STYLE_FIELDS.some((f) => style[f.id] !== corpus.style[f.id]);
  const set = (patch: Partial<CorpusStyle>) => { setDraft({ ...draft, ...patch }); setState({}); };
  const run = async (patch: Parameters<typeof corpusApi.update>[1]) => {
    setState({ busy: true });
    try { onChange(await corpusApi.update(corpus.id, patch)); if (patch.style) { setDraft({}); setEditingField(null); } setState({ saved: !!patch.style }); }
    catch (e) { setState({ error: message(e) }); }
  };
  const detected = corpus.styleDetected;
  const pending = corpus.styleStatus === "pending" && corpus.status === "reading";
  if (corpus.styleStatus === "none" && !STYLE_FIELDS.some((f) => corpus.style[f.id]) && corpus.status !== "ready") {
    return (
      <section aria-labelledby="style-heading" className="grid gap-2">
        <h2 id="style-heading" className="t-h2">Teaching style</h2>
        <p className="t-small text-fg2">Once the files are read, how they explain things appears here for you to check and edit.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="style-heading" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="style-heading" className="t-h2">Teaching style</h2>
          <p className="t-small text-fg2">{pending ? "Working out how this material explains things…" : corpus.mine ? "Picked up from the pages. Edit anything, and new lessons follow your version." : "How lessons from this material are written."}</p>
        </div>
        {pending && <Loader2 size={18} className="animate-spin text-blue" aria-hidden />}
        {corpus.mine && corpus.status === "ready" && <Button variant="ghost" disabled={state.busy} onClick={() => void run({ detectStyle: true })}><RotateCcw size={15} aria-hidden />Detect again</Button>}
      </div>
      {corpus.styleStatus === "failed" && <p className="flex items-center gap-1.5 t-small text-yellow"><AlertTriangle size={14} aria-hidden />We couldn&apos;t work out the style. Detect it again, or describe it yourself.</p>}
      <Card className="p-5 grid gap-4">
        {STYLE_FIELDS.filter((f) => corpus.mine || style[f.id]).map((f) => {
          const value = style[f.id];
          const hasMath = /\$[^$]+\$/.test(value);
          const editing = editingField === f.id;
          const preview = hasMath && !editing;
          return <div key={f.id} className="grid min-w-0 gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <label id={`style-label-${f.id}`} htmlFor={corpus.mine && !preview ? `style-${f.id}` : undefined} className="t-small font-medium">{f.label}</label>
              {corpus.mine && <div className="flex gap-3">
                {detected?.[f.id] && value !== detected[f.id] && <button type="button" onClick={() => set({ [f.id]: detected[f.id] })} className="min-h-6 t-caption text-blue hover:underline">Reset to detected</button>}
                {hasMath && <button type="button" aria-label={`${editing ? "Finish editing" : "Edit"} ${f.label}`} onClick={() => setEditingField(editing ? null : f.id)} className="min-h-6 t-caption text-blue hover:underline">{editing ? "Done" : "Edit"}</button>}
              </div>}
            </div>
            {!corpus.mine || preview
              ? <div role="group" aria-labelledby={`style-label-${f.id}`} className={`overflow-x-auto whitespace-pre-wrap break-words t-small [&_.katex]:text-[1em] ${corpus.mine ? "rounded-[8px] border border-subtle bg-surface px-3 py-2" : "text-fg2"}`}>
                {hasMath ? <MathText text={value} /> : value}
              </div>
              : <textarea id={`style-${f.id}`} rows={f.id === "notes" ? 2 : 3} maxLength={1500} value={value} placeholder={f.hint} autoFocus={editing} onFocus={() => setEditingField(f.id)} onChange={(e) => set({ [f.id]: e.target.value })} className="w-full rounded-[8px] border border-subtle bg-surface px-3 py-2 t-small placeholder:text-fg3" />}
          </div>;
        })}
        {corpus.mine && (
          <div className="flex flex-wrap items-center justify-end gap-3" aria-live="polite">
            {state.error && <span role="alert" className="t-small text-red">{state.error}</span>}
            {state.saved && !dirty && <span className="inline-flex items-center gap-1 t-small text-teal"><Check size={14} aria-hidden />Style saved</span>}
            {dirty && <Button variant="ghost" onClick={() => setDraft({})}>Discard changes</Button>}
            <Button variant="secondary" disabled={!dirty || state.busy} onClick={() => void run({ style })}>{state.busy ? "Saving…" : "Save style"}</Button>
          </div>
        )}
      </Card>
    </section>
  );
}

function Details({ corpus, onChange }: { corpus: CorpusDetail; onChange: (c: CorpusDetail) => void }) {
  const saved: CorpusDetails = { name: corpus.name, board: corpus.board, grade: corpus.grade, subject: corpus.subject };
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  return (
    <section aria-labelledby="details-heading" className="grid gap-3">
      <h2 id="details-heading" className="t-h2">Details</h2>
      <Card className="p-5 grid gap-4">
        <CorpusFields value={value} onChange={setValue} disabled={busy} />
        <div className="flex items-center justify-end gap-3">
          {error && <span role="alert" className="t-small text-red">{error}</span>}
          <Button variant="secondary" disabled={!dirty || busy || !value.name.trim()} onClick={() => { setBusy(true); setError(""); corpusApi.update(corpus.id, value).then((c) => { onChange(c); setValue({ name: c.name, board: c.board, grade: c.grade, subject: c.subject }); }, (e) => setError(message(e))).finally(() => setBusy(false)); }}>{busy ? "Saving…" : "Save details"}</Button>
        </div>
      </Card>
    </section>
  );
}
