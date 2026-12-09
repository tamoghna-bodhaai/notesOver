import Link from "next/link";
import { listOrgs } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { CreateOrgForm, Panel } from "../actions";
import { date, num, usd } from "../format";

export const metadata = { title: "Organizations" };

export default async function OrgsPage({ searchParams }: { searchParams: Promise<{ personal?: string }> }) {
  const { scope } = await requireAdmin();
  const personal = (await searchParams).personal === "1";
  const orgs = await listOrgs(scope, { includePersonal: personal });
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="t-h1">Organizations</h1>
        <p className="t-small text-fg2 mt-1">Schools and institutes. Each teacher who signs up alone also gets a personal workspace.</p>
      </header>
      {scope.platform && <Panel title="New organization"><CreateOrgForm /></Panel>}
      <Panel title={personal ? "All workspaces" : "Schools and institutes"} action={scope.platform && <Link href={personal ? "/admin/orgs" : "/admin/orgs?personal=1"} className="t-caption text-blue hover:underline">{personal ? "Hide personal workspaces" : "Include personal workspaces"}</Link>} className="overflow-hidden">
        {orgs.length === 0 ? <p className="t-small text-fg3">No organizations yet.{scope.platform ? " Create one above, then invite its admin." : ""}</p> : (
          <div className="overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[640px]">
              <thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2.5">Name</th><th className="font-medium px-4 py-2.5">Type</th><th className="font-medium px-4 py-2.5 text-right">Members</th><th className="font-medium px-4 py-2.5 text-right">Spend (month)</th><th className="font-medium px-4 py-2.5">Created</th></tr></thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id} className="border-b border-subtle last:border-0">
                    <td className="px-4 py-2.5"><Link href={`/admin/orgs/${o.id}`} className="font-medium hover:underline">{o.name}</Link></td>
                    <td className="px-4 py-2.5 t-caption text-fg2 capitalize">{o.kind}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{num(o.members)}{o.students ? <span className="t-caption text-fg3"> ({num(o.students)} students)</span> : null}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{usd(o.usd_month)}</td>
                    <td className="px-4 py-2.5 t-caption text-fg2">{date(o.created_at)}</td>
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
