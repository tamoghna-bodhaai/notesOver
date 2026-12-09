"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sigma } from "lucide-react";
import { Button } from "@/components/ui";
import { updateSettings } from "@/lib/store";
import { safePath } from "@/lib/labels";

/** The teacher's path through the app, in the order they'll do it. */
const PANELS = [
  { color: "var(--accent-blue)", title: "Start from your syllabus", body: "Pick your board, class and chapter, then choose the topics and subtopics you want in your lesson." },
  { color: "var(--accent-purple)", title: "Add your worksheet problems", body: "Upload a worksheet, book exercise or photo. Each problem gets its own step-by-step solution video, narrated in your voice or a Hindi, Hinglish or English narrator." },
  { color: "var(--accent-yellow)", title: "Teach with it", body: "Present the videos in class, one at a time, or send students a link to watch at home." },
];

function PanelArt({ i, color }: { i: number; color: string }) {
  // Small looping Manim-style line art per panel.
  const paths = [
    "M20 80 L20 20 L70 20 L90 40 L90 80 Z M70 20 L70 40 L90 40 M32 52 L78 52 M32 64 L66 64",
    "M10 50 Q20 20 30 50 T50 50 T70 50 T90 50",
    "M10 85 L90 85 M15 90 L15 10 M15 80 Q45 80 55 45 T90 15",
  ];
  return (
    <svg key={i} viewBox="0 0 100 100" className="w-28 h-28 md:w-32 md:h-32" aria-hidden>
      <circle cx="50" cy="50" r="46" fill="none" stroke="var(--border-subtle)" />
      <path d={paths[i]} pathLength={1} className="write-path" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Onboarding() {
  const [i, setI] = useState(0);
  const router = useRouter();
  const p = PANELS[i];
  /** Back to the page the teacher was headed for; otherwise `fallback` (home, or the lesson builder from "Create your first lesson"). */
  const finish = (fallback = "/app") => {
    updateSettings({ onboarded: true });
    router.replace(safePath(new URLSearchParams(window.location.search).get("next")) ?? fallback);
  };

  return (
    <div className="min-h-dvh flex flex-col items-center px-6 py-8 md:py-16">
      <div className="flex items-center gap-2 self-start md:self-center">
        <Sigma className="text-fg" size={20} strokeWidth={1.75} />
        <span className="font-display font-semibold text-lg">notesOver</span>
      </div>
      <div key={i} className="flex-1 flex flex-col items-center justify-center text-center max-w-md gap-6 fade-up" aria-live="polite">
        <PanelArt i={i} color={p.color} />
        <p className="t-caption text-fg2">Step {i + 1} of {PANELS.length}</p>
        <h1 className="t-display -mt-4">{p.title}</h1>
        <p className="text-fg2">{p.body}</p>
      </div>
      <div className="w-full max-w-md flex flex-col gap-4">
        <div className="flex justify-center gap-2" role="group" aria-label="Steps">
          {PANELS.map((panel, j) => (
            <button key={j} aria-current={i === j ? "step" : undefined} aria-label={`Step ${j + 1} of ${PANELS.length}: ${panel.title}`} onClick={() => setI(j)} className="p-3 -m-1">
              <span className={`block h-1.5 rounded-full transition-all duration-[200ms] ${i === j ? "w-6 bg-blue" : "w-1.5 bg-subtle"}`} />
            </button>
          ))}
        </div>
        <Button onClick={() => (i < PANELS.length - 1 ? setI(i + 1) : finish("/lessons/new"))} className="w-full">{i < PANELS.length - 1 ? "Next" : "Create your first lesson"}</Button>
        <Button variant="ghost" onClick={() => finish()} className="w-full">{i < PANELS.length - 1 ? "Skip intro" : "Look around first"}</Button>
      </div>
    </div>
  );
}
