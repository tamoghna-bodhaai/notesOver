"use client";
import Link from "next/link";
import { PlayCircle } from "lucide-react";
import { timeAgo } from "@/components/ui";
import type { Video } from "@/lib/types";
import { workspacePath } from "@/lib/workspace";

/** Finished videos in one scrolling row. Render after hydration: links depend on which app is open. */
export function VideoStrip({ videos }: { videos: Video[] }) {
  return (
    <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 snap-x">
      {videos.map((v) => (
        <li key={v.id} className="snap-start shrink-0 w-[220px]">
          <Link href={workspacePath(`/videos/${v.id}`)} className="group block rounded-[12px] border border-subtle bg-surface p-3 hover:bg-raised transition-colors">
            <span className="relative grid place-items-center aspect-video overflow-hidden rounded-[8px] bg-canvas text-fg3 group-hover:text-blue transition-colors">
              {v.url ? (
                <>
                  <video src={`${v.url}#t=2`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden className="absolute inset-0 size-full object-cover bg-black pointer-events-none" />
                  <span className="relative grid place-items-center size-10 rounded-full bg-black/45 text-white backdrop-blur-sm transition-transform group-hover:scale-110"><PlayCircle size={30} strokeWidth={1.5} aria-hidden /></span>
                </>
              ) : <PlayCircle size={30} strokeWidth={1.5} aria-hidden />}
            </span>
            <span className="mt-2 block t-small font-medium line-clamp-2">{v.title}</span>
            <span className="block t-caption text-fg3">{timeAgo(v.createdAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
