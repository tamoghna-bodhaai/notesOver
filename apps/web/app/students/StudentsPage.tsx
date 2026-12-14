"use client";
import { useEffect, useState } from "react";
import { Button, Card, PageHeader, timeAgo } from "@/components/ui";
import { boardLabel } from "@/lib/labels";
import type { EnrollResult, RosterRow } from "@/lib/server/enrollments";

const OUTCOME: Record<EnrollResult["result"], string> = {
  sent: "Request sent", already: "Already on your list", pending: "Waiting for the student to accept",
  declined: "Declined your last request. You can ask again after 7 days.", unknown: "No student has this ID. Check it with them.", invalid: "Not a student ID. It looks like XP-7K4M-9QTD.",
};

export const classLabel = (s: { board: string | null; grade: number | null }) =>
  s.grade ? `${s.board && s.board !== "other" ? `${boardLabel(s.board)} ` : ""}Class ${s.grade}` : "Class not set";

async function call<T>(method: string, body?: object): Promise<T> {
  const res = await fetch("/api/students", { method, cache: "no-store", ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
  const j = await res?.json().catch(() => null);
  if (!res?.ok) throw new Error(j?.error ?? "Couldn’t reach the server. Check your connection and try again.");
  return j as T;
}

/** The teacher's one student list: add by student ID, then assign lessons from each lesson's Sharing section. */
export function StudentsPage() {
  const [students, setStudents] = useState<RosterRow[] | null>(null);
  const [ids, setIds] = useState("");
  const [results, setResults] = useState<EnrollResult[]>([]);
  const [filter, setFilter] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    call<{ students: RosterRow[] }>("GET").then((d) => { if (live) setStudents(d.students); }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [tick]);
  // A student may accept while this page is open in another tab.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") setTick((n) => n + 1); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); setTick((n) => n + 1); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const codes = ids.split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean);
    if (!codes.length) return;
    setResults([]);
    void act(async () => {
      const r = (await call<{ results: EnrollResult[] }>("POST", { codes })).results;
      setResults(r);
      // Leave only the IDs that need fixing.
      setIds(r.filter((x) => x.result === "invalid" || x.result === "unknown").map((x) => x.code).join("\n"));
    });
  };
  const remove = (id: string) => act(async () => { await call("DELETE", { studentId: id }); setConfirm(null); });

  const active = (students ?? []).filter((s) => s.status === "active");
  const waiting = (students ?? []).filter((s) => s.status === "pending");
  const classes = [...new Set(active.map(classLabel))].sort();
  const shown = active.filter((s) => !filter || classLabel(s) === filter);

  return (
    <div className="mx-auto w-full max-w-[920px] pb-12">
      <PageHeader title="Students" />
      <Card className="p-5 sm:p-6">
        <form onSubmit={add}>
          <label htmlFor="student-ids" className="t-h2">Add students</label>
          <p id="student-ids-hint" className="mt-1 t-small text-fg2">Type a student ID, or paste a list with one on each line. Students find theirs on their Account page. They join your list once they accept.</p>
          <div className="mt-3 flex flex-wrap items-start gap-3">
            <textarea id="student-ids" aria-describedby="student-ids-hint" value={ids} onChange={(e) => setIds(e.target.value)} rows={Math.min(6, Math.max(1, ids.split("\n").length))} placeholder="XP-7K4M-9QTD" spellCheck={false} autoCapitalize="characters"
              className="min-h-11 min-w-56 flex-1 rounded-[10px] border border-subtle bg-canvas px-3 py-2.5 font-mono text-fg" />
            <Button type="submit" variant="secondary" className="md:h-11" disabled={busy || !ids.trim()}>Send request</Button>
          </div>
        </form>
        <ul role="status" className="mt-3 grid gap-1 t-small empty:hidden">
          {results.map((r) => <li key={r.code}><span className="font-mono">{r.code}</span> <span className={r.result === "sent" ? "text-teal" : "text-fg2"}>{OUTCOME[r.result]}</span></li>)}
        </ul>
      </Card>
      {error && <p role="alert" className="mt-3 t-small text-red">{error} {!students && <button type="button" className="underline" onClick={() => { setError(null); setTick((n) => n + 1); }}>Try again</button>}</p>}

      {waiting.length > 0 && (
        <section aria-labelledby="waiting-h" className="mt-8">
          <h2 id="waiting-h" className="t-h2">Waiting for an answer ({waiting.length})</h2>
          <ul className="mt-3 divide-y divide-subtle rounded-[20px] border border-subtle bg-surface elev-1">
            {waiting.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 sm:px-5">
                <span className="font-mono">{s.code}</span>
                <span className="flex-1 t-small text-fg2">Asked {timeAgo(Date.parse(s.requestedAt))}</span>
                <Button variant="ghost" disabled={busy} aria-label={`Withdraw request to ${s.code}`} onClick={() => void remove(s.id)}>Withdraw</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="list-h" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="list-h" className="t-h2">Your students{active.length ? ` (${active.length})` : ""}</h2>
          {classes.length > 1 && (
            <select aria-label="Filter by class and board" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-11 rounded-[10px] border border-subtle bg-surface px-3 t-small md:h-9">
              <option value="">All classes</option>
              {classes.map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
        </div>
        {!students ? !error && <p role="status" className="mt-3 t-small text-fg2">Loading your students…</p>
          : !active.length ? <p className="mt-3 text-fg2">No students yet. Add one above, or send a personal invite link from a lesson’s Sharing section.</p>
          : (
            <ul className="mt-3 divide-y divide-subtle rounded-[20px] border border-subtle bg-surface elev-1">
              {shown.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <div className="min-w-48 flex-1">
                    <p className="font-medium break-words">{s.name ?? "Student"}</p>
                    <p className="t-small text-fg2">{[classLabel(s), `${s.lessons} lesson${s.lessons === 1 ? "" : "s"} from you`, s.lastSeenAt && `Last here ${timeAgo(Date.parse(s.lastSeenAt))}`].filter(Boolean).join(" · ")}</p>
                  </div>
                  {confirm === s.id ? (
                    <div role="alertdialog" aria-label={`Remove ${s.name}?`} className="flex flex-wrap items-center gap-2">
                      <span className="t-small text-fg2">Lessons you assigned will leave their account.</span>
                      <Button variant="secondary" autoFocus disabled={busy} onClick={() => setConfirm(null)}>Cancel</Button>
                      <Button variant="destructive-solid" disabled={busy} onClick={() => void remove(s.id)}>Remove</Button>
                    </div>
                  ) : <Button variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => setConfirm(s.id)}>Remove</Button>}
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
