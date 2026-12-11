import { Fragment } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { videoDetail } from "@/lib/server/admin";
import { orNotFound, requireAdmin } from "@/lib/server/adminPage";
import { Panel, VideoAlertActions } from "../../../actions";
import { STATE_TONE, dateTime, dur, num, stateLabel, usd, who } from "../../../format";

export const metadata = { title: "Video" };

const STAGE_LABEL: Record<string, string> = { plan: "Planning", planning: "Planning", solve: "Solving", script: "Script writing", voicing: "Narration (TTS)", codegen: "Animation code", repair: "Animation fixes", tutor: "Live tutor" };
const secs = (a: Date | null, b: Date | null) => (a && b ? (b.getTime() - a.getTime()) / 1000 : null);
const fine = (n: number | null) => (n == null ? "pending" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);

type Scene = { idx?: number; status?: string; duration?: number | null; qualityWarnings?: string[] };

export default async function VideoPage({ params }: { params: Promise<{ userId: string; videoId: string }> }) {
  const { scope } = await requireAdmin();
  const { userId, videoId } = await params;
  const { job, user, cost, byModel } = await orNotFound(videoDetail(scope, userId, decodeURIComponent(videoId)));
  const req = (job.request ?? {}) as Record<string, unknown>;
  const script = job.script as { title?: string; scenes?: { idx: number; title: string }[] } | null;
  const prog = (job.progress ?? {}) as { stage?: string; sub?: string; scenes?: Scene[] };
  const start = job.startedAt ?? job.createdAt;
  const running = job.state === "planning" || job.state === "rendering";
  const total = secs(start, job.finishedAt ?? (running ? new Date() : null));
  const first = cost.entries[0]?.at, last = cost.entries.at(-1)?.at;
  const stages = Object.entries(cost.byStage).sort((a, b) => b[1] - a[1]);
  const maxStage = Math.max(...stages.map((s) => s[1]), 1e-9);
  const t0 = start.getTime() / 1000;
  return (
    <div className="grid gap-6">
      <Link href="/admin/videos" className="t-small text-fg2 hover:text-fg inline-flex items-center gap-1.5 w-fit"><ArrowLeft size={14} aria-hidden />All videos</Link>
      <header className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
        <h1 className="t-h1">{script?.title || String(req.problem ?? videoId).slice(0, 120)}</h1>
        <p className="t-small text-fg2 mt-1 flex flex-wrap gap-x-3">
          <span className={`capitalize ${STATE_TONE[job.state] ?? ""}`}>{stateLabel(job.state)}{running ? ` · ${job.stage}` : ""}</span>
          {user && <Link href={`/admin/users/${user.id}`} className="text-blue hover:underline">{who(user)}</Link>}
          <span className="font-mono t-caption">{videoId}</span>
        </p>
        </div>
        {(job.state === "failed" || job.state === "paused") && <VideoAlertActions userId={userId} videoId={decodeURIComponent(videoId)} dismiss={job.state === "failed" && !job.alertDismissedAt} />}
      </header>

      {job.error && (
        <section role="alert" className="border border-red/40 rounded-[10px] p-4 bg-surface">
          <p className="t-small font-medium text-red">Error</p>
          <pre className="mt-2 t-caption font-mono whitespace-pre-wrap break-words text-fg2 max-h-80 overflow-auto">{job.error}</pre>
        </section>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ["Total cost", `${usd(cost.total)}${cost.pending ? ` (+${cost.pending} pending)` : ""}`],
          ["AI calls", num(cost.calls)],
          ["Time taken", `${dur(total)}${running ? " so far" : ""}`],
          ["Queued before start", dur(secs(job.createdAt, job.startedAt))],
        ].map(([l, v]) => (
          <div key={l} className="bg-surface border border-subtle rounded-[10px] elev-1 p-4">
            <p className="t-caption text-fg2">{l}</p><p className="text-[22px] font-semibold tabular-nums mt-1">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <Panel title="Request">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 t-small">
            {[
              ["Created", dateTime(job.createdAt)], ["Started", dateTime(job.startedAt)], ["Finished", dateTime(job.finishedAt)], ["Last heartbeat", dateTime(job.heartbeatAt)],
              ["Length", req.length], ["Style", req.style], ["Narrator", req.narrator], ["Language", req.language], ["Lesson batch", job.batchId],
              ["First / last AI call", first ? `${dur(first - t0)} / ${dur((last ?? first) - t0)} after start` : null],
            ].filter(([, v]) => v != null && v !== "" && v !== "—").map(([k, v]) => (
              <Fragment key={String(k)}><dt className="text-fg3">{String(k)}</dt><dd className="break-words">{String(v)}</dd></Fragment>
            ))}
          </dl>
          {typeof req.problem === "string" && <p className="mt-3 t-caption text-fg2 whitespace-pre-wrap border-t border-subtle pt-3">{req.problem}</p>}
        </Panel>

        <Panel title="Cost by stage">
          {stages.length === 0 ? <p className="t-small text-fg3">No cost recorded (rendered before tracking, or served from cache).</p> : (
            <table className="w-full t-small">
              <tbody>
                {stages.map(([s, v]) => (
                  <tr key={s} className="border-t border-subtle first:border-0">
                    <td className="py-1.5">{STAGE_LABEL[s] ?? s}</td>
                    <td className="py-1.5 w-1/3"><div className="h-2 rounded-r-[4px] bg-blue" style={{ width: `${(v / maxStage) * 100}%`, minWidth: v > 0 ? 2 : 0 }} aria-hidden /></td>
                    <td className="py-1.5 text-right tabular-nums">{usd(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {byModel.length > 0 && (
            <table className="w-full t-small mt-4">
              <thead><tr className="text-left t-caption text-fg3"><th className="font-medium pb-1">Model</th><th className="font-medium pb-1 text-right">Calls</th><th className="font-medium pb-1 text-right">Cost</th></tr></thead>
              <tbody>{byModel.map((m) => <tr key={m.model} className="border-t border-subtle"><td className="py-1.5 font-mono t-caption">{m.model}</td><td className="py-1.5 text-right tabular-nums">{num(m.calls)}</td><td className="py-1.5 text-right tabular-nums">{usd(m.usd)}</td></tr>)}</tbody>
            </table>
          )}
        </Panel>
      </div>

      {(prog.scenes?.length ?? 0) > 0 && (
        <Panel title="Scenes">
          <table className="w-full t-small">
            <thead><tr className="text-left t-caption text-fg3"><th className="font-medium pb-1">#</th><th className="font-medium pb-1">Title</th><th className="font-medium pb-1">Status</th><th className="font-medium pb-1 text-right">Length</th><th className="font-medium pb-1">Warnings</th></tr></thead>
            <tbody>
              {prog.scenes!.map((s, i) => (
                <tr key={i} className="border-t border-subtle align-top">
                  <td className="py-1.5 tabular-nums">{(s.idx ?? i) + 1}</td>
                  <td className="py-1.5">{script?.scenes?.find((x) => x.idx === (s.idx ?? i))?.title ?? "—"}</td>
                  <td className={`py-1.5 t-caption ${s.status === "failed" ? "text-red" : ""}`}>{s.status ?? "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{s.duration != null ? `${Math.round(s.duration)} s` : "—"}</td>
                  <td className="py-1.5 t-caption text-yellow">{s.qualityWarnings?.join("; ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <Panel title={`AI call ledger (${num(cost.entries.length)})`} className="overflow-hidden">
        {cost.entries.length === 0 ? <p className="t-small text-fg3">No calls recorded.</p> : (
          <div className="overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[760px]">
              <thead><tr className="text-left t-caption text-fg3 border-b border-subtle">
                <th className="font-medium px-4 py-2">At</th><th className="font-medium px-4 py-2">Stage</th><th className="font-medium px-4 py-2">Model</th><th className="font-medium px-4 py-2">Detail</th><th className="font-medium px-4 py-2 text-right">Cost</th>
              </tr></thead>
              <tbody>
                {cost.entries.map((e, i) => (
                  <tr key={i} className="border-b border-subtle last:border-0">
                    <td className="px-4 py-1.5 tabular-nums t-caption text-fg2 whitespace-nowrap">+{dur(e.at - t0)}</td>
                    <td className="px-4 py-1.5">{STAGE_LABEL[e.stage] ?? e.stage}{e.scene ? <span className="text-fg3"> · scene {e.scene}</span> : null}</td>
                    <td className="px-4 py-1.5 font-mono t-caption">{e.model}</td>
                    <td className="px-4 py-1.5 t-caption text-fg2">{e.kind === "tts" ? `${num(e.chars ?? 0)} chars` : e.tokens_in != null ? `${num(e.tokens_in)} in / ${num(e.tokens_out ?? 0)} out tokens` : ""}</td>
                    <td className="px-4 py-1.5 text-right font-mono tabular-nums">{fine(e.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
