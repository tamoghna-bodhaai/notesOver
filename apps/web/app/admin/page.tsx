import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { overview } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { DailyBars } from "./DailyBars";
import { Panel } from "./actions";
import { num, usd, who } from "./format";

export const metadata = { title: "Overview" };

function Stat({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <p className="t-caption text-fg2">{label}</p>
      <p className="text-[26px] leading-8 font-semibold tracking-[-0.02em] mt-1 tabular-nums">{value}</p>
      {sub && <p className="t-caption text-fg3 mt-0.5">{sub}</p>}
    </>
  );
  const cls = "bg-surface border border-subtle rounded-[10px] elev-1 p-4 block";
  return href ? <Link href={href} className={`${cls} hover:bg-raised`}>{body}</Link> : <div className={cls}>{body}</div>;
}

export default async function AdminOverview() {
  const { scope } = await requireAdmin();
  const o = await overview(scope);
  const month = new Date().toLocaleDateString("en-IN", { month: "long", timeZone: "Asia/Kolkata" });
  const failRate = o.month.videos ? Math.round((o.month.failed / o.month.videos) * 100) : 0;
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="t-h1">Overview</h1>
        <p className="t-small text-fg2 mt-1">{scope.platform ? "Every account on this deployment." : "Members of the organizations you administer."} Times are India time.</p>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Users" value={num(o.totals.users)} sub={`${num(o.totals.new30)} joined in 30 days`} href="/admin/users" />
        <Stat label="Active (7 days)" value={num(o.totals.active7)} sub={`${num(o.totals.active1)} today`} href="/admin/users?sort=seen" />
        <Stat label={`Videos in ${month}`} value={num(o.month.videos)} sub={`${num(o.month.done)} finished · ${num(o.month.failed)} failed`} />
        <Stat label={`AI spend in ${month}`} value={usd(o.spend)} sub={o.month.videos ? `${usd(o.spend / o.month.videos)} per video` : "No videos yet"} href="/admin/users?sort=spend" />
      </div>

      {(failRate >= 20 || o.totals.suspended > 0 || o.pendingInvites > 0) && (
        <div className="flex flex-wrap gap-2">
          {failRate >= 20 && <span className="inline-flex items-center gap-1.5 t-caption px-2.5 py-1 rounded-[6px] border border-red/40 text-red"><AlertTriangle size={13} aria-hidden />{failRate}% of this month&apos;s videos failed</span>}
          {o.totals.suspended > 0 && <Link href="/admin/users?status=suspended" className="t-caption px-2.5 py-1 rounded-[6px] border border-subtle text-fg2 hover:text-fg">{o.totals.suspended} suspended</Link>}
          {o.pendingInvites > 0 && <Link href="/admin/invites" className="t-caption px-2.5 py-1 rounded-[6px] border border-subtle text-fg2 hover:text-fg">{o.pendingInvites} open invites</Link>}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-3">
        <DailyBars title="Sign-ups" data={o.days.map((d) => ({ day: d.day, value: d.signups }))} />
        <DailyBars title="Videos started" data={o.days.map((d) => ({ day: d.day, value: d.videos }))} />
        <DailyBars title="AI spend (USD)" data={o.days.map((d) => ({ day: d.day, value: d.usd }))} unit="usd" />
      </div>

      <Panel title={`Top spenders in ${month}`} action={<Link href="/admin/users?sort=spend" className="t-caption text-blue hover:underline">All users</Link>}>
        {o.top.length === 0 ? <p className="t-small text-fg3">No AI spend recorded this month.</p> : (
          <table className="w-full t-small">
            <thead><tr className="text-left t-caption text-fg3"><th className="font-medium pb-2">User</th><th className="font-medium pb-2 text-right">Videos</th><th className="font-medium pb-2 text-right">Spend</th></tr></thead>
            <tbody>
              {o.top.map((u) => (
                <tr key={u.id} className="border-t border-subtle">
                  <td className="py-2"><Link href={`/admin/users/${u.id}`} className="hover:underline">{who(u)}</Link></td>
                  <td className="py-2 text-right tabular-nums">{num(u.videos)}</td>
                  <td className="py-2 text-right tabular-nums">{usd(u.usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
