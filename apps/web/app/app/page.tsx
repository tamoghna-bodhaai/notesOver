import { redirect } from "next/navigation";
import { HomeDashboard } from "@/components/HomeDashboard";
import { currentUserFromCookies } from "@/lib/server/auth";
import { STUDENT_HOME } from "@/lib/studentLinks";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function Home() {
  // Students have their own dashboard; the teacher workspace isn't for them.
  if ((await currentUserFromCookies())?.role === "student") redirect(STUDENT_HOME);
  return <HomeDashboard />;
}
