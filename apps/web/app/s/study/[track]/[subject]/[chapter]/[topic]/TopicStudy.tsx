"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, Loader2, PlayCircle } from "lucide-react";
import { useCredits } from "@/app/s/ExplainHome";
import { StudentQuestionControls } from "@/app/l/[token]/StudentQuestionControls";
import { useLessonProgress } from "@/app/l/[token]/useLessonProgress";
import { ExerciseWorksheet } from "@/components/ExerciseWorksheet";
import { LessonVideo } from "@/components/LessonVideo";
import { Button, Card, MathText } from "@/components/ui";
import type { UnitPage } from "@/lib/server/study";
import { TopicChat } from "./TopicChat";
import { WAIT_QUESTIONS, WhileItGrows } from "./WhileItGrows";
import { DIFFICULTIES, DIFFICULTY_LABEL, markPlayed, playedEnough, playedPercent, PRACTICE_SIZES, STUDY_VOICES, studyPath, type Difficulty } from "@/lib/study";

type Where = { track: string; subject: string; chapter: string; unit: string };
type Busy = "video" | "voice" | "example" | "practice" | `solution:${string}` | null;
type SolutionVideo = UnitPage["questions"][number]["video"];
const field = "h-11 md:h-9 rounded-[8px] border border-subtle bg-surface px-3 t-small";

/** Watch and practise one topic. The server page holds the state; every action ends with a refresh of it. */
export function TopicStudy({ page, where }: { page: UnitPage; where: Where }) {
  const router = useRouter();
  const credits = useCredits();
  const [refreshing, startRefresh] = useTransition();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<{ at: "video" | "practice" | "waiting"; text: string } | null>(null);
  // Practising inside the "video is growing" card. It outlives the video, so a finished render never interrupts an answer.
  const [waiting, setWaiting] = useState(false);
  /** First question of the set being replaced, so the old set isn't shown again while the new one loads. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const videoRef = useRef<HTMLElement>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [size, setSize] = useState<number>(5);
  const [tab, setTab] = useState<"ask" | "practice">("ask");
  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);

  const making = [page.video, ...page.examples.map((e) => e.video), ...page.questions.map((q) => q.video)].some((v) => v.status === "running");
  useEffect(() => {
    if (!making) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 5000);
    return () => clearInterval(timer);
  }, [making, refresh]);

  async function act(what: Exclude<Busy, null>, body: Record<string, unknown>, at: "video" | "practice" | "waiting" = what === "video" || what === "voice" ? "video" : "practice") {
    setBusy(what); setError(null);
    let ok = false;
    try {
      const r = await fetch("/api/student/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...where, ...body }) });
      ok = r.ok;
      if (!r.ok) setError({ at, text: (await r.json().catch(() => null))?.error ?? "Something went wrong. Try again." });
    } catch { setError({ at, text: "Couldn’t connect. Check your internet and try again." }); }
    setBusy(null);
    refresh();
    return ok;
  }

  const { video } = page;
  const waitingSet = () => {
    setReplacing(page.questions[0]?.id ?? null);
    void act("practice", { action: "practice", difficulty, count: WAIT_QUESTIONS }, "waiting").then((ok) => { if (!ok) setReplacing(null); });
  };
  const practiseWhileWaiting = () => { setWaiting(true); setError(null); if (!page.questions.length) waitingSet(); };
  const stopWaiting = () => { setWaiting(false); requestAnimationFrame(() => videoRef.current?.focus()); };
  const left = credits ? Math.max(0, credits.cap - credits.used) : null;
  const out = left === 0;
  const shared = { page, busy: busy !== null, solving: busy?.startsWith("solution:") ? busy.slice(9) : null, out,
    onSolution: (itemId: string) => void act(`solution:${itemId}`, { action: "solution", itemId }), poll: refresh };

  return (
    <>
      <section ref={videoRef} tabIndex={-1} data-tour="video" aria-label="Video" className="mt-5 outline-none">
        {waiting || video.status === "running" || video.status === "paused" ? (
          <WhileItGrows page={page} practising={waiting} writing={busy === "practice" || (refreshing && replacing !== null && page.questions[0]?.id === replacing)} busy={busy !== null} error={error?.at === "waiting" ? error.text : null}
            onPractise={practiseWhileWaiting} onNewSet={waitingSet} onClose={stopWaiting} onChanged={refresh} />
        ) : video.status === "done" && page.token && page.itemId ? <Watch token={page.token} itemId={page.itemId} title={page.unit.name} onDone={refresh} />
          : (
            <Card className="p-5 sm:p-6">
              {video.status === "failed" && <p role="alert" className="mb-3 t-small text-red">This video didn’t finish, so it hasn’t used one of your videos. Try again.</p>}
              <h2 className="t-h2">{video.status === "cached" ? "This video is ready" : "Get a video on this topic"}</h2>
              <p className="mt-1 t-small text-fg2">{video.status === "cached" ? "It’s already been made, so watching it doesn’t use any of your videos."
                : out ? `You’ve used this month’s videos. You get more on ${credits!.resetsOn}. You can still ask questions and practise below.`
                : `It’s made for you in a few minutes${left === null ? "." : ` and uses 1 of your ${left} videos left this month.`}`}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button disabled={busy !== null || refreshing || (video.status !== "cached" && out)} onClick={() => void act("video", { action: "video" })}>
                  {video.status === "cached" && <PlayCircle size={18} aria-hidden />}{busy === "video" ? "Starting…" : video.status === "cached" ? "Watch" : video.status === "failed" ? "Try again" : "Create video"}
                </Button>
                <label className="flex items-center gap-2 t-small text-fg2">Voice
                  <select className={field} value={page.voice} disabled={busy !== null || refreshing} onChange={(e) => void act("voice", { action: "voice", voice: e.target.value })}>
                    {STUDY_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                  </select>
                </label>
              </div>
            </Card>
          )}
        {error?.at === "video" && <p role="alert" className="mt-3 t-small text-red">{error.text}</p>}
      </section>

      {page.subs.length > 0 && (
        <section aria-labelledby="deeper-h" className="mt-8">
          <h2 id="deeper-h" className="t-h2">Go deeper</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {page.subs.map((s) => <li key={s.key}><Link href={studyPath(where.track, where.subject, where.chapter, s.key)} className="inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded-[16px] border border-subtle bg-surface px-3.5 py-1.5 t-small text-fg2 hover:border-fg3 hover:text-fg">
              {s.watched && <CheckCircle2 size={14} className="shrink-0 text-teal" aria-label="Watched" />}{s.name}</Link></li>)}
          </ul>
        </section>
      )}

      <div role="tablist" aria-label="Study this topic" className="mt-10 flex gap-5 border-b border-subtle"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          const to = tab === "ask" ? "practice" : "ask";
          setTab(to); document.getElementById(`tab-${to}`)?.focus();
        }}>
        {([["ask", "Ask"], ["practice", "Practice"]] as const).map(([id, label]) => (
          <button data-tour={id} key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
            className={`h-11 border-b-2 font-medium ${tab === id ? "border-blue text-fg" : "border-transparent text-fg2 hover:text-fg"}`}>{label}</button>
        ))}
      </div>

      {/* Both panels stay mounted, so a half-typed question or answer survives switching. */}
      <section id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={tab !== "ask"} className="mt-5">
        <TopicChat page={page} where={where} />
      </section>
      <section id="panel-practice" role="tabpanel" aria-labelledby="tab-practice" hidden={tab !== "practice"} className="mt-5">
        <p className="t-small text-fg2">{page.track.exam ? `Questions in the style of ${page.track.label}` : "Questions at your class’s level"}, with written solutions. These don’t use your videos.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 t-caption text-fg2">Difficulty
            <select className={field} value={difficulty} disabled={busy !== null} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}</select>
          </label>
          <label className="grid gap-1 t-caption text-fg2">Questions
            <select className={field} value={size} disabled={busy !== null} onChange={(e) => setSize(Number(e.target.value))}>{PRACTICE_SIZES.map((n) => <option key={n}>{n}</option>)}</select>
          </label>
          <Button variant="secondary" disabled={busy !== null} onClick={() => void act("practice", { action: "practice", difficulty, count: size })}>{busy === "practice" ? "Writing questions…" : page.questions.length ? "New practice set" : "Practise"}</Button>
          <Button variant="secondary" disabled={busy !== null} onClick={() => void act("example", { action: "example", difficulty })}>{busy === "example" ? "Writing an example…" : page.examples.length ? "Another example" : "Show me an example"}</Button>
        </div>
        <p role="status" className="mt-2 min-h-5 t-small text-fg2">{busy === "practice" || busy === "example" ? "This can take up to a minute." : page.questions.length ? "A new set replaces the one below." : ""}</p>
        {error?.at === "practice" && <p role="alert" className="mt-2 t-small text-red">{error.text}</p>}
        {page.examples.map((e, i) => <Example key={e.id} example={e} number={i + 1} {...shared} />)}
        {waiting && page.questions.length > 0 && <p className="mt-4 rounded-[16px] border border-subtle bg-surface p-4 t-small text-fg2">You’re answering this set at the top of the page. Close it there to see all the questions here.</p>}
        {!waiting && page.questions.length > 0 && page.token && <Practice key={page.questions[0].id} token={page.token} {...shared} />}
      </section>
    </>
  );
}

/** The finished video. Counts the parts that were really played, and marks the topic done at 80%. */
function Watch({ token, itemId, title, onDone }: { token: string; itemId: string; title: string; onDone: () => void }) {
  const { progress, saveStatus, update, flush } = useLessonProgress(token, true);
  const bits = progress?.played?.[itemId] ?? 0;
  const watched = Boolean(progress?.watched?.[itemId]);
  const latest = useRef(0);
  latest.current |= bits;
  const ready = progress !== null;
  function onPlayed(time: number, duration: number) {
    if (!ready) return;
    const next = markPlayed(latest.current, time, duration);
    if (next === latest.current) return;
    latest.current = next;
    const finished = !watched && playedEnough(next);
    update({ played: { [itemId]: next }, ...(finished && { watched: { [itemId]: true as const } }) });
    if (finished) onDone();
  }
  return (
    <>
      <LessonVideo token={token} itemId={itemId} title={title} onPlayed={onPlayed} />
      <p role="status" className="mt-2 flex min-h-5 items-center gap-1.5 t-small text-fg2">
        {saveStatus === "failed" ? <>Your progress couldn’t be saved. <button type="button" className="font-medium text-blue hover:underline" onClick={() => void flush()}>Try again</button></>
          : watched ? <><CheckCircle2 size={16} className="text-teal" aria-hidden />Topic watched</> : bits ? `${playedPercent(bits)}% watched. The topic is done at 80%.` : ""}
      </p>
    </>
  );
}

type Shared = { page: UnitPage; busy: boolean; solving: string | null; out: boolean; onSolution: (itemId: string) => void; poll: () => void };

/** "Watch the solution": make a video for one question, or play it once it's there. */
function SolutionVideoButton({ itemId, video, label, token, busy, solving, out, onSolution }: { itemId: string; video: SolutionVideo; label: string; token: string } & Pick<Shared, "busy" | "solving" | "out" | "onSolution">) {
  const [open, setOpen] = useState(false);
  if (video.status === "done") {
    return open ? <div className="mt-3"><LessonVideo token={token} itemId={itemId} title={label} /></div>
      : <Button type="button" variant="ghost" className="mt-2" onClick={() => setOpen(true)} aria-label={`Watch the ${label.toLowerCase()}`}><PlayCircle size={18} aria-hidden />Watch the solution</Button>;
  }
  if (video.status === "running") return <p role="status" className="mt-2 flex min-h-11 items-center gap-2 t-small text-fg2"><Loader2 size={16} className="animate-spin text-blue motion-reduce:animate-none" aria-hidden />Making the solution video</p>;
  if (video.status === "paused") return <Link href={`/s/videos/${video.videoId}`} className="mt-2 inline-flex min-h-11 items-center t-small font-medium text-blue hover:underline">The solution video is paused. Open it</Link>;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2">
      <Button type="button" variant="ghost" disabled={busy || out} onClick={() => onSolution(itemId)} aria-label={`Make a video of the ${label.toLowerCase()}`}>
        <PlayCircle size={18} aria-hidden />{solving === itemId ? "Starting…" : "Watch the solution"}
      </Button>
      <span className="t-caption text-fg3">{out ? "No videos left this month" : video.status === "failed" ? "The last try didn’t finish. Uses 1 video" : "Uses 1 video"}</span>
    </div>
  );
}

function Example({ example: e, number, page, ...rest }: { example: UnitPage["examples"][number]; number: number } & Shared) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="mt-4 p-4 sm:p-6">
      <h3 className="t-h2">Example {number}</h3>
      <MathText text={e.text} className="mt-2 block whitespace-pre-wrap break-words" />
      <Button type="button" variant="secondary" className="mt-4" aria-expanded={open} aria-controls={`example-${e.id}`} aria-label={`${open ? "Hide" : "Show"} solution to example ${number}`} onClick={() => setOpen(!open)}>{open ? "Hide solution" : "Show solution"}</Button>
      <div id={`example-${e.id}`} hidden={!open}>
        {open && <>
          <ol className="mt-4 list-decimal space-y-2 pl-5">{(e.solution ?? "").split("\n").filter(Boolean).map((step, i) => <li key={i}><MathText text={step} className="break-words" /></li>)}</ol>
          {e.answer && <p className="mt-3 font-medium">Answer: <MathText text={e.answer} /></p>}
          {page.token && <SolutionVideoButton itemId={e.id} video={e.video} label={`Solution to example ${number}`} token={page.token} {...rest} />}
        </>}
      </div>
    </Card>
  );
}

function Practice({ token, page, poll, ...rest }: { token: string } & Shared) {
  const { progress, loadFailed, saveStatus, updateResponse, flush, retryLoad } = useLessonProgress(token, true);
  if (!progress) {
    return loadFailed ? <div className="mt-4 flex flex-wrap items-center gap-3"><p role="alert" className="t-small text-fg2">Couldn’t load your answers.</p><Button variant="secondary" onClick={retryLoad}>Try again</Button></div>
      : <p role="status" className="mt-4 t-small text-fg2">Opening your practice…</p>;
  }
  const saved = (q: UnitPage["questions"][number]) => { const r = progress.responses?.[q.id]; return r?.revision === q.practice.revision ? r : undefined; };
  const checkable = page.questions.filter((q) => q.practice.format !== "written");
  const right = checkable.filter((q) => saved(q)?.feedback === "correct").length;
  const answered = page.questions.filter((q) => saved(q)?.answer.trim()).length;
  return (
    <div className="mt-4">
      {/* No poll here: the page already refreshes while a video is being made. */}
      <ExerciseWorksheet title="Your practice set" questions={page.questions} renderSolution={() => null}
        renderPractice={(question, number) => {
          const q = page.questions.find((x) => x.id === question.id)!;
          return <>
            <StudentQuestionControls key={q.practice.revision} token={token} question={{ ...question, ready: false }} number={number} practice={q.practice} response={saved(q)}
              onBlur={() => void flush()} onChanged={poll} renderVideo={() => null}
              onAnswer={(answer, feedback) => updateResponse(q.id, { revision: q.practice.revision, answer, feedback }, q.practice.format !== "choice" && !feedback)} />
            {saved(q)?.answer.trim() && <SolutionVideoButton itemId={q.id} video={q.video} label={`Solution to question ${number}`} token={token} {...rest} />}
          </>;
        }} />
      <p role="status" className="mt-3 t-small text-fg2">
        {answered} of {page.questions.length} answered{answered && checkable.length ? ` · ${right} of ${checkable.length} right` : ""}
        {saveStatus === "failed" && <> · Your answers couldn’t be saved. <button type="button" className="font-medium text-blue hover:underline" onClick={() => void flush()}>Try again</button></>}
      </p>
    </div>
  );
}
