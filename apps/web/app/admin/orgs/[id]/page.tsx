import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { orgDetail } from "@/lib/server/admin";
import { orNotFound, requireAdmin } from "@/lib/server/adminPage";
import { InviteForm, MemberControls, OrgSettings, Panel, RevokeInvite } from "../../actions";
import { ago, date, num, usd, who } from "../../format";

export const metadata = { title: "Organization" };

export default async function OrgPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, scope } = await requireAdmin();
  const { id } = await params;
  const { org, members, invites } = await orNotFound(orgDetail(scope, id));
  const spend = members.reduce((s, m) => s + m.usd_month, 0);
  const videos = members.reduce((s, m) => s + m.videos_month, 0);
  return (
    <div className="grid gap-6">
      <Link href="/admin/orgs" className="t-small text-fg2 hover:text-fg inline-flex items-center gap-1.5 w-fit"><ArrowLeft size={14} aria-hidden />All organizations</Link>
      <header>
        <h1 className="t-h1">{org.name}</h1>
        <p className="t-small text-fg2 mt-1 capitalize">{org.kind} · created {date(org.createdAt)} · {num(members.length)} members · {num(videos)} videos and {usd(spend)} this month</p>
      </header>

      <Panel title="Settings"><OrgSettings id={org.id} name={org.name} limits={org.limits} platform={scope.platform} /></Panel>

      <Panel title={`Members (${members.length})`} className="overflow-hidden">
        {members.length === 0 ? <p className="t-small text-fg3">No members yet. Invite someone below.</p> : (
          <div className="overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[720px]">
              <thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2.5">Person</th><th className="font-medium px-4 py-2.5">Last active</th><th className="font-medium px-4 py-2.5 text-right">Videos (month)</th><th className="font-medium px-4 py-2.5 text-right">Spend (month)</th><th className="font-medium px-4 py-2.5 text-right">Role</th></tr></thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b border-subtle last:border-0">
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/users/${m.id}`} className="font-medium hover:underline">{who(m)}</Link>
                      <div className="t-caption text-fg3">{m.name ? m.email || m.phone : null}{m.status !== "active" && <span className="text-red ml-2">suspended</span>}</div>
                    </td>
                    <td className="px-4 py-2.5 t-caption text-fg2">{ago(m.last_seen_at)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{num(m.videos_month)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{usd(m.usd_month)}</td>
                    <td className="px-4 py-2.5 text-right"><MemberControls orgId={org.id} userId={m.id} role={m.role} platform={scope.platform} self={m.id === user.id} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Invite to this organization"><InviteForm orgs={[]} platform={scope.platform} fixedOrgId={org.id} /></Panel>

      {invites.length > 0 && (
        <Panel title={`Open invites (${invites.length})`}>
          <ul className="grid gap-2">
            {invites.map((i) => (
              <li key={i.id} className="flex justify-between gap-3 t-small border-t border-subtle first:border-0 pt-2 first:pt-0">
                <span>{i.email || i.phone}<span className="t-caption text-fg3 ml-2 capitalize">{i.role} · expires {date(i.expiresAt)}</span></span>
                <RevokeInvite id={i.id} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
