"use client";
import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";

export type InviteProgress = { percent: number; answered: number; questions: number; watched: number; videos: number; finished: boolean };
type Invite = { id: string; name: string; active: boolean; claimed?: boolean; progress?: InviteProgress | null };

export function progressLabel(p: InviteProgress | null | undefined) {
  if (!p) return "Not opened yet";
  const parts = [p.videos && `${p.watched}/${p.videos} videos`, p.questions && `${p.answered}/${p.questions} answered`].filter(Boolean);
  return `${p.finished ? "Finished" : `${p.percent}%`}${parts.length ? ` · ${parts.join(" · ")}` : ""}`;
}
type Issued = { id: string; token: string | null };

async function request<T>(url: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Student invites are unavailable.");
  return data as T;
}

export function StudentInvites({ lessonId }: { lessonId: string }) {
  const url = `/api/lessons/${lessonId}/invites`;
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const [confirm, setConfirm] = useState<{ id: string; active: boolean } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let current = true;
    request<Invite[]>(url).then(
      (rows) => { if (current) setInvites(rows); },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [url, retry]);

  const change = async (invite?: { id: string; active: boolean }) => {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const next = await (invite
        ? request<Issued>(url, "PATCH", { studentId: invite.id, active: invite.active })
        : request<Issued>(url, "POST", { name }));
      setInvites((current) => {
        const rows = current ?? [];
        return invite
          ? rows.map((row) => row.id === next.id ? { ...row, active: Boolean(next.token) } : row)
          : [...rows, { id: next.id, name: name.trim(), active: true }];
      });
      setLinks((current) => ({ ...current, [next.id]: next.token ? `${window.location.origin}/l/${next.token}` : "" }));
      if (!invite) setName("");
      setConfirm(null);
      setNotice(next.token ? "Link ready to copy." : "Link revoked.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Student invites are unavailable.");
    } finally {
      setPending(false);
    }
  };

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Student invite copied.");
    } catch {
      setNotice("Select the invite URL and copy it manually.");
    }
  };

  return (
    <Card className="mt-3 p-3">
      <details>
        <summary className="cursor-pointer font-medium">Student invites{invites?.length ? ` (${invites.length})` : ""}</summary>
        <p className="t-small text-fg2 mt-2">Copy each link when you create it and share it privately with that student. They can use it on any device to revisit their tutor conversations.</p>
        <form className="flex flex-wrap items-end gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (!pending && invites && name.trim()) void change(); }}>
          <label className="grid gap-1 t-small">
            Student name
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} className="h-10 px-3 rounded-[8px] bg-surface border border-subtle" />
          </label>
          <Button type="submit" variant="secondary" disabled={!invites || !name.trim() || pending}>Create invite</Button>
        </form>
        {error && <p role="alert" className="mt-2 t-small text-red">{error}</p>}
        {!invites && error && <Button variant="secondary" onClick={() => { setError(""); setRetry((n) => n + 1); }}>Try again</Button>}
        {notice && <p role="status" className="mt-2 t-small text-fg2">{notice}</p>}
        {!!invites?.length && (
          <ul className="mt-3 divide-y divide-subtle border-t border-subtle">
            {invites.map((row) => (
              <li key={row.id} className="py-2 grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{row.name}</span>
                  <span className="t-small text-fg2">{row.active ? "Active" : "Revoked"}{row.claimed && " · Has an account"}</span>
                  <span className="t-small text-fg2">{progressLabel(row.progress)}</span>
                  <span className="flex-1" />
                  {!row.active
                    ? <Button variant="secondary" disabled={pending} onClick={() => void change({ id: row.id, active: true })}>Issue new link</Button>
                    : <>
                      <Button variant="secondary" disabled={pending} onClick={() => setConfirm({ id: row.id, active: true })}>Replace link</Button>
                      <Button variant="secondary" disabled={pending} onClick={() => setConfirm({ id: row.id, active: false })}>Revoke link</Button>
                    </>}
                </div>
                {confirm?.id === row.id && (
                  <div role="alertdialog" aria-label={confirm.active ? "Replace student link" : "Revoke student link"} className="flex flex-wrap items-center gap-2 t-small">
                    <span className="flex-1">The current link will stop working. {row.name}’s tutor history will be kept.</span>
                    <Button variant="secondary" disabled={pending} onClick={() => setConfirm(null)}>Cancel</Button>
                    <Button disabled={pending} onClick={() => void change(confirm)}>{confirm.active ? "Replace" : "Revoke"}</Button>
                  </div>
                )}
                {links[row.id] && (
                  <div className="flex gap-2">
                    <input readOnly value={links[row.id]} aria-label={`Invite URL for ${row.name}`} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 h-10 px-3 rounded-[8px] bg-surface border border-subtle t-small" />
                    <Button variant="secondary" aria-label={`Copy link for ${row.name}`} onClick={() => void copy(links[row.id])}>Copy link</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </details>
    </Card>
  );
}
