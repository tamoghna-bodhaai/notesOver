"use client";
/** Where a lesson's scripts come from: AI generated (the default) or one of the teacher's textbooks & notes. */
import { SOURCE_MODES, type CorpusSummary, type SourceMode } from "@/lib/corpus";

export type SourceChoice = { corpusId: string; mode: SourceMode } | null;
type Scope = { board: string; grade: number; subject: string };

/** A class 10 science book suits a class 10 science lesson; "any" suits all. */
const suits = (c: CorpusSummary, s: Scope) => (!c.board || c.board === s.board) && (!c.grade || c.grade === s.grade) && (!c.subject || c.subject === s.subject);

export function ScriptSource({ value, name, corpora, scope, onChange, disabled, className }: {
  value: SourceChoice; /** Shown when the chosen material is no longer in the list. */ name?: string;
  corpora: CorpusSummary[] | null; scope: Scope; onChange: (v: SourceChoice) => void; disabled?: boolean; className: string;
}) {
  const ready = (corpora ?? []).filter((c) => c.status === "ready");
  const groups = [
    { label: "For this class and subject", items: ready.filter((c) => suits(c, scope)) },
    { label: "Other textbooks & notes", items: ready.filter((c) => !suits(c, scope)) },
  ].filter((g) => g.items.length);
  const reading = (corpora ?? []).filter((c) => c.status === "reading");
  const gone = value && !ready.some((c) => c.id === value.corpusId);
  return (
    <>
      <select value={value?.corpusId ?? ""} disabled={disabled} aria-label="Script source" title="What the scripts, worked examples and exercises are written from" className={`${className} max-w-full sm:max-w-64`}
        onChange={(e) => {
          if (e.target.value === "new") { window.open(`/textbooks/new?board=${scope.board}&grade=${scope.grade}&subject=${scope.subject}`, "_blank"); return; }
          onChange(e.target.value ? { corpusId: e.target.value, mode: value?.mode ?? "close" } : null);
        }}>
        <option value="">Script: AI generated</option>
        {gone && <option value={value.corpusId}>{name ?? "Your material"}</option>}
        {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.items.map((c) => <option key={c.id} value={c.id}>{c.name}{c.mine ? "" : " (school)"}</option>)}</optgroup>)}
        {reading.length > 0 && <optgroup label="Still being read">{reading.filter((c) => c.id !== value?.corpusId).map((c) => <option key={c.id} value={c.id} disabled>{c.name}</option>)}</optgroup>}
        <option value="new">Add a textbook or notes…</option>
      </select>
      {value && (
        <select value={value.mode} disabled={disabled} aria-label="How closely to follow the material" title={SOURCE_MODES.find((m) => m.id === value.mode)?.hint} className={className}
          onChange={(e) => onChange({ ...value, mode: e.target.value as SourceMode })}>
          {SOURCE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      )}
    </>
  );
}
