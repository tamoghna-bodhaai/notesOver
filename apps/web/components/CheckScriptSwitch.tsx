"use client";
import { updateSettings, useStore } from "@/lib/store";

/** "Let me check the script first". One remembered choice for every new video, off until a teacher wants it. */
export function CheckScriptSwitch({ className = "" }: { className?: string }) {
  const on = useStore((s) => s.settings.checkScript === true);
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => updateSettings({ checkScript: !on })} className={`flex min-h-11 w-full items-center gap-4 py-3 text-left ${className}`}>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Let me check the script first</span>
        <span className="block t-small text-fg2">{on ? "We’ll pause once, before recording starts." : "Off. The video is made in one go."}</span>
      </span>
      <span aria-hidden className={`flex h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${on ? "justify-end bg-blue" : "bg-fg3"}`}><span className="size-5 rounded-full bg-surface" /></span>
    </button>
  );
}
