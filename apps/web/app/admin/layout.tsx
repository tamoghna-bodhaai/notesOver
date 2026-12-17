import "./records.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUserFromCookies } from "@/lib/server/auth";
import { adminScope, failedVideoAlerts } from "@/lib/server/admin";
import { AdminNav } from "./AdminNav";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · xplAIn" } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUserFromCookies();
  if (!user) redirect("/login?next=/admin");
  const scope = await adminScope(user);
  if (!scope) {
    return (
      <main id="main" className="min-h-dvh grid place-items-center px-4">
        <div className="text-center max-w-sm">
          <h1 className="t-h1">No admin access</h1>
          <p className="t-small text-fg2 mt-2">Your account isn&apos;t an administrator of any organization. Ask a platform admin if you need access.</p>
          <a href="/app" className="inline-block mt-5 t-small text-blue hover:underline">Back to the app</a>
        </div>
      </main>
    );
  }
  return (
    <div className="min-h-dvh md:flex bg-canvas">
      <a href="#main" className="skip-link">Skip to content</a>
      <AdminNav platform={scope.platform} label={user.name || user.email || user.phone || "Admin"} alerts={(await failedVideoAlerts(scope, 1).catch(() => ({ total: 0 }))).total} />
      <main id="main" tabIndex={-1} className="flex-1 min-w-0 focus:outline-none">
        <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8 py-6 md:py-10">{children}</div>
      </main>
    </div>
  );
}
