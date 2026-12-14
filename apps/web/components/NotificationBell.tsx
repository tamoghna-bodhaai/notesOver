"use client";
/**
 * Bell with unread count. Opens the inbox in tabs: everything, "For you" (your videos, messages sent to you)
 * and "Updates" (announcements to everyone or your school). Opening an item marks it read.
 */
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, Bell, BookOpen, PencilLine, UserCheck, UserPlus, CheckCircle2, Megaphone, RotateCcw, Sparkles, Wrench, XCircle } from "lucide-react";
import { getNotifications, getServerNotifications, markNotificationsRead, refreshNotifications, subscribeNotifications, type AppNotification } from "@/lib/notifications";

const ICON: Record<AppNotification["kind"], [typeof Bell, string, string?]> = {
  video_ready: [CheckCircle2, "text-teal"],
  video_failed: [XCircle, "text-red"],
  video_resumed: [RotateCcw, "text-blue"],
  enrollment_request: [UserPlus, "text-blue"],
  enrollment_accepted: [UserCheck, "text-teal"],
  lesson_assigned: [BookOpen, "text-blue"],
  exercise_published: [PencilLine, "text-blue"],
  announcement_update: [Megaphone, "text-blue", "Update"],
  announcement_feature: [Sparkles, "text-teal", "New feature"],
  announcement_maintenance: [Wrench, "text-yellow", "Maintenance"],
  announcement_important: [AlertTriangle, "text-red", "Important"],
};

type Tab = "all" | "personal" | "general";
const TABS: [Tab, string][] = [["all", "All"], ["personal", "For you"], ["general", "Updates"]];

const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
function when(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function NotificationBell({ align = "left", className = "", student = false }: { align?: "left" | "right"; className?: string; student?: boolean }) {
  const { items, unread, loaded } = useSyncExternalStore(subscribeNotifications, getNotifications, getServerNotifications);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("all");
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
  const shown = tab === "all" ? items : items.filter((n) => n.category === tab);
  const unreadIn = (t: Tab) => items.filter((n) => !n.readAt && (t === "all" || n.category === t)).length;
  const go = (n: AppNotification) => { if (n.href) setOpen(false); if (!n.readAt) void markNotificationsRead([n.id]); };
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
          className={`absolute z-40 top-full mt-1.5 w-[min(24rem,calc(100vw-1.5rem))] rounded-[12px] border border-subtle bg-surface elev-2 fade-up overflow-hidden ${align === "right" ? "right-0" : "left-0"}`}>
          <div className="flex items-center justify-between px-4 h-11">
            <h2 className="t-small font-medium flex items-center gap-2">Notifications{unread > 0 && <span className="t-caption px-1.5 rounded-[5px] bg-raised text-fg2 tabular-nums">{unread}</span>}</h2>
            {unread > 0 && <button type="button" className="t-caption text-blue hover:underline" onClick={() => void markNotificationsRead("all")}>Mark all read</button>}
          </div>
          <div role="tablist" aria-label="Show" className="mx-3 mb-2 grid grid-cols-3 gap-1 p-1 rounded-[9px] bg-raised">
            {TABS.map(([t, l]) => {
              const n = unreadIn(t);
              return (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                  className={`h-7 rounded-[7px] t-caption inline-flex items-center justify-center gap-1.5 ${tab === t ? "bg-surface text-fg font-medium elev-1" : "text-fg2 hover:text-fg"}`}>
                  {l}{n > 0 && <span className="min-w-4 px-1 rounded-full bg-blue/15 text-blue text-[10px] tabular-nums">{n}</span>}
                </button>
              );
            })}
          </div>
          {!loaded ? <p className="px-4 py-6 t-small text-fg3 border-t border-subtle">Loading…</p> : shown.length === 0 ? (
            <p className="px-4 py-6 t-small text-fg3 border-t border-subtle">
              {student
                ? (tab === "personal" ? "Nothing yet. Finished videos, requests from teachers and new lessons show up here." : "Nothing yet. News from your school and xplAIn shows up here.")
                : tab === "general" ? "No updates right now. Product news and messages for your school show up here." : tab === "personal" ? "Nothing yet. Finished and failed videos show up here, even ones that finish after you close the tab." : "Nothing yet. You'll see your videos and product updates here."}
            </p>
          ) : (
            <ul role="tabpanel" className="max-h-[60vh] overflow-y-auto border-t border-subtle">
              {shown.map((n) => {
                const [Icon, tone, tag] = ICON[n.kind] ?? ICON.announcement_update;
                const external = !!n.href && /^https?:\/\//.test(n.href);
                const body = (
                  <>
                    <Icon size={16} className={`mt-0.5 shrink-0 ${tone}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      {tag && <span className={`block t-caption ${tone}`}>{tag}{n.from ? <span className="text-fg3"> · {n.from}</span> : null}</span>}
                      <span className={`block t-small leading-snug break-words ${n.readAt ? "text-fg2" : "font-medium text-fg"}`}>{n.title}</span>
                      {n.body && <span className="block t-caption text-fg2 whitespace-pre-line line-clamp-4 mt-0.5">{n.body}</span>}
                      <span className="block t-caption text-fg3 mt-1" title={DAY.format(new Date(n.createdAt))}>
                        {when(n.createdAt)}{n.endsAt ? ` · until ${DAY.format(new Date(n.endsAt))}` : ""}
                      </span>
                    </span>
                    {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue" aria-label="Unread" />}
                  </>
                );
                const cls = "flex items-start gap-3 px-4 py-3 border-b border-subtle last:border-0 hover:bg-raised text-left w-full";
                return (
                  <li key={n.id}>
                    {!n.href ? <button type="button" onClick={() => go(n)} className={cls}>{body}</button>
                      : external ? <a href={n.href} target="_blank" rel="noopener noreferrer" onClick={() => go(n)} className={cls}>{body}</a>
                      : <Link href={n.href} onClick={() => go(n)} className={cls}>{body}</Link>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
