"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { getNotifications, getServerNotifications, subscribeNotifications } from "@/lib/notifications";

/** A request or assignment that arrives while a student page is open: reload what the server rendered. */
export function RefreshOnNews() {
  const router = useRouter();
  const { items, loaded } = useSyncExternalStore(subscribeNotifications, getNotifications, getServerNotifications);
  const latest = items.find((n) => n.kind === "enrollment_request" || n.kind === "lesson_assigned")?.id ?? "";
  const known = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    if (known.current !== null && known.current !== latest) router.refresh();
    known.current = latest;
  }, [loaded, latest, router]);
  return null;
}
