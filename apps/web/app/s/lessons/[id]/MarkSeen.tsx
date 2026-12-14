"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Opening a lesson clears its "New" highlight and the tab count. */
export function MarkSeen({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  useEffect(() => {
    void fetch(`/api/student/lessons/${lessonId}/seen`, { method: "POST" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.changed) router.refresh(); }).catch(() => {});
  }, [lessonId, router]);
  return null;
}
