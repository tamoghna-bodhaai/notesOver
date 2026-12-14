"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Compass } from "lucide-react";
import { Button, ButtonLink } from "./ui";
import { useHydrated, workspaceOwner } from "@/lib/store";

type Step = { route: RegExp; target: string; title: string; text: string; action?: boolean };
const home = /^\/app$/, builder = /^\/lessons\/new$/;
const studentHome = /^\/s$/, topic = /^\/s\/study\/[^/]+\/[^/]+\/[^/]+\/[^/]+$/;
const teacherSteps: Step[] = [
  { route: home, target: "welcome", title: "Welcome to xplAIn", text: "Let’s build your first lesson together. You’ll choose what to teach and when to create it." },
  { route: home, target: "explain", title: "Need a quick explanation?", text: "Type a question or attach a worksheet, photo or PDF here. For a full lesson, choose Next." },
  { route: home, target: "build", title: "Start a lesson", text: "Open the lesson builder to choose your class and subject. You can also select the highlighted Create lesson card.", action: true },
  { route: builder, target: "course", title: "Check your class", text: "Choose your board, class and subject, or keep the current choices. Then select Next." },
  { route: builder, target: "topics", title: "Choose what to teach", text: "Open a chapter and tick a topic. You can add more topics from the same chapter.", action: true },
  { route: builder, target: "details", title: "Make it yours", text: "Review the title, depth, style and narrator. Leave worked examples checked only if you want them generated." },
  { route: builder, target: "create", title: "Save your lesson", text: "Select Create lesson to save your choices and open the editor.", action: true },
  { route: /^\/lessons\/(?!new$)[^/]+$/, target: "generate", title: "Your lesson is ready", text: "Select topics and use Generate when you’re ready to make videos. Present or share them once ready. Find this lesson again in Lessons." },
];
const studentSteps: Step[] = [
  { route: studentHome, target: "welcome", title: "Welcome to xplAIn", text: "Let’s find a topic to study. You can start even if you haven’t joined a class." },
  { route: studentHome, target: "explain", title: "Ask a question anytime", text: "Type a question or attach a photo or PDF for an explanation. Choose Next to explore your syllabus." },
  { route: studentHome, target: "account", title: "Connect with a teacher", text: "Find Account & student ID in the menu. Give your ID to your teacher so they can add you to their class." },
  { route: studentHome, target: "study", title: "Open your study area", text: "Open Study to browse your syllabus, or select the highlighted card to pick up where you left off.", action: true },
  { route: /^\/s\/study$/, target: "chapters", title: "Choose a chapter", text: "Check your subject, then open any chapter below. You can also choose an exam track.", action: true },
  { route: /^\/s\/study\/[^/]+\/[^/]+\/[^/]+$/, target: "chapter", title: "Start a topic", text: "Select Start or Continue, or choose any topic from the list.", action: true },
  { route: topic, target: "video", title: "Explore the explanation", text: "Watch an available video here. If you see Create video, you can use a video credit or move on to practice." },
  { route: topic, target: "practice", title: "You’re ready to learn!", text: "Open Practice to try questions or see a worked example. Return to Home anytime to continue studying." },
];

const Start = createContext<(() => void) | null>(null);
export function StartTour() {
  const start = useContext(Start);
  return <Button variant="secondary" className="mt-4 gap-2" disabled={!start} onClick={() => start?.()}>
    <Compass size={16} className="text-blue" aria-hidden />Start tour
  </Button>;
}

const key = "xplain:tour";
export function clearTour() {
  try { sessionStorage.removeItem(key); } catch { /* Storage may be disabled. */ }
}

export function TourProvider({ student, paused, children }: { student: boolean; paused: boolean; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const ready = useHydrated();
  const owner = ready && workspaceOwner();
  const steps = student ? studentSteps : teacherSteps;
  const [index, setIndex] = useState(-1);
  const returning = useRef<number | null>(null);
  const step = steps[index];

  useEffect(() => {
    if (!owner) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (saved?.owner === owner && saved.student === student && saved.path === path && Number.isInteger(saved.index) && steps[saved.index]?.route.test(path)) {
        setIndex(saved.index);
      } else clearTour();
    } catch { clearTour(); }
    // Restore once per account. Subsequent route changes follow the user's actions.
  }, [owner, student, steps]);

  useEffect(() => {
    if (!step) return;
    if (!step.route.test(path)) {
      const prior = returning.current;
      returning.current = null;
      const next = prior !== null && steps[prior].route.test(path) ? prior : steps.findIndex(s => s.route.test(path));
      // An unrelated lesson opened from Home is not a successful creation.
      if (next < 0 || (steps[next].target === "generate" && step.route !== builder)) return close();
      setIndex(next);
    } else if (owner) {
      try { sessionStorage.setItem(key, JSON.stringify({ owner, student, path, index })); } catch { /* In-memory tour still works. */ }
    }
  }, [index, step, steps, path, owner, student]);

  function close() {
    clearTour();
    setIndex(-1);
    const focus = document.querySelector<HTMLElement>('[data-tour="welcome"] button') ?? document.getElementById("main");
    focus?.focus({ preventScroll: true });
  }
  function back() {
    if (steps[index - 1]?.route.test(path)) return setIndex(index - 1);
    returning.current = index - 1;
    if (step.target === "video") router.push(path.slice(0, path.lastIndexOf("/")));
    else if (step.target === "chapter") router.push("/s/study");
    else router.push(student ? "/s" : "/app");
  }

  return <Start.Provider value={ready ? () => setIndex(0) : null}>
    {children}
    {step?.route.test(path) && !paused && <TourCard key={step.target} step={step} index={index} count={steps.length}
      move={setIndex} close={close} back={back} explain={() => { returning.current = 1; router.push("/s"); }} />}
  </Start.Provider>;
}

function target(name: string) {
  return document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
}

function TourCard({ step, index, count, move, close, back, explain }: {
  step: Step; index: number; count: number; move: (i: number) => void; close: () => void; back: () => void; explain: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState(false);
  const [selected, setSelected] = useState(false);
  const [noTrack, setNoTrack] = useState(false);
  const end = index === count - 1;

  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) close();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);

  useLayoutEffect(() => {
    const panel = card.current!, outline = ring.current!, main = document.getElementById("main")!;
    let anchor: HTMLElement | null = null;
    let viewportWidth = 0;
    main.dataset.touring = step.target;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resize = new ResizeObserver(schedule);
    resize.observe(panel);
    resize.observe(main);
    panel.focus({ preventScroll: true });

    function schedule() {
      if (!frame) frame = requestAnimationFrame(layout);
    }
    function layout() {
      frame = 0;
      const mobile = window.innerWidth < 768;
      const height = panel.offsetHeight;
      main.style.setProperty("--tour-height", height + 28 + "px");
      const room = window.innerHeight - height - (mobile ? 92 : 44);
      const details = target("details");
      if (step.target === "topics") setSelected(!!details);
      if ((step.target === "details" || step.target === "create") && !details && target("topics")) {
        move(4);
        return;
      }
      let el = target(step.target);
      if (step.target === "account" && mobile) el = target("menu");
      if (step.target === "chapters") {
        setNoTrack(!el);
        el ??= target("tracks");
      }
      if (!el || !el.getClientRects().length) {
        outline.hidden = true;
        if (!timer) timer = setTimeout(() => setMissing(true), 1800);
        return;
      }
      clearTimeout(timer);
      timer = undefined;
      setMissing(false);
      const changed = el !== anchor || viewportWidth !== window.innerWidth;
      viewportWidth = window.innerWidth;
      if (changed) {
        if (anchor) resize.unobserve(anchor);
        anchor = el;
        resize.observe(el);
      }
      const rect = el.getBoundingClientRect();
      if (changed && main.contains(el)) {
        const top = (mobile ? 70 : 20) + Math.max(0, (room - rect.height) / 2);
        window.scrollBy({ top: rect.top - top, behavior: "instant" });
      }
      const r = el.getBoundingClientRect();
      outline.hidden = false;
      Object.assign(outline.style, {
        left: r.left - 5 + "px", top: r.top - 5 + "px", width: r.width + 10 + "px", height: r.height + 10 + "px",
      });
      const left = Math.min(window.innerWidth - panel.offsetWidth - 16, Math.max(16, r.left + (r.width - panel.offsetWidth) / 2));
      const below = r.bottom + 18;
      const above = r.top - height - 18;
      const y = below + height < window.innerHeight - 12 ? below : above > 12 ? above : window.innerHeight - height - 12;
      panel.style.left = mobile ? "0" : left + "px";
      panel.style.top = mobile ? "auto" : y + "px";
    }

    // React can replace controls after navigation or when a topic is selected.
    const observer = new MutationObserver(() => {
      if (step.target === "topics" && !selected && target("details")) move(index + 1);
      else schedule();
    });
    observer.observe(main, { childList: true, subtree: true });
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    layout();
    return () => {
      delete main.dataset.touring;
      main.style.removeProperty("--tour-height");
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [step, index, move, selected]);

  function focusControl() {
    const el = target(step.target);
    const selector = "a,button:not(:disabled),input,select,textarea";
    const control = el?.matches(selector) ? el : el?.querySelector<HTMLElement>(selector);
    control?.focus();
  }
  const next = !step.action || selected;
  return <>
    <div ref={ring} hidden aria-hidden className="fixed pointer-events-none z-[45] rounded-[14px]"
      style={{ boxShadow: "0 0 0 2px var(--accent-blue), 0 0 0 150vmax rgb(10 20 30 / 42%)" }} />
    <div ref={card} tabIndex={-1} role="region" aria-labelledby="tour-title" aria-describedby="tour-body"
      className="fixed z-[46] bottom-0 md:bottom-auto md:top-4 left-0 md:left-4 w-full md:w-[354px] max-h-[45dvh] overflow-y-auto rounded-t-[20px] md:rounded-[18px] border border-subtle bg-surface text-fg p-4 md:p-5 shadow-xl outline-none">
      <div className="flex items-center gap-2 text-blue t-caption font-medium">
        <Compass size={16} aria-hidden /> Step {index + 1} of {count}
        <div aria-hidden className="flex gap-1 ml-auto">{Array.from({ length: count }, (_, i) =>
          <span key={i} className={`h-1 w-3 rounded-full ${i <= index ? "bg-blue" : "bg-subtle"}`} />)}</div>
      </div>
      <h2 id="tour-title" className="t-h2 mt-3">{step.title}</h2>
      <p id="tour-body" className="t-small text-fg2 mt-1" aria-live="polite">
        {missing ? "This control isn’t available yet. Try another selection or return Home to restart the tour."
          : noTrack ? "Add an exam to see its chapters, or return Home to ask a question in Quick explanation."
          : selected ? "Add more topics from this chapter or select Next to review your choices." : step.text}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-1">
        <Button variant="ghost" className="px-2 mr-auto shrink-0" onClick={close}>Skip tour</Button>
        {index > 0 && step.target !== "generate" && <Button variant="secondary" onClick={back}>Back</Button>}
        {step.target === "build" ? <ButtonLink href="/lessons/new">Open lesson builder</ButtonLink>
          : step.target === "study" ? <ButtonLink href="/s/study">Open Study</ButtonLink>
          : noTrack ? <Button onClick={explain}>Ask instead</Button>
          : end ? <Button onClick={close}>Finish</Button>
          : next && !missing ? <Button onClick={() => move(index + 1)}>Next</Button>
          : !missing && <Button onClick={focusControl} className="sr-only focus:not-sr-only focus:px-2">Focus control</Button>}
      </div>
    </div>
  </>;
}
