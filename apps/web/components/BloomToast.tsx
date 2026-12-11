"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Megaphone, X } from "lucide-react";
import { dismissBloom, getBlooms, getServerBlooms, subscribeBlooms, type Bloom } from "@/lib/toasts";

const READY_MS = 9000;
const FAILED_MS = 14000;

/**
 * Signature notification: when a video finishes, a small flower blooms in an
 * ink toast with a Watch button. Failures get a quiet light toast. Stacks at
 * the bottom right (bottom centre on phones), newest on top; hovering or
 * focusing a toast pauses its timer.
 */
export function BloomToaster({ bottomOffset = 0 }: { bottomOffset?: number }) {
  const blooms = useSyncExternalStore(subscribeBlooms, getBlooms, getServerBlooms);
  return (
    // Kept clear of the support chat bubble (bottom-right): above it on phones, to its left on wider screens.
    <div aria-live="polite" aria-relevant="additions" style={{ "--lift": `${bottomOffset}px` } as React.CSSProperties}
      className="pointer-events-none fixed inset-x-3 bottom-[84px] mb-[var(--lift)] z-50 flex flex-col items-center gap-2 sm:mb-0 sm:inset-x-auto sm:right-32 sm:bottom-5 sm:items-end">
      {blooms.map((bloom) => <BloomToast key={bloom.id} bloom={bloom} />)}
    </div>
  );
}

function BloomToast({ bloom }: { bloom: Bloom }) {
  const [paused, setPaused] = useState(false);
  const left = useRef(bloom.kind === "ready" ? READY_MS : FAILED_MS);
  const ready = bloom.kind === "ready";

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => dismissBloom(bloom.id), left.current);
    return () => { window.clearTimeout(timer); left.current -= Date.now() - started; };
  }, [paused, bloom.id]);

  return (
    <div role="status"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      className={`bloom-in pointer-events-auto flex w-full max-w-[400px] items-center gap-3 rounded-[22px] py-2.5 pl-3 pr-2.5 ${
        ready ? "bg-[#1c211d] text-[#f8faf5] shadow-[0_12px_32px_rgba(24,32,26,0.28)]" : "border border-subtle bg-surface text-fg elev-1"}`}>
      {ready ? <Flower /> : bloom.kind === "update"
        ? <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-blue/12 text-blue"><Megaphone size={18} strokeWidth={1.75} /></span>
        : <span aria-hidden className="mx-2.5 size-2.5 shrink-0 rounded-full bg-red" />}
      <div className="min-w-0 flex-1">
        <p className="t-small font-semibold leading-snug break-words">{bloom.title}</p>
        {bloom.detail && <p className={`mt-0.5 t-caption truncate ${ready ? "text-[#c9d3c1]" : "text-fg2"}`}>{bloom.detail}</p>}
      </div>
      {bloom.href ? (
        /^https?:\/\//.test(bloom.href)
          ? <a href={bloom.href} target="_blank" rel="noopener noreferrer" onClick={() => dismissBloom(bloom.id)} className="inline-flex h-8 shrink-0 items-center rounded-full px-3.5 t-small font-medium text-blue hover:bg-raised">{bloom.action ?? "Open"}</a>
          : <Link href={bloom.href} onClick={() => dismissBloom(bloom.id)}
              className={`inline-flex h-8 shrink-0 items-center rounded-full px-3.5 t-small font-medium ${
                ready ? "bg-[#c8eb8a] text-[#1c211d] hover:brightness-105" : "text-blue hover:bg-raised"}`}>
              {bloom.action ?? (ready ? "Watch" : "Open")}
            </Link>
      ) : (
        <button type="button" onClick={() => dismissBloom(bloom.id)} className="inline-flex h-8 shrink-0 items-center rounded-full px-3.5 t-small font-medium text-blue hover:bg-raised">{bloom.action ?? "Got it"}</button>
      )}
      <button type="button" onClick={() => dismissBloom(bloom.id)} aria-label="Dismiss"
        className={`grid size-7 shrink-0 place-items-center rounded-full ${ready ? "text-[#c9d3c1] hover:bg-white/10 hover:text-[#f8faf5]" : "text-fg3 hover:bg-raised hover:text-fg"}`}>
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}

/** Five petals open around a dark centre, inside a lime bud. Rotation sits on a wrapper so the CSS scale animation does not override it. */
function Flower() {
  return (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[#c8eb8a]">
      <svg viewBox="-12 -12 24 24" width="26" height="26">
        {[0, 72, 144, 216, 288].map((angle, i) => (
          <g key={angle} transform={`rotate(${angle})`}>
            <ellipse cx="0" cy="-5.6" rx="3.3" ry="5" fill="#2f6b2f" className="bloom-petal" style={{ animationDelay: `${180 + i * 70}ms` }} />
          </g>
        ))}
        <circle r="2.8" fill="#1c211d" className="bloom-petal" style={{ animationDelay: "560ms" }} />
      </svg>
    </span>
  );
}
