"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Support chat, opened from "Help & support" in the sidebar. The provider's floating bubble stays hidden until then, so it
 * never covers the page. The provider comes from /api/support/config, so a later swap (Crisp, self-hosted Chatwoot)
 * is a server config change plus one more branch here.
 */
type SupportConfig =
  | { provider: null }
  | { provider: "tawk"; propertyId: string; widgetId: string; visitor: { name: string; email?: string; hash?: string } };

type TawkApi = {
  visitor?: { name: string; email?: string; hash?: string };
  onBeforeLoad?: () => void;
  onLoad?: () => void;
  onChatMinimized?: () => void;
  onUnreadCountChanged?: (count: number) => void;
  maximize?: () => void;
  hideWidget?: () => void;
  showWidget?: () => void;
  logout?: (cb?: (err?: unknown) => void) => void;
};
declare global { interface Window { Tawk_API?: TawkApi; Tawk_LoadStart?: Date } }

const SCRIPT_ID = "tawk-embed";

type SupportState = { ready: boolean; unread: number };
const OFF: SupportState = { ready: false, unread: 0 };
let state = OFF;
const listeners = new Set<() => void>();
const update = (next: Partial<SupportState>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** `ready` once support chat is configured and loaded; `unread` counts replies that arrived while it was closed. */
export const useSupport = () => useSyncExternalStore(subscribe, () => state, () => OFF);

export function openSupport() {
  window.Tawk_API?.showWidget?.();
  window.Tawk_API?.maximize?.();
  update({ unread: 0 });
}

/** Loads the support chat for the signed-in shell. Renders nothing. */
export function SupportWidget() {
  useEffect(() => {
    let live = true;
    if (!document.getElementById(SCRIPT_ID)) {
      fetch("/api/support/config", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<SupportConfig>) : null))
        .then((cfg) => {
          if (!live || !cfg || cfg.provider !== "tawk" || document.getElementById(SCRIPT_ID)) return;
          const api: TawkApi = (window.Tawk_API = window.Tawk_API || {});
          const hide = () => window.Tawk_API?.hideWidget?.();
          api.visitor = cfg.visitor;
          api.onBeforeLoad = hide;
          api.onLoad = () => { hide(); update({ ready: true }); };
          api.onChatMinimized = hide;
          api.onUnreadCountChanged = (unread) => update({ unread });
          window.Tawk_LoadStart = new Date();
          const s = document.createElement("script");
          s.id = SCRIPT_ID;
          s.async = true;
          s.src = `https://embed.tawk.to/${encodeURIComponent(cfg.propertyId)}/${encodeURIComponent(cfg.widgetId)}`;
          s.charset = "UTF-8";
          s.setAttribute("crossorigin", "*");
          document.body.appendChild(s);
        })
        .catch(() => {});
    }
    // Leaving the signed-in shell (e.g. classroom mode, admin): hide rather than tear down, so the conversation survives.
    return () => { live = false; window.Tawk_API?.hideWidget?.(); };
  }, []);
  return null;
}

/** On sign-out: end the tawk.to visitor session so the next person on a shared device doesn't see this chat. */
export function endSupportSession(): Promise<void> {
  const api = typeof window !== "undefined" ? window.Tawk_API : undefined;
  if (!api?.logout) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => resolve();
    window.setTimeout(done, 1500);
    try { api.logout!(done); } catch { done(); }
  });
}
