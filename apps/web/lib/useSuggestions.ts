"use client";
import { useEffect } from "react";
import { AFTER_VIDEO } from "./chatSuggestions";
import { suggestNext, useStore } from "./store";
import type { Thread } from "./types";

const NONE: string[] = [];

/** Messages to offer in a chat's composer once its latest reply has settled. Written once per reply and kept with it. */
export function useSuggestions(thread: Thread | undefined): string[] {
  const last = thread?.messages.at(-1);
  const video = useStore((s) => !!last?.lessonVideo || (!!last?.videoIds?.length && s.videos.some((v) => last.videoIds!.includes(v.id) && v.status === "done")));
  const answer = last?.kind === "answer" && last.status === "done" && !last.offTopic && !last.videoIds?.length;
  const settled = last?.role === "assistant" && last.status !== "thinking" && last.status !== "failed" && last.proposal?.status !== "open" && (video || answer);
  const ask = settled && !last.next;
  const tid = thread?.id, mid = last?.id;
  useEffect(() => { if (ask && tid && mid) void suggestNext(tid, mid); }, [ask, tid, mid]);
  if (!settled || !last.next) return NONE;
  return last.next.length ? last.next : video ? AFTER_VIDEO : NONE;
}
