"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Share2, Download, Bell, Check, Loader2, Wrench } from "lucide-react";
import { Button, ButtonLink, Card, EmptyState, MathText } from "@/components/ui";
import { Stepper } from "@/components/Stepper";
import { Player } from "@/components/Player";
import { liveVideo, persistIfDone, regenerateScene, useHydrated, useStore } from "@/lib/store";

export default function VideoPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const raw = useStore((s) => s.videos.find((v) => v.id === id));
  const problem = useStore((s) => s.problems.find((p) => p.id === raw?.problemId));
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (raw?.status === "done") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [raw?.status]);

  const video = raw ? liveVideo(raw, now) : undefined;
  useEffect(() => { if (video) persistIfDone(video); }, [video?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hydrated) return null;
  if (!video) return <EmptyState title="We couldn't find that video." cta={<ButtonLink href="/">Back to library</ButtonLink>} />;

  const back = problem ? `/materials/${problem.materialId}` : "/";

  if (video.status !== "done") {
    const remaining = Math.max(0, Math.round(video.etaSeconds - (now - video.startedAt) / 1000));
    return (
      <div className="max-w-5xl mx-auto">
        <Link href={back} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg mb-4 h-11 -mt-3"><ArrowLeft size={16} />Back</Link>
        <h1 className="t-h1">Let&apos;s see why this works</h1>
        {problem && <p className="text-fg2 mt-1 line-clamp-2"><MathText text={problem.text} /></p>}
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 md:gap-10 mt-8">
          <div>
            <Stepper video={video} />
            <p className="t-small text-fg2 mt-2" aria-live="polite">About {remaining < 60 ? `${remaining} s` : `${Math.ceil(remaining / 60)} min`} left</p>
            <Card className="mt-4 p-4 flex items-center gap-3">
              <Bell size={20} strokeWidth={1.75} className="text-fg2 shrink-0" />
              <p className="t-small text-fg2 flex-1">Feel free to leave. We&apos;ll notify you when it&apos;s ready.</p>
              <ButtonLink href="/" variant="ghost">Leave</ButtonLink>
            </Card>
          </div>
          <div>
            <h2 className="t-caption text-fg3 uppercase mb-3">Scenes</h2>
            <div className="grid grid-cols-2 gap-3">
              {video.scenes.map((s) => (
                <div key={s.idx} className={`rounded-[14px] border overflow-hidden transition-colors ${s.status === "rendering" ? "border-blue glow-blue" : s.status === "retrying" ? "border-yellow glow-yellow" : "border-subtle"}`}>
                  <div className="aspect-video bg-black grid place-items-center relative">
                    {s.status === "done" ? (
                      <svg viewBox="0 0 160 90" className="w-full h-full fade-up" aria-hidden>
                        <line x1="16" y1="74" x2="148" y2="74" stroke="#ECEFF4" strokeOpacity=".4" />
                        <path d={`M16 ${60 - (s.idx % 3) * 10} Q70 ${10 + s.idx * 6} 148 ${30 + (s.idx % 2) * 20}`} fill="none" stroke="#58C4DD" strokeWidth="2" />
                      </svg>
                    ) : s.status === "pending" ? <span className="t-caption text-fg3">Waiting</span> : s.status === "retrying" ? <Wrench className="text-yellow" size={20} /> : <Loader2 className="text-blue animate-spin" size={20} />}
                  </div>
                  <div className="px-3 py-2 flex items-center gap-1.5 bg-surface">
                    {s.status === "done" && <Check size={14} className="text-teal shrink-0" aria-label="Done" />}
                    <span className="t-small truncate">{s.idx + 1}. {s.title}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title: video.title, url }); } catch {} }
    else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <Link href={back} className="inline-flex items-center gap-1.5 t-small text-fg2 hover:text-fg mb-4 h-11 -mt-3"><ArrowLeft size={16} />Back</Link>
      <Player video={video} onRegenerate={(i) => regenerateScene(video.id, i)} />
      <div className="flex flex-col sm:flex-row sm:items-start gap-4 mt-6">
        <div className="flex-1 min-w-0">
          <h1 className="t-h1">{video.title}</h1>
          <p className="t-small text-fg2 mt-1 capitalize">{video.length} · {video.style} · {video.scenes.length} scenes</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={share}><Share2 size={18} />{copied ? "Link copied" : "Share"}</Button>
          <Button variant="secondary" disabled={!video.url} title={video.url ? undefined : "Available once the render service is connected"}><Download size={18} />Download</Button>
        </div>
      </div>
    </div>
  );
}
