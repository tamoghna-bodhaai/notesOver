"use client";
import { useEffect, useRef, useState } from "react";
import { BookOpen, GraduationCap } from "lucide-react";
import { signOut } from "@/components/AppShell";
import { postProfile, ProfileFields, StudentId } from "@/components/ProfileFields";
import { BrandTile, Wordmark } from "@/components/Logo";
import { Button, useDialog } from "@/components/ui";
import { parseProfileGrades, type ProfileRole } from "@/lib/profile";
import { STUDENT_HOME } from "@/lib/studentLinks";

const ROLES = [
  { id: "teacher", Icon: GraduationCap, title: "I’m a teacher", body: "Build video lessons from your syllabus and share them with students." },
  { id: "student", Icon: BookOpen, title: "I’m a student", body: "Get any question explained in a short video, and open lessons from your teachers." },
] as const;

/** Teacher or student → board and class → (students) their ID. Can't be dismissed: the app is set up from these answers. */
export function ProfileDialog({ next, name: initialName, locked, board: initialBoard, grades: initialGrades }: {
  next: string | null; name: string; locked: ProfileRole | null; board: string; grades: number[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [role, setRole] = useState<ProfileRole | null>(locked);
  const [step, setStep] = useState<"role" | "class" | "id">(locked ? "class" : "role");
  const [name, setName] = useState(initialName);
  const [board, setBoard] = useState(initialBoard);
  const [classText, setClassText] = useState(initialGrades.join(", "));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const student = role === "student";
  const grades = parseProfileGrades(classText, student);
  useDialog(ref, true, () => {});
  useEffect(() => { heading.current?.focus(); }, [step]);

  const enter = () => {
    const inStudentArea = !!next && (next === STUDENT_HOME || next.startsWith(`${STUDENT_HOME}/`));
    window.location.assign(student ? (inStudentArea ? next! : STUDENT_HOME) : (next && !inStudentArea ? next : "/app"));
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !grades.length) return;
    setBusy(true); setError(null);
    const r = await postProfile({ role, name, board, grades });
    if ("error" in r) { setError(r.error); setBusy(false); return; }
    if (!r.studentCode) return enter();
    setCode(r.studentCode); setBusy(false); setStep("id");
  }

  const title = step === "role" ? "Who’s using xplAIn?" : step === "id" ? "You’re all set" : student ? "Which class are you in?" : "What do you teach?";
  return (
    <div className="min-h-dvh grid place-items-center bg-canvas px-4 py-8">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="w-full max-w-[520px] rounded-[20px] border border-subtle bg-surface p-5 sm:p-8 elev-2">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2"><BrandTile size={28} /><Wordmark className="text-[15px]" /></span>
          {step !== "id" && <button type="button" onClick={() => void signOut()} className="min-h-11 px-2 t-small text-fg2 hover:text-fg hover:underline underline-offset-4">Sign out</button>}
        </div>
        <h1 id="welcome-title" ref={heading} tabIndex={-1} data-autofocus className="t-h1 mt-5 outline-none!">{title}</h1>

        {step === "role" && (
          <form className="mt-5" onSubmit={(e) => { e.preventDefault(); if (role) { if (student && classText.includes(",")) setClassText(""); setStep("class"); } }}>
            <fieldset className="grid gap-3">
              <legend className="sr-only">I am a</legend>
              {ROLES.map(({ id, Icon, title, body }) => (
                <label key={id} className={`flex cursor-pointer items-start gap-4 rounded-[16px] border p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue ${role === id ? "border-blue bg-blue/10" : "border-subtle hover:border-fg3"}`}>
                  <input type="radio" name="role" checked={role === id} onChange={() => setRole(id)} className="sr-only" />
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-on-chip"><Icon size={20} strokeWidth={1.75} aria-hidden /></span>
                  <span><span className="block font-medium">{title}</span><span className="mt-0.5 block t-small text-fg2">{body}</span></span>
                </label>
              ))}
            </fieldset>
            <Button type="submit" disabled={!role} className="mt-6 w-full">Continue</Button>
          </form>
        )}

        {step === "class" && (
          <form className="mt-5 grid gap-5" onSubmit={save}>
            <div>
              <label htmlFor="welcome-name" className="t-small font-medium">Your name</label>
              <input id="welcome-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" required
                className="mt-2 h-11 w-full rounded-[8px] border border-subtle bg-canvas px-3 text-fg" />
            </div>
            <ProfileFields student={student} board={board} classText={classText} onBoard={setBoard} onClassText={setClassText} />
            {error && <p role="alert" className="t-small text-red">{error}</p>}
            <div className="flex gap-2">
              {!locked && <Button type="button" variant="secondary" onClick={() => { setError(null); setStep("role"); }}>Back</Button>}
              <Button type="submit" className="flex-1" disabled={busy || !name.trim() || !board || !grades.length}>{busy ? "Saving…" : student ? "Continue" : "Start teaching"}</Button>
            </div>
          </form>
        )}

        {step === "id" && (
          <div className="mt-2">
            <p className="text-fg2">This is your student ID. Give it to your teacher and they can add you to their class. You’ll find it again under Account.</p>
            <div className="mt-5"><StudentId code={code} /></div>
            <Button onClick={enter} className="mt-6 w-full">Start learning</Button>
          </div>
        )}
      </div>
    </div>
  );
}
