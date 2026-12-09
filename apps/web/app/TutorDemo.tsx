"use client";

import { Mic } from "lucide-react";
import { useEffect, useState } from "react";

type Sample = { id: string; label: string; lang: string; q: string; a: string };

const SAMPLES: Sample[] = [
  {
    id: "en",
    label: "English",
    lang: "en-IN",
    q: "Why is the work from C to A zero?",
    a: "See the vertical line from C to A? Pressure changes, but volume stays the same. No change in volume means no work along that path.",
  },
  {
    id: "hi",
    label: "हिन्दी",
    lang: "hi",
    q: "C से A तक किया गया कार्य शून्य क्यों है?",
    a: "C से A वाली खड़ी रेखा देखो। दाब बदलता है, पर आयतन वही रहता है। आयतन में कोई बदलाव नहीं, तो उस रास्ते पर कोई कार्य नहीं होता।",
  },
  {
    id: "bn",
    label: "বাংলা",
    lang: "bn",
    q: "C থেকে A পর্যন্ত কাজ শূন্য কেন?",
    a: "C থেকে A-এর খাড়া রেখাটা দেখো। চাপ বদলায়, কিন্তু আয়তন একই থাকে। আয়তনের কোনো পরিবর্তন নেই, তাই ওই পথে কোনো কাজ হয় না।",
  },
];

const CYCLE_MS = 7000;

/** Example tutor exchange that cycles through languages; tabs let a visitor pick one (which stops the auto-cycle). */
export function TutorDemo() {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % SAMPLES.length), CYCLE_MS);
    return () => window.clearInterval(t);
  }, [auto]);

  const s = SAMPLES[index];

  return (
    <figure className="wl-chat" aria-label="Example tutor conversation">
      <div className="wl-chat-head">
        <span className="wl-chat-icon"><Mic size={20} aria-hidden="true" /></span>
        <div><strong>Paused at 0:42</strong><span>Pressure–volume graph, path C → A</span></div>
      </div>

      <div className="wl-chat-tabs" role="group" aria-label="Conversation language">
        {SAMPLES.map((x, i) => (
          <button
            key={x.id}
            type="button"
            lang={x.lang}
            aria-pressed={i === index}
            onClick={() => { setIndex(i); setAuto(false); }}
          >
            {x.label}
          </button>
        ))}
        {auto && <span className="wl-chat-timer" key={index} aria-hidden="true" style={{ animationDuration: `${CYCLE_MS}ms` }} />}
      </div>

      <div className="wl-chat-body" key={s.id} lang={s.lang} aria-live={auto ? "off" : "polite"}>
        <p className="wl-bubble is-you wl-rise"><span className="sr-only" lang="en">Student: </span>{s.q}</p>
        <p className="wl-bubble wl-rise" style={{ animationDelay: "0.9s" }}><span className="sr-only" lang="en">Tutor: </span>{s.a}</p>
        <p className="wl-listening" lang="en">
          <span className="wl-blink" aria-hidden="true" />Listening…
          <span className="wl-bars" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => <span key={i} style={{ animationDelay: `${i * 0.12}s` }} />)}
          </span>
        </p>
      </div>
    </figure>
  );
}
