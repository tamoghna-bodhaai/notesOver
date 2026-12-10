import { Card } from "@/components/ui";
import { boardLabel } from "@/lib/labels";
import { currentUserFromCookies } from "@/lib/server/auth";
import { env } from "@/lib/server/env";
import { studentContext } from "@/lib/server/studentHome";
import { AccountForm } from "./AccountForm";

export const metadata = { title: "Account" };

export default async function StudentAccount() {
  const user = (await currentUserFromCookies())!;
  const ctx = await studentContext(user.id);
  const classes = ctx.classes.map((c) => { const [b, g] = c.split("|"); return `${boardLabel(b)} Class ${g}`; });
  return (
    <div className="max-w-[720px]">
      <h1 className="t-h1">Account</h1>
      <Card className="mt-6 p-5 sm:p-6">
        <h2 className="t-h2">School</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 t-small">
          <dt className="text-fg2">School</dt><dd>{ctx.schools.join(", ") || "Not linked yet"}</dd>
          <dt className="text-fg2">Class</dt><dd>{classes.join(", ") || "—"}</dd>
          <dt className="text-fg2">Lessons</dt><dd>{ctx.lessons}</dd>
        </dl>
      </Card>
      <div className="mt-4">
        <AccountForm name={user.name ?? ""} signIn={user.email ?? user.phone ?? "this device"} canSignOut={env().AUTH_MODE === "session"} />
      </div>
    </div>
  );
}
