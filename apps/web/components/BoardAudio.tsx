"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type Recording = { src:string; cues:number[]; end:number };
const clock = (t:number) => Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");

export function BoardAudio({recording, onTime, onFailure}:{
  recording:Recording; onTime:(time:number)=>void; onFailure:()=>void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const {src,cues,end}=recording;
  const start=cues[0];
  const [time,setTime]=useState(start);
  const [playing,setPlaying]=useState(false);
  const index=Math.max(0,cues.findLastIndex(c=>c<=time));
  const done=time>=end;
  function update(time:number) {
    setTime(time);
    onTime(time);
  }
  function seek(t:number) {
    const el=audio.current!;
    el.currentTime=t;
    update(t);
    if (t>=end) el.pause();
  }
  function play() {
    const el=audio.current!;
    if (done || el.currentTime<start) seek(start);
    void el.play().catch(e=>{
      if (e.name==="NotAllowedError") setPlaying(false);
      else if (e.name!=="AbortError") onFailure();
    });
  }
  // Parent renders can replace onTime without changing the active recording.
  const reportTime = useEffectEvent(onTime);
  useEffect(()=>{
    const el=audio.current!;
    let frame=0;
    // Read media time directly. Stalls, jumps and playbackRate changes must
    // never accumulate a separate wall-clock offset.
    function tick(){
      if (!el.seeking && el.readyState>=1) {
        const t=Math.min(end,Math.max(start,el.currentTime));
        if (t>=end) el.pause();
        setTime(t);
        reportTime(t);
      }
      frame=requestAnimationFrame(tick);
    }
    tick();
    return ()=>{cancelAnimationFrame(frame);el.pause();};
  },[src,end,start]);
  return <div className="tb-audio">
    <audio ref={audio} src={src} preload="auto" onLoadedMetadata={()=>{seek(start);play();}}
      onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
      onEnded={()=>update(end)} onError={onFailure}/>
    <button onClick={()=>playing ? audio.current?.pause() : play()}>{done?"Replay":playing?"Pause":"Play"}</button>
    <span>{clock(time-start)}</span>
    <input type="range" aria-label="Seek explanation" min={0} max={end-start} step="any"
      value={time-start} onChange={e=>seek(start+Number(e.target.value))}/>
    <span>{clock(end-start)}</span>
    <select aria-label="Explanation speed" defaultValue="1" onChange={e=>{audio.current!.playbackRate=Number(e.target.value);}}>
      {[.5,.75,1,1.25,1.5,2].map(rate=><option key={rate} value={rate}>{rate}×</option>)}
    </select>
    <div>
      <button aria-label="Previous step" disabled={!index} onClick={()=>seek(cues[index-1])}><ChevronLeft size={18}/></button>
      <span>{index+1} / {cues.length}</span>
      <button aria-label="Next step" disabled={index===cues.length-1} onClick={()=>seek(cues[index+1])}><ChevronRight size={18}/></button>
    </div>
  </div>;
}
