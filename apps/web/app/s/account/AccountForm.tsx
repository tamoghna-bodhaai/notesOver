"use client";

import { useState } from "react";
import { LogOut, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { signOut } from "@/components/AppShell";

export function AccountForm({ name: initial, signIn, canSignOut }: { name: string; signIn: string; canSignOut: boolean }) {
  const [name, setName] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/student/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setStatus(res?.ok ? "Saved." : j?.error ?? "Couldn’t save. Try again.");
    setBusy(false);
  }

  async function clearData() {
    setBusy(true);
    const res = await fetch("/api/student/account", { method: "DELETE" }).catch(() => null);
    if (res?.ok) window.location.assign("/s");
    else { setStatus("Couldn’t clear your data. Try again."); setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <Card className="p-5 sm:p-6">
        <form onSubmit={save} className="space-y-3">
          <h2 className="t-h2">Profile</h2>
          <div>
            <label htmlFor="student-name" className="t-small font-medium">Your name</label>
            <p id="student-name-hint" className="t-caption text-fg3">Your teachers see this name next to your progress.</p>
            <input id="student-name" aria-describedby="student-name-hint" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setStatus(null); }}
              className="mt-2 h-11 w-full max-w-md rounded-[10px] border border-subtle bg-canvas px-3 text-fg" />
          </div>
          <p className="t-small text-fg2">Signed in as <span className="text-fg">{signIn}</span></p>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy || !name.trim() || name.trim() === initial}>Save</Button>
            <p role="status" className="t-small text-fg2">{status}</p>
          </div>
        </form>
      </Card>

      <Card className="p-5 sm:p-6 space-y-3">
        <h2 className="t-h2">Your data</h2>
        <p className="t-small text-fg2">Clearing removes your saved lessons, answers and tutor conversations from this account. Old lesson links from your teachers stop working. You can’t undo this.</p>
        {confirming ? (
          <div role="alertdialog" aria-label="Clear all your lesson data?" className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>Keep my data</Button>
            <button type="button" onClick={() => void clearData()} disabled={busy}
              className="h-10 px-4 inline-flex items-center gap-2 rounded-full bg-red text-on-accent t-small font-medium disabled:opacity-50"><Trash2 size={16} aria-hidden />Yes, clear everything</button>
          </div>
        ) : <Button variant="secondary" onClick={() => setConfirming(true)}><Trash2 size={16} aria-hidden className="mr-1.5" />Clear my lesson data</Button>}
      </Card>

      {canSignOut && <Button variant="ghost" onClick={() => void signOut()}><LogOut size={16} aria-hidden className="mr-1.5" />Sign out</Button>}
    </div>
  );
}
