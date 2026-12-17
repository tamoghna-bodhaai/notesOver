import Link from "next/link";
import { listInvites, listOrgs } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { InviteForm, Panel, RevokeInvite } from "../actions";
import { date } from "../format";

export const metadata = { title: "Invites" };

function status(i: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date }) {
  if (i.acceptedAt) return <span className="text-teal">Accepted {date(i.acceptedAt)}</span>;
  if (i.revokedAt) return <span className="text-fg3">Revoked</span>;
  if (i.expiresAt.getTime() < Date.now()) return <span className="text-fg3">Expired</span>;
  return <span className="text-fg2">Open until {date(i.expiresAt)}</span>;
}

export default async function InvitesPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const { scope } = await requireAdmin();
  const all = (await searchParams).all === "1";
  const [invites, orgs] = await Promise.all([listInvites(scope, { all }), listOrgs(scope)]);
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="t-h1">Invites</h1>
        <p className="t-small text-fg2 mt-1">People sign in with the invited Google account or phone number and join the organization automatically.</p>
      </header>
      <Panel title="Invite people"><InviteForm orgs={orgs.map((o) => ({ id: o.id, name: o.name }))} platform={scope.platform} /></Panel>
      <Panel title={all ? "All invites" : "Open invites"} action={<Link href={all ? "/admin/invites" : "/admin/invites?all=1"} className="t-caption text-blue hover:underline">{all ? "Only open" : "Show accepted and revoked"}</Link>} className="overflow-hidden">
        {invites.length === 0 ? <p className="t-small text-fg3">No {all ? "" : "open "}invites.</p> : (
          <div className="admin-records overflow-x-auto -m-4">
            <table className="w-full t-small min-w-[640px]">
              <thead><tr className="text-left t-caption text-fg3 border-b border-subtle"><th className="font-medium px-4 py-2.5">Invited</th><th className="font-medium px-4 py-2.5">Organization</th><th className="font-medium px-4 py-2.5">Role</th><th className="font-medium px-4 py-2.5">Status</th><th className="relative px-4 py-2.5"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id} className="border-b border-subtle last:border-0">
                    <td data-label="Invited" className="px-4 py-2.5">{i.email || i.phone}<div className="t-caption text-fg3">{date(i.createdAt)}{i.invitedBy ? ` by ${i.invitedBy}` : ""}</div></td>
                    <td data-label="Organization" className="px-4 py-2.5 t-caption text-fg2">{i.orgName}</td>
                    <td data-label="Role" className="px-4 py-2.5 t-caption capitalize">{i.role}</td>
                    <td data-label="Status" className="px-4 py-2.5 t-caption">{status(i)}</td>
                    <td data-label="Actions" className="px-4 py-2.5 text-right">{!i.acceptedAt && !i.revokedAt && <RevokeInvite id={i.id} />}</td>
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
