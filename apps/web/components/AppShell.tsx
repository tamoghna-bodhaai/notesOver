"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Library, Mic, Settings, PanelLeftClose, PanelLeftOpen, Sigma, SquarePen, MessageSquare, Trash2, Menu, X, Loader2, Pause } from "lucide-react";
import { deleteThread, scripts, startSync, useHydrated, useStore } from "@/lib/store";

const NAV = [
  { href: "/library", label: "Library", icon: Library },
  { href: "/voice", label: "Voice", icon: Mic },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(path: string, href: string) {
  return href === "/library" ? path.startsWith("/library") || path.startsWith("/materials") || path.startsWith("/videos") : path.startsWith(href);
}

function SidebarBody({ path, collapsed, onNavigate }: { path: string; collapsed: boolean; onNavigate?: () => void }) {
  const threads = useStore((s) => s.threads);
  const videos = useStore((s) => s.videos);
  const router = useRouter();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  /** What a chat's videos are doing: generating beats paused; review (waiting on the user) doesn't count as generating. */
  const activity = (t: (typeof threads)[number]) => {
    const vs = t.messages.flatMap((m) => m.videoIds ?? []).map((id) => videos.find((v) => v.id === id)).filter(Boolean);
    if (vs.some((v) => (v!.status === "running" || v!.status === "queued") && v!.stage !== "review")) return "running";
    if (vs.some((v) => v!.status === "paused")) return "paused";
    return null;
  };
  const hydrated = useHydrated();
  return (
    <>
      <div className="px-3">
        <Link href="/app" onClick={onNavigate} title={collapsed ? "New chat" : undefined}
          className={`flex items-center gap-3 h-9 px-3 rounded-[7px] border border-subtle bg-surface elev-1 hover:bg-raised transition-colors ${path === "/app" ? "text-fg" : "text-fg2 hover:text-fg"}`}>
          <SquarePen size={18} strokeWidth={1.75} className="text-fg2 shrink-0" />
          {!collapsed && <span className="t-small font-medium">New chat</span>}
        </Link>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 mt-5">
        {!collapsed && hydrated && threads.length > 0 && (
          <>
            <p className="px-3 mb-1.5 t-caption text-fg3">Recent</p>
            <ul className="flex flex-col gap-0.5">
              {threads.slice(0, 30).map((t) => {
                const active = path === `/chat/${t.id}`;
                const act = activity(t);
                const asking = confirmId === t.id;
                return (
                  <li key={t.id} className="group relative">
                    <Link href={`/chat/${t.id}`} onClick={onNavigate} aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 h-9 pl-3 pr-8 rounded-[8px] t-small transition-colors ${active ? "bg-raised text-fg font-medium" : "text-fg2 hover:text-fg hover:bg-raised"}`}>
                      {act === "running" ? <Loader2 size={15} strokeWidth={2} className="shrink-0 text-blue animate-spin" aria-hidden />
                        : act === "paused" ? <Pause size={14} fill="currentColor" className="shrink-0 text-fg3" aria-hidden />
                        : <MessageSquare size={15} strokeWidth={1.75} className="shrink-0 opacity-70" />}
                      <span className={`truncate ${active ? "font-medium" : ""} ${act === "running" ? "shimmer-text" : ""}`}>{scripts(t.title)}</span>
                      {act && <span className="sr-only">{act === "running" ? " (video generating)" : " (video paused)"}</span>}
                    </Link>
                    {asking ? (
                      <div role="alertdialog" aria-label={`Delete chat ${t.title}?`} className="absolute inset-0 flex items-center gap-1 pl-3 pr-1 rounded-[8px] bg-raised t-small"
                        title="Videos and uploads from this chat stay in your Library.">
                        <span className="flex-1 truncate text-fg2">Delete chat?</span>
                        <button autoFocus onClick={() => setConfirmId(null)} className="h-7 px-2 rounded-[6px] text-fg2 hover:text-fg">Cancel</button>
                        <button onClick={() => {
                          setConfirmId(null);
                          deleteThread(t.id);
                          if (active) router.replace("/app");
                        }} className="h-7 px-2 rounded-[6px] text-red font-medium hover:bg-red/10">Delete</button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmId(t.id)} aria-label={`Delete chat ${t.title}`}
                        className="absolute right-1 top-1/2 -translate-y-1/2 size-7 grid place-items-center rounded-[6px] text-fg3 hover:text-red opacity-0 group-hover:opacity-100 focus:opacity-100">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <nav className="px-3 pt-3 border-t border-subtle flex flex-col gap-0.5" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link key={href} href={href} onClick={onNavigate} title={collapsed ? label : undefined} aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 h-9 px-3 rounded-[7px] transition-colors duration-[120ms] ${active ? "bg-raised text-fg font-medium" : "text-fg2 hover:text-fg hover:bg-raised"}`}>
              <Icon size={19} strokeWidth={1.75} className={active ? "text-fg" : ""} />
              {!collapsed && <span className="t-small font-medium">{label}</span>}
            </Link>
          );
        })}
      </nav>
      <AccountChip collapsed={collapsed} />
    </>
  );
}

type Me = { user: { email: string; name: string | null; isDemo: boolean }; authMode: "demo" | "session" };

/** Who is signed in. In demo mode this is the local demo user; login/signup will hang off this slot. */
function AccountChip({ collapsed }: { collapsed: boolean }) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live) setMe(d); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!me) return null;
  const label = me.user.name || me.user.email;
  return (
    <div className="px-3 pt-2" title={collapsed ? label : undefined}>
      <div className="flex items-center gap-3 h-9 px-3 rounded-[7px] text-fg2">
        <span className="grid place-items-center size-[19px] rounded-full bg-raised text-[11px] font-semibold text-fg">{label.slice(0, 1).toUpperCase()}</span>
        {!collapsed && <span className="t-small truncate">{label}</span>}
        {!collapsed && me.user.isDemo && <span className="ml-auto t-caption px-1.5 rounded-[5px] border border-subtle text-fg3">Demo</span>}
      </div>
    </div>
  );
}

const Logo = ({ collapsed = false }: { collapsed?: boolean }) => (
  <Link href="/app" className="flex items-center gap-2">
    <span className="grid place-items-center size-7 rounded-[7px] bg-fg text-canvas"><Sigma size={16} strokeWidth={2} /></span>
    {!collapsed && <span className="font-semibold text-[15px] tracking-[-0.02em]">notesOver</span>}
  </Link>
);

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const theme = useStore((s) => s.settings.theme);
  const onboarded = useStore((s) => s.settings.onboarded);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("notesover-theme", theme); } catch {} // read by the inline script in layout.tsx
  }, [theme]);
  useEffect(() => { startSync(); }, []);
  useEffect(() => {
    // Shared video links open straight away; anything else returns to where it was headed after onboarding.
    if (hydrated && !onboarded && path !== "/onboarding" && path !== "/" && !path.startsWith("/videos/")) {
      const next = path + window.location.search;
      router.replace(next === "/app" ? "/onboarding" : `/onboarding?next=${encodeURIComponent(next)}`);
    }
  }, [hydrated, onboarded, path, router]);
  useEffect(() => { setDrawer(false); }, [path]);

  // Focused screens hide chrome entirely (UI §7: onboarding, voice recording).
  if (path === "/") return <>{children}</>;
  if (path === "/onboarding") return <main className="min-h-dvh">{children}</main>;

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className={`hidden md:flex flex-col sticky top-0 h-dvh border-r border-subtle bg-canvas pb-3 transition-[width] duration-[200ms] ease-smooth ${collapsed ? "w-[72px]" : "w-64"}`}>
        <div className={`flex items-center h-16 px-5 ${collapsed ? "justify-center px-0" : "justify-between"}`}>
          <Logo collapsed={collapsed} />
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} aria-label="Collapse sidebar" className="size-8 grid place-items-center rounded-[8px] text-fg3 hover:text-fg hover:bg-surface"><PanelLeftClose size={18} strokeWidth={1.75} /></button>
          )}
        </div>
        {collapsed && (
          <button onClick={() => setCollapsed(false)} aria-label="Expand sidebar" className="mx-auto mb-3 size-10 grid place-items-center rounded-[8px] text-fg3 hover:text-fg hover:bg-surface"><PanelLeftOpen size={18} strokeWidth={1.75} /></button>
        )}
        <SidebarBody path={path} collapsed={collapsed} />
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="md:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-2 bg-surface/90 backdrop-blur border-b border-subtle">
        <button onClick={() => setDrawer(true)} aria-label="Open menu" className="size-11 grid place-items-center text-fg2"><Menu size={22} strokeWidth={1.75} /></button>
        <Logo />
        <Link href="/app" aria-label="New chat" className="size-11 grid place-items-center text-blue"><SquarePen size={20} strokeWidth={1.75} /></Link>
      </header>
      {drawer && (
        <div className="md:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-fg/30" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[82%] max-w-80 bg-canvas border-r border-subtle flex flex-col pb-safe pb-4 slide-in">
            <div className="flex items-center justify-between h-14 px-4">
              <Logo />
              <button onClick={() => setDrawer(false)} aria-label="Close menu" className="size-11 grid place-items-center text-fg2"><X size={20} /></button>
            </div>
            <SidebarBody path={path} collapsed={false} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <main className="flex-1 min-w-0">
        <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8 py-6 md:py-10">{children}</div>
      </main>
    </div>
  );
}
