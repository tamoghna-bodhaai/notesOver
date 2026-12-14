import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { userDetail } from "@/lib/server/admin";
import { orNotFound, requireAdmin } from "@/lib/server/adminPage";
import { LiveRefresh, Panel, UserActions } from "../../actions";
import { ago, dateTime, date, num, usd, who } from "../../format";

export const metadata = { title: "User" };

const STATE_TONE: Record<string, string> = { done: "text-teal", failed: "text-red", rendering: "text-blue", planning: "text-blue", review: "text-yellow", paused: "text-fg3" };
const SOURCE: Record<string, string> = {
  user: "set for this user", organization: "from organization", default: "default",
  "platform-admin": "platform admin", "local-testing": "local testing",
};

function device(ua: string | null) {
  if (!ua) return "Unknown device";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${br} on ${os}`;
}

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: me, scope } = await requireAdmin();
  const { id } = await params;
  const d = await orNotFound(userDetail(scope, id));
  const u = d.user;
  const capV = d.limits.monthlyVideos, capU = d.limits.monthlyUsd;
  const leftV = capV == null ? null : Math.max(0, capV - d.month.videos);
  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/admin/users" className="t-small text-fg2 hover:text-fg inline-flex items-center gap-1.5 w-fit"><ArrowLeft size={14} aria-hidden />All users</Link>
        <LiveRefresh />
      </div>
      <header className="flex flex-wrap items-start gap-4">
        {u.avatarUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={u.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-12 rounded-full" />
          : <span className="grid place-items-center size-12 rounded-full bg-raised text-[18px] font-semibold" aria-hidden>{who(u).slice(0, 1).toUpperCase()}</span>}
        <div className="min-w-0">
          <h1 className="t-h1 flex flex-wrap items-center gap-2">{who(u)}
            {u.platformRole === "admin" && <span className="t-caption px-1.5 py-0.5 rounded-[5px] border border-purple/50 text-purple">Platform admin</span>}
            {u.status !== "active" && <span className="t-caption px-1.5 py-0.5 rounded-[5px] border border-red/50 text-red">Suspended</span>}
          </h1>
          <p className="t-small text-fg2 mt-1 flex flex-wrap gap-x-3">
            {u.email && <span>{u.email}</span>}{u.phone && <span>{u.phone}</span>}
            <span>Joined {date(u.createdAt)}</span><span>Last active {ago(u.lastSeenAt)}</span>
            <span>Sign-in provider {u.authProvider === "clerk" ? "Clerk" : u.authProvider === "firebase" ? "Firebase (legacy)" : u.authProvider}</span>
          </p>
          <p className="t-caption text-fg3 mt-1">{d.orgs.map((o) => <Link key={o.id} href={`/admin/orgs/${o.id}`} className="hover:underline mr-3">{o.name} · {o.role}</Link>)}</p>
        </div>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
          <p className="t-caption text-fg2">Video credits this month</p>
          <p className="text-[24px] font-semibold tabular-nums mt-1">{num(d.month.videos)}<span className="t-small text-fg3 font-normal">{capV != null ? ` / ${capV}` : ""}</span></p>
          {capV != null && (
            <div className="h-1.5 rounded-full bg-raised overflow-hidden my-1.5" aria-hidden>
              <div className={`h-full ${leftV === 0 ? "bg-red" : leftV! <= Math.max(1, Math.ceil(capV * 0.2)) ? "bg-yellow" : "bg-teal"}`} style={{ width: `${capV === 0 ? 100 : Math.min(100, (d.month.videos / capV) * 100)}%` }} />
            </div>
          )}
          <p className={`t-caption ${leftV === 0 ? "text-red" : "text-fg3"}`}>
            {capV == null ? "No limit" : capV === 0 ? "Videos turned off" : leftV === 0 ? "Out of credits" : `${leftV} left`} · limit {capV ?? "none"} ({SOURCE[d.limits.source.videos]})
          </p>
        </div>
        <div className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
          <p className="t-caption text-fg2">AI spend this month</p>
          <p className="text-[24px] font-semibold tabular-nums mt-1">{usd(d.month.usd)}<span className="t-small text-fg3 font-normal">{capU != null ? ` / ${usd(capU)}` : ""}</span></p>
          <p className="t-caption text-fg3">Limit: {capU != null ? usd(capU) : "none"} ({SOURCE[d.limits.source.usd]})</p>
        </div>
        <div className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
          <p className="t-caption text-fg2">Content</p>
          <p className="text-[24px] font-semibold tabular-nums mt-1">{num(d.counts.lessons)} <span className="t-small text-fg3 font-normal">lessons</span></p>
          <p className="t-caption text-fg3">{num(d.counts.materials)} uploads · {num(d.counts.student_links)} student links</p>
        </div>
        <div className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
          <p className="t-caption text-fg2">Tutor &amp; voice</p>
          <p className="text-[24px] font-semibold tabular-nums mt-1">{num(d.counts.tutor_sessions)} <span className="t-small text-fg3 font-normal">tutor sessions</span></p>
          <p className="t-caption text-fg3">{d.counts.voice ? "Cloned voice set up" : "No cloned voice"}</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <Panel title="Last 6 months">
          <table className="w-full t-small">
            <thead><tr className="text-left t-caption text-fg3"><th className="font-medium pb-2">Month</th><th className="font-medium pb-2 text-right">Videos</th><th className="font-medium pb-2 text-right">Spend</th></tr></thead>
            <tbody>
              {d.months.map((m) => (
                <tr key={m.month} className="border-t border-subtle">
                  <td className="py-2">{new Date(m.month + "-01T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</td>
                  <td className="py-2 text-right tabular-nums">{num(m.videos)}</td>
                  <td className="py-2 text-right tabular-nums">{usd(m.usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Spend by stage this month">
          {d.byStage.length === 0 ? <p className="t-small text-fg3">Nothing yet this month.</p> : (
            <table className="w-full t-small">
              <thead><tr className="text-left t-caption text-fg3"><th className="font-medium pb-2">Stage</th><th className="font-medium pb-2 text-right">Model calls</th><th className="font-medium pb-2 text-right">Spend</th></tr></thead>
              <tbody>{d.byStage.map((s) => <tr key={s.stage} className="border-t border-subtle"><td className="py-2 capitalize">{s.stage}</td><td className="py-2 text-right tabular-nums">{num(s.calls)}</td><td className="py-2 text-right tabular-nums">{usd(s.usd)}</td></tr>)}</tbody>
            </table>
          )}
        </Panel>
      </div>

      {scope.platform && (
        <Panel title="Manage account">
          <UserActions id={u.id} status={u.status} platformRole={u.platformRole} limits={u.limits} self={u.id === me.id} />
        </Panel>
      )}

      <Panel title="Recent videos" className="overflow-hidden" action={<Link href={`/admin/videos?user=${u.id}`} className="t-caption text-blue hover:underline">All videos</Link>}>
        {d.jobs.length === 0 ? <p className="t-small text-fg3">No videos yet.</p> : (
          <div className="overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[700px]">
              <thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2.5">Problem</th><th className="font-medium px-4 py-2.5">Status</th><th className="font-medium px-4 py-2.5">Started</th><th className="font-medium px-4 py-2.5 text-right">Cost</th></tr></thead>
              <tbody>
                {d.jobs.map((j) => (
                  <tr key={j.video_id} className="border-b border-subtle last:border-0 align-top">
                    <td className="px-4 py-2.5 max-w-[420px]"><Link href={`/admin/videos/${u.id}/${encodeURIComponent(j.video_id)}`} className="truncate block hover:underline">{j.problem || j.video_id}</Link>{j.state === "failed" && j.error && <p className="t-caption text-red truncate" title={j.error}>{j.error}</p>}</td>
                    <td className={`px-4 py-2.5 t-caption capitalize ${STATE_TONE[j.state] ?? "text-fg2"}`}>{j.state === "done" ? "finished" : j.state}</td>
                    <td className="px-4 py-2.5 t-caption text-fg2 whitespace-nowrap">{dateTime(j.created_at)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{usd(j.usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Textbook and corpus costs" className="overflow-hidden">
        {d.corpusCosts.length === 0 ? <p className="t-small text-fg3">No corpus costs recorded.</p> : (
          <div className="overflow-x-auto -m-4"><table className="w-full t-small min-w-[600px]">
            <thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2.5">Material</th><th className="font-medium px-4 py-2.5">Last call</th><th className="font-medium px-4 py-2.5 text-right">AI calls</th><th className="font-medium px-4 py-2.5 text-right">Cost</th></tr></thead>
            <tbody>{d.corpusCosts.map((c) => <tr key={c.corpus_id} className="border-b border-subtle last:border-0">
              <td className="px-4 py-2.5"><Link href={`/admin/users/${u.id}/corpus/${c.corpus_id}`} className="text-blue hover:underline">{c.name ?? "Deleted material"}</Link></td>
              <td className="px-4 py-2.5 text-fg2">{dateTime(new Date(c.last_at * 1000))}</td><td className="px-4 py-2.5 text-right tabular-nums">{num(c.calls)}</td><td className="px-4 py-2.5 text-right tabular-nums">{usd(c.usd)}{c.pending ? ` (+${c.pending} pending)` : ""}</td>
            </tr>)}</tbody>
          </table></div>
        )}
        <p className="t-caption text-fg3 mt-4">All-time charges for this user, including use of shared material.</p>
      </Panel>

      <div className="grid lg:grid-cols-2 gap-3">
        {scope.platform && (
          <Panel title={`Signed-in devices (${d.sessions.length})`}>
            {d.sessions.length === 0 ? <p className="t-small text-fg3">Not signed in anywhere.</p> : (
              <ul className="grid gap-2">
                {d.sessions.map((s) => (
                  <li key={s.id} className="t-small flex justify-between gap-3 border-t border-subtle first:border-0 pt-2 first:pt-0">
                    <span>{device(s.userAgent)}<span className="block t-caption text-fg3">via {s.method === "google.com" ? "Google" : s.method ?? "unknown"}{s.ip ? ` · ${s.ip}` : ""}</span></span>
                    <span className="t-caption text-fg2 text-right whitespace-nowrap">active {ago(s.lastUsedAt)}<span className="block text-fg3">since {date(s.createdAt)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        <Panel title="Activity" action={<Link href={`/admin/audit?user=${u.id}`} className="t-caption text-blue hover:underline">Full log</Link>}>
          {d.events.length === 0 ? <p className="t-small text-fg3">No recorded activity.</p> : (
            <ul className="grid gap-2">
              {d.events.slice(0, 12).map((e) => (
                <li key={e.id} className="t-small flex justify-between gap-3 border-t border-subtle first:border-0 pt-2 first:pt-0">
                  <span><code className="t-caption font-mono text-fg">{e.action}</code>{e.actorId && e.actorId !== u.id && <span className="t-caption text-fg3"> by {who({ name: e.actorName, email: e.actorEmail, phone: e.actorPhone })}</span>}</span>
                  <span className="t-caption text-fg2 whitespace-nowrap">{dateTime(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
