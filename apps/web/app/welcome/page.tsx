import { redirect } from "next/navigation";
import { safePath } from "@/lib/labels";
import { currentUserFromCookies, welcomePath } from "@/lib/server/auth";
import { profileDefaults } from "@/lib/server/profile";
import { STUDENT_HOME } from "@/lib/studentLinks";
import { ProfileDialog } from "./ProfileDialog";

export const metadata = { title: "Set up your account" };
export const dynamic = "force-dynamic";

/** First stop after sign-up: who are you, which board and class. Everything else waits until it's answered. */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const q = (await searchParams).next;
  const next = safePath(typeof q === "string" ? q : null);
  const user = await currentUserFromCookies();
  if (!user) redirect(`/login?next=${encodeURIComponent(welcomePath(next))}`);
  if (user.profileCompletedAt) redirect(user.role === "student" ? STUDENT_HOME : "/app");
  const d = await profileDefaults(user.id);
  return <ProfileDialog next={next} name={user.name ?? ""} locked={d.locked} board={d.board ?? ""} grades={d.grades} />;
}
