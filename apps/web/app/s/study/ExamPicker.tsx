"use client";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import { MAX_STUDENT_EXAMS, popularStudentExams, slug, studentExams } from "@/lib/study";

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Type or browse to pick exams. `first` is the question asked once, when the student opens Study for the first time. */
export function ExamPicker({ current, first, onClose }: { current: string[]; first?: boolean; onClose?: () => void }) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(current);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const full = picked.length >= MAX_STUDENT_EXAMS;

  const options = useMemo(() => {
    const q = normalize(query);
    if (q) return studentExams.filter((e) => normalize(e.name).includes(q) || normalize(e.group).includes(q)).map((e) => ({ ...e, heading: e.group }));
    const popular = popularStudentExams.map((n) => ({ ...studentExams.find((e) => e.name === n)!, heading: "Popular" }));
    return [...popular, ...studentExams.filter((e) => !popularStudentExams.includes(e.name)).map((e) => ({ ...e, heading: e.group }))];
  }, [query]);

  function toggle(name: string) {
    setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : p.length < MAX_STUDENT_EXAMS ? [...p, name] : p));
    setQuery(""); setActive(0);
    input.current?.focus();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") { if (open) { e.preventDefault(); setOpen(false); } return; }
    if (e.key === "Enter") { e.preventDefault(); if (open && options[active]) toggle(options[active].name); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!open) return setOpen(true);
    const next = options.length ? (active + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length : 0;
    setActive(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
  }
  async function save(exams: string[]) {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/student/exams", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exams }) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error);
      const added = exams.find((e) => !current.includes(e));
      onClose?.();
      if (added) router.push(`/s/study?track=${slug(added)}`);
      router.refresh();
    } catch (e) { setError((e instanceof Error && e.message) || "Couldn’t save your exams. Try again."); setBusy(false); }
  }

  return (
    <section aria-labelledby={`${id}-h`} className="rounded-[20px] border border-subtle bg-surface p-4 sm:p-6">
      <h2 id={`${id}-h`} className="t-h2">{first ? "Are you preparing for a competitive exam?" : "Your exams"}</h2>
      <p className="mt-1 t-small text-fg2">{first ? "Each exam gets its own syllabus and progress, next to your school syllabus. You can change this any time." : `Pick up to ${MAX_STUDENT_EXAMS}. Removing an exam keeps your progress in case you add it back.`}</p>
      {picked.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Chosen exams">
          {picked.map((name) => (
            <li key={name}><button type="button" onClick={() => setPicked((p) => p.filter((x) => x !== name))} aria-label={`Remove ${name}`}
              className="inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded-full bg-chip px-3.5 t-small font-medium text-on-chip">{name}<X size={14} aria-hidden /></button></li>
          ))}
        </ul>
      )}
      <div className="relative mt-4 max-w-xl" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
        <Search size={18} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-3 top-[22px] -translate-y-1/2 text-fg3" />
        <input ref={input} role="combobox" aria-label="Search exams" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined} autoComplete="off" value={query}
          placeholder="Type an exam, like NEET or JEE" onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKeyDown}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          className="h-11 w-full rounded-[8px] border border-subtle bg-canvas pl-10 pr-3 text-fg placeholder:text-fg3" />
        {open && (
          <ul id={`${id}-list`} role="listbox" aria-label="Exams" aria-multiselectable className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-[16px] border border-subtle bg-surface p-1 elev-2">
            {options.map((e, i) => {
              const on = picked.includes(e.name);
              const disabled = full && !on;
              return [
                i === 0 || options[i - 1].heading !== e.heading ? <li key={`h-${e.heading}-${i}`} role="presentation" className="px-3 pb-1 pt-2 t-caption text-fg3">{e.heading}</li> : null,
                <li key={e.name} id={`${id}-${i}`} role="option" aria-selected={on} aria-disabled={disabled} onMouseEnter={() => setActive(i)}
                  onMouseDown={(ev) => ev.preventDefault()} onClick={() => !disabled && toggle(e.name)}
                  className={`flex min-h-11 md:min-h-9 cursor-pointer items-center justify-between gap-3 rounded-[8px] px-3 t-small ${i === active ? "bg-raised" : ""} ${disabled ? "text-fg3" : "text-fg"}`}>
                  {e.name}{on && <Check size={16} className="text-blue" aria-hidden />}
                </li>,
              ];
            })}
            {!options.length && <li role="presentation" className="px-3 py-2.5 t-small text-fg2">Nothing matches “{query.trim()}”. Try a shorter name.</li>}
          </ul>
        )}
      </div>
      {full && <p className="mt-2 t-small text-fg2">You’ve picked {MAX_STUDENT_EXAMS}. Remove one to add another.</p>}
      {error && <p role="alert" className="mt-3 t-small text-red">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" disabled={busy || (first && !picked.length)} onClick={() => void save(picked)}>{busy ? "Saving…" : first ? "Add to Study" : "Save"}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => (first ? void save([]) : onClose?.())}>{first ? "Not preparing for one" : "Cancel"}</Button>
      </div>
    </section>
  );
}
