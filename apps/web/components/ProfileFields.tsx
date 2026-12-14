"use client";
import { useId, useState } from "react";
import { Check, Copy } from "lucide-react";
import { formatStudentCode, MAX_PROFILE_GRADE, MIN_PROFILE_GRADE, PROFILE_BOARDS } from "@/lib/profile";

function BoardChoice({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className={`inline-flex h-11 md:h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 t-small transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue ${
      checked ? "border-blue bg-blue/10 font-medium text-fg" : "border-subtle bg-surface text-fg2 hover:border-fg3 hover:text-fg"}`}>
      <input type="radio" name="board" checked={checked} onChange={onChange} className="sr-only" />
      {checked && <Check size={14} strokeWidth={2.5} className="text-blue" aria-hidden />}{children}
    </label>
  );
}

/** Board and class fields. Students enter one class, and teachers can enter several. */
export function ProfileFields({ student, board, classText, onBoard, onClassText }: {
  student: boolean; board: string; classText: string; onBoard: (b: string) => void; onClassText: (value: string) => void;
}) {
  const classId = useId();
  return (
    <>
      <fieldset>
        <legend className="t-small font-medium">Board</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PROFILE_BOARDS.map((b) => <BoardChoice key={b.id} checked={board === b.id} onChange={() => onBoard(b.id)}>{b.label}</BoardChoice>)}
        </div>
      </fieldset>
      <div>
        <label htmlFor={classId} className="t-small font-medium">{student ? "Class" : "Classes you teach"}</label>
        <input id={classId} name="grades" value={classText} onChange={(e) => onClassText(e.target.value)}
          inputMode={student ? "numeric" : undefined} aria-describedby={`${classId}-hint`} required
          className="mt-2 h-11 w-full max-w-md rounded-[8px] border border-subtle bg-canvas px-3 text-fg" />
        <p id={`${classId}-hint`} className="mt-1 t-caption text-fg2">
          {student
            ? `Enter a class number from ${MIN_PROFILE_GRADE} to ${MAX_PROFILE_GRADE}.`
            : `Enter class numbers from ${MIN_PROFILE_GRADE} to ${MAX_PROFILE_GRADE}, separated by commas.`}
        </p>
      </div>
    </>
  );
}

/** The student's ID with a copy button. Teachers type it to add them. */
export function StudentId({ code }: { code: string }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const id = formatStudentCode(code);
  const copy = async () => {
    try { await navigator.clipboard.writeText(id); setCopied("yes"); } catch { setCopied("no"); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-chip px-4 py-1.5 font-mono text-on-chip select-all">{id}</span>
      <button type="button" onClick={() => void copy()} className="inline-flex h-11 md:h-9 items-center gap-1.5 rounded-full border border-subtle bg-surface px-4 t-small font-medium hover:bg-raised">
        {copied === "yes" ? <Check size={14} className="text-teal" aria-hidden /> : <Copy size={14} aria-hidden />}{copied === "yes" ? "Copied" : "Copy ID"}
      </button>
      <span role="status" className={copied === "no" ? "t-caption text-fg2" : "sr-only"}>{copied === "yes" ? "Student ID copied" : copied === "no" ? "Select the ID and copy it." : ""}</span>
    </div>
  );
}

/** POST the profile; resolves to an error message, or null when saved. */
export async function postProfile(body: object): Promise<{ error: string } | { role: string; studentCode: string | null }> {
  const res = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => null);
  return res?.ok && j ? j : { error: j?.error ?? "Couldn’t save. Check your connection and try again." };
}
