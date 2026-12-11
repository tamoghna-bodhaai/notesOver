"use client";
import Link from "next/link";
import katex from "katex";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type RefObject } from "react";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { problemBlocks } from "@/lib/problem-tables";

type Variant = "primary" | "secondary" | "ghost" | "destructive" | "destructive-solid";
const variants: Record<Variant, string> = {
  primary: "bg-cta text-on-cta elev-1 hover:brightness-125",
  secondary: "bg-surface border border-subtle text-fg elev-1 hover:bg-raised",
  ghost: "text-blue hover:bg-raised",
  destructive: "border border-red text-red hover:bg-red/10",
  "destructive-solid": "bg-red text-on-accent hover:brightness-110",
};
const base =
  "inline-flex items-center justify-center gap-2 rounded-full px-4 h-11 md:h-9 min-w-11 font-medium text-[13.5px] transition-[transform,filter,background-color] duration-[120ms] ease-smooth active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none";

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={`${base} ${variants[variant]} ${className}`} {...p} />;
}

export function ButtonLink({ href, variant = "primary", className = "", children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return <Link href={href} className={`${base} ${variants[variant]} ${className}`}>{children}</Link>;
}

/** A plain anchor styled as a button, for file downloads and API URLs that client-side navigation must not intercept. */
export function ButtonAnchor({ variant = "primary", className = "", ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant }) {
  return <a className={`${base} ${variants[variant]} ${className}`} {...p} />;
}

export function Card({ className = "", children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`bg-surface border border-subtle rounded-[20px] elev-1 ${className}`} {...p}>{children}</div>;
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
  return <span className={`t-caption inline-flex items-center rounded-full border px-2.5 py-0.5 ${TAG_ACCENT[label] ?? "text-fg2 border-subtle"}`}>{label}</span>;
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

export function MathFormula({ tex, display = false }: { tex: string; display?: boolean }) {
  return (
    <span
      role="math"
      aria-label={speakLatex(tex)}
      dangerouslySetInnerHTML={{ __html: katex.renderToString(tex, { throwOnError: false, displayMode: display }) }}
    />
  );
}

function MathContent({ text }: { text: string }) {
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
    <>
      {parts.map((p, i) =>
        p.math ? (
          <MathFormula key={i} tex={p.s} display={p.display} />
        ) : (
          <Fragment key={i}>{p.s}</Fragment>
        ),
      )}
    </>
  );
}

/** Renders question text, including pipe tables and KaTeX math. */
export function MathText({ text, className = "", previewLines }: { text: string; className?: string; previewLines?: 2 | 3 }) {
  const blocks = useMemo(() => problemBlocks(text), [text]);
  if (blocks.length === 1 && "text" in blocks[0]) {
    const clamp = previewLines === 2 ? "line-clamp-2" : previewLines === 3 ? "line-clamp-3" : "";
    return <span className={`${className} ${clamp}`}><MathContent text={text} /></span>;
  }
  return (
    <div className={className}>
      {blocks.map((block, i) => {
        if ("text" in block) return <MathContent key={i} text={block.text} />;
        const [header, ...rows] = block.rows;
        const cellClass = "whitespace-nowrap border border-subtle px-2.5 py-1";
        return (
          <div key={i} className="my-2 max-w-full overflow-x-auto" tabIndex={0} role="group" aria-label="Question table">
            <table className="border-collapse">
              <thead className="bg-raised">
                <tr>
                  {header.map((cell, col) => (
                    <th key={col} scope="col" className={cellClass} style={{ textAlign: block.alignments[col] }}>
                      <MathContent text={cell} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index}>
                    {row.map((cell, col) => (
                      <td key={col} className={cellClass} style={{ textAlign: block.alignments[col] }}>
                        <MathContent text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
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

/** Signature empty state art: a seedling that draws its stem, then unfurls two leaves. */
export function SproutArt({ className = "" }: { className?: string }) {
  const leaf = (d: string, origin: string, delay: string, fill: string) => (
    <path d={d} className="sprout-leaf" style={{ transformOrigin: origin, animationDelay: delay }}
      fill={fill} stroke="var(--accent-blue)" strokeWidth="1.5" strokeLinejoin="round" />
  );
  return (
    <svg viewBox="0 0 200 110" className={className} aria-hidden>
      <line x1="30" y1="97" x2="170" y2="97" stroke="var(--border-subtle)" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="100" cy="98" rx="30" ry="4.5" fill="var(--bg-raised)" />
      <path d="M100 97 C100 84 97 72 100 60 C102 50 101 40 101 30" pathLength={1} className="write-path"
        fill="none" stroke="var(--accent-blue)" strokeWidth="2.5" strokeLinecap="round" />
      {leaf("M100 66 C87 67 75 59 70 46 C85 45 97 53 100 66 Z", "100px 66px", "0.9s", "var(--chip)")}
      {leaf("M101 46 C113 46 125 38 130 25 C115 24 104 33 101 46 Z", "101px 46px", "1.2s", "var(--marker)")}
      <circle cx="101" cy="28" r="3.5" className="sprout-leaf" style={{ transformOrigin: "101px 28px", animationDelay: "1.5s" }} fill="var(--accent-blue)" />
    </svg>
  );
}

export function EmptyState({ title, body, cta }: { title: string; body?: string; cta?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-16 px-6 gap-4">
      <SproutArt className="w-44 h-24" />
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

/** Sets the tab title ("Real Numbers · xplAIn") so tabs, history and screen readers can tell pages apart. */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · xplAIn`;
  }, [title]);
}

/** Where this page sits: "Lessons › Real Numbers". The last crumb is the current page. */
export function Breadcrumbs({ items, className = "" }: { items: { label: string; href?: string }[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={`t-small text-fg2 ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex items-center gap-1.5 min-w-0">
              {c.href && !last
                ? <Link href={c.href} className="hover:text-fg hover:underline underline-offset-4">{c.label}</Link>
                : <span aria-current={last ? "page" : undefined} className={`truncate ${last ? "text-fg" : ""}`}>{c.label}</span>}
              {!last && <ChevronRight size={14} className="text-fg3 shrink-0" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Modal behaviour for a dialog container: moves focus in, keeps Tab inside, closes on Escape,
 * stops the page behind from scrolling, and returns focus to whatever opened it.
 */
export function useDialog(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const items = () => (el ? [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null) : []);
    const initial = el?.querySelector<HTMLElement>("[autofocus],[data-autofocus]") ?? items()[0];
    initial?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close.current(); return; }
      if (e.key !== "Tab") return;
      const list = items();
      if (!list.length) return;
      const first = list[0], lastEl = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open, ref]);
}

export type MenuAction = { label: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean; destructive?: boolean; href?: string };

/**
 * "⋯" menu for secondary actions. Arrow keys move between items, Escape or Tab closes it,
 * and focus goes back to the button.
 */
export function ActionMenu({ label, actions, align = "right" }: { label: string; actions: MenuAction[]; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const items = () => [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
  const close = (refocus = true) => { setOpen(false); if (refocus) trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div ref={wrap} className="relative" onKeyDown={open ? onKey : undefined}>
      <button ref={trigger} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`size-9 grid place-items-center rounded-[7px] text-fg2 hover:text-fg hover:bg-raised ${open ? "bg-raised text-fg" : ""}`}>
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {open && (
        <div id={id} role="menu" aria-label={label}
          className={`absolute z-30 top-full mt-1 ${align === "right" ? "right-0" : "left-0"} min-w-52 rounded-[10px] border border-subtle bg-surface elev-2 p-1 fade-up`}>
          {actions.map((a) => {
            const cls = `w-full flex items-center gap-2.5 h-10 px-3 rounded-[7px] t-small text-left ${a.disabled ? "text-fg3 cursor-not-allowed" : a.destructive ? "text-red hover:bg-red/10" : "text-fg hover:bg-raised"} focus-visible:bg-raised`;
            const body = <>{a.icon && <span className="shrink-0 text-current" aria-hidden>{a.icon}</span>}{a.label}</>;
            return a.href && !a.disabled
              ? <Link key={a.label} role="menuitem" tabIndex={-1} href={a.href} className={cls} onClick={() => setOpen(false)}>{body}</Link>
              : <button key={a.label} role="menuitem" tabIndex={-1} type="button" aria-disabled={a.disabled || undefined} className={cls}
                  onClick={() => { if (a.disabled) return; close(false); a.onSelect(); }}>{body}</button>;
          })}
        </div>
      )}
    </div>
  );
}
