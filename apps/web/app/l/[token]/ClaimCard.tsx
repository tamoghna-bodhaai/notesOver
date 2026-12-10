"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";

/** Offer to keep this invite's lesson (and progress) in a student account with a dashboard. */
export function ClaimCard({ token, signedIn }: { token: string; signedIn: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function claim() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/share/${token}/claim`, { method: "POST" }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (res?.ok && j?.next) return window.location.assign(j.next);
    setError(j?.error ?? "Couldn’t save this lesson. Try again.");
    setBusy(false);
  }
  return (
    <Card className="mt-4 flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
      <div className="min-w-0">
        <p className="font-medium">Keep all your lessons in one place</p>
        <p className="t-small text-fg2">{signedIn
          ? "Save this lesson to your account. Your answers and tutor chats come with it."
          : "Create a free student account to see every lesson, your progress and your doubts on any device."}</p>
        {error && <p role="alert" className="t-small text-red mt-1">{error}</p>}
      </div>
      <Button onClick={() => void claim()} disabled={busy}>{signedIn ? "Save to my account" : "Create account"}</Button>
    </Card>
  );
}
