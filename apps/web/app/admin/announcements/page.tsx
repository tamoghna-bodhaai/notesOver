import { listAnnouncements, listOrgs } from "@/lib/server/admin";
import { requireAdmin } from "@/lib/server/adminPage";
import { AnnouncementControls, AnnouncementForm, Panel } from "../actions";
import { dateTime, num, who } from "../format";

export const metadata = { title: "Announcements" };

const KIND: Record<string, [string, string]> = {
  update: ["Update", "text-blue border-blue/40"], feature: ["New feature", "text-teal border-teal/40"],
  maintenance: ["Maintenance", "text-yellow border-yellow/50"], important: ["Important", "text-red border-red/40"],
};
const STATUS: Record<string, [string, string]> = { live: ["Live", "bg-teal"], scheduled: ["Scheduled", "bg-yellow"], ended: ["Ended", "bg-fg3"] };

export default async function AnnouncementsPage() {
  const { user, scope } = await requireAdmin();
  const [items, orgs] = await Promise.all([listAnnouncements(scope, user.id), listOrgs(scope)]);
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="t-h1">Announcements</h1>
        <p className="t-small text-fg2 mt-1">Messages in people&apos;s notification bell. Send to {scope.platform ? "everyone, " : ""}an organization or specific people, now or on a date. Times are India time.</p>
      </header>

      <Panel title="New announcement"><AnnouncementForm orgs={orgs.map((o) => ({ id: o.id as string, name: o.name as string }))} platform={scope.platform} /></Panel>

      <Panel title={`Sent and scheduled (${num(items.length)})`}>
        {items.length === 0 ? <p className="t-small text-fg3">Nothing sent yet.</p> : (
          <ul className="-m-4">
            {items.map((a) => {
              const [kl, kc] = KIND[a.kind] ?? KIND.update;
              const [sl, sc] = STATUS[a.status];
              const who_ = a.roleFilter === "student" ? " (students only)" : a.roleFilter === "teacher" ? " (teachers only)" : "";
              const to = a.audience === "all" ? `Everyone${who_}` : a.audience === "org" ? `${a.orgName ?? "Organization"}${who_}` : a.users.length <= 3 ? a.users.map(who).join(", ") : `${a.users.slice(0, 2).map(who).join(", ")} and ${a.users.length - 2} more`;
              return (
                <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3.5 border-b border-subtle last:border-0">
                  <div className="min-w-0 flex-1 basis-80">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={`t-caption px-1.5 py-0.5 rounded-[5px] border ${kc}`}>{kl}</span>
                      <span className="t-small font-medium">{a.title}</span>
                    </p>
                    {a.body && <p className="t-small text-fg2 mt-1 line-clamp-2 whitespace-pre-line">{a.body}</p>}
                    <p className="t-caption text-fg3 mt-1.5 flex flex-wrap gap-x-3">
                      <span>To {to}</span>
                      <span>{a.status === "scheduled" ? "Starts" : "From"} {dateTime(a.startsAt)}{a.endsAt ? ` until ${dateTime(a.endsAt)}` : ""}</span>
                      {a.createdBy && <span>by {a.createdBy}</span>}
                      {a.href && <span className="font-mono">{a.href}</span>}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="inline-flex items-center gap-1.5 t-caption text-fg2"><span className={`size-1.5 rounded-full ${sc}`} aria-hidden />{sl}</span>
                    <span className="t-caption text-fg3 tabular-nums">{num(a.read)} of {num(a.reach)} read</span>
                    <AnnouncementControls id={a.id} status={a.status} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
