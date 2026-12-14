"use client";
import Link from "next/link";
import { BloomToaster } from "@/components/BloomToast";
import { NotificationBell } from "@/components/NotificationBell";
import { SupportWidget, endSupportSession, openSupport, useSupport } from "@/components/SupportWidget";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDialog } from "@/components/ui";
import { BrandTile, Wordmark } from "@/components/Logo";
import { BookOpen, ChevronsUpDown, GraduationCap, House, Library, Mic, Settings, PanelLeftClose, PanelLeftOpen, SquarePen, MessageSquare, Trash2, Menu, X, Loader2, Pause, ShieldCheck, LogOut, Stamp, Users, MessageCircleQuestion, UserRound, LifeBuoy } from "lucide-react";
import { Generate, Lesson, type SproutIcon } from "@/components/icons/sprout";
import { isStudentPath, studentPath } from "@/lib/workspace";
import { clearLocalCache, deleteThread, scripts, startSync, useCanClone, useHydrated, useStore } from "@/lib/store";

type NavLink = { href: string; label: string; icon: typeof House | SproutIcon };

/** Teaching comes first: home, lessons, the syllabus to build from, and the library of everything made. */
const MAIN_LINKS: NavLink[] = [
  { href: "/app", label: "Home", icon: House },
  { href: "/lessons", label: "Lessons", icon: Lesson },
  { href: "/students", label: "Students", icon: Users },
  { href: "/library", label: "Library", icon: Library },
];

const PREFERENCE_LINKS: NavLink[] = [
  { href: "/voice", label: "Voice & narrators", icon: Mic },
  { href: "/textbooks", label: "Textbooks & notes", icon: BookOpen },
  { href: "/branding", label: "School branding", icon: Stamp },
];

/** The student app uses the same sidebar with its own pages. Study is open to everyone. Lessons and doubts join once a teacher has enrolled them. */
const studentLinks = (enrolled?: boolean): NavLink[] => [
  { href: "/s", label: "Home", icon: House },
  { href: "/s/study", label: "Study", icon: GraduationCap },
  ...(enrolled ? [
    { href: "/s/lessons", label: "My lessons", icon: Lesson },
    { href: "/s/doubts", label: "My doubts", icon: MessageCircleQuestion },
  ] : []),
  { href: "/s/library", label: "Library", icon: Library },
];
const STUDENT_PREFERENCES: NavLink[] = [{ href: "/s/account", label: "Account & student ID", icon: UserRound }];

/** Which sidebar entry owns the current page. Lesson pages belong to Lessons; materials and videos to the Library. */
function isActive(path: string, href: string) {
  switch (href) {
    case "/app": case "/s": return path === href;
    case "/lessons/new": return path === "/lessons/new";
    case "/lessons": return path === "/lessons" || (path.startsWith("/lessons/") && path !== "/lessons/new");
    case "/library": return path.startsWith("/library") || path.startsWith("/materials") || path.startsWith("/videos");
    case "/s/library": return /^\/s\/(library|materials|videos)(\/|$)/.test(path);
    case "/explain": return path === "/explain";
    default: return path.startsWith(href);
  }
}

/** Old sidebar titles were cut from raw LaTeX ("If f(x)= begin cases x+…"); drop the environment names. */
export const chatTitle = (t: string) => scripts(t).replace(/\\?\b(?:begin|end)\s*\{?(?:cases|aligned|align\*?|array|matrix|[pbv]matrix)\}?/g, " ").replace(/\s+/g, " ").trim() || "Quick explanation";

type Workspace = { student?: boolean; /** The student has a teacher, or lessons from one. */ enrolled?: boolean; /** Assigned lessons the student hasn't opened. */ fresh?: number };

function SidebarBody({ path, collapsed, onNavigate, student, enrolled, fresh = 0 }: { path: string; collapsed: boolean; onNavigate?: () => void } & Workspace) {
  const canClone = useCanClone();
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
  const renderLink = ({ href, label, icon: Icon }: NavLink) => {
    const active = isActive(path, href);
    const badge = href === "/s/lessons" && fresh > 0;
    return (
      <Link key={href} href={href} onClick={onNavigate} title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined} aria-current={active ? "page" : undefined}
        className={`relative flex items-center gap-3 h-10 md:h-9 rounded-full transition-colors ${collapsed ? "justify-center" : "px-3"} ${active ? "bg-chip text-on-chip font-medium" : "text-fg2 hover:text-fg hover:bg-raised"}`}>
        <Icon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden />
        {!collapsed && <span className="t-small font-medium">{label}</span>}
        {badge && <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-cta px-1.5 t-caption font-medium tabular-nums text-on-cta ${collapsed ? "absolute right-0 -top-1" : "ml-auto"}`}>{fresh > 9 ? "9+" : fresh}<span className="sr-only"> new</span></span>}
      </Link>
    );
  };
  const groupLabel = "px-3 mb-1 t-caption text-fg3";
  const explain = student ? "/s" : "/explain";
  const create = student ? { href: "/s", label: "New explanation", Icon: SquarePen } : { href: "/lessons/new", label: "Create lesson", Icon: Generate };
  const createActive = !student && isActive(path, create.href);
  const newExplain = isActive(path, explain);
  // Already on the student home: go straight to the question box, after a phone drawer has closed and handed focus back.
  const onCreate = () => { onNavigate?.(); if (student && path === "/s") setTimeout(() => document.querySelector<HTMLElement>("#main textarea")?.focus()); };
  return (
    <>
      <div className={`shrink-0 px-3 mb-3 ${collapsed ? "flex justify-center" : ""}`}>
        <Link href={create.href} onClick={onCreate} aria-current={createActive ? "page" : undefined} aria-label={collapsed ? create.label : undefined} title={collapsed ? create.label : undefined}
          className={`flex items-center justify-center gap-2 h-10 rounded-full bg-cta text-on-cta font-medium t-small elev-1 hover:brightness-125 ${collapsed ? "w-10" : "w-full"} ${createActive ? "ring-2 ring-offset-2 ring-offset-canvas ring-cta/30" : ""}`}>
          <create.Icon size={18} aria-hidden />{!collapsed && create.label}
        </Link>
      </div>
      <nav className="shrink-0 px-3 flex flex-col gap-0.5" aria-label="Main">
        {(student ? studentLinks(enrolled) : MAIN_LINKS).map(renderLink)}
      </nav>
      <section className="flex flex-1 min-h-0 flex-col mt-3 pt-3 border-t border-subtle" aria-labelledby={collapsed ? undefined : "quick-heading"} aria-label={collapsed ? "Quick explanations" : undefined}>
        <div className={`shrink-0 px-3 flex items-center ${collapsed ? "justify-center" : "justify-between"}`}>
          {!collapsed && <h2 id="quick-heading" className="px-3 t-caption text-fg3" title="Chats and one-off videos, outside a lesson">Quick explanations</h2>}
          {!student && <Link href="/explain" onClick={onNavigate} aria-current={newExplain ? "page" : undefined} aria-label="New quick explanation" title="New quick explanation"
            className={`size-9 md:size-8 grid place-items-center rounded-[7px] transition-colors ${newExplain ? "bg-raised text-fg" : "text-fg2 hover:text-fg hover:bg-raised"}`}>
            <SquarePen size={16} strokeWidth={1.75} aria-hidden />
          </Link>}
        </div>
        {!collapsed && hydrated && threads.length === 0 && (
          <Link href={explain} onClick={onCreate} className="mx-3 mt-2 flex items-start gap-2.5 rounded-[8px] border border-dashed border-subtle px-3 py-2.5 text-fg2 hover:text-fg hover:bg-raised transition-colors">
            <SquarePen size={15} strokeWidth={1.75} className="mt-0.5 shrink-0 text-blue" aria-hidden />
            <span className="t-caption">{student ? "Your questions and videos are saved here." : "Talk through a question or make a short video, no lesson needed."}</span>
          </Link>
        )}
        {!collapsed && hydrated && threads.length > 0 && (
          <ul className="flex flex-col gap-0.5 min-h-0 overflow-y-auto px-3 mt-1">
            {threads.slice(0, 30).map((t) => {
              const href = `${student ? "/s" : ""}/chat/${t.id}`;
              const active = path === href;
              const act = activity(t);
              const asking = confirmId === t.id;
              const title = chatTitle(t.title);
              return (
                <li key={t.id} className="group relative">
                  <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} title={title}
                    className={`flex items-center gap-2.5 h-10 md:h-9 pl-3 pr-9 rounded-[8px] t-small transition-colors ${active ? "bg-raised text-fg font-medium" : "text-fg2 hover:text-fg hover:bg-raised"}`}>
                    {act === "running" ? <Loader2 size={15} strokeWidth={2} className="shrink-0 text-blue animate-spin" aria-hidden />
                      : act === "paused" ? <Pause size={14} fill="currentColor" className="shrink-0 text-fg3" aria-hidden />
                      : <MessageSquare size={15} strokeWidth={1.75} className="shrink-0 opacity-70" aria-hidden />}
                    <span className={`truncate ${act === "running" ? "shimmer-text" : ""}`}>{title}</span>
                    {act && <span className="sr-only">{act === "running" ? " (video generating)" : " (video paused)"}</span>}
                  </Link>
                  {asking ? (
                    <div role="alertdialog" aria-label={`Delete "${title}"?`} className="absolute inset-0 flex items-center gap-1 pl-3 pr-1 rounded-[8px] bg-raised t-small"
                      title="Videos and uploads from this chat stay in your Library.">
                      <span className="flex-1 truncate text-fg2">Delete?</span>
                      <button autoFocus onClick={() => setConfirmId(null)} className="h-8 px-2 rounded-[6px] text-fg2 hover:text-fg">Cancel</button>
                      <button onClick={() => {
                        setConfirmId(null);
                        deleteThread(t.id);
                        if (active) router.replace(explain);
                      }} className="h-8 px-2 rounded-[6px] text-red font-medium hover:bg-red/10">Delete</button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmId(t.id)} aria-label={`Delete "${title}"`}
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 grid place-items-center rounded-[6px] text-fg3 hover:text-red opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100">
                      <Trash2 size={14} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <nav className="shrink-0 px-3 pt-3 mt-2 border-t border-subtle flex flex-col gap-0.5" aria-label={student ? "Account" : "School setup"}>
        {!collapsed && !student && <h2 className={groupLabel}>School setup</h2>}
        {(student ? STUDENT_PREFERENCES : PREFERENCE_LINKS).map((l) => renderLink(l.href === "/voice" && !canClone ? { ...l, label: "Default narrator" } : l))}
        <SupportButton collapsed={collapsed} onNavigate={onNavigate} />
      </nav>
      <AccountChip collapsed={collapsed} student={student} />
    </>
  );
}

/** Opens support chat. Its floating bubble stays hidden, so this is the way in; a dot marks an unread reply. */
function SupportButton({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { ready, unread } = useSupport();
  if (!ready) return null;
  return (
    <button type="button" onClick={() => { onNavigate?.(); openSupport(); }} title={collapsed ? "Help & support" : undefined}
      className={`relative flex items-center gap-3 h-10 md:h-9 rounded-full text-fg2 hover:text-fg hover:bg-raised transition-colors ${collapsed ? "justify-center" : "px-3"}`}>
      <LifeBuoy size={18} strokeWidth={1.75} className="shrink-0" aria-hidden />
      <span className={collapsed ? "sr-only" : "t-small font-medium"}>Help &amp; support</span>
      {unread > 0 && <span className={`size-2 rounded-full bg-blue ${collapsed ? "absolute right-2 top-1" : "ml-auto"}`}><span className="sr-only">New reply</span></span>}
    </button>
  );
}

type Me = {
  user: { email: string | null; phone: string | null; name: string | null; avatarUrl: string | null; isDemo: boolean };
  authMode: "demo" | "session"; canAdmin: boolean;
  usage: { videos: number }; limits: { monthlyVideos: number | null };
};

export async function signOut() {
  await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
  await endSupportSession();
  await clearLocalCache();
  window.location.assign("/login");
}

/** Who is signed in, this month's video usage against the cap, and the way to the admin panel and sign-out. */
function AccountChip({ collapsed, student }: { collapsed: boolean; student?: boolean }) {
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // Usage changes as videos start here, and the cap can change when an admin edits it: refetch on open, on return to the tab, and every minute.
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setMe(d); }).catch(() => {});
    void load();
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    const id = window.setInterval(onVisible, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setMe(d); }).catch(() => {});
    return () => { live = false; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!me) return null;
  const label = me.user.name || me.user.email || me.user.phone || "Account";
  const cap = me.limits.monthlyVideos;
  return (
    <div ref={wrap} className="relative px-3 pt-2">
      {open && (
        <div role="menu" aria-label="Account" className="absolute z-30 bottom-full mb-1 left-3 right-3 min-w-56 rounded-[10px] border border-subtle bg-surface elev-2 p-1 fade-up">
          <div className="px-3 py-2">
            <p className="t-small font-medium truncate">{label}</p>
            {(me.user.email || me.user.phone) && me.user.name && <p className="t-caption text-fg3 truncate">{me.user.email || me.user.phone}</p>}
            <p className="t-caption text-fg2 mt-1.5">{me.usage.videos}{cap != null ? ` of ${cap}` : ""} videos this month</p>
            {cap != null && <div className="mt-1 h-1 rounded-full bg-raised overflow-hidden" aria-hidden><div className={`h-full ${me.usage.videos >= cap ? "bg-red" : "bg-blue"}`} style={{ width: `${Math.min(100, (me.usage.videos / Math.max(cap, 1)) * 100)}%` }} /></div>}
          </div>
          {me.canAdmin && <Link role="menuitem" href="/admin" onClick={() => setOpen(false)} className="w-full flex items-center gap-2.5 h-10 px-3 rounded-[7px] t-small text-fg hover:bg-raised"><ShieldCheck size={16} aria-hidden />Admin panel</Link>}
          <Link role="menuitem" href={student ? "/s/account" : "/settings"} onClick={() => setOpen(false)} className="w-full flex items-center gap-2.5 h-10 px-3 rounded-[7px] t-small text-fg hover:bg-raised"><Settings size={16} aria-hidden />{student ? "Account" : "Settings"}</Link>
          {me.authMode === "session" && <button role="menuitem" type="button" onClick={() => void signOut()} className="w-full flex items-center gap-2.5 h-10 px-3 rounded-[7px] t-small text-fg hover:bg-raised"><LogOut size={16} aria-hidden />Sign out</button>}
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account and settings: ${label}`} title={collapsed ? label : undefined}
        className={`w-full flex items-center gap-3 h-9 px-3 rounded-[7px] text-fg2 hover:bg-surface hover:text-fg ${open ? "bg-surface text-fg" : ""}`}>
        {me.user.avatarUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={me.user.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-[19px] rounded-full" />
          : <span className="grid place-items-center size-[19px] rounded-full bg-raised text-[11px] font-semibold text-fg" aria-hidden>{label.slice(0, 1).toUpperCase()}</span>}
        {!collapsed && <span className="t-small truncate">{label}</span>}
        {!collapsed && me.user.isDemo && <span className="ml-auto t-caption px-1.5 rounded-[5px] border border-subtle text-fg3">Demo</span>}
        {!collapsed && <ChevronsUpDown size={14} className={`shrink-0 text-fg3 ${me.user.isDemo ? "" : "ml-auto"}`} aria-hidden />}
      </button>
    </div>
  );
}

const Logo = ({ collapsed = false, student = false }: { collapsed?: boolean; student?: boolean }) => (
  <Link href={student ? "/s" : "/app"} className="flex items-center gap-2" aria-label="xplAIn home">
    <BrandTile size={28} />
    {!collapsed && <Wordmark className="text-[15px]" />}
  </Link>
);

/** Pages outside the teacher workspace: landing, sign-in, sign-up and student links. */
const isPublicPath = (path: string) => path === "/" || path === "/login" || path === "/welcome" || path.startsWith("/l/");

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const theme = useStore((s) => s.settings.theme);
  const onboarded = useStore((s) => s.settings.onboarded);
  // True once the account check below says this person stays here, so the intro never beats the profile dialog.
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("notesover-theme", theme); } catch {} // read by the inline script in layout.tsx
  }, [theme]);
  // Public pages (landing, sign-in, student links) don't load anyone's workspace. startSync runs once.
  useEffect(() => { if (!isPublicPath(path)) startSync(); }, [path]);
  useEffect(() => {
    // Shared video links open straight away; anything else returns to where it was headed after onboarding.
    const next = path === "/app" && window.location.hash === "#explain"
      ? "/explain"
      : path + window.location.search + window.location.hash;
    if (hydrated && cleared && !onboarded && path !== "/onboarding" && !isPublicPath(path) && !path.startsWith("/admin") && !path.startsWith("/videos/") && !isStudentPath(path)) {
      router.replace(next === "/app" ? "/onboarding" : `/onboarding?next=${encodeURIComponent(next)}`);
    } else if (hydrated && path === "/app" && next === "/explain") {
      router.replace(next);
    }
  }, [hydrated, cleared, onboarded, path, router]);
  // New accounts fill in their profile first. Student accounts belong in /s, which has its own chat and video pages.
  const teacherArea = !isPublicPath(path) && !isStudentPath(path);
  useEffect(() => {
    if (!teacherArea) return;
    let live = true;
    fetch("/api/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        if (!d?.user) { setCleared(true); return; }
        const here = window.location.pathname + window.location.search;
        if (!d.user.profileCompletedAt && !here.startsWith("/admin")) router.replace(`/welcome?next=${encodeURIComponent(here)}`);
        else if (d.user.role === "student") router.replace(studentPath(window.location.pathname));
        else setCleared(true);
      }).catch(() => { if (live) setCleared(true); });
    return () => { live = false; };
  }, [teacherArea, router]);

  // Focused screens hide chrome entirely (UI §7: onboarding, voice recording).
  if (path === "/" || path === "/welcome") return <>{children}</>;
  // Shared lesson links are for students: no app chrome, no onboarding.
  if (path.startsWith("/l/")) return <main className="min-h-dvh">{children}</main>;
  // Students get the same frame from app/s/layout.tsx, which checks the account on the server first.
  if (isStudentPath(path)) return <>{children}</>;
  if (path === "/onboarding") return <main className="min-h-dvh">{children}</main>;
  // Sign-in and the admin panel bring their own layout.
  if (path === "/login" || path.startsWith("/admin")) return <>{children}</>;
  // Classroom mode is projected: no sidebar, just the lesson.
  if (/^\/lessons\/[^/]+\/present$/.test(path)) return <main id="main" className="min-h-dvh bg-canvas">{children}</main>;

  return <AppFrame>{children}</AppFrame>;
}

/** Sidebar, phone header and page area, shared by the teacher workspace and the student app. */
export function AppFrame({ children, student, enrolled, fresh }: { children: ReactNode } & Workspace) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { setDrawer(false); }, [path]);
  const inChat = path.startsWith(student ? "/s/chat/" : "/chat/");
  // On phones the header's quick action follows what the person is doing.
  const inQuick = path === "/explain" || inChat;
  const quick = student ? { href: "/s", label: "New explanation", Icon: SquarePen }
    : inQuick ? { href: "/explain", label: "New quick explanation", Icon: SquarePen } : { href: "/lessons/new", label: "Create lesson", Icon: Generate };

  return (
    <div className={`min-h-dvh md:flex ${inChat ? "max-md:flex max-md:h-dvh max-md:flex-col" : ""}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      {/* Desktop sidebar */}
      <aside className={`hidden md:flex flex-col sticky top-0 z-30 h-dvh border-r border-subtle bg-canvas pb-3 transition-[width] duration-[200ms] ease-smooth ${collapsed ? "w-[72px]" : "w-64"}`}>
        <div className={`flex items-center h-16 px-5 ${collapsed ? "justify-center px-0" : "justify-between"}`}>
          <Logo collapsed={collapsed} student={student} />
          {!collapsed && (
            <div className="flex items-center gap-0.5">
              <NotificationBell student={student} />
              <button onClick={() => setCollapsed(true)} aria-label="Collapse sidebar" className="size-8 grid place-items-center rounded-[8px] text-fg3 hover:text-fg hover:bg-surface"><PanelLeftClose size={18} strokeWidth={1.75} /></button>
            </div>
          )}
        </div>
        {collapsed && (
          <>
            <button onClick={() => setCollapsed(false)} aria-label="Expand sidebar" className="mx-auto mb-1 size-10 grid place-items-center rounded-[8px] text-fg3 hover:text-fg hover:bg-surface"><PanelLeftOpen size={18} strokeWidth={1.75} /></button>
            <NotificationBell student={student} className="mx-auto mb-3" />
          </>
        )}
        <SidebarBody path={path} collapsed={collapsed} student={student} enrolled={enrolled} fresh={fresh} />
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="md:hidden sticky top-0 z-30 h-14 shrink-0 flex items-center justify-between px-2 bg-surface/90 backdrop-blur border-b border-subtle">
        <button onClick={() => setDrawer(true)} aria-label="Open menu" aria-expanded={drawer} className="size-11 grid place-items-center text-fg2"><Menu size={22} strokeWidth={1.75} /></button>
        <Logo student={student} />
        <div className="flex items-center">
          <NotificationBell student={student} align="right" />
          <Link href={quick.href} aria-label={quick.label} title={quick.label} className="size-11 grid place-items-center text-blue"><quick.Icon size={22} strokeWidth={1.75} aria-hidden /></Link>
        </div>
      </header>
      {drawer && <Drawer path={path} onClose={() => setDrawer(false)} student={student} enrolled={enrolled} fresh={fresh} />}

      <main id="main" tabIndex={-1} className="flex-1 min-h-0 min-w-0 focus:outline-none">
        <div className={`mx-auto w-full ${path.startsWith("/textbooks/") && path !== "/textbooks/new" ? "max-w-[1640px] md:py-6" : "max-w-[1200px] md:py-10"} px-4 md:px-8 ${inChat ? "max-md:h-full" : "py-6"}`}>{children}</div>
      </main>
      <BloomToaster />
      <SupportWidget />
    </div>
  );
}

/** Phone navigation: a modal drawer (focus stays inside, Escape closes, focus returns to the menu button). */
function Drawer({ path, onClose, student, enrolled, fresh }: { path: string; onClose: () => void } & Workspace) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, onClose);
  return (
    <div ref={ref} className="md:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
      <button className="absolute inset-0 bg-fg/30" aria-label="Close menu" tabIndex={-1} onClick={onClose} />
      <div className="absolute inset-y-0 left-0 w-[82%] max-w-80 bg-canvas border-r border-subtle flex flex-col pb-safe pb-4 slide-in">
        <div className="flex items-center justify-between h-14 px-4">
          <Logo student={student} />
          <button onClick={onClose} aria-label="Close menu" data-autofocus className="size-11 grid place-items-center text-fg2"><X size={20} aria-hidden /></button>
        </div>
        <SidebarBody path={path} collapsed={false} onNavigate={onClose} student={student} enrolled={enrolled} fresh={fresh} />
      </div>
    </div>
  );
}
