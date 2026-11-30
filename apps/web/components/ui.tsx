"use client";
import Link from "next/link";
import katex from "katex";
import { Fragment, useMemo, type ButtonHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "destructive" | "destructive-solid";
const variants: Record<Variant, string> = {
  primary: "bg-blue text-on-accent elev-1 hover:brightness-110",
  secondary: "bg-surface border border-subtle text-fg elev-1 hover:bg-raised",
  ghost: "text-blue hover:bg-raised",
  destructive: "border border-red text-red hover:bg-red/10",
  "destructive-solid": "bg-red text-on-accent hover:brightness-110",
};
const base =
  "inline-flex items-center justify-center gap-2 rounded-[7px] px-3.5 h-11 md:h-9 min-w-11 font-medium text-[13.5px] transition-[transform,filter,background-color] duration-[120ms] ease-smooth active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none";

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={`${base} ${variants[variant]} ${className}`} {...p} />;
}

export function ButtonLink({ href, variant = "primary", className = "", children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return <Link href={href} className={`${base} ${variants[variant]} ${className}`}>{children}</Link>;
}

export function Card({ className = "", children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`bg-surface border border-subtle rounded-[10px] elev-1 ${className}`} {...p}>{children}</div>;
}

const TAG_ACCENT: Record<string, string> = {
  calculus: "text-blue border-blue/40",
  derivatives: "text-blue border-blue/40",
  integrals: "text-blue border-blue/40",
  physics: "text-yellow border-yellow/40",
  simulation: "text-green border-green/40",
  graph: "text-green border-green/40",
  geometry: "text-teal border-teal/40",
  "linear algebra": "text-purple border-purple/40",
  probability: "text-red border-red/40",
};
export function Chip({ label }: { label: string }) {
  return <span className={`t-caption inline-flex items-center rounded-[6px] border px-2 py-0.5 ${TAG_ACCENT[label] ?? "text-fg2 border-subtle"}`}>{label}</span>;
}

/** Spoken-ish aria-label from LaTeX source. */
function speakLatex(tex: string) {
  return tex
    .replace(/\\d?frac\{([^}]*)\}\{([^}]*)\}/g, "$1 over $2")
    .replace(/\^\{?2\}?/g, " squared").replace(/\^\{?([^} ]+)\}?/g, " to the $1")
    .replace(/\\int_\{?([^}\s]+)\}?\^\{?([^}\s]+)\}?/g, "integral from $1 to $2 of ")
    .replace(/\\(left|right|,|;|!|text|mathrm)/g, " ")
    .replace(/\\([a-zA-Z]+)/g, " $1 ").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

/** Renders text with inline $...$ and display $$...$$ math via KaTeX. */
export function MathText({ text, className = "" }: { text: string; className?: string }) {
  const parts = useMemo(() => {
    const out: { math: boolean; display: boolean; s: string }[] = [];
    const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g;
    let last = 0, m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ math: false, display: false, s: text.slice(last, m.index) });
      out.push({ math: true, display: !!m[1], s: m[1] ?? m[2] });
      last = re.lastIndex;
    }
    if (last < text.length) out.push({ math: false, display: false, s: text.slice(last) });
    return out;
  }, [text]);
  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.math ? (
          <span
            key={i}
            role="math"
            aria-label={speakLatex(p.s)}
            dangerouslySetInnerHTML={{ __html: katex.renderToString(p.s, { throwOnError: false, displayMode: p.display }) }}
          />
        ) : (
          <Fragment key={i}>{p.s}</Fragment>
        ),
      )}
    </span>
  );
}

/** Minimal Manim-style line art: a sine wave drawing itself. */
export function SineArt({ className = "", color = "var(--accent-blue)" }: { className?: string; color?: string }) {
  const d = useMemo(() => {
    let s = "M 0 50";
    for (let x = 0; x <= 300; x += 3) s += ` L ${x} ${50 - 32 * Math.sin((x / 300) * Math.PI * 4)}`;
    return s;
  }, []);
  return (
    <svg viewBox="0 0 300 100" className={className} aria-hidden>
      <line x1="0" y1="50" x2="300" y2="50" stroke="var(--border-subtle)" strokeWidth="1" />
      <line x1="2" y1="5" x2="2" y2="95" stroke="var(--border-subtle)" strokeWidth="1" />
      <path d={d} pathLength={1} className="write-path" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyState({ title, body, cta }: { title: string; body?: string; cta?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-16 px-6 gap-4">
      <SineArt className="w-56 h-20" />
      <p className="text-fg2 max-w-sm">{title}</p>
      {body && <p className="t-small text-fg3 max-w-md break-words">{body}</p>}
      {cta}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="t-h1">{title}</h1>
        {subtitle && <p className="text-fg2 t-small mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function timeAgo(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}
