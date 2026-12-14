import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { corpusCostDetail } from "@/lib/server/admin";
import { orNotFound, requireAdmin } from "@/lib/server/adminPage";
import { Panel } from "../../../../actions";
import { dateTime, num, usd } from "../../../../format";

export const metadata = { title: "Corpus costs" };
const LABEL: Record<string, string> = { reading: "Reading files", style: "Detecting style", items: "Extracting items", matching: "Matching lessons", questions: "Selecting and solving questions", unknown: "Earlier calls (operation unavailable)" };
type Meta = { operation?: string; file_id?: string; tokens_in?: number; tokens_out?: number };

export default async function CorpusCostPage({ params }: { params: Promise<{ id: string; corpusId: string }> }) {
  const { scope } = await requireAdmin();
  const { id, corpusId } = await params;
  const { name, files, rows } = await orNotFound(corpusCostDetail(scope, id, corpusId));
  const groups = (key: (row: typeof rows[number]) => string) => {
    const result = new Map<string, { calls: number; total: number; pending: number }>();
    for (const row of rows) {
      const k = key(row), value = result.get(k) ?? { calls: 0, total: 0, pending: 0 };
      value.calls++; value.total += row.cost ?? 0; if (row.cost === null) value.pending++;
      result.set(k, value);
    }
    return [...result].sort((a, b) => b[1].total - a[1].total);
  };
  const total = rows.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  const pending = rows.filter((row) => row.cost === null).length;
  const operations = groups((row) => (row.meta as Meta | null)?.operation ?? "unknown");
  const models = groups((row) => row.model);
  const money = (v: { total: number; pending: number }) => `${usd(v.total)}${v.pending ? ` (+${v.pending} pending)` : ""}`;
  return <div className="grid gap-6">
    <Link href={`/admin/users/${id}`} className="t-small text-fg2 hover:text-fg inline-flex items-center gap-1.5 w-fit"><ArrowLeft size={14} aria-hidden />Back to user</Link>
    <header><h1 className="t-h1">{name}</h1><p className="t-small text-fg2 mt-1">All-time corpus charges for this user, including ingestion and subsequent use.</p></header>
    <div className="grid grid-cols-2 gap-3">{[["Total cost", money({ total, pending })], ["AI calls", num(rows.length)]].map(([label, value]) => <div key={label} className="bg-surface border border-subtle rounded-[10px] elev-1 p-4"><p className="t-caption text-fg2">{label}</p><p className="text-[22px] font-semibold tabular-nums mt-1">{value}</p></div>)}</div>
    <div className="grid lg:grid-cols-2 gap-3">
      {[["Cost by operation", operations], ["Cost by model", models]].map(([title, items]) => <Panel key={title as string} title={title as string}><table className="w-full t-small"><thead><tr className="text-left t-caption text-fg3"><th className="font-medium pb-2">{title === "Cost by model" ? "Model" : "Operation"}</th><th className="font-medium pb-2 text-right">Calls</th><th className="font-medium pb-2 text-right">Cost</th></tr></thead><tbody>{(items as typeof operations).map(([key, value]) => <tr key={key} className="border-t border-subtle"><td className="py-2">{title === "Cost by operation" ? LABEL[key] ?? key : key}</td><td className="py-2 text-right tabular-nums">{num(value.calls)}</td><td className="py-2 text-right tabular-nums">{money(value)}</td></tr>)}</tbody></table></Panel>)}
    </div>
    <Panel title={`AI call ledger (${num(rows.length)})`} className="overflow-hidden"><div className="overflow-x-auto -m-4"><table className="w-full t-small min-w-[800px]"><thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2">At</th><th className="font-medium px-4 py-2">Operation / file</th><th className="font-medium px-4 py-2">Model</th><th className="font-medium px-4 py-2">Tokens</th><th className="font-medium px-4 py-2 text-right">Cost</th></tr></thead><tbody>{rows.map((row) => { const meta = row.meta as Meta | null; const file = files.find((f) => f.id === meta?.file_id); return <tr key={row.id} className="border-b border-subtle last:border-0"><td className="px-4 py-2 whitespace-nowrap">{dateTime(new Date(row.at * 1000))}</td><td className="px-4 py-2">{LABEL[meta?.operation ?? "unknown"] ?? meta?.operation}{meta?.file_id && <span className="block t-caption text-fg3">{file?.name ?? "Deleted file"}</span>}</td><td className="px-4 py-2 font-mono t-caption">{row.model}</td><td className="px-4 py-2 t-caption">{meta?.tokens_in != null ? `${num(meta.tokens_in)} in / ${num(meta.tokens_out ?? 0)} out` : "—"}</td><td className="px-4 py-2 text-right tabular-nums">{row.cost === null ? "pending" : row.cost < 0.01 ? `$${row.cost.toFixed(4)}` : `$${row.cost.toFixed(3)}`}</td></tr>; })}</tbody></table></div></Panel>
  </div>;
}
