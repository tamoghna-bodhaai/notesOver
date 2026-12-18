"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { readStep, type BoardStep } from "@/lib/tutorBoard";
import type { TutorChat } from "@/lib/useLiveTutor";
import { BoardPreview, TutorBoard } from "./TutorBoard";

type Page = { at:number; cues:number[]; end:number; title: string; time: number; steps: BoardStep[] };

function pagesOf(chat: TutorChat) {
  const pages: Page[] = [];
  let offset = 0;
  let count = 0;
  for (const line of chat.lines) {
    if (!line.board) continue;
    const d = readStep(line.board);
    if (!d) continue;
    if (d.kind !== "focus_step" && (!pages.length || d.fresh)) {
      const prior = pages.at(-1);
      if (prior) prior.end = (line.sample ?? 0)/24000;
      offset = count;
      const title = d.caption ?? (d.kind === "show_note" ? d.note : d.kind === "show_example" ? d.setup :
        d.kind === "show_graph" ? d.yLabel + " vs " + d.xLabel : d.kind === "show_flow" ? d.steps[0] : chat.sceneTitle);
      pages.push({ at:chat.at, cues:[], end:chat.audioSeconds ?? 0, title, time: chat.t, steps: [] });
    }
    count++;
    const page = pages.at(-1);
    if (page && chat.audioSeconds && typeof line.sample==="number") page.cues.push(line.sample/24000);
    if (page) page.steps.push(d.kind === "focus_step" ? {...d, step:d.step-offset} : d);
  }
  return pages;
}

function hasAudio(page:Page) {
  return page.cues.length===page.steps.length && page.cues.every((v,i)=>v>=0 && v<page.end && (!i || v>page.cues[i-1]));
}

export function BoardHistory({chats, pause, historyUrl}: {historyUrl:string; chats: TutorChat[]; pause: () => void}) {
  const pages = useMemo(()=>chats.slice().reverse().flatMap(pagesOf),[chats]);
  const [open,setOpen] = useState(false);
  const [selected,select] = useState<Page>();
  const dialog = useRef<HTMLDialogElement>(null);
  if (!pages.length) return null;
  return <details className="group/boards rounded-[10px] border border-subtle" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[9px] px-3 py-2 hover:bg-surface">
      <span className="t-h2">Board history ({pages.length})</span>
      <ChevronDown size={18} aria-hidden className="text-fg2 group-open/boards:rotate-180" />
    </summary>
    {open && <div className="grid max-h-96 gap-2 overflow-y-auto p-2 pt-0">
      {pages.map((page,i)=><div key={i} className="relative flex items-center gap-3 rounded-lg p-1 hover:bg-raised">
        <BoardPreview steps={page.steps}/>
        <button type="button" className="min-w-0 text-left after:absolute after:inset-0"
        onClick={()=>{pause();select(page);dialog.current?.showModal();}}>
        <span className="min-w-0">
          <span className="t-caption text-blue tabular-nums">{Math.floor(page.time/60)}:{String(Math.floor(page.time%60)).padStart(2,"0")} · {page.steps.length} {page.steps.length===1?"step":"steps"}{hasAudio(page) && " · Audio"}</span>
          <span className="line-clamp-2 t-small">{page.title}</span>
        </span>
      </button></div>)}
    </div>}
    <dialog ref={dialog} aria-label="Saved blackboard" onClose={()=>select(undefined)}
      className="fixed m-auto w-[min(95vw,1040px)] h-[min(88dvh,680px)] rounded-xl backdrop:bg-black/65">
      {selected && <TutorBoard steps={selected.steps} startAt={1} replay recording={hasAudio(selected) ? {
        src:historyUrl+(historyUrl.includes("?")?"&":"?")+"audio="+selected.at,
        cues:selected.cues,end:selected.end
      } : undefined} onClose={()=>dialog.current?.close()} />}
    </dialog>
  </details>;
}
