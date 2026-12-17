"use client";

import { useRef, useState } from "react";
import { PlayCircle, X } from "lucide-react";
import { Button } from "@/components/ui";
import scenes from "@/components/studentDemo.json";
import starts from "@/components/studentDemoStarts.json";

export function StudentGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [chapter, setChapter] = useState(0);
  const [opened, setOpened] = useState(false);

  return (
    <>
      <Button variant="secondary" className="mt-4 gap-2" aria-haspopup="dialog" onClick={() => {
        setOpened(true);
        dialog.current?.showModal();
      }}>
        <PlayCircle size={16} className="text-blue" aria-hidden />Watch student guide
      </Button>
      <dialog ref={dialog} aria-labelledby="student-guide-title" onClose={() => player.current?.pause()}
        className="m-auto w-full max-w-[1100px] rounded-[16px] bg-surface text-fg backdrop:bg-black/70">
        <header className="flex items-center justify-between gap-2 p-4">
          <h2 id="student-guide-title" className="t-h2">Student guide</h2>
          <Button variant="secondary" aria-label="Close guide" onClick={() => dialog.current?.close()}><X size={18} /></Button>
        </header>
        {opened && <video ref={player} src="/student-demo/student-guide.mp4" controls playsInline autoPlay
          className="aspect-video max-h-[65dvh] w-full bg-black" aria-label="Student walkthrough in English with on-screen captions"
          onTimeUpdate={e => {
            const time = e.currentTarget.currentTime;
            setChapter(starts.filter(start => start <= time).length - 1);
          }} />}
        <label className="flex items-center gap-3 p-4 t-small">
          Chapter
          <select className="min-w-0 flex-1 rounded-[8px] border border-subtle bg-surface p-2" value={chapter}
            onChange={e => {
              const video = player.current;
              if (!video) return;
              video.currentTime = starts[Number(e.target.value)];
              void video.play().catch(() => {});
            }}>
            {scenes.map(([id, title], i) => <option key={id} value={i}>{i + 1}. {title}</option>)}
          </select>
        </label>
        <details className="px-4 pb-4 t-small">
          <summary className="cursor-pointer font-medium">Read the transcript</summary>
          {scenes.map(([id, title, script]) => <section key={id} className="mt-4">
            <h3 className="font-medium">{title}</h3>
            <p className="mt-1 text-fg2">{script}</p>
          </section>)}
        </details>
      </dialog>
    </>
  );
}
