"use client";
import { useEffect, useState } from "react";
import { Receipt, ChevronDown } from "lucide-react";
import type { Video } from "@/lib/types";
import { refreshVideoCost } from "@/lib/store";

const STAGE_LABEL: Record<string, string> = { script: "Script writing", voicing: "Narration (TTS)", codegen: "Animation code", repair: "Animation fixes" };
export const fmtUSD = (n: number) => (n === 0 ? "$0" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);

/** Per-video spend from the cost ledger: total, per-stage split and every call. */
export function CostCard({ video }: { video: Video }) {
  const [open, setOpen] = useState(false);
  const cost = video.cost;

  // Prices for TTS calls arrive a few seconds late; poll until none are pending.
  useEffect(() => {
    if (video.mode !== "server" || video.status === "running") return;
    if (cost && cost.pending === 0) return;
    void refreshVideoCost(video.id);
    const t = setInterval(() => void refreshVideoCost(video.id), 5000);
    return () => clearInterval(t);
  }, [video.id, video.mode, video.status, cost?.pending]); // eslint-disable-line react-hooks/exhaustive-deps

  if (video.mode !== "server") return null;
  if (!cost || cost.calls === 0) return <p className="t-small text-fg3 mt-4">No cost recorded for this video (rendered before cost tracking, or fully from cache).</p>;

  const stages = Object.entries(cost.byStage).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...stages.map((s) => s[1]), 1e-9);
  return (
    <section className="mt-6 rounded-[10px] border border-subtle bg-surface" aria-label="Cost">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center gap-3 p-4 text-left">
        <Receipt size={20} strokeWidth={1.75} className="text-fg2 shrink-0" />
        <span className="flex-1">
          <span className="font-medium">Cost to make</span>
          <span className="block t-small text-fg2">{cost.calls} API calls{cost.pending ? ` · ${cost.pending} still being priced` : ""}</span>
        </span>
        <span className="font-mono tabular-nums text-lg">{fmtUSD(cost.total)}{cost.pending ? "+" : ""}</span>
        <ChevronDown size={18} className={`text-fg3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            {stages.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[9rem_1fr_5rem] items-center gap-3 t-small">
                <span className="text-fg2">{STAGE_LABEL[k] ?? k}</span>
                <span className="h-2 rounded-full bg-raised overflow-hidden"><span className="block h-full bg-blue rounded-full" style={{ width: `${(v / max) * 100}%` }} /></span>
                <span className="font-mono tabular-nums text-right">{fmtUSD(v)}</span>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full t-small">
              <thead><tr className="text-fg3 text-left"><th className="font-medium py-1 pr-3">Stage</th><th className="font-medium py-1 pr-3">Scene</th><th className="font-medium py-1 pr-3">Model</th><th className="font-medium py-1 pr-3">Size</th><th className="font-medium py-1 text-right">Cost</th></tr></thead>
              <tbody>
                {cost.entries.map((e, i) => (
                  <tr key={i} className="border-t border-subtle">
                    <td className="py-1.5 pr-3">{STAGE_LABEL[e.stage] ?? e.stage}</td>
                    <td className="py-1.5 pr-3 text-fg2">{e.scene ?? "—"}</td>
                    <td className="py-1.5 pr-3 font-mono text-fg2 whitespace-nowrap">{e.model}</td>
                    <td className="py-1.5 pr-3 text-fg2 whitespace-nowrap">{e.chars ? `${e.chars} chars` : e.tokens_out ? `${e.tokens_in ?? 0}→${e.tokens_out} tok` : "—"}</td>
                    <td className="py-1.5 font-mono tabular-nums text-right">{e.cost === null ? <span className="text-fg3">pending</span> : fmtUSD(e.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
