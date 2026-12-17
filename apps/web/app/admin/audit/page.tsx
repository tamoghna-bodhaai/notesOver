import Link from "next/link";
import { auditLog } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { Panel, field } from "../actions";
import { dateTime, who } from "../format";

export const metadata = { title: "Audit log" };
type Search = Promise<{ action?: string; user?: string; page?: string }>;

const FILTERS = [["", "Everything"], ["auth.", "Sign-ins and sign-outs"], ["admin.user", "Account changes"], ["admin.member", "Membership changes"], ["admin.invite", "Invites"], ["admin.org", "Organizations"]] as const;

const actionLabels: Record<string, string> = {
  "auth.sign_in": "Signed in", "auth.sign_out": "Signed out", "auth.sign_up": "Created account",
  "user.profile": "Updated profile", "admin.user.update": "Updated account", "admin.user.delete": "Deleted account",
  "admin.user.sign_out_everywhere": "Signed user out on all devices", "admin.users.export": "Exported accounts",
  "admin.member.role": "Changed member role", "admin.member.remove": "Removed member",
  "admin.org.create": "Created organization", "admin.org.update": "Updated organization",
  "admin.invite.create": "Created invites", "admin.invite.revoke": "Revoked invite",
  "admin.video.resume": "Resumed video", "admin.video.dismiss_alert": "Dismissed video alert",
  "admin.announcement.create": "Created announcement", "admin.announcement.end": "Ended announcement",
  "admin.announcement.delete": "Deleted announcement",
};

function summary(meta: unknown) {
  if (!meta || typeof meta !== "object") return "";
  return Object.entries(meta as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ");
}

export default async function AuditPage({ searchParams }: { searchParams: Search }) {
  const { scope } = await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const { events, hasMore } = await auditLog(scope, { action: sp.action, userId: sp.user, page });
  const qs = (p: number) => { const u = new URLSearchParams(); if (sp.action) u.set("action", sp.action); if (sp.user) u.set("user", sp.user); if (p > 1) u.set("page", String(p)); const s = u.toString(); return s ? `?${s}` : ""; };
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="t-h1">Audit log</h1>
        <p className="t-small text-fg2 mt-1">Every sign-in and admin action, newest first.{sp.user && <> Filtered to one person. <Link href="/admin/audit" className="text-blue hover:underline">Show everyone</Link></>}</p>
      </header>
      <form className="flex flex-wrap items-end gap-3">
        {sp.user && <input type="hidden" name="user" value={sp.user} />}
        <label className="grid gap-1.5"><span className="t-caption text-fg2">Show</span>
          <select name="action" defaultValue={sp.action ?? ""} className={field}>{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <button className="h-10 md:h-9 px-3.5 rounded-[7px] bg-blue text-on-accent t-small font-medium">Apply</button>
      </form>
      <Panel title="Events" className="overflow-hidden">
        {events.length === 0 ? <p className="t-small text-fg3">No events.</p> : (
          <div className="admin-records overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[760px]">
              <thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2.5">When</th><th className="font-medium px-4 py-2.5">Who</th><th className="font-medium px-4 py-2.5">Action</th><th className="font-medium px-4 py-2.5">Details</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-b border-subtle last:border-0 align-top">
                    <td data-label="When" className="px-4 py-2.5 t-caption text-fg2 whitespace-nowrap">{dateTime(e.at)}</td>
                    <td data-label="Who" className="px-4 py-2.5">{e.actorId ? <Link href={`/admin/users/${e.actorId}`} className="hover:underline">{who({ name: e.actorName, email: e.actorEmail, phone: e.actorPhone })}</Link> : <span className="text-fg3">System</span>}{e.ip && <div className="t-caption text-fg3">{e.ip}</div>}</td>
                    <td data-label="Action" className="px-4 py-2.5"><span>{actionLabels[e.action] ?? e.action.replace(/[._]/g, " ")}</span><code className="block t-caption font-mono text-fg2 break-all">{e.action}</code>{e.targetType === "user" && e.targetId && e.targetId !== e.actorId && <div><Link href={`/admin/users/${e.targetId}`} className="t-caption text-blue hover:underline">target user</Link></div>}</td>
                    <td data-label="Details" className="px-4 py-2.5 t-caption text-fg2 break-all max-w-[420px]">{summary(e.meta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {(page > 1 || hasMore) && (
        <nav aria-label="Pages" className="flex items-center justify-between t-small">
          {page > 1 ? <Link href={`/admin/audit${qs(page - 1)}`} className="text-blue hover:underline">← Newer</Link> : <span />}
          <span className="text-fg3">Page {page}</span>
          {hasMore ? <Link href={`/admin/audit${qs(page + 1)}`} className="text-blue hover:underline">Older →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
