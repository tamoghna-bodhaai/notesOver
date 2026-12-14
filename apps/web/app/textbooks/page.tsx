"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, BookOpen, Loader2, Plus } from "lucide-react";
import { Button, ButtonLink, EmptyState, PageHeader, timeAgo, usePageTitle } from "@/components/ui";
import { materialHref, type CorpusSummary } from "@/lib/corpus";
import { corpusApi, useCorpora } from "@/lib/corpusClient";
import { corpusScope } from "@/lib/labels";

export default function TextbooksPage() {
  usePageTitle("Textbooks & notes");
  const { corpora, error, reload } = useCorpora();
  const mine = corpora?.filter((c) => c.mine) ?? [];
  const school = corpora?.filter((c) => !c.mine) ?? [];
  return (
    <div className="max-w-5xl mx-auto pb-16">
      <PageHeader
        title="Textbooks & notes"
        subtitle="Create a lesson directly from the topics in an uploaded chapter or your notes."
        action={corpora?.length ? <ButtonLink href="/textbooks/new" className="shrink-0 whitespace-nowrap"><Plus size={16} aria-hidden />Add material</ButtonLink> : undefined}
      />
      {error && !corpora ? (
        <div role="alert" className="flex items-center gap-3 t-small text-red">{error}<Button variant="secondary" onClick={reload}>Try again</Button></div>
      ) : !corpora ? (
        <ul className="grid gap-3 sm:grid-cols-2" aria-busy="true" aria-label="Loading textbooks and notes">
          {Array.from({ length: 4 }, (_, i) => <li key={i} className="h-24 rounded-[20px] bg-raised animate-pulse" />)}
        </ul>
      ) : !corpora.length ? (
        <EmptyState
          title="No textbooks or notes yet"
          body="Add the chapters you teach from, or your own notes. We'll read them and pick up how they explain things, and you can adjust that. Lessons stay AI generated unless you choose a material."
          cta={<ButtonLink href="/textbooks/new"><Plus size={16} aria-hidden />Add material</ButtonLink>}
        />
      ) : (
        <div className="grid gap-8">
          {mine.length > 0 && <Group title="Yours" items={mine} reload={reload} />}
          {school.length > 0 && <Group title="Shared by your school" items={school} />}
        </div>
      )}
    </div>
  );
}

function Group({ title, items, reload }: { title: string; items: CorpusSummary[]; reload?: () => void }) {
  const [draft, setDraft] = useState<{id: string; name: string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section aria-label={title}>
      <h2 className="t-h2 mb-3">{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((c) => (
          <li key={c.id} className="relative">
            {draft?.id === c.id ? <form className="grid gap-2 rounded-[20px] border border-subtle bg-surface p-4" onSubmit={async e => {
              e.preventDefault();
              if (!draft.name.trim() || busy) return;
              setBusy(true);
              try {
                await corpusApi.update(c.id, { name: draft.name.trim() });
                reload?.();
                setDraft(null);
              } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
              finally { setBusy(false); }
            }}>
              <label className="t-small">Material name
                <input autoFocus className="mt-1 block w-full rounded-lg border border-subtle px-3 py-2" maxLength={120} value={draft.name} onChange={e => setDraft({id:c.id, name:e.target.value})} />
              </label>
              {error && <span role="alert" className="t-small text-red">{error}</span>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={busy || !draft.name.trim()}>{busy ? "Saving…" : "Save name"}</Button>
              </div>
            </form> : <><Link href={`/textbooks/${c.id}`} className="group flex h-full items-start gap-3 rounded-[20px] border border-subtle bg-surface px-4 pt-4 pb-12 elev-1 transition-colors hover:border-blue/40">
              <BookOpen size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-fg2" aria-hidden />
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="truncate font-medium group-hover:text-blue">{c.name}</span>
                <span className="t-small text-fg2">{[corpusScope(c), c.pages ? `${c.pages} page${c.pages === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || "Any class and subject"}</span>
                <span className="flex flex-wrap items-center gap-2 t-caption text-fg3">
                  {c.status === "reading" && <span className="inline-flex items-center gap-1 text-blue"><Loader2 size={12} className="animate-spin" aria-hidden />Reading</span>}
                  {c.status === "empty" && <span>Nothing to write from yet</span>}
                  {c.failed > 0 && c.mine && <span className="inline-flex items-center gap-1 text-yellow"><AlertTriangle size={12} aria-hidden />{c.failed} file{c.failed === 1 ? "" : "s"} not read</span>}
                  {c.shared && c.mine && <span className="rounded-full bg-chip px-2 py-0.5 text-on-chip">Shared with school</span>}
                  {!c.mine && c.owner && <span>From {c.owner}</span>}
                  <span>Updated {timeAgo(c.updatedAt)}</span>
                </span>
              </span>
            </Link>
            <div className="absolute bottom-3 left-12 flex gap-5 t-small text-blue">
              {c.status === "ready" && <Link className="hover:underline" href={materialHref(c)}>Create lesson</Link>}
              {c.mine && <button type="button" disabled={busy} className="hover:underline" onClick={() => { setDraft({id:c.id, name:c.name}); setError(""); }}>Rename</button>}
            </div></>}
          </li>
        ))}
      </ul>
    </section>
  );
}
