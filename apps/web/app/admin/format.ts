export const usd = (n: number) => (n >= 100 ? `$${n.toFixed(0)}` : n >= 1 ? `$${n.toFixed(2)}` : n > 0 ? `$${n.toFixed(3)}` : "$0");
export const num = (n: number) => n.toLocaleString("en-IN");
const DTF = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const DTTF = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const date = (d: string | Date | null | undefined) => (d ? DTF.format(new Date(d)) : "—");
export const dateTime = (d: string | Date | null | undefined) => (d ? DTTF.format(new Date(d)) : "—");
export function ago(d: string | Date | null | undefined) {
  if (!d) return "Never";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 90) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)} d ago`;
  return date(d);
}
export const who = (u: { name?: string | null; email?: string | null; phone?: string | null }) => u.name || u.email || u.phone || "Unknown";
export function dur(s: number | null | undefined) {
  if (s == null || !isFinite(s) || s < 0) return "—";
  if (s < 60) return `${Math.round(s)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}
export const STATE_TONE: Record<string, string> = { done: "text-teal", failed: "text-red", rendering: "text-blue", planning: "text-blue", review: "text-yellow", paused: "text-fg3" };
export const stateLabel = (s: string) => (s === "done" ? "finished" : s);
