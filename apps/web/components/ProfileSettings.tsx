"use client";
import { useEffect, useState } from "react";
import { parseProfileGrades } from "@/lib/profile";
import { ProfileFields, postProfile } from "./ProfileFields";
import { Button } from "./ui";

type Profile = { role: string; name: string; board: string; grades: number[]; locked: boolean };
type ProfileDraft = Omit<Profile, "grades"> & { classText: string };

/** Name, board and classes, for both apps. The role can change only while nothing is tied to it. */
export function ProfileSettings({ study = false }: { study?: boolean }) {
  const [saved, setSaved] = useState<Profile | null>(null);
  const [p, setP] = useState<ProfileDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/profile", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then((d: Profile) => {
      if (live) {
        const { grades, ...profile } = d;
        setSaved(d);
        setP({ ...profile, classText: grades.join(", ") });
      }
    })
      .catch(() => { if (live) setError("Couldn’t load your profile. Refresh to try again."); });
    return () => { live = false; };
  }, []);

  if (!p || !saved) return <p role={error ? "alert" : "status"} className={`t-small ${error ? "text-red" : "text-fg2"}`}>{error ?? "Loading your profile…"}</p>;
  const student = p.role === "student";
  const grades = parseProfileGrades(p.classText, student);
  const change = (patch: Partial<ProfileDraft>) => { setP({ ...p, ...patch }); setStatus(null); setError(null); };
  const switching = p.role !== saved.role;
  const same = !switching && p.name.trim() === saved.name && p.board === saved.board && grades.join() === [...saved.grades].sort((a, b) => a - b).join();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!p || busy || !grades.length) return;
    setBusy(true); setError(null); setStatus(null);
    const profile = { role: p.role, name: p.name.trim(), board: p.board, grades };
    const r = await postProfile(profile);
    if ("error" in r) setError(r.error);
    else if (study && student) { window.location.assign("/s/study"); return; }
    else if (switching) { window.location.assign(student ? "/s" : "/app"); return; }
    else { setSaved({ ...profile, locked: p.locked }); setStatus("Saved."); }
    setBusy(false);
  }

  return (
    <form onSubmit={save} className="space-y-5">
      {(!study || !saved.name.trim()) && <div>
        <label htmlFor="profile-name" className="t-small font-medium">Your name</label>
        <p id="profile-name-hint" className="t-caption text-fg3">{student ? "Your teachers see this name next to your progress." : "Students see this name when you add them or assign a lesson."}</p>
        <input id="profile-name" aria-describedby="profile-name-hint" value={p.name} maxLength={80} autoComplete="name" onChange={(e) => change({ name: e.target.value })}
          className="mt-2 h-11 w-full max-w-md rounded-[10px] border border-subtle bg-canvas px-3 text-fg" />
      </div>}
      <ProfileFields student={student} board={p.board} classText={p.classText} onBoard={(board) => change({ board })} onClassText={(classText) => change({ classText })} />
      {switching && <p className="t-small text-fg2">Saving changes this to a {p.role} account.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={busy || same || !p.name.trim() || !p.board || !grades.length}>{busy ? "Saving…" : study ? "Save and return to Study" : "Save"}</Button>
        {!study && !saved.locked && (
          <Button variant="ghost" type="button" disabled={busy} onClick={() => change({ role: student ? "teacher" : "student", classText: student ? p.classText : p.classText.split(",", 1)[0].trim() })}>
            {switching ? `Stay a ${saved.role}` : student ? "I’m a teacher" : "I’m a student"}
          </Button>
        )}
        <p role="status" className="t-small text-fg2">{status}</p>
      </div>
      {error && <p role="alert" className="t-small text-red">{error}</p>}
    </form>
  );
}
