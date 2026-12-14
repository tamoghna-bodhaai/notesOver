/**
 * The teacher's notification inbox, shared by every bell on the page. Polls /api/notifications on load,
 * on return to the tab and every 30 s. Server-recorded outcomes the user hasn't seen yet (a video that finished
 * or failed while they were away) become the usual bloom popups; the in-tab poll's own popups dedupe with these.
 */
import { showBloom } from "./toasts";
import { workspacePath } from "./workspace";

export type AppNotification = {
  /** "n:<id>" for a video notification, "a:<id>" for an admin announcement. */
  id: string;
  kind: "video_ready" | "video_failed" | "video_resumed" | "enrollment_request" | "enrollment_accepted" | "lesson_assigned" | "exercise_published" | "announcement_update" | "announcement_feature" | "announcement_maintenance" | "announcement_important";
  /** personal: about this user (their videos, messages sent to them by name). general: sitewide or organization updates. */
  category: "personal" | "general";
  title: string; body: string | null; href: string | null; videoId: string | null;
  createdAt: string; endsAt: string | null; readAt: string | null; from: string | null;
};
type Snapshot = { items: AppNotification[]; unread: number; loaded: boolean };

let snap: Snapshot = { items: [], unread: 0, loaded: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let started = false;
let inflight: Promise<void> | null = null;

const POLL_MS = 30_000;

function popup(list: AppNotification[]) {
  // Announcements: one popup each, or a summary when several arrived at once.
  const anns = list.filter((n) => n.kind.startsWith("announcement_"));
  if (anns.length > 2) showBloom({ kind: "update", title: `${anns.length} new updates`, detail: "Open the bell to read them.", action: "Got it" });
  else anns.forEach((n) => showBloom({ id: n.id, kind: "update", title: n.title, detail: n.body ?? n.from ?? undefined, href: n.href ?? undefined, action: n.href ? "Open" : "Got it" }));

  // Between a teacher and their students: requests, assignments, new practice.
  const people = list.filter((n) => n.kind.startsWith("enrollment_") || n.kind === "lesson_assigned" || n.kind === "exercise_published");
  if (people.length > 2) showBloom({ kind: "update", title: `${people.length} new updates`, detail: "Open the bell to read them.", action: "Got it" });
  else people.forEach((n) => showBloom({ id: n.id, kind: "update", title: n.title, detail: n.body ?? undefined, href: n.href ?? undefined, action: "Open" }));

  const shown = list.filter((n) => (n.kind === "video_ready" || n.kind === "video_failed") && n.href && n.href !== location.pathname);
  const ready = shown.filter((n) => n.kind === "video_ready");
  const failed = shown.filter((n) => n.kind === "video_failed");
  // A lesson batch can finish many videos at once: one summary popup instead of a pile.
  if (ready.length > 2) showBloom({ kind: "ready", title: `${ready.length} videos are ready`, detail: "Finished while you were away", href: workspacePath("/library"), action: "Open", videoIds: ready.map((n) => n.videoId!).filter(Boolean) });
  else ready.forEach((n) => showBloom({ kind: "ready", title: n.title, detail: "Video", href: n.href!, videoIds: n.videoId ? [n.videoId] : undefined }));
  if (failed.length > 2) showBloom({ kind: "failed", title: `${failed.length} videos stopped`, detail: "Open your library to retry them.", href: workspacePath("/library"), videoIds: failed.map((n) => n.videoId!).filter(Boolean) });
  else failed.forEach((n) => showBloom({ kind: "failed", title: n.title, detail: n.body ?? "Open it to try again.", href: n.href!, videoIds: n.videoId ? [n.videoId] : undefined }));
}

export function refreshNotifications() {
  inflight ??= (async () => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store" });
      if (!r.ok) return;
      const d = (await r.json()) as { notifications: AppNotification[]; unread: number; popups: AppNotification[] };
      snap = { items: d.notifications, unread: d.unread, loaded: true };
      emit();
      if (d.popups.length) {
        popup(d.popups);
        // Bring the local copy of each video up to date (status, url) so its page matches the popup.
        // Loaded on demand: the student dashboard uses the bell without the teacher workspace store.
        const ids = [...new Set(d.popups.map((n) => n.videoId).filter((v): v is string => !!v))];
        if (ids.length) void import("./store").then(({ syncServerVideo }) => ids.forEach((id) => void syncServerVideo(id)));
      }
    } catch { /* offline: try again next tick */ }
    finally { inflight = null; }
  })();
  return inflight;
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  void refreshNotifications();
  const onVisible = () => { if (document.visibilityState === "visible") void refreshNotifications(); };
  window.setInterval(onVisible, POLL_MS);
  document.addEventListener("visibilitychange", onVisible);
}

export function subscribeNotifications(l: () => void) {
  start();
  listeners.add(l);
  return () => { listeners.delete(l); };
}
export const getNotifications = () => snap;
const empty: Snapshot = { items: [], unread: 0, loaded: false };
export const getServerNotifications = () => empty;

export async function markNotificationsRead(ids: string[] | "all") {
  const now = new Date().toISOString();
  const hit = (n: AppNotification) => !n.readAt && (ids === "all" || ids.includes(n.id));
  const changed = snap.items.filter(hit).length;
  snap = { ...snap, items: snap.items.map((n) => (hit(n) ? { ...n, readAt: now } : n)), unread: ids === "all" ? 0 : Math.max(0, snap.unread - changed) };
  emit();
  await fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ read: ids }) }).catch(() => {});
}
