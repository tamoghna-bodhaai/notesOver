import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { currentUserFromCookies } from "@/lib/server/auth";
import { StudentNav } from "./StudentNav";
import { SupportWidget } from "@/components/SupportWidget";
import { BloomToaster } from "@/components/BloomToast";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "My lessons", template: "%s · xplAIn" }, robots: { index: false, follow: false } };

/** Student area: only signed-in student accounts. Teachers go back to their workspace. */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const user = await currentUserFromCookies();
  if (!user) redirect("/login?next=%2Fs");
  if (user.role !== "student") redirect("/app");
  return (
    <div className="min-h-dvh bg-canvas">
      <a href="#main" className="skip-link">Skip to content</a>
      <StudentNav name={user.name || user.email || user.phone || "Student"} />
      <main id="main" className="mx-auto w-full max-w-[1100px] px-4 md:px-8 pt-6 md:pt-10 pb-24 md:pb-12">{children}</main>
      {/* Lifted above the phone tab bar. */}
      <BloomToaster bottomOffset={64} />
      <SupportWidget bottomOffset={64} />
    </div>
  );
}
