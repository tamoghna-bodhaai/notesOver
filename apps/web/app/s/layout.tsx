import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { currentUserFromCookies, welcomePath } from "@/lib/server/auth";
import { isEnrolled, newLessons } from "@/lib/server/studentHome";
import { AppFrame } from "@/components/AppShell";
import { RefreshOnNews } from "./RefreshOnNews";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Home", template: "%s · xplAIn" }, robots: { index: false, follow: false } };

/** Student area: only signed-in student accounts. Teachers go back to their workspace. */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const user = await currentUserFromCookies();
  if (!user) redirect("/login?next=%2Fs");
  if (!user.profileCompletedAt) redirect(welcomePath("/s"));
  if (user.role !== "student") redirect("/app");
  const [enrolled, fresh] = await Promise.all([isEnrolled(user.id), newLessons(user.id)]);
  return <AppFrame student enrolled={enrolled} fresh={fresh.length}><RefreshOnNews />{children}</AppFrame>;
}
