"use client";
import { Copy, Ticket } from "lucide-react";
import { ShareLink } from "@/components/icons/sprout";

/**
 * Signature sharing card: the playback link as an admission ticket. The stub
 * carries the action; perforation notches split it from the lesson details.
 * Unshared, the ticket is an unpunched dashed outline.
 */
export function StudentTicket({ title, meta, url, ready, total, busy, onShare, onCopy, onStop }: {
  title: string; meta: string; url: string; ready: number; total: number; busy?: boolean;
  onShare: () => void; onCopy: () => void; onStop: () => void;
}) {
  const live = !!url;
  const notch = "absolute hidden sm:block size-5 rounded-full border border-subtle bg-canvas";
  return (
    <div className={`relative mt-3 flex flex-col sm:flex-row overflow-visible rounded-[20px] border ${
      live ? "border-subtle bg-surface elev-1" : "border-dashed border-[var(--border-subtle)] bg-surface/60"}`}>
      <div className="min-w-0 flex-1 p-5">
        <p className="flex items-center gap-1.5 t-caption uppercase tracking-wide text-fg3">
          <Ticket size={13} aria-hidden />Student playback ticket
        </p>
        <p className="mt-1.5 t-h2 break-words">{title}</p>
        <p className="mt-0.5 t-small text-fg2">{meta}</p>
        <p className={`mt-3 inline-flex max-w-full items-center rounded-full px-3 py-1 t-small font-mono ${live ? "bg-chip text-on-chip" : "bg-raised text-fg3"}`}>
          <span className="truncate">{live ? url.replace(/^https?:\/\//, "") : "Not shared yet: no link exists"}</span>
        </p>
      </div>

      <div className="relative flex shrink-0 flex-col justify-center gap-3 border-t border-dashed border-[var(--border-subtle)] p-5 sm:w-64 sm:border-l sm:border-t-0">
        <span aria-hidden className={`${notch} -top-[11px] -left-[10.5px] [clip-path:inset(50%_0_0_0)]`} />
        <span aria-hidden className={`${notch} -bottom-[11px] -left-[10.5px] [clip-path:inset(0_0_50%_0)]`} />
        <p className="t-small text-fg2">
          <span className="block t-h2 tabular-nums text-fg">{ready}<span className="text-fg3"> / {total}</span></span>
          videos students will see
        </p>
        {live ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" onClick={onCopy}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-cta px-4 t-small font-medium text-on-cta hover:brightness-125">
              <Copy size={14} aria-hidden />Copy link
            </button>
            <button type="button" disabled={busy} onClick={onStop} className="h-9 t-small text-fg2 hover:text-red disabled:opacity-50">Stop sharing</button>
          </div>
        ) : (
          <button type="button" disabled={busy} onClick={onShare}
            className="inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-cta px-4 t-small font-medium text-on-cta hover:brightness-125 disabled:opacity-50">
            <ShareLink size={14} aria-hidden />Share playback link
          </button>
        )}
      </div>
    </div>
  );
}
