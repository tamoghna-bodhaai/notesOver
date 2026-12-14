"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { classLabel } from "@/app/students/StudentsPage";
import { progressLabel, type InviteProgress } from "./StudentInvites";
import { Button, Card } from "./ui";

type Row = { id: string; name: string; board: string | null; grade: number | null; assigned: boolean; byLink: boolean; progress: InviteProgress | null };

async function call(url: string, body?: object): Promise<{ students: Row[] }> {
  const res = await fetch(url, { cache: "no-store", ...(body && { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
  const j = await res?.json().catch(() => null);
  if (!res?.ok) throw new Error(j?.error ?? "Couldn’t reach the server. Check your connection and try again.");
  return j;
}

/** Tick students from the teacher's list to give them this lesson. Students saved from an invite link keep it. */
export function AssignStudents({ lessonId }: { lessonId: string }) {
  const url = `/api/lessons/${lessonId}/assignments`;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let live = true;
    call(url).then((d) => { if (live) { setRows(d.students); setPicked(new Set(d.students.filter((s) => s.assigned).map((s) => s.id))); } }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [url, retry]);

  const open = (rows ?? []).filter((s) => !s.byLink);
  const all = open.length > 0 && open.every((s) => picked.has(s.id));
  const added = open.filter((s) => picked.has(s.id) && !s.assigned).length;
  const removed = open.filter((s) => !picked.has(s.id) && s.assigned).length;
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(picked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setPicked(next); setNotice("");
  };
  const save = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      await call(url, { studentIds: [...picked] });
      setNotice([added && `Assigned to ${added} student${added === 1 ? "" : "s"}.`, removed && `Removed from ${removed}.`].filter(Boolean).join(" "));
      setRetry((n) => n + 1);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const box = "size-5 shrink-0 accent-[var(--accent-blue)]";

  return (
    <Card className="mt-3 p-3">
      <details>
        <summary className="cursor-pointer font-medium">Assign to students{rows?.some((s) => s.assigned) ? ` (${rows.filter((s) => s.assigned).length})` : ""}</summary>
        {rows && !rows.length ? (
          <p className="mt-2 t-small text-fg2">Nobody is on your student list yet. <Link href="/students" className="font-medium text-blue hover:underline underline-offset-4">Add students</Link> by their student ID first.</p>
        ) : rows && (
          <>
            <p className="mt-2 t-small text-fg2">Students you tick get this lesson in their account and a notification. They see finished videos and published exercises.</p>
            {open.length > 1 && (
              <label className="mt-3 flex min-h-11 w-fit cursor-pointer items-center gap-3 t-small font-medium">
                <input type="checkbox" className={box} checked={all} onChange={() => toggle(open.map((s) => s.id), !all)} />Select all
              </label>
            )}
            <ul className="mt-1 divide-y divide-subtle border-t border-subtle">
              {rows.map((s) => (
                <li key={s.id}>
                  <label className={`flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 ${s.byLink ? "" : "cursor-pointer"}`}>
                    <input type="checkbox" className={box} disabled={s.byLink || busy} checked={picked.has(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} />
                    <span className="font-medium">{s.name}</span>
                    <span className="t-small text-fg2">{classLabel(s)}</span>
                    {s.assigned && <span className="t-small text-fg2">{progressLabel(s.progress)}</span>}
                    {s.byLink && <span className="t-small text-fg2">Saved from an invite link</span>}
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={busy || !(added || removed)} onClick={() => void save()}>{busy ? "Saving…" : removed && !added ? "Remove lesson" : "Assign lesson"}</Button>
              {removed > 0 && <p className="t-small text-fg2">{removed} student{removed === 1 ? "" : "s"} will lose this lesson. Their answers are kept.</p>}
            </div>
          </>
        )}
        {!rows && !error && <p className="mt-2 t-small text-fg2">Loading your students…</p>}
        {error && <p role="alert" className="mt-2 t-small text-red">{error} <button type="button" className="underline" onClick={() => { setError(""); setRetry((n) => n + 1); }}>Try again</button></p>}
        <p role="status" className="mt-2 t-small text-fg2 empty:hidden">{notice}</p>
      </details>
    </Card>
  );
}
