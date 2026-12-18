"use client";
import Link from "next/link";
import { useState } from "react";
import { Mic, Moon, Sun, Bell, Trash2, ChevronRight, Hand, Stamp, ScrollText } from "lucide-react";
import { Button, Card, PageHeader } from "@/components/ui";
import { ProfileSettings } from "@/components/ProfileSettings";
import { presetById } from "@/lib/presets";
import { useBrands } from "@/lib/brandClient";
import { deleteAllData, requestNotifications, resetVoice, resolveNarrator, updateSettings, useCanClone, useHydrated, useStore } from "@/lib/store";

function Row({ icon: Icon, title, hint, children }: { icon: typeof Mic; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 p-4 border-b border-subtle last:border-0">
      <Icon size={20} strokeWidth={1.75} className="text-fg2 shrink-0" aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="font-medium">{title}</p>
        {hint && <p className="t-small text-fg2">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="p-2 -m-2">
      <span className={`block w-11 h-6 rounded-full relative transition-colors duration-[200ms] ${on ? "bg-blue" : "bg-subtle"}`}>
        <span className={`absolute top-0.5 size-5 rounded-full transition-[left] duration-[200ms] ease-smooth ${on ? "left-[22px] bg-on-accent" : "left-0.5 bg-white"}`} />
      </span>
    </button>
  );
}

export default function SettingsPage() {
  const hydrated = useHydrated();
  const s = useStore((x) => x.settings);
  const voice = useStore((x) => x.voice.status);
  const canClone = useCanClone();
  const { brands } = useBrands();
  const [confirm, setConfirm] = useState<null | "voice" | "all">(null);
  const [blocked, setBlocked] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const remove = async (kind: "voice" | "all") => {
    setDeleting(true);
    setDeleteError("");
    try { await (kind === "voice" ? resetVoice() : deleteAllData()); setConfirm(null); }
    catch (error) { setDeleteError(error instanceof Error ? error.message : "Deletion failed. Please try again."); }
    finally { setDeleting(false); }
  };
  if (!hydrated) return null;

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader title="Settings" />
      {deleteError && <p role="alert" className="text-red my-3">{deleteError}</p>}

      <h2 className="t-caption text-fg2 mb-2">Profile</h2>
      <Card className="mb-6 p-4 sm:p-5"><ProfileSettings /></Card>

      <h2 className="t-caption text-fg2 mb-2">Voice</h2>
      <Card className="mb-6">
        <Link href="/voice" className="block hover:bg-raised rounded-t-[14px]">
          {canClone ? (
          <Row icon={Mic} title={voice === "ready" ? "Voice & narrators" : "Choose a narrator"} hint={presetById(s.narrator) ? `Narrator: ${presetById(s.narrator)!.label} (${presetById(s.narrator)!.languageLabel}). Tap to change.` : voice === "ready" ? "Ready. Tap to preview, re-record or pick a preset." : voice === "enrolling" ? "In progress" : "Not set up. Record, upload, or pick a preset."}>
            <ChevronRight size={20} className="text-fg3" aria-hidden />
          </Row>
          ) : (
          <Row icon={Mic} title="Default narrator" hint={`${presetById(resolveNarrator(s.narrator, false))!.label} (${presetById(resolveNarrator(s.narrator, false))!.languageLabel}). New lessons use this voice unless you choose another. Existing lessons keep their narrator.`}>
            <ChevronRight size={20} className="text-fg3" aria-hidden />
          </Row>
          )}
        </Link>
        {canClone && (
          <Row icon={Hand} title="Tap to start / stop" hint="Instead of holding the record button">
            <Toggle label="Tap to start and stop recording" on={s.pttMode === "tap"} onChange={(v) => updateSettings({ pttMode: v ? "tap" : "hold" })} />
          </Row>
        )}
        {voice !== "none" && (
          <Row icon={Trash2} title="Delete my voice" hint="Removes recordings, the reference clip and saved copies used for rendering.">
            {confirm === "voice" ? (
              <div className="flex gap-2"><Button disabled={deleting} variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="destructive-solid" disabled={deleting} onClick={() => void remove("voice")}>{deleting ? "Deleting…" : "Delete"}</Button></div>
            ) : <Button variant="destructive" onClick={() => setConfirm("voice")}>Delete</Button>}
          </Row>
        )}
      </Card>

      <h2 className="t-caption text-fg2 mb-2">Videos</h2>
      <Card className="mb-6">
        <Row icon={ScrollText} title="Check scripts first" hint="Pause each new video so you can read the script and change it. Off, videos are made in one go. Lesson videos never pause.">
          <Toggle label="Check scripts first" on={s.checkScript === true} onChange={(v) => updateSettings({ checkScript: v })} />
        </Row>
      </Card>

      <h2 className="t-caption text-fg2 mb-2">Worksheets</h2>
      <Card className="mb-6">
        <Row icon={Stamp} title="Default branding" hint={brands && !brands.length ? "Add your school's logo and name to print them on downloaded worksheets." : "Picked first when you download a worksheet. A lesson remembers the one you last used for it."}>
          {brands && !brands.length ? (
            <Link href="/branding/new" className="t-small font-medium text-blue hover:underline underline-offset-4 shrink-0">Set up</Link>
          ) : (
            <select aria-label="Default branding" value={s.brandId ?? ""} onChange={(e) => updateSettings({ brandId: e.target.value || null })}
              className="h-9 max-w-44 rounded-[7px] border border-subtle bg-surface px-2 t-small" disabled={!brands}>
              <option value="">No branding</option>
              {brands?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
        </Row>
        <Link href="/branding" className="block hover:bg-raised rounded-b-[10px]">
          <Row icon={Stamp} title="School branding" hint="Logo, school name, header, footer and watermark.">
            <ChevronRight size={20} className="text-fg3" aria-hidden />
          </Row>
        </Link>
      </Card>

      <h2 className="t-caption text-fg2 mb-2">Appearance</h2>
      <Card className="mb-6">
        <Row icon={s.theme === "dark" ? Moon : Sun} title="Theme">
          <div className="flex bg-raised rounded-[8px] p-1" role="radiogroup" aria-label="Theme">
            {(["dark", "light"] as const).map((t) => (
              <button key={t} role="radio" aria-checked={s.theme === t} onClick={() => updateSettings({ theme: t })} className={`h-9 px-3 rounded-[6px] t-small capitalize ${s.theme !== t ? "text-fg2" : t === "dark" ? "bg-chip text-on-chip" : "bg-surface text-fg"}`}>{t}</button>
            ))}
          </div>
        </Row>
      </Card>

      <h2 className="t-caption text-fg2 mb-2">Notifications</h2>
      <Card className="mb-6">
        <Row icon={Bell} title="When a video is ready" hint={blocked ? "Blocked by your browser. Allow notifications for this site to get them." : "A browser notification, even if you're on another tab."}>
          <Toggle label="Notify when a video is ready" on={s.notifications} onChange={async (v) => {
            // Only switch on once the browser actually allows it.
            if (!v) { updateSettings({ notifications: false }); return; }
            const ok = await requestNotifications();
            setBlocked(!ok); updateSettings({ notifications: ok });
          }} />
        </Row>
      </Card>

      <h2 className="t-caption text-fg2 mb-2">Data and privacy</h2>
      <Card>
        <Row icon={Trash2} title="Delete all my data" hint="Lessons (student links stop working), uploads, videos, quick explanations, tutor transcripts, voice recordings and preferences, on this device and the server. Your theme stays, and you won't see the intro again.">
          {confirm === "all" ? (
            <div className="flex gap-2"><Button disabled={deleting} variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="destructive-solid" disabled={deleting} onClick={() => void remove("all")}>{deleting ? "Deleting…" : "Delete"}</Button></div>
          ) : <Button variant="destructive" onClick={() => setConfirm("all")}>Delete</Button>}
        </Row>
      </Card>
    </div>
  );
}
