"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mergeProgress, progressSchema, type StudentProgress, type StudentResponse } from "@/lib/studentPractice";

export function useLessonProgress(token: string, privateInvite: boolean) {
  const url = `/api/share/${token}/progress`;
  const storageKey = `xplain.lesson-progress.v1.${token}`;
  const current = useRef<StudentProgress>({});
  const pending = useRef<StudentProgress | null>(null);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let restored: StudentProgress = {};
      if (privateInvite) {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("Progress unavailable");
        restored = progressSchema.parse(await res.json());
      } else {
        try {
          const saved = localStorage.getItem(storageKey);
          if (saved) restored = progressSchema.safeParse(JSON.parse(saved)).data ?? {};
        } catch {
          // A fresh lesson can still be used when browser storage is blocked or corrupted.
        }
      }
      if (controller.signal.aborted) return;
      current.current = restored;
      setProgress(restored);
      setLoadFailed(false);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => controller.abort();
  }, [privateInvite, url, storageKey, loadAttempt]);

  const flush = useCallback(async () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    if (saving.current || !pending.current) return;
    saving.current = true;
    setSaveStatus("saving");
    while (pending.current) {
      const patch: StudentProgress = pending.current;
      pending.current = null;
      try {
        const body = JSON.stringify(patch);
        const res = await fetch(url, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body,
          keepalive: new Blob([body]).size < 60_000,
        });
        if (!res.ok) throw new Error("Save failed");
      } catch {
        pending.current = mergeProgress(patch, pending.current ?? {});
        saving.current = false;
        setSaveStatus("failed");
        return;
      }
    }
    saving.current = false;
    setSaveStatus("idle");
  }, [url]);

  const update = useCallback((patch: StudentProgress, typing = false) => {
    const next = mergeProgress(current.current, patch);
    current.current = next;
    setProgress(next);
    if (!privateInvite) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        setSaveStatus("idle");
      } catch {
        setSaveStatus("failed");
      }
      return;
    }
    pending.current = mergeProgress(pending.current ?? {}, patch);
    if (typing) {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 400);
    } else {
      void flush();
    }
  }, [privateInvite, storageKey, flush]);

  useEffect(() => {
    if (!privateInvite) return;
    const flushOnHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", flushOnHide);
    return () => {
      document.removeEventListener("visibilitychange", flushOnHide);
      void flush();
    };
  }, [privateInvite, flush]);

  function retryLoad() {
    setLoadFailed(false);
    setLoadAttempt((attempt) => attempt + 1);
  }

  function updateResponse(questionId: string, response: StudentResponse, typing: boolean) {
    const previous = current.current.responses?.[questionId];
    if (response.feedback && (previous?.answer !== response.answer || previous.revision !== response.revision)) return;
    update({ responses: { [questionId]: response } }, typing);
  }

  return { progress, loadFailed, saveStatus, update, updateResponse, flush, retryLoad };
}
