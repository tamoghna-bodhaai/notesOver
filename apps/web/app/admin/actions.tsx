"use client";
/** Client-side admin controls. Each calls the admin API, then refreshes the server-rendered page. */
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui";

export const field = "min-w-0 max-w-full h-10 md:h-9 rounded-[7px] border border-subtle bg-raised px-3 t-small text-fg placeholder:text-fg3 focus:outline-none focus:border-blue";

function useApi({ refresh = true } = {}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function call(key: string, url: string, method: string, body?: unknown, ok?: string) {
    setBusy(key); setError(null); setNotice(null);
    try {
      const r = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || `Request failed (${r.status}).`); return null; }
      if (ok) setNotice(ok);
      if (refresh) router.refresh();
      return d;
    } catch { setError("No connection. Try again."); return null; }
    finally { setBusy(null); }
  }
  return { busy, error, notice, call, router };
}

function Feedback({ error, notice }: { error: string | null; notice: string | null }) {
  if (error) return <p role="alert" className="t-caption text-red mt-2">{error}</p>;
  if (notice) return <p role="status" className="t-caption text-teal mt-2">{notice}</p>;
  return null;
}

const Spin = ({ on }: { on: boolean }) => (on ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null);

/* ---------------- invites ---------------- */

export function InviteForm({ orgs, platform, fixedOrgId }: { orgs: { id: string; name: string }[]; platform: boolean; fixedOrgId?: string }) {
  const { busy, error, notice, call } = useApi();
  const [contacts, setContacts] = useState("");
  const [role, setRole] = useState("teacher");
  const [orgId, setOrgId] = useState(fixedOrgId ?? (platform ? "" : orgs[0]?.id ?? ""));
  const [copyStatus, setCopyStatus] = useState("");
  const [noticeText, setNoticeText] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setNoticeText(null); setCopyStatus("");
    const d = await call("invite", "/api/admin/invites", "POST", { contacts, role, orgId: orgId || null });
    if (d) { setContacts(""); setNoticeText(`Created invites for ${d.created} ${d.created === 1 ? "person" : "people"}. They can sign in now with that Google account or phone number.`); }
  }
  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-3">
      <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5">
        <span className="t-caption text-fg2">Emails or mobile numbers (one per line or comma-separated)</span>
        <textarea value={contacts} onChange={(e) => setContacts(e.target.value)} rows={3} required placeholder={"teacher@school.edu\n+91 98765 43210"} className={`${field} h-auto py-2 resize-y`} />
      </label>
      <div className="flex flex-wrap gap-3 items-end">
        {!fixedOrgId && (
          <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5">
            <span className="t-caption text-fg2">Organization</span>
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className={field}>
              {platform && <option value="">Own workspace</option>}
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5">
          <span className="t-caption text-fg2">Role</span>
          <select value={role} onChange={(e) => setRole(e.target.value)} className={field}>
            <option value="teacher">Teacher</option>
            <option value="admin">Admin</option>
            {platform && <option value="owner">Owner</option>}
            <option value="student">Student</option>
          </select>
        </label>
        <Button type="submit" disabled={!!busy || !contacts.trim()}><Spin on={busy === "invite"} />Create invites</Button>
      </div>
      <p className="t-caption text-fg3">No email is sent. Tell people to sign in at this site with the invited Google account or number. Invites expire in 14 days.</p>
      <Feedback error={error} notice={notice ?? noticeText} />
      {noticeText && <div className="space-y-2">
        <p className="break-words">Sign in at {window.location.origin}/login with your invited Google account or phone number within 14 days.</p>
        <Button type="button" variant="secondary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(`Sign in at ${window.location.origin}/login with your invited Google account or phone number within 14 days.`);
            setCopyStatus("Instructions copied.");
          } catch { setCopyStatus("Select and copy the instructions above."); }
        }}>Copy sign-in instructions</Button>
        <p role="status">{copyStatus}</p>
      </div>}
    </form>
  );
}

export function RevokeInvite({ id }: { id: string }) {
  const { busy, error, call } = useApi();
  return (
    <span className="inline-flex flex-col items-end">
      <button type="button" className="t-caption text-red hover:underline disabled:opacity-50" disabled={!!busy} onClick={() => { if (confirm("Revoke this invite?")) void call("revoke", `/api/admin/invites/${id}`, "DELETE"); }}>
        {busy ? "Revoking…" : "Revoke"}
      </button>
      {error && <span role="alert" className="t-caption text-red">{error}</span>}
    </span>
  );
}

/* ---------------- users ---------------- */

type Limits = { monthlyVideos?: number | null; monthlyUsd?: number | null } | null;

export function UserActions({ id, status, platformRole, limits, self }: { id: string; status: string; platformRole: string | null; limits: Limits; self: boolean }) {
  const { busy, error, notice, call, router } = useApi();
  const [videos, setVideos] = useState(limits?.monthlyVideos?.toString() ?? "");
  const [spend, setSpend] = useState(limits?.monthlyUsd?.toString() ?? "");
  const suspended = status !== "active";
  return (
    <div className="grid gap-5">
      <section>
        <h3 className="t-small font-medium">Video credits and monthly limits</h3>
        <p className="t-caption text-fg3 mt-0.5">Leave blank to use the organization or default limit. 0 blocks new videos.</p>
        <form className="flex flex-wrap items-end gap-3 mt-2" onSubmit={(e) => { e.preventDefault(); void call("limits", `/api/admin/users/${id}`, "PATCH", { limits: { monthlyVideos: videos === "" ? null : Number(videos), monthlyUsd: spend === "" ? null : Number(spend) } }, "Limits saved."); }}>
          <label className="grid gap-1"><span className="t-caption text-fg2">Video credits / month</span><input className={`${field} w-32`} inputMode="numeric" value={videos} onChange={(e) => setVideos(e.target.value.replace(/[^\d]/g, ""))} placeholder="default" /></label>
          <label className="grid gap-1"><span className="t-caption text-fg2">Spend / month (USD)</span><input className={`${field} w-32`} inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value.replace(/[^\d.]/g, ""))} placeholder="default" /></label>
          <Button type="submit" variant="secondary" disabled={!!busy}><Spin on={busy === "limits"} />Save limits</Button>
        </form>
      </section>
      <section className="flex flex-wrap gap-2">
        {!self && (
          <Button variant={suspended ? "secondary" : "destructive"} disabled={!!busy}
            onClick={() => { if (suspended || confirm("Suspend this account? They are signed out everywhere and can't sign in until reactivated.")) void call("status", `/api/admin/users/${id}`, "PATCH", { status: suspended ? "active" : "suspended" }, suspended ? "Account reactivated." : "Account suspended."); }}>
            <Spin on={busy === "status"} />{suspended ? "Reactivate account" : "Suspend account"}
          </Button>
        )}
        {!self && (
          <Button variant="secondary" disabled={!!busy}
            onClick={() => { const make = platformRole !== "admin"; if (confirm(make ? "Give this person platform admin access? They will see and manage every account." : "Remove platform admin access?")) void call("role", `/api/admin/users/${id}`, "PATCH", { platformRole: make ? "admin" : null }, make ? "Now a platform admin." : "Platform admin access removed."); }}>
            <Spin on={busy === "role"} />{platformRole === "admin" ? "Remove platform admin" : "Make platform admin"}
          </Button>
        )}
        <Button variant="secondary" disabled={!!busy} onClick={() => { if (confirm("Sign this person out on every device?")) void call("sessions", `/api/admin/users/${id}/sessions`, "DELETE", undefined, "Signed out everywhere."); }}>
          <Spin on={busy === "sessions"} />Sign out everywhere
        </Button>
        {!self && (
          <Button variant="destructive" disabled={!!busy}
            onClick={async () => {
              if (!confirm("Permanently delete this account and everything it owns (lessons, videos, voice, files)? This can't be undone.")) return;
              if (await call("delete", `/api/admin/users/${id}`, "DELETE")) router.push("/admin/users");
            }}>
            <Spin on={busy === "delete"} />Delete account
          </Button>
        )}
      </section>
      <Feedback error={error} notice={notice} />
    </div>
  );
}

/** Re-render the server page every `seconds` while the tab is visible, and on return to it, so usage stays current. */
export function LiveRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  const [at, setAt] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") { router.refresh(); setAt(new Date()); } };
    const id = window.setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [router, seconds]);
  return (
    <span className="inline-flex items-center gap-1.5 t-caption text-fg3" title={at ? `Updated ${at.toLocaleTimeString()}` : undefined}>
      <span className="size-1.5 rounded-full bg-teal animate-pulse" aria-hidden />Live
    </span>
  );
}

const CREDIT_SOURCE: Record<string, string> = { user: "custom", organization: "org", default: "default", "platform-admin": "admin", "local-testing": "testing" };

/**
 * This month's video credits for one user: used of the cap, what's left, and where the cap comes from.
 * Platform admins can set a custom cap for just this user, or return them to the default.
 */
export function CreditCell({ id, used, limit, source, ownLimits, configured, canEdit }: {
  id: string; used: number; limit: number | null; source: string; ownLimits: Limits; configured: number | null; canEdit: boolean;
}) {
  const { busy, error, call } = useApi();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(ownLimits?.monthlyVideos?.toString() ?? "");
  const left = limit == null ? null : Math.max(0, limit - used);
  const tone = limit == null ? "bg-fg3" : left === 0 ? "bg-red" : left! <= Math.max(1, Math.ceil(limit * 0.2)) ? "bg-yellow" : "bg-teal";
  const text = limit == null ? "text-fg2" : left === 0 ? "text-red" : tone === "bg-yellow" ? "text-yellow" : "text-fg2";
  const save = async (monthlyVideos: number | null) => {
    const d = await call("credits", `/api/admin/users/${id}`, "PATCH", { limits: { monthlyVideos, monthlyUsd: ownLimits?.monthlyUsd ?? null } });
    if (d) setOpen(false);
  };
  return (
    <div className="grid gap-1 min-w-40">
      <div className="flex items-baseline justify-end gap-1.5">
        <span className="tabular-nums font-medium">{used}</span>
        <span className="t-caption text-fg3 tabular-nums">/ {limit ?? "∞"}</span>
        {canEdit && !open && (
          <button type="button" className="t-caption text-blue hover:underline ml-1" onClick={() => { setValue(ownLimits?.monthlyVideos?.toString() ?? ""); setOpen(true); }} aria-label="Change video credits for this user">Edit</button>
        )}
      </div>
      {limit != null && (
        <div className="h-1 rounded-full bg-raised overflow-hidden" aria-hidden>
          <div className={`h-full ${tone}`} style={{ width: `${limit === 0 ? 100 : Math.min(100, (used / limit) * 100)}%` }} />
        </div>
      )}
      <p className={`t-caption text-right ${text}`}>
        {limit == null ? "No limit" : limit === 0 ? "Videos turned off" : left === 0 ? "Out of credits" : `${left} left`}
        <span className="text-fg3"> · {CREDIT_SOURCE[source] ?? source}{limit == null && configured != null && (source === "platform-admin" || source === "local-testing") ? ` (cap ${configured}${ownLimits?.monthlyVideos != null ? ", custom" : ""})` : ""}</span>
      </p>
      {open && (
        <form className="flex items-center justify-end gap-1.5 mt-1" onSubmit={(e) => { e.preventDefault(); void save(value === "" ? null : Number(value)); }}>
          <label className="sr-only" htmlFor={`credits-${id}`}>Videos per month</label>
          <input id={`credits-${id}`} autoFocus className={`${field} h-8 md:h-8 w-20 text-right`} inputMode="numeric" value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ""))} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }} placeholder="default" />
          <button type="submit" disabled={!!busy} className="h-8 px-2.5 rounded-[7px] bg-blue text-on-accent t-caption font-medium disabled:opacity-50">{busy ? "…" : "Save"}</button>
          {ownLimits?.monthlyVideos != null && <button type="button" disabled={!!busy} className="t-caption text-fg2 hover:underline" onClick={() => void save(null)}>Reset</button>}
          <button type="button" className="t-caption text-fg3 hover:underline" onClick={() => setOpen(false)}>Cancel</button>
        </form>
      )}
      {error && <p role="alert" className="t-caption text-red text-right">{error}</p>}
    </div>
  );
}

/* ---------------- failed videos ---------------- */

/** Resume restarts a failed or stuck video for its owner (no credit used); Dismiss hides it from the alerts. */
export function VideoAlertActions({ userId, videoId, dismiss = true }: { userId: string; videoId: string; dismiss?: boolean }) {
  const { busy, error, notice, call } = useApi();
  const base = `/api/admin/videos/${userId}/${encodeURIComponent(videoId)}`;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-2">
        <Button variant="secondary" disabled={!!busy || !!notice} onClick={() => void call("resume", `${base}/resume`, "POST", undefined, "Resumed. The teacher will be notified when it's ready.")}>
          <Spin on={busy === "resume"} />Resume
        </Button>
        {dismiss && (
          <button type="button" className="t-caption text-fg3 hover:text-fg hover:underline disabled:opacity-50" disabled={!!busy || !!notice}
            onClick={() => void call("dismiss", `${base}/dismiss`, "POST")}>Dismiss</button>
        )}
      </span>
      {error && <span role="alert" className="t-caption text-red max-w-64 text-right">{error}</span>}
      {notice && <span role="status" className="t-caption text-teal max-w-64 text-right">{notice}</span>}
    </span>
  );
}

/* ---------------- announcements ---------------- */

const KIND_OPTIONS = [["update", "Product update"], ["feature", "New feature"], ["maintenance", "Maintenance"], ["important", "Important"]] as const;

/** Compose an announcement: who sees it, what it says, and when it shows. Dates are entered in the admin's local time. */
export function AnnouncementForm({ orgs, platform }: { orgs: { id: string; name: string }[]; platform: boolean }) {
  const { busy, error, notice, call } = useApi();
  const [audience, setAudience] = useState<"all" | "org" | "users" | "">("");
  const [orgId, setOrgId] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [contacts, setContacts] = useState("");
  const [kind, setKind] = useState("update");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [href, setHref] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const roles = roleFilter === "all" ? "Teachers and students" : roleFilter === "teacher" ? "Teachers only" : "Students only";
  const recipients = !audience ? "Choose an audience" : audience === "users"
    ? `Specific people · ${contacts.split(/[,\n]/).filter((v) => v.trim()).length} contacts`
    : `${audience === "all" ? "Everyone" : orgs.find((org) => org.id === orgId)?.name ?? "Choose an organization"} · ${roles}`;
  const valid = !!audience && (audience !== "org" || !!orgId) && (audience !== "users" || !!contacts.trim()) && !!title.trim();
  const iso = (v: string) => (v ? new Date(v).toISOString() : null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const scheduled = startsAt && new Date(startsAt).getTime() > Date.now() + 60_000;
    if (!valid || busy || !confirm(`${scheduled ? "Schedule" : "Send"} “${title}” for ${recipients}?${audience === "users" ? "\n" + contacts : ""}`)) return;
    const d = await call("send", "/api/admin/announcements", "POST",
      { audience, roleFilter: audience === "users" ? "all" : roleFilter, orgId: audience === "org" ? orgId : undefined, contacts: audience === "users" ? contacts : undefined, kind, title, body, href, startsAt: iso(startsAt), endsAt: iso(endsAt) },
      scheduled ? "Scheduled. It will appear in people's notifications on the start date." : "Sent. It's in people's notifications now.");
    if (d) { setAudience(""); setOrgId(""); setRoleFilter("all"); setTitle(""); setBody(""); setHref(""); setStartsAt(""); setEndsAt(""); setContacts(""); }
  }
  const tabs = [...(platform ? [["all", "Everyone"]] : []), ["org", "An organization"], ["users", "Specific people"]] as [typeof audience, string][];
  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4">
      <fieldset className="grid min-w-0 max-w-full grid-cols-1 gap-1.5">
        <legend className="t-caption text-fg2 mb-1.5">Send to</legend>
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-[9px] bg-raised w-fit">
          {tabs.map(([v, l]) => (
            <label key={v} className="inline-flex min-h-11 items-center gap-2 px-3 rounded-lg cursor-pointer t-small has-checked:bg-surface">
              <input type="radio" name="audience" value={v} checked={audience === v} onChange={() => setAudience(v)} required />{l}
            </label>
          ))}
        </div>
        <p className="t-caption text-fg3">{!audience ? "Choose who should receive this announcement." : audience === "all" ? "Every account, now and anyone who joins while it's live. Shows under Updates." : audience === "org" ? "Every member of one organization. Shows under Updates." : "Only the people you list. Shows under For you, like a direct message."}</p>
      </fieldset>
      {audience && audience !== "users" && (
        <div className="flex flex-wrap gap-3">
          {audience === "org" && (
            <label className="grid grid-cols-1 gap-1.5 w-fit max-w-full"><span className="t-caption text-fg2">Organization</span>
              {orgs.length ? <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className={`${field} w-64`}><option value="">Choose an organization</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
                : <span className="t-small text-fg3">No organizations yet.</span>}
            </label>
          )}
          <label className="grid grid-cols-1 gap-1.5 w-fit max-w-full"><span className="t-caption text-fg2">Who</span>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={`${field} min-w-44`}>
              <option value="all">Teachers and students</option><option value="teacher">Teachers only</option><option value="student">Students only</option>
            </select>
          </label>
        </div>
      )}
      {audience === "users" && (
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Emails or mobile numbers (one per line or comma-separated)</span>
          <textarea value={contacts} onChange={(e) => setContacts(e.target.value)} rows={2} required placeholder={"teacher@school.edu\n+91 98765 43210"} className={`${field} h-auto py-2 resize-y`} />
        </label>
      )}
      <div className="grid sm:grid-cols-[180px_1fr] gap-3">
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>{KIND_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Bangla narration is here" className={field} />
        </label>
      </div>
      <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Message (optional)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000} placeholder="Pick Bangla in Voice & narrators to narrate your next lesson in Bangla." className={`${field} h-auto py-2 resize-y`} />
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-3">
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Link (optional)</span>
          <input value={href} onChange={(e) => setHref(e.target.value)} placeholder="/voice or https://…" className={field} />
        </label>
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Show from</span>
          <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={field} />
          <span className="t-caption text-fg3">Leave empty to send now.</span>
        </label>
        <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Hide after (optional)</span>
          <input type="datetime-local" value={endsAt} min={startsAt || undefined} onChange={(e) => setEndsAt(e.target.value)} className={field} />
          <span className="t-caption text-fg3">e.g. after a maintenance window.</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="w-full t-small font-medium break-words" role="status">Audience · {recipients}</p>
        <Button type="submit" disabled={!!busy || !valid}><Spin on={busy === "send"} />{startsAt && new Date(startsAt).getTime() > Date.now() + 60_000 ? "Schedule announcement" : "Send announcement"}</Button>
        <Feedback error={error} notice={notice} />
      </div>
    </form>
  );
}

export function AnnouncementControls({ id, status }: { id: number; status: "scheduled" | "live" | "ended" }) {
  const { busy, error, call } = useApi();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-3">
        {status !== "ended" && (
          <button type="button" className="t-caption text-fg2 hover:text-fg hover:underline disabled:opacity-50" disabled={!!busy}
            onClick={() => { if (confirm(status === "scheduled" ? "Cancel this scheduled announcement?" : "End this announcement now? It disappears from everyone's notifications.")) void call("end", `/api/admin/announcements/${id}`, "PATCH", { end: true }); }}>
            {status === "scheduled" ? "Cancel" : "End now"}
          </button>
        )}
        <button type="button" className="t-caption text-red hover:underline disabled:opacity-50" disabled={!!busy}
          onClick={() => { if (confirm("Delete this announcement and its read history?")) void call("delete", `/api/admin/announcements/${id}`, "DELETE"); }}>Delete</button>
      </span>
      {error && <span role="alert" className="t-caption text-red">{error}</span>}
    </span>
  );
}

/* ---------------- organizations ---------------- */

export function CreateOrgForm() {
  // The new organization page loads its own data. Refreshing the list races that navigation.
  const { busy, error, notice, call, router } = useApi({ refresh: false });
  const [name, setName] = useState("");
  const [kind, setKind] = useState("school");
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); const d = await call("org", "/api/admin/orgs", "POST", { name, kind }); if (d?.org) router.push(`/admin/orgs/${d.org.id}`); }}>
      <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Name</span><input className={`${field} w-64`} value={name} onChange={(e) => setName(e.target.value)} placeholder="St. Xavier's School" required /></label>
      <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Type</span>
        <select className={field} value={kind} onChange={(e) => setKind(e.target.value)}><option value="school">School</option><option value="institute">Coaching institute</option></select>
      </label>
      <Button type="submit" disabled={!!busy || !name.trim()}><Spin on={busy === "org"} />Create organization</Button>
      <div className="basis-full"><Feedback error={error} notice={notice} /></div>
    </form>
  );
}

export function OrgSettings({ id, name, limits, platform }: { id: string; name: string; limits: Limits; platform: boolean }) {
  const { busy, error, notice, call } = useApi();
  const [n, setN] = useState(name);
  const [videos, setVideos] = useState(limits?.monthlyVideos?.toString() ?? "");
  const [spend, setSpend] = useState(limits?.monthlyUsd?.toString() ?? "");
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
      e.preventDefault();
      const body: Record<string, unknown> = { name: n };
      if (platform) body.limits = { monthlyVideos: videos === "" ? null : Number(videos), monthlyUsd: spend === "" ? null : Number(spend) };
      void call("save", `/api/admin/orgs/${id}`, "PATCH", body, "Saved.");
    }}>
      <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Name</span><input className={`${field} w-64`} value={n} onChange={(e) => setN(e.target.value)} required /></label>
      {platform && <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Videos / member / month</span><input className={`${field} w-36`} inputMode="numeric" value={videos} onChange={(e) => setVideos(e.target.value.replace(/[^\d]/g, ""))} placeholder="default" /></label>}
      {platform && <label className="grid min-w-0 max-w-full grid-cols-1 gap-1.5"><span className="t-caption text-fg2">Spend / member / month</span><input className={`${field} w-36`} inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value.replace(/[^\d.]/g, ""))} placeholder="default" /></label>}
      <Button type="submit" variant="secondary" disabled={!!busy}><Spin on={busy === "save"} />Save</Button>
      <div className="basis-full"><Feedback error={error} notice={notice} /></div>
    </form>
  );
}

export function MemberControls({ orgId, userId, role, platform, self }: { orgId: string; userId: string; role: string; platform: boolean; self: boolean }) {
  const { busy, error, call } = useApi();
  const locked = self || (role === "owner" && !platform);
  return (
    <span className="inline-flex items-center gap-2 justify-end">
      <label className="sr-only" htmlFor={`role-${userId}`}>Role</label>
      <select id={`role-${userId}`} className={`${field} h-8 md:h-8`} value={role} disabled={locked || !!busy}
        onChange={(e) => void call("role", `/api/admin/orgs/${orgId}/members/${userId}`, "PATCH", { role: e.target.value })}>
        {(platform || role === "owner") && <option value="owner">Owner</option>}
        <option value="admin">Admin</option><option value="teacher">Teacher</option><option value="student">Student</option>
      </select>
      {!locked && <button type="button" className="t-caption text-red hover:underline disabled:opacity-50" disabled={!!busy}
        onClick={() => { if (confirm("Remove this person from the organization? Their account and content stay.")) void call("remove", `/api/admin/orgs/${orgId}/members/${userId}`, "DELETE"); }}>Remove</button>}
      {error && <span role="alert" className="t-caption text-red">{error}</span>}
    </span>
  );
}

export function Panel({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 bg-surface border border-subtle rounded-[10px] elev-1 ${className}`}>
      <header className="flex items-center justify-between gap-3 px-4 min-h-12 py-2 border-b border-subtle"><h2 className="t-small font-medium">{title}</h2>{action}</header>
      <div className="p-4">{children}</div>
    </section>
  );
}
