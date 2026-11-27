"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Library, Upload, Mic, Settings, PanelLeftClose, PanelLeftOpen, Sigma } from "lucide-react";
import { useHydrated, useStore } from "@/lib/store";

const NAV = [
  { href: "/", label: "Library", icon: Library },
  { href: "/upload", label: "Upload", icon: Upload },
  { href: "/voice", label: "Voice", icon: Mic },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" || path.startsWith("/materials") || path.startsWith("/videos") : path.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const theme = useStore((s) => s.settings.theme);
  const onboarded = useStore((s) => s.settings.onboarded);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    if (hydrated && !onboarded && path !== "/onboarding") router.replace("/onboarding");
  }, [hydrated, onboarded, path, router]);

  // Focused screens hide chrome entirely (UI §7: onboarding, voice recording).
  const bare = path === "/onboarding";
  if (bare) return <main className="min-h-dvh">{children}</main>;

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex flex-col sticky top-0 h-dvh border-r border-subtle bg-canvas transition-[width] duration-[200ms] ease-smooth ${collapsed ? "w-[72px]" : "w-60"}`}
      >
        <div className="flex items-center gap-2 h-16 px-5">
          <Sigma className="text-blue shrink-0" size={24} strokeWidth={1.75} />
          {!collapsed && <span className="font-display font-semibold text-lg tracking-tight">notesOver</span>}
        </div>
        <nav className="flex-1 px-3 flex flex-col gap-1" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(path, href);
            return (
              <Link
                key={href}
                href={href}
                title={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 h-10 px-3 rounded-[8px] transition-colors duration-[120ms] ${active ? "bg-raised text-fg" : "text-fg2 hover:text-fg hover:bg-surface"}`}
              >
                <Icon size={20} strokeWidth={1.75} className={active ? "text-blue" : ""} />
                {!collapsed && <span className="t-small font-medium">{label}</span>}
              </Link>
            );
          })}
        </nav>
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="m-3 h-10 flex items-center gap-3 px-3 rounded-[8px] text-fg3 hover:text-fg hover:bg-surface"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen size={20} strokeWidth={1.75} /> : <><PanelLeftClose size={20} strokeWidth={1.75} /><span className="t-small">Collapse</span></>}
        </button>
      </aside>

      <main className="flex-1 min-w-0 pb-24 md:pb-0">
        <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8 py-6 md:py-10">{children}</div>
      </main>

      {/* Mobile bottom tabs */}
      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur border-t border-subtle pb-safe">
        <div className="grid grid-cols-4">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(path, href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`flex flex-col items-center justify-center gap-1 h-16 ${active ? "text-blue" : "text-fg2"}`}>
                <Icon size={22} strokeWidth={1.75} />
                <span className="t-caption">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
