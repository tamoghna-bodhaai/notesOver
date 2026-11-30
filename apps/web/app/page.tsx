import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Check,
  FileText,
  MessageSquare,
  Mic,
  Play,
  Sigma,
  Upload,
} from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import "./welcome.css";

export const metadata: Metadata = {
  title: "notesOver — Turn your notes into video lessons",
  description: "Upload a worksheet or PDF, watch a step-by-step video lesson, and ask a live voice tutor about the steps you want to understand.",
};

const STEPS = [
  {
    icon: Upload,
    title: "Add your material",
    description: "Upload a worksheet photo or PDF, or type the question you’re working on.",
  },
  {
    icon: MessageSquare,
    title: "Tell us what to explain",
    description: "Pick a question and say how much detail you need. Ask for every algebra step if that helps.",
  },
  {
    icon: Play,
    title: "Watch and ask",
    description: "Follow the animated solution, then ask the voice tutor about any step you want to revisit.",
  },
];

function Brand() {
  return (
    <Link href="/" className="wl-logo">
      <span className="wl-mark"><Sigma size={18} aria-hidden="true" /></span>
      notesOver
    </Link>
  );
}

export default function Landing() {
  return (
    <div className="wl">
      <header className="wl-header">
        <div className="wl-wrap wl-nav">
          <Brand />
          <nav aria-label="Landing page">
            <a href="#how">How it works</a>
            <a href="#tutor">Live tutor</a>
          </nav>
          <Link href="/app" className="wl-btn wl-btn-small">
            Open workspace <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main>
        <section className="wl-hero">
          <div className="wl-wrap wl-hero-inner">
            <div className="wl-hero-copy">
              <h1>Turn notes into <span>video lessons.</span></h1>
              <p>
                Upload a worksheet, PDF, or question. Watch it worked out step by step, then ask a live voice tutor
                about anything that doesn’t click.
              </p>
              <div className="wl-actions">
                <Link href="/app" className="wl-btn">
                  Create a lesson <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a href="#demo" className="wl-btn wl-btn-outline">
                  <Play size={16} aria-hidden="true" /> See a sample
                </a>
              </div>
            </div>

            <div className="wl-demo" id="demo" tabIndex={-1}>
              <figure className="wl-demo-card" aria-labelledby="sample-title">
                <figcaption className="wl-demo-header">
                  <span className="wl-icon"><Play size={18} aria-hidden="true" /></span>
                  <div>
                    <p className="wl-meta">Sample lesson</p>
                    <p className="wl-demo-title" id="sample-title">Work in a thermodynamic cycle</p>
                  </div>
                </figcaption>
                <video
                  aria-labelledby="sample-title"
                  src="/landing/luna-test-hinglish.mp4"
                  poster="/landing/thermodynamics-poster.webp"
                  controls
                  playsInline
                  preload="metadata"
                  width={854}
                  height={480}
                />
                <div className="wl-demo-footer">
                  <span><AudioLines size={16} aria-hidden="true" /> Hinglish · 1:07</span>
                  <a href="/landing/thermo-cycle-q2.png" target="_blank" rel="noopener">
                    <FileText size={15} aria-hidden="true" /> View worksheet
                    <ArrowUpRight size={13} aria-hidden="true" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </div>
              </figure>
            </div>
          </div>
        </section>

        <section className="wl-wrap wl-how" id="how">
          <p className="wl-label">How it works</p>
          <h2>From a question to a lesson</h2>
          <ol className="wl-steps" role="list">
            {STEPS.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className="wl-icon"><Icon size={21} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="wl-tutor" id="tutor">
          <div className="wl-wrap wl-tutor-inner">
            <div>
              <p className="wl-label">Live voice tutor</p>
              <h2>Stuck on a step?<br />Ask out loud.</h2>
              <p className="wl-section-copy">
                The tutor can see the equation or graph you’re looking at, so you can ask a follow-up as you watch.
              </p>
              <ul className="wl-checks" role="list">
                <li><Check size={17} aria-hidden="true" /> Interrupt the tutor mid-answer to ask a follow-up.</li>
                <li><Check size={17} aria-hidden="true" /> Switch between English, Hindi and Hinglish.</li>
              </ul>
              <Link href="/app" className="wl-text-link">Try the tutor <ArrowRight size={17} aria-hidden="true" /></Link>
            </div>

            <div className="wl-conversation">
              <div className="wl-conversation-header">
                <span className="wl-icon"><Mic size={18} aria-hidden="true" /></span>
                <div>
                  <h3>Example tutor conversation</h3>
                  <p className="wl-meta">Lesson paused on the pressure–volume graph</p>
                </div>
              </div>
              <div className="wl-messages">
                <div className="wl-message wl-message-you">
                  <p className="wl-meta">You</p>
                  <p>Why is the work from C to A zero?</p>
                </div>
                <div className="wl-message">
                  <p className="wl-meta">Tutor</p>
                  <p>
                    See the vertical line from C to A? The pressure changes, but the volume stays the same.
                    With no change in volume, there’s no work done along that path.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="wl-wrap wl-voices" aria-labelledby="voices-title">
          <div>
            <p className="wl-label">Lesson narration</p>
            <h2 id="voices-title">Learn in your language.</h2>
            <p className="wl-section-copy">Choose a narrator in Hindi, Hinglish or Indian English.</p>
          </div>
          <div className="wl-voice-card">
            <span className="wl-icon"><AudioLines size={21} aria-hidden="true" /></span>
            <div>
              <h3>Teach in your own voice</h3>
              <p>Make lessons for your students using a consent recording of your own voice. You can delete it any time.</p>
            </div>
          </div>
        </section>

        <section className="wl-wrap wl-end">
          <div className="wl-end-inner">
            <h2>What are you stuck on?</h2>
            <p>Bring one question and work through it step by step.</p>
            <Link href="/app" className="wl-btn">Create a lesson <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </section>
      </main>

      <footer className="wl-wrap wl-foot">
        <Brand />
        <a href="#demo" className="wl-text-link">Sample lesson <ArrowUpRight size={15} aria-hidden="true" /></a>
      </footer>
    </div>
  );
}
