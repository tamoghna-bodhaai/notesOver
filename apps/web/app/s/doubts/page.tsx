import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircleQuestion } from "lucide-react";
import { Card } from "@/components/ui";
import { currentUserFromCookies } from "@/lib/server/auth";
import { isEnrolled, listStudentDoubts } from "@/lib/server/studentHome";

export const metadata = { title: "My doubts" };

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export default async function StudentDoubts() {
  const user = (await currentUserFromCookies())!;
  if (!(await isEnrolled(user.id))) redirect("/s");
  const doubts = await listStudentDoubts(user.id);
  return (
    <div>
      <h1 className="t-h1">My doubts</h1>
      <p className="mt-2 text-fg2">Every question you asked the tutor, linked back to the video you asked it on.</p>
      {!doubts.length ? (
        <Card className="mt-6 p-6">
          <h2 className="t-h2">No doubts yet</h2>
          <p className="mt-2 text-fg2">Open a lesson video with the <strong>Ask a doubt</strong> button. The video pauses and you can ask the tutor by voice or by typing.</p>
          <Link href="/s/lessons" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-cta px-4 text-on-cta">My lessons</Link>
        </Card>
      ) : (
        <ul className="mt-6 space-y-3">
          {doubts.map((d) => (
            <li key={`${d.itemId}-${d.at}`}>
              <Card className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 t-small text-fg2 min-w-0">
                    <MessageCircleQuestion size={16} className="shrink-0 text-purple" aria-hidden />
                    <span className="truncate">{d.lessonTitle} · {d.videoTitle} · at {clock(d.t)}</span>
                  </p>
                  <time className="t-caption text-fg3" dateTime={new Date(d.at).toISOString()}>
                    {new Date(d.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </time>
                </div>
                <div className="mt-3 space-y-2">
                  {d.lines.filter((l) => l.text?.trim()).slice(0, 6).map((l, i) => (
                    <p key={i} className={`t-small ${l.who === "you" ? "font-medium text-fg" : "text-fg2"}`}>
                      <span className="t-caption text-fg3">{l.who === "you" ? "You" : "Tutor"}: </span>{l.text}
                    </p>
                  ))}
                </div>
                <Link href={`/s/lessons/${d.lessonId}?step=${d.itemId}`} className="mt-3 inline-block t-small text-blue hover:underline">Open the video</Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
