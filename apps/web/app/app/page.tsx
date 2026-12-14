import { redirect } from "next/navigation";
import { HomeDashboard } from "@/components/HomeDashboard";
import { currentUserFromCookies, welcomePath } from "@/lib/server/auth";
import { STUDENT_HOME } from "@/lib/studentLinks";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await currentUserFromCookies();
  if (user && !user.profileCompletedAt) redirect(welcomePath());
  // Students have their own dashboard; the teacher workspace isn't for them.
  if (user?.role === "student") redirect(STUDENT_HOME);
  return <HomeDashboard board={user?.board ?? null} grades={user?.grades ?? []} />;
}
