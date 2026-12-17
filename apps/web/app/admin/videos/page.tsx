import Link from "next/link";
import { listVideos } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { Panel, VideoAlertActions, field } from "../actions";
import { STATE_TONE, dateTime, dur, num, stateLabel, usd, who } from "../format";

export const metadata = { title: "Videos" };
type Search = Promise<{ q?: string; state?: string; user?: string; sort?: string; days?: string; page?: string }>;

const STATES = [["", "All"], ["done", "Finished"], ["failed", "Failed"], ["rendering", "Rendering"], ["planning", "Planning"], ["review", "In review"], ["paused", "Paused"]] as const;
const SORTS = [["", "Newest"], ["cost", "Most expensive"], ["slow", "Slowest"]] as const;
const RANGES = [["", "All time"], ["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
      <p className="t-caption text-fg2">{label}</p>
      <p className="text-[24px] leading-8 font-semibold tracking-[-0.02em] mt-1 tabular-nums">{value}</p>
      {sub && <p className="t-caption text-fg3 mt-0.5">{sub}</p>}
    </div>
  );
}

export default async function VideosPage({ searchParams }: { searchParams: Search }) {
  const { scope } = await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const { videos, total, limit, stats, errors } = await listVideos(scope, { q: sp.q, state: sp.state, userId: sp.user, sort: sp.sort, days: Number(sp.days) || undefined, page });
  const qs = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, state: sp.state, user: sp.user, sort: sp.sort, days: sp.days, ...over })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const pages = Math.max(1, Math.ceil(total / limit));
  const failRate = stats.videos ? Math.round((stats.failed / stats.videos) * 100) : 0;
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="t-h1">Videos</h1>
        <p className="t-small text-fg2 mt-1">Every generation with its AI cost, time taken and errors. Teachers never see costs. Times are India time.</p>
        <a href="#video-results" className="inline-flex min-h-11 items-center text-blue underline">Jump to video results</a>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Videos" value={num(stats.videos)} sub={`${num(stats.done)} finished · ${num(stats.failed)} failed (${failRate}%)`} />
        <Stat label="AI spend" value={usd(stats.usd)} sub={stats.videos ? `${usd(stats.usd / stats.videos)} per video` : undefined} />
        <Stat label="Median time to finish" value={dur(stats.median_seconds)} sub={`Average ${dur(stats.avg_seconds)}`} />
        <Stat label="Per finished video" value={stats.done ? usd(stats.usd / stats.done) : "—"} sub="Spend incl. failed runs ÷ finished" />
      </div>

      <form className="flex flex-wrap items-end gap-3" role="search">
        {sp.user && <input type="hidden" name="user" value={sp.user} />}
        <label className="grid gap-1.5 flex-1 min-w-56"><span className="t-caption text-fg2">Search</span><input name="q" defaultValue={sp.q} placeholder="Problem, error, user or video id" className={field} /></label>
        <label className="grid gap-1.5"><span className="t-caption text-fg2">Status</span>
          <select name="state" defaultValue={sp.state ?? ""} className={field}>{STATES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className="grid gap-1.5"><span className="t-caption text-fg2">Started</span>
          <select name="days" defaultValue={sp.days ?? ""} className={field}>{RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label className="grid gap-1.5"><span className="t-caption text-fg2">Sort by</span>
          <select name="sort" defaultValue={sp.sort ?? ""} className={field}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <button className="h-10 md:h-9 px-3.5 rounded-[7px] bg-blue text-on-accent t-small font-medium">Apply</button>
        {sp.user && <Link href={`/admin/videos${qs({ user: undefined, page: undefined })}`} className="h-10 md:h-9 inline-flex items-center t-small text-blue hover:underline">Show all users</Link>}
      </form>

      {errors.length > 0 && (
        <Panel title="Most common errors">
          <ul className="grid gap-1.5 t-small">
            {errors.map((e) => (
              <li key={e.error} className="flex items-baseline gap-3">
                <span className="tabular-nums text-red w-10 shrink-0 text-right">{num(e.n)}×</span>
                <Link href={`/admin/videos${qs({ q: e.error.slice(0, 60), state: "failed", page: undefined })}`} className="truncate hover:underline font-mono t-caption" title={e.error}>{e.error}</Link>
                <span className="ml-auto t-caption text-fg3 whitespace-nowrap">last {dateTime(e.last)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div id="video-results" tabIndex={-1}>
        <Panel title={`${num(total)} ${total === 1 ? "video" : "videos"}`} className="overflow-hidden">
          {videos.length === 0 ? <p className="t-small text-fg3">No videos match.</p> : (
            <div className="admin-records overflow-x-auto -m-4">
              <table className="w-full t-small min-w-[980px]">
                <thead>
                  <tr className="text-left t-caption text-fg3 border-b border-subtle">
                    <th className="font-medium px-4 py-2.5">Video</th><th className="font-medium px-4 py-2.5">User</th><th className="font-medium px-4 py-2.5">Status</th>
                    <th className="font-medium px-4 py-2.5">Started</th><th className="font-medium px-4 py-2.5 text-right">Time</th><th className="font-medium px-4 py-2.5 text-right">AI calls</th><th className="font-medium px-4 py-2.5 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {videos.map((v) => (
                    <tr key={`${v.userId}/${v.videoId}`} className="border-b border-subtle last:border-0 align-top hover:bg-raised/50">
                      <td data-label="Video" className="px-4 py-2.5 max-w-[380px]">
                        <Link href={`/admin/videos/${v.userId}/${encodeURIComponent(v.videoId)}`} className="font-medium hover:underline block truncate">{v.title || v.problem || v.videoId}</Link>
                        <p className="t-caption text-fg3 truncate">{[v.length, v.style, v.narrator, v.batchId ? "lesson batch" : null].filter(Boolean).join(" · ")}</p>
                        {v.state === "failed" && v.error && <p className="t-caption text-red truncate" title={v.error}>{v.error}</p>}
                      </td>
                      <td data-label="User" className="px-4 py-2.5"><Link href={`/admin/videos${qs({ user: v.userId, page: undefined })}`} className="hover:underline">{who(v.user)}</Link></td>
                      <td data-label="Status" className={`px-4 py-2.5 t-caption capitalize ${STATE_TONE[v.state] ?? "text-fg2"}`}>
                        {stateLabel(v.state)}{v.state !== "done" && v.state !== "failed" ? <span className="text-fg3"> · {v.stage}</span> : null}
                        {v.state === "failed" && <div className="mt-1.5 normal-case"><VideoAlertActions userId={v.userId} videoId={v.videoId} dismiss={false} /></div>}
                      </td>
                      <td data-label="Started" className="px-4 py-2.5 t-caption text-fg2 whitespace-nowrap">{dateTime(v.createdAt)}</td>
                      <td data-label="Time" className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{dur(v.seconds)}</td>
                      <td data-label="AI calls" className="px-4 py-2.5 text-right tabular-nums">{num(v.calls)}</td>
                      <td data-label="Cost" className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{usd(v.usd)}{v.pending ? <span className="text-fg3">+</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between t-small">
          {page > 1 ? <Link href={`/admin/videos${qs({ page: page - 1 })}`} className="text-blue hover:underline">Previous</Link> : <span />}
          <span className="text-fg3">Page {page} of {pages}</span>
          {page < pages ? <Link href={`/admin/videos${qs({ page: page + 1 })}`} className="text-blue hover:underline">Next</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
