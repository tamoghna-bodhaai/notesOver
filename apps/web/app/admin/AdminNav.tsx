"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Building2, LayoutDashboard, MailPlus, Megaphone, ScrollText, ShieldCheck, Users, Video } from "lucide-react";

const LINKS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/videos", label: "Videos", icon: Video },
  { href: "/admin/orgs", label: "Organizations", icon: Building2 },
  { href: "/admin/invites", label: "Invites", icon: MailPlus },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
];

export function AdminNav({ platform, label, alerts = 0 }: { platform: boolean; label: string; alerts?: number }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <aside className="md:sticky md:top-0 md:h-dvh md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-subtle bg-canvas flex flex-col">
      <div className="hidden md:flex items-center gap-2 h-16 px-5">
        <span className="grid place-items-center size-7 rounded-[7px] bg-fg text-canvas"><ShieldCheck size={16} strokeWidth={2} aria-hidden /></span>
        <span className="font-semibold text-[15px] tracking-[-0.02em]">Admin</span>
        <span className="ml-auto t-caption px-1.5 rounded-[5px] border border-subtle text-fg3">{platform ? "Platform" : "Org"}</span>
      </div>
      <button type="button" aria-expanded={open} aria-controls="admin-sections" onClick={() => setOpen(!open)}
        className="md:hidden m-2 flex min-h-11 items-center justify-between gap-2 rounded-lg bg-surface px-3 t-small">
        <strong>{LINKS.find((link) => active(link.href))?.label}</strong>
        <span className="text-blue">{open ? "Close sections" : "All sections"}</span>
      </button>
      <nav id="admin-sections" aria-label="Admin" className={`${open ? "flex" : "hidden"} md:flex flex-col gap-0.5 px-2 md:px-3 py-2 overflow-y-auto md:flex-1`}>
        {LINKS.map(({ href, label: l, icon: Icon }) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
            className={`flex shrink-0 items-center gap-3 h-10 md:h-9 px-3 rounded-[7px] t-small whitespace-nowrap ${active(href) ? "bg-surface text-fg font-medium" : "text-fg2 hover:bg-surface hover:text-fg"}`}>
            <Icon size={17} strokeWidth={1.75} aria-hidden />{l}
            {href === "/admin" && alerts > 0 && (
              <span className="ml-auto min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-red text-on-accent text-[11px] font-semibold tabular-nums" title={`${alerts} failed ${alerts === 1 ? "video needs" : "videos need"} attention`}>
                {alerts > 99 ? "99+" : alerts}<span className="sr-only"> failed videos need attention</span>
              </span>
            )}
          </Link>
        ))}
        <Link href="/app" className="md:hidden flex items-center gap-2 h-10 px-3 rounded-[7px] t-small text-fg2 whitespace-nowrap"><ArrowLeft size={16} aria-hidden />App</Link>
      </nav>
      <div className="hidden md:block px-3 pb-4">
        <p className="t-caption text-fg3 px-3 mb-1 truncate">Signed in as {label}</p>
        <Link href="/app" className="flex items-center gap-3 h-9 px-3 rounded-[7px] t-small text-fg2 hover:bg-surface hover:text-fg"><ArrowLeft size={16} aria-hidden />Back to the app</Link>
      </div>
    </aside>
  );
}
