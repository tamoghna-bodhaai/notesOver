"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRight, BookOpen, UserPlus } from "lucide-react";
import { Button, Card } from "@/components/ui";

async function respond(teacherId: string, action: "accept" | "decline" | "leave") {
  const res = await fetch("/api/student/enrollments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teacherId, action }) }).catch(() => null);
  if (res?.ok) return null;
  return ((await res?.json().catch(() => null))?.error as string | undefined) ?? "Couldn’t save that. Check your connection and try again.";
}

/** Teachers asking to add this student, and lessons assigned but not opened yet. Nothing shows when there are none. */
export function FromTeachers({ requests, lessons }: { requests: { id: string; name: string }[]; lessons: { id: string; title: string; teacher: string | null; where: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const answer = async (id: string, action: "accept" | "decline") => {
    setBusy(true); setError(null);
    setError(await respond(id, action));
    setBusy(false);
    startTransition(() => router.refresh());
  };
  if (!requests.length && !lessons.length && !error) return null;
  return (
    <section aria-label="From your teachers" className="mb-8 grid gap-3">
      {requests.map((t) => (
        <Card key={t.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-on-chip"><UserPlus size={18} aria-hidden /></span>
          <div className="min-w-56 flex-1">
            <h2 className="font-medium break-words">{t.name} wants to add you as a student</h2>
            <p className="mt-0.5 t-small text-fg2">If you accept, they can assign you lessons. They and their school’s admins will see your name, contact details and progress. Only accept a teacher you know.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={busy || refreshing} aria-label={`Decline ${t.name}`} onClick={() => void answer(t.id, "decline")}>Decline</Button>
            <Button variant="secondary" disabled={busy || refreshing} aria-label={`Accept ${t.name}`} onClick={() => void answer(t.id, "accept")}>Accept</Button>
          </div>
        </Card>
      ))}
      {error && <p role="alert" className="t-small text-red">{error}</p>}
      {lessons.slice(0, 3).map((l) => (
        <Link key={l.id} href={`/s/lessons/${l.id}`} className="flex items-center gap-4 rounded-[20px] border border-blue/40 bg-surface p-4 elev-1 hover:border-blue sm:p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-on-chip"><BookOpen size={18} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block t-caption font-medium"><span className="marker">New lesson</span></span>
            <span className="block truncate font-medium">{l.title}</span>
            <span className="block truncate t-small text-fg2">{[l.teacher, l.where].filter(Boolean).join(" · ")}</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-fg3" aria-hidden />
        </Link>
      ))}
      {lessons.length > 3 && <Link href="/s/lessons" className="t-small font-medium text-blue hover:underline underline-offset-4">See all {lessons.length} new lessons</Link>}
    </section>
  );
}

/** Teachers this student is with, on the account page. */
export function TeacherList({ teachers }: { teachers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!teachers.length) return <p className="mt-2 t-small text-fg2">You haven’t joined a teacher yet. Give them your student ID and they can add you.</p>;
  return (
    <>
      <ul className="mt-3 divide-y divide-subtle">
        {teachers.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span className="font-medium">{t.name}</span>
            {confirm === t.id ? (
              <span role="alertdialog" aria-label={`Leave ${t.name}?`} className="flex flex-wrap items-center gap-2">
                <span className="t-small text-fg2">Lessons they assigned will be removed.</span>
                <Button variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>Cancel</Button>
                <Button variant="destructive-solid" disabled={busy} onClick={async () => {
                  setBusy(true);
                  setError(await respond(t.id, "leave"));
                  setBusy(false); setConfirm(null); router.refresh();
                }}>Leave</Button>
              </span>
            ) : <Button variant="ghost" aria-label={`Leave ${t.name}`} onClick={() => setConfirm(t.id)}>Leave</Button>}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 t-small text-red">{error}</p>}
    </>
  );
}
