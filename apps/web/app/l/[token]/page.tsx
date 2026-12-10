import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { sharedLesson } from "@/lib/server/lessons";
import { SharedPlayer } from "./SharedPlayer";
import { boardLabel, subjectLabel } from "@/lib/labels";
import { DEMO_STUDENT_SLUG } from "@/lib/demoAccounts";
import { currentUserFromCookies } from "@/lib/server/auth";
import { inviteClaimState } from "@/lib/server/lessonInvites";
import { ClaimCard } from "./ClaimCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lesson", referrer: "no-referrer" as const, robots: { index: false, follow: false } };


/** Student view of a shared lesson or individual tutor invite. */
export default async function SharedLesson({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const l = await sharedLesson(token).catch(() => null);
  if (!l) notFound();
  const [claim, user] = await Promise.all([inviteClaimState(token), currentUserFromCookies().catch(() => null)]);
  // The demo student and anyone who already saved this link get the full student area.
  if (token === DEMO_STUDENT_SLUG && user?.role === "student") redirect("/s");
  if (claim?.claimedBy && claim.claimedBy === user?.id) redirect(`/s/lessons/${l.id}`);
  const canClaim = claim && !claim.claimedBy && (!user || user.role === "student");
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 md:px-8 py-6 md:py-10">
      <p className="t-small text-fg2">{boardLabel(l.board)} Class {l.grade} · {subjectLabel(l.subject)} · {l.chapterName}</p>
      {token === DEMO_STUDENT_SLUG
        ? <Link href="/login?switch=1" className="t-small text-blue hover:underline">Switch demo account</Link>
        : l.hasTutor && <p className="t-small text-fg2 mt-1">Keep this link private. Use it on another device to resume your lesson.</p>}
      {canClaim && <ClaimCard token={token} signedIn={Boolean(user)} />}
      {l.steps.length ? <SharedPlayer key={token} token={token} title={l.title} steps={l.steps} hasTutor={l.hasTutor} />
        : <><h1 className="t-h1 mt-2">{l.title}</h1><p className="mt-6 text-fg2">Videos and exercises will appear here when your teacher makes them available.</p></>}
    </div>
  );
}
