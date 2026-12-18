import {
  ArrowRight,
  Check,
  ClipboardList,
  ChevronDown,
  BookOpen,
  Languages,
  LineChart,
  Link2,
  Mic,
  MonitorPlay,
  Play,
  PlayCircle,
  Presentation,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { SparkMark } from "@/components/Logo";
import type { Metadata } from "next";
import { examGroups, popularExams } from "@/lib/competitive";
import { LandingVideo } from "./LandingVideo";
import { TutorDemo } from "./TutorDemo";
import "./welcome.css";

export const metadata: Metadata = {
  title: { absolute: "xplAIn — On-demand video lessons with live AI tutor" },
  description:
    "Turn any CBSE, ICSE / ISC or West Bengal chapter, JEE, NEET or other exam topic, or your own worksheet into an animated, step-by-step video lesson, explained in Hindi, Hinglish, Bengali, Gujarati, Marathi, or Indian English, with a live AI voice tutor for students.",
};

/** Real chapter titles from packages/curriculum and exams from lib/competitive, mixed so the strip shows the range. */
const CHAPTERS: [kind: "phy" | "chem" | "math" | "bio" | "arts" | "exam", title: string][] = [
  ["phy", "Laws of Motion"],
  ["exam", "JEE Main"],
  ["math", "Trigonometric Functions"],
  ["bio", "Cell – The Unit of Life"],
  ["exam", "NEET UG"],
  ["arts", "The Last Lesson"],
  ["chem", "Chemical Kinetics"],
  ["math", "Quadratic Equations"],
  ["exam", "WBJEE"],
  ["phy", "Current Electricity"],
  ["bio", "Photosynthesis"],
  ["exam", "CUET UG"],
  ["chem", "Electrochemistry"],
  ["math", "Integrals"],
];

/** The boards and classes offered in /lessons/new. West Bengal switches council after Class 10. */
const BOARDS = [
  { name: "CBSE", detail: "All-India syllabus", classes: "Classes 8–12", href: "/lessons/new?board=cbse" },
  { name: "ICSE / ISC", detail: "CISCE", classes: "Classes 8–12", href: "/lessons/new?board=cisce" },
  { name: "West Bengal", detail: "WBBSE and WBCHSE", classes: "Classes 8–12", href: "/lessons/new?board=wbbse" },
];
const EXAM_COUNT = `${Math.floor(examGroups.reduce((n, g) => n + g.exams.length, 0) / 10) * 10}+`;

const FEATURES = [
  { icon: LineChart, title: "Step-by-step animation", body: "Equations, graphs and diagrams appear in the order you’d write them." },
  { icon: Languages, title: "Narrated in their language", body: "Choose Hindi, Hinglish, Bengali, Gujarati, Marathi or Indian English for each lesson." },
  { icon: BookOpen, title: "Follows your textbook", body: "Upload your book or notes, and scripts and examples follow the way you teach it." },
  { icon: ClipboardList, title: "Practice and worksheets", body: "Review practice questions before you publish them, or export a PDF or Word worksheet." },
  { icon: MonitorPlay, title: "Present or share", body: "Go through a lesson on the projector, then send the same lesson as a link." },
  { icon: Mic, title: "Live AI voice tutor", body: "Students pause and ask out loud; the tutor answers about the step on screen." },
];

const FAQS = [
  { q: "Which boards and classes does it cover?", a: "CBSE, ICSE / ISC and West Bengal (WBBSE and WBCHSE), for Classes 8 to 12. Maths and science for CBSE and ICSE / ISC Classes 9 to 12 follow the published syllabus. Class 8, West Bengal and other subjects use draft topic lists, marked as drafts when you pick them. You can also upload any worksheet or textbook exercise." },
  { q: "Can I use it for JEE, NEET and other competitive exams?", a: `Yes. Pick from ${EXAM_COUNT} exams, including JEE Main, JEE Advanced, NEET UG, CUET UG and WBJEE, then tick the topics you want. Most exam topic lists are study outlines, so check the official syllabus for your exam and year.` },
  { q: "Do my students need an account?", a: "Not to watch. You share a link and students open the lesson on any phone or laptop. To save progress and use the live voice tutor, send each student a personal link or have them sign in." },
  { q: "Which languages can the narration use?", a: "Hindi, Hinglish, Bengali, Gujarati, Marathi and Indian English. You choose the narrator for each lesson." },
  { q: "Can I check the questions before students see them?", a: "Yes. You review problems taken from your worksheet and can correct them before making a video. Practice questions stay hidden from students until you publish them." },
];

function Brand() {
  return (
    <Link href="/" className="wl-logo">
      <span className="wl-mark"><SparkMark size={22} /></span>
      <span>xpl<span className="wl-ai">AI</span>n</span>
    </Link>
  );
}

function Bars({ n = 4 }: { n?: number }) {
  return (
    <span className="wl-bars" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <span key={i} style={{ animationDelay: `${i * 0.13}s` }} />)}
    </span>
  );
}

function AnimatedTick({ delay }: { delay: number }) {
  return (
    <span className="wl-check">
      <span style={{ animationDelay: `${delay}s` }}><Check size={10} strokeWidth={4} aria-hidden="true" /></span>
    </span>
  );
}

function ChapterPills({ hidden }: { hidden?: boolean }) {
  return (
    <ul role="list" className="wl-marquee-set" aria-hidden={hidden || undefined}>
      {CHAPTERS.map(([subject, title]) => (
        <li key={title}><span className={`wl-dot wl-dot-${subject}`} />{title}</li>
      ))}
    </ul>
  );
}

export default function Landing() {
  return (
    <div className="wl">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="wl-header">
        <div className="wl-wrap wl-nav">
          <Brand />
          <nav aria-label="Page sections" className="wl-navlinks">
            <a href="#coverage">Boards &amp; exams</a>
            <a href="#how">How it works</a>
            <a href="#lesson">What you get</a>
            <a href="#tutor">Live tutor</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="wl-nav-actions">
            <Link href="/login" className="wl-navlink">Sign in</Link>
            <Link href="/lessons/new" className="wl-btn wl-btn-small">Create a lesson</Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="wl-hero">
          <div className="wl-wrap wl-hero-grid">
            <div className="wl-hero-copy">
              <p className="wl-pill"><span aria-hidden="true" />Classes 8–12 · JEE, NEET and more</p>
              <h1>On-demand video lessons with <span className="wl-marker">live AI tutor</span>.</h1>
              <p className="wl-lede">Any chapter, exam topic or worksheet, animated step by step and explained in your students’ language.</p>
              <ul role="list" className="wl-tags">
                <li className="is-blue"><Play size={14} fill="currentColor" aria-hidden="true" />Video lessons on demand</li>
                <li className="is-yellow"><Bars n={3} />Live AI voice tutor</li>
                <li className="is-green"><span aria-hidden="true" className="wl-glyph">अ</span>Six narration languages</li>
              </ul>
              <div className="wl-actions">
                <Link href="/lessons/new" className="wl-btn">
                  Create your first lesson <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <a href="#sample" className="wl-ghost">
                  <PlayCircle size={20} aria-hidden="true" /> Watch a 1-minute sample
                </a>
              </div>
            </div>

            <div className="wl-sample" id="sample" tabIndex={-1}>
              <ul role="list" className="wl-langs" aria-label="Narration languages">
                <li>हिन्दी</li><li className="is-on">Hinglish</li><li>বাংলা</li><li>ગુજરાતી</li><li>मराठी</li><li>English</li>
              </ul>
              <figure className="wl-video">
                <LandingVideo />
                <figcaption>
                  <span><strong>Work done in a thermodynamic cycle</strong> · Class 11</span>
                  <span className="wl-mono">1:07</span>
                </figcaption>
              </figure>
              <div className="wl-tutor-card">
                <p className="wl-live"><span className="wl-blink" aria-hidden="true" />Live tutor · paused at 0:42<Bars /></p>
                <p className="wl-q"><span className="sr-only">Student: </span>“C se A tak work zero kyun hai?”</p>
                <p><span className="sr-only">Tutor: </span>Volume constant hai — vertical line dekho. No change in volume, so no work.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Syllabus marquee */}
        <section aria-label="Syllabus coverage" className="wl-strip">
          <div className="wl-wrap wl-strip-inner">
            <p><strong>From school to entrance exams</strong>CBSE · ICSE / ISC · West Bengal</p>
            <div className="wl-marquee">
              <div className="wl-marquee-track">
                <ChapterPills />
                <ChapterPills hidden />
              </div>
            </div>
          </div>
        </section>

        {/* Boards and exams */}
        <section id="coverage" className="wl-section wl-coverage">
          <div className="wl-wrap">
            <p className="wl-label">Boards &amp; exams</p>
            <h2 className="wl-h2 wl-narrow">For board classes and competitive exams.</h2>
            <div className="wl-cover-grid">
              <div className="wl-cover-card">
                <h3>School syllabus</h3>
                <p>Maths, sciences, languages, humanities, commerce and computer subjects, chapter by chapter.</p>
                <ul role="list" className="wl-boards">
                  {BOARDS.map((b) => (
                    <li key={b.name}>
                      <Link href={b.href}>
                        <span><strong>{b.name}</strong><small>{b.detail}</small></span>
                        <span className="wl-classes">{b.classes}</span>
                        <ArrowRight size={17} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="wl-cover-card">
                <h3>Competitive exams</h3>
                <p>{EXAM_COUNT} exams, from engineering and medical entrance to olympiads, law and government jobs.</p>
                <ul role="list" className="wl-chips wl-exams">
                  {popularExams.map((exam) => <li key={exam}>{exam}</li>)}
                </ul>
                <Link href="/lessons/new?section=competitive" className="wl-ghost">See all exams <ArrowRight size={17} aria-hidden="true" /></Link>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="wl-section">
          <div className="wl-wrap">
            <p className="wl-label">How it works</p>
            <h2 className="wl-h2 wl-narrow">From a chapter or exam topic to a ready lesson in three steps.</h2>
            <ol className="wl-steps" role="list">
              <li>
                <div className="wl-step-art" aria-hidden="true">
                  <div className="wl-chips"><span className="is-on">CBSE</span><span>Class 11</span><span>Physics</span></div>
                  <div className="wl-mini">
                    <strong>Ch 11 · Thermodynamics</strong>
                    <span><AnimatedTick delay={0} /> First law</span>
                    <span><AnimatedTick delay={0.6} /> Work in a cycle</span>
                    <span><AnimatedTick delay={1.2} /> Heat engines</span>
                  </div>
                </div>
                <div className="wl-step-body">
                  <p className="wl-mono">01</p>
                  <h3>Pick what you’re teaching</h3>
                  <p>Choose a board, class and chapter, or a competitive exam, then tick the topics.</p>
                </div>
              </li>
              <li>
                <div className="wl-step-art wl-center" aria-hidden="true">
                  <div className="wl-drop">
                    <span className="wl-drop-icon"><Upload size={22} /></span>
                    <span className="wl-drop-text">
                      <strong>worksheet-thermo.jpg</strong>
                      <span className="wl-progress"><span /></span>
                      <span className="wl-ok">✓ 4 problems found</span>
                    </span>
                  </div>
                  <small>Photo · PDF · textbook exercise</small>
                </div>
                <div className="wl-step-body">
                  <p className="wl-mono">02</p>
                  <h3>Add your worksheet problems</h3>
                  <p>Upload a photo or PDF. Each problem becomes its own animated solution video.</p>
                </div>
              </li>
              <li>
                <div className="wl-step-art wl-two" aria-hidden="true">
                  <div className="wl-tile is-dark">
                    <Presentation size={20} />
                    <span className="wl-progress is-dark"><span /></span>
                    <strong>Present in class</strong>
                  </div>
                  <div className="wl-tile"><Link2 size={20} /><strong>Share a link</strong></div>
                </div>
                <div className="wl-step-body">
                  <p className="wl-mono">03</p>
                  <h3>Teach with it</h3>
                  <p>Play the videos on the classroom screen, or send students a link to rewatch at home.</p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        {/* What you get */}
        <section id="lesson" className="wl-section wl-band">
          <div className="wl-wrap wl-split">
            <div className="wl-split-intro">
              <p className="wl-label">What you get</p>
              <h2 className="wl-h2">Every problem, explained like you would.</h2>
              <p className="wl-copy">Clean board-style animations that build one step at a time, so students follow the reasoning, not just the answer.</p>
              <div className="wl-board">
                <svg viewBox="0 0 320 170" role="img" aria-label="Pressure–volume graph: the cycle A to B to C, drawn step by step">
                  <path d="M40 10V150H310" fill="none" stroke="var(--wl-dark-line)" strokeWidth="1.5" />
                  <text x="16" y="20" className="wl-axis">P</text>
                  <text x="300" y="166" className="wl-axis">V</text>
                  <path d="M80 30L260 130L80 130Z" className="wl-area wl-seq" style={{ animationDelay: "2.4s" }} />
                  <path d="M80 30L260 130L80 130Z" className="wl-cycle" />
                  <text x="66" y="26" className="wl-pt">A</text>
                  <text x="266" y="134" className="wl-pt">B</text>
                  <text x="64" y="146" className="wl-pt">C</text>
                </svg>
                <div className="wl-board-lines">
                  <span className="wl-seq" style={{ animationDelay: "0.8s" }}>W = ∮ P dV</span>
                  <span className="wl-seq is-teal" style={{ animationDelay: "1.8s" }}>W<sub>C→A</sub> = 0 (ΔV = 0)</span>
                  <span className="wl-seq is-yellow" style={{ animationDelay: "2.8s" }}>W = area enclosed</span>
                </div>
              </div>
            </div>
            <ul className="wl-features" role="list">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <li key={title}>
                  <Icon size={26} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Live tutor */}
        <section id="tutor" className="wl-section wl-dark">
          <div className="wl-wrap wl-tutor">
            <div>
              <p className="wl-label">Live voice tutor</p>
              <h2 className="wl-h2">Stuck on a step? Students can just ask.</h2>
              <p className="wl-copy">
                The tutor sees the exact equation or graph on screen. A student pauses the video, asks out loud, and gets an
                answer about that step.
              </p>
              <ul className="wl-checks" role="list">
                <li><Check size={20} strokeWidth={2.4} aria-hidden="true" /> Interrupt mid-answer to ask a follow-up</li>
                <li><Check size={20} strokeWidth={2.4} aria-hidden="true" /> Answers in English, Hindi, Hinglish or Bengali</li>
              </ul>
            </div>
            <TutorDemo />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="wl-section">
          <div className="wl-wrap wl-faq">
            <h2 className="wl-h2">Questions teachers ask</h2>
            {FAQS.map(({ q, a }, i) => (
              <details key={q} open={i === 0}>
                <summary>{q}<ChevronDown size={20} aria-hidden="true" /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="wl-end">
          <div className="wl-wrap">
            <div className="wl-end-inner">
              <div className="wl-glyphs" aria-hidden="true">
                <span>∫</span><span>π</span><span>Δ</span><span>√x</span><span>Σ</span>
              </div>
              <h2 className="wl-h2">Ready for your next class?</h2>
              <p>Pick a chapter or exam, add a worksheet, and have the videos ready before the bell.</p>
              <div className="wl-actions">
                <Link href="/lessons/new" className="wl-btn wl-btn-marker">Create your first lesson</Link>
                <Link href="/lessons/new" className="wl-ghost">Browse the syllabus <ArrowRight size={17} aria-hidden="true" /></Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="wl-foot">
        <div className="wl-wrap">
          <Brand />
          <nav aria-label="Footer">
            <a href="#sample">Sample lesson</a>
            <Link href="/lessons/new">Syllabus</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
