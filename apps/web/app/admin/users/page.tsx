import Link from "next/link";
import { Download } from "lucide-react";
import { listUsers, listOrgs } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { CreditCell, InviteForm, LiveRefresh, Panel, field } from "../actions";
import { ago, date, num, usd, who } from "../format";

export const metadata = { title: "Users" };
type Search = Promise<{ q?: string; status?: string; sort?: string; page?: string }>;

const SORTS = [["", "Newest"], ["seen", "Last active"], ["spend", "Spend this month"], ["videos", "Videos this month"], ["name", "Name"]] as const;
const STATUSES = [["", "All"], ["active", "Active"], ["suspended", "Suspended"], ["admins", "Platform admins"]] as const;

export default async function UsersPage({ searchParams }: { searchParams: Search }) {
  const { scope } = await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const [{ users, total, limit }, orgs] = await Promise.all([
    listUsers(scope, { q: sp.q, status: sp.status, sort: sp.sort, page }),
    listOrgs(scope),
  ]);
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, status: sp.status, sort: sp.sort, ...over })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="t-h1">Users</h1>
          <p className="t-small text-fg2 mt-1 flex flex-wrap items-center gap-x-3">{num(total)} {total === 1 ? "account" : "accounts"}. Video credits reset on the 1st of each month.<LiveRefresh /></p>
        </div>
        <a href={`/api/admin/users/export${qs({ page: undefined })}`} className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[7px] border border-subtle bg-surface t-small hover:bg-raised"><Download size={15} aria-hidden />Export CSV</a>
      </header>

      <details className="bg-surface border border-subtle rounded-[10px] elev-1 group">
        <summary className="px-4 h-12 flex items-center t-small font-medium cursor-pointer list-none">Invite people <span className="ml-auto t-caption text-fg3 group-open:hidden">Open</span></summary>
        <div className="px-4 pb-4"><InviteForm orgs={orgs.map((o) => ({ id: o.id, name: o.name }))} platform={scope.platform} /></div>
      </details>

      <form className="flex flex-wrap items-end gap-3" role="search">
        <label className="grid gap-1.5 flex-1 min-w-56"><span className="t-caption text-fg2">Search</span><input name="q" defaultValue={sp.q} placeholder="Name, email or phone" className={field} /></label>
        <details className="rounded-lg border border-subtle px-3">
          <summary className="cursor-pointer py-2 t-small">Filters and sort · {[sp.status, sp.sort].filter(Boolean).length} active</summary>
          <div className="flex flex-wrap gap-3 pb-3">
            <label className="grid gap-1.5"><span className="t-caption text-fg2">Show</span>
              <select name="status" defaultValue={sp.status ?? ""} className={field}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
            <label className="grid gap-1.5"><span className="t-caption text-fg2">Sort by</span>
              <select name="sort" defaultValue={sp.sort ?? ""} className={field}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
          </div>
        </details>
        <button className="h-10 md:h-9 px-3.5 rounded-[7px] bg-blue text-on-accent t-small font-medium">Apply</button>
      </form>

      <Panel title="Accounts" className="overflow-hidden">
        {users.length === 0 ? <p className="t-small text-fg3">No accounts match.</p> : (
          <div className="admin-records overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[920px]">
              <thead>
                <tr className="text-left t-caption text-fg3 border-b border-subtle">
                  <th className="font-medium px-4 py-2.5">User</th><th className="font-medium px-4 py-2.5">Organization</th><th className="font-medium px-4 py-2.5">Last active</th>
                  <th className="font-medium px-4 py-2.5 text-right">Video credits (month)</th><th className="font-medium px-4 py-2.5 text-right">Spend (month)</th><th className="font-medium px-4 py-2.5 text-right">Lifetime</th><th className="font-medium px-4 py-2.5 text-right">Lessons</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-subtle last:border-0 hover:bg-raised/50">
                    <td data-label="User" className="px-4 py-2.5">
                      <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">{who(u)}</Link>
                      <div className="t-caption text-fg3 flex flex-wrap gap-x-2">
                        {u.name && <span>{u.email || u.phone}</span>}
                        <span>joined {date(u.createdAt)}</span>
                        {u.platformRole === "admin" && <span className="text-purple">platform admin</span>}
                        {u.status !== "active" && <span className="text-red">suspended</span>}
                      </div>
                    </td>
                    <td data-label="Organization" className="px-4 py-2.5 t-caption text-fg2">{u.orgs.map((o) => `${o.name} · ${o.role}`).join(", ") || "—"}</td>
                    <td data-label="Last active" className="px-4 py-2.5 t-caption text-fg2 whitespace-nowrap">{ago(u.lastSeenAt)}</td>
                    <td data-label="Video credits (month)" className="px-4 py-2.5"><CreditCell id={u.id} used={u.videosMonth} limit={u.limits.monthlyVideos} source={u.limits.source.videos} ownLimits={u.ownLimits} configured={u.configuredVideos} canEdit={scope.platform} /></td>
                    <td data-label="Spend (month)" className="px-4 py-2.5 text-right tabular-nums">{usd(u.usdMonth)}</td>
                    <td data-label="Lifetime" className="px-4 py-2.5 text-right tabular-nums t-caption text-fg2">{num(u.videosTotal)} · {usd(u.usdTotal)}</td>
                    <td data-label="Lessons" className="px-4 py-2.5 text-right tabular-nums">{num(u.lessons)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between t-small">
          {page > 1 ? <Link href={`/admin/users${qs({ page: page - 1 })}`} className="text-blue hover:underline">← Previous</Link> : <span />}
          <span className="text-fg3">Page {page} of {pages}</span>
          {page < pages ? <Link href={`/admin/users${qs({ page: page + 1 })}`} className="text-blue hover:underline">Next →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
