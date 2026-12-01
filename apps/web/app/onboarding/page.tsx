"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Upload, Mic, Play, Sigma } from "lucide-react";
import { Button } from "@/components/ui";
import { updateSettings } from "@/lib/store";

const PANELS = [
  { icon: Upload, color: "var(--accent-blue)", title: "Upload your notes", body: "PDFs, photos of handwriting, worksheets. We'll find the problems inside." },
  { icon: Mic, color: "var(--accent-purple)", title: "Lend us your voice", body: "Read a few sentences aloud. Your explainers will sound like you." },
  { icon: Play, color: "var(--accent-yellow)", title: "Watch it explained", body: "Animated, step-by-step videos with graphs, simulations and derivations." },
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
  const finish = () => {
    updateSettings({ onboarded: true });
    // Only same-origin paths: "/x" but not "//evil.com" or "/\\evil.com".
    const next = new URLSearchParams(window.location.search).get("next");
    router.replace(next && /^\/(?![/\\])/.test(next) ? next : "/app");
  };

  return (
    <div className="min-h-dvh flex flex-col items-center px-6 py-8 md:py-16">
      <div className="flex items-center gap-2 self-start md:self-center">
        <Sigma className="text-fg" size={20} strokeWidth={1.75} />
        <span className="font-display font-semibold text-lg">notesOver</span>
      </div>
      <div key={i} className="flex-1 flex flex-col items-center justify-center text-center max-w-md gap-6 fade-up">
        <PanelArt i={i} color={p.color} />
        <h1 className="t-display">{p.title}</h1>
        <p className="text-fg2">{p.body}</p>
      </div>
      <div className="w-full max-w-md flex flex-col gap-4">
        <div className="flex justify-center gap-2" role="tablist" aria-label="Onboarding steps">
          {PANELS.map((_, j) => (
            <button key={j} role="tab" aria-selected={i === j} aria-label={`Step ${j + 1}`} onClick={() => setI(j)} className="p-3 -m-1">
              <span className={`block h-1.5 rounded-full transition-all duration-[200ms] ${i === j ? "w-6 bg-blue" : "w-1.5 bg-subtle"}`} />
            </button>
          ))}
        </div>
        <Button onClick={() => (i < 2 ? setI(i + 1) : finish())} className="w-full">{i < 2 ? "Next" : "Get started"}</Button>
        <Button variant="ghost" onClick={finish} className="w-full">Skip</Button>
      </div>
    </div>
  );
}
