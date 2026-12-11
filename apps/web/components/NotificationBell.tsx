"use client";
/** Bell with unread count; opens the recent-notifications list. Clicking one opens its video and marks it read. */
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bell, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { getNotifications, getServerNotifications, markNotificationsRead, refreshNotifications, subscribeNotifications, type AppNotification } from "@/lib/notifications";

const ICON = { video_ready: [CheckCircle2, "text-teal"], video_failed: [XCircle, "text-red"], video_resumed: [RotateCcw, "text-blue"] } as const;

function when(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function NotificationBell({ align = "left", className = "" }: { align?: "left" | "right"; className?: string }) {
  const { items, unread, loaded } = useSyncExternalStore(subscribeNotifications, getNotifications, getServerNotifications);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    void refreshNotifications();
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  const go = (n: AppNotification) => { setOpen(false); if (!n.readAt) void markNotificationsRead([n.id]); };
  return (
    <div ref={wrap} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open}
        className={`relative size-9 md:size-8 grid place-items-center rounded-[8px] transition-colors ${open ? "bg-surface text-fg" : "text-fg3 hover:text-fg hover:bg-surface"}`}>
        <Bell size={18} strokeWidth={1.75} aria-hidden />
        {unread > 0 && (
          <span aria-hidden className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 grid place-items-center rounded-full bg-red text-on-accent text-[10px] font-semibold tabular-nums">{unread > 9 ? "9+" : unread}</span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications"
          className={`absolute z-40 top-full mt-1.5 w-[min(22rem,calc(100vw-1.5rem))] rounded-[12px] border border-subtle bg-surface elev-2 fade-up overflow-hidden ${align === "right" ? "right-0" : "left-0"}`}>
          <div className="flex items-center justify-between px-4 h-11 border-b border-subtle">
            <h2 className="t-small font-medium">Notifications</h2>
            {unread > 0 && <button type="button" className="t-caption text-blue hover:underline" onClick={() => void markNotificationsRead("all")}>Mark all read</button>}
          </div>
          {!loaded ? <p className="px-4 py-6 t-small text-fg3">Loading…</p> : items.length === 0 ? (
            <p className="px-4 py-6 t-small text-fg3">Nothing yet. You&apos;ll see finished and failed videos here, even ones that finish after you close the tab.</p>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto">
              {items.map((n) => {
                const [Icon, tone] = ICON[n.kind] ?? ICON.video_ready;
                const body = (
                  <>
                    <Icon size={16} className={`mt-0.5 shrink-0 ${tone}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={`block t-small leading-snug break-words ${n.readAt ? "text-fg2" : "font-medium text-fg"}`}>{n.title}</span>
                      {n.body && <span className="block t-caption text-fg3 line-clamp-2">{n.body}</span>}
                      <span className="block t-caption text-fg3 mt-0.5">{when(n.createdAt)}</span>
                    </span>
                    {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue" aria-label="Unread" />}
                  </>
                );
                const cls = "flex items-start gap-3 px-4 py-3 border-b border-subtle last:border-0 hover:bg-raised";
                return <li key={n.id}>{n.href ? <Link href={n.href} onClick={() => go(n)} className={cls}>{body}</Link> : <button type="button" onClick={() => go(n)} className={`${cls} w-full text-left`}>{body}</button>}</li>;
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
