"use client";

import { useState } from "react";
import { LogOut, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { signOut } from "@/components/AppShell";
import { deleteAllData } from "@/lib/store";
import { CreditMeter, useCredits } from "../ExplainHome";

export function Credits() {
  const credits = useCredits();
  if (!credits) return null;
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="t-h2">Videos</h2>
      <CreditMeter credits={credits} className="mt-3" />
      <p className="mt-2 t-small text-fg2">Your count starts again on {credits.resetsOn}. Deleting a video doesn’t give it back. Follow-up questions, written practice and lessons from teachers don’t use any.</p>
    </Card>
  );
}

export function AccountForm({ signIn, canSignOut }: { signIn: string; canSignOut: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function clearData() {
    setBusy(true); setError(null);
    try {
      await deleteAllData();
      const res = await fetch("/api/student/account", { method: "DELETE" });
      if (!res.ok) throw new Error();
      window.location.assign("/s");
    } catch { setError("Couldn’t clear all your data. Try again."); setBusy(false); }
  }

  return (
    <>
      <Card className="p-5 sm:p-6 space-y-3">
        <h2 className="t-h2">Your data</h2>
        <p className="t-small text-fg2">Clearing removes your explanations, videos, uploads, Study progress and exams, saved lessons, answers and tutor conversations from this account. Old lesson links from your teachers stop working. Your profile and teachers stay. You can’t undo this.</p>
        {confirming ? (
          <div role="alertdialog" aria-label="Clear all your data?" className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>Keep my data</Button>
            <Button variant="destructive-solid" onClick={() => void clearData()} disabled={busy}><Trash2 size={16} aria-hidden />{busy ? "Clearing…" : "Yes, clear everything"}</Button>
          </div>
        ) : <Button variant="secondary" onClick={() => setConfirming(true)}><Trash2 size={16} aria-hidden />Clear my data</Button>}
        {error && <p role="alert" className="t-small text-red">{error}</p>}
      </Card>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="t-small text-fg2">Signed in as <span className="text-fg">{signIn}</span></p>
        {canSignOut && <Button variant="ghost" onClick={() => void signOut()}><LogOut size={16} aria-hidden />Sign out</Button>}
      </div>
    </>
  );
}
