"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, MessageCircleQuestion, UserRound } from "lucide-react";
import { BrandTile, Wordmark } from "@/components/Logo";
import { NotificationBell } from "@/components/NotificationBell";

const LINKS = [
  { href: "/s", label: "Home", Icon: House },
  { href: "/s/doubts", label: "My doubts", Icon: MessageCircleQuestion },
  { href: "/s/account", label: "Account", Icon: UserRound },
];

/** Top bar on desktop, bottom tab bar on phones. */
export function StudentNav({ name }: { name: string }) {
  const path = usePathname();
  const active = (href: string) => href === "/s" ? path === "/s" || path.startsWith("/s/lessons") : path.startsWith(href);
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-subtle bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1100px] items-center justify-between gap-4 px-4 md:px-8">
          <Link href="/s" className="flex items-center gap-2" aria-label="xplAIn student home">
            <BrandTile size={28} /><Wordmark className="text-[15px]" />
          </Link>
          <nav aria-label="Student" className="hidden md:flex items-center gap-1">
            {LINKS.map(({ href, label, Icon }) => (
              <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
                className={`inline-flex h-9 items-center gap-2 rounded-full px-3 t-small ${active(href) ? "bg-raised text-fg font-medium" : "text-fg2 hover:text-fg hover:bg-raised"}`}>
                <Icon size={16} aria-hidden />{label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 min-w-0 max-w-[55%] md:max-w-none">
            <NotificationBell align="right" student />
            <span className="t-small text-fg2 truncate">{name}</span>
          </div>
        </div>
      </header>
      <nav aria-label="Student" className="md:hidden fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-subtle bg-canvas pb-[env(safe-area-inset-bottom)]">
        {LINKS.map(({ href, label, Icon }) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
            className={`flex h-14 flex-col items-center justify-center gap-0.5 t-caption ${active(href) ? "text-blue" : "text-fg2"}`}>
            <Icon size={20} aria-hidden />{label}
          </Link>
        ))}
      </nav>
    </>
  );
}
