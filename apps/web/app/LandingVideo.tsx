"use client";

import { Play } from "lucide-react";
import { useRef, useState } from "react";

/** Sample lesson for the landing hero: a poster with a big play button that swaps to the real player on click. */
export function LandingVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function start() {
    setStarted(true);
    ref.current?.play().catch(() => {});
  }

  return (
    <div className="wl-video-frame">
      <video
        ref={ref}
        aria-label="Sample lesson: work done in a thermodynamic cycle"
        src="/landing/luna-test-hinglish.mp4"
        poster="/landing/thermodynamics-poster.webp"
        controls={started}
        playsInline
        preload="metadata"
        width={854}
        height={480}
      />
      {!started && (
        <>
          <button type="button" className="wl-play" onClick={start} aria-label="Play sample lesson">
            <Play size={26} fill="currentColor" aria-hidden="true" />
          </button>
          <div className="wl-scrub" aria-hidden="true"><span /></div>
        </>
      )}
    </div>
  );
}
