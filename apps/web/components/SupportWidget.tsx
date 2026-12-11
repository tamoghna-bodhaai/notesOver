"use client";

import { useEffect } from "react";

/**
 * The support chat bubble. The provider comes from /api/support/config, so a later swap (Crisp, self-hosted Chatwoot)
 * is a server config change plus one more branch here. Renders nothing itself; the provider's script draws the bubble.
 */
type SupportConfig =
  | { provider: null }
  | { provider: "tawk"; propertyId: string; widgetId: string; visitor: { name: string; email?: string; hash?: string } };

type TawkApi = {
  visitor?: { name: string; email?: string; hash?: string };
  customStyle?: unknown;
  onLoad?: () => void;
  hideWidget?: () => void;
  showWidget?: () => void;
  logout?: (cb?: (err?: unknown) => void) => void;
};
declare global { interface Window { Tawk_API?: TawkApi; Tawk_LoadStart?: Date } }

const SCRIPT_ID = "tawk-embed";

/** `bottomOffset`: px to lift the bubble on phones, above a bottom tab bar or composer. */
export function SupportWidget({ bottomOffset = 0 }: { bottomOffset?: number }) {
  useEffect(() => {
    let live = true;
    // Already loaded on an earlier page: just show it again.
    if (document.getElementById(SCRIPT_ID)) { window.Tawk_API?.showWidget?.(); }
    else {
      fetch("/api/support/config", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<SupportConfig>) : null))
        .then((cfg) => {
          if (!live || !cfg || cfg.provider !== "tawk" || document.getElementById(SCRIPT_ID)) return;
          const api: TawkApi = (window.Tawk_API = window.Tawk_API || {});
          api.visitor = cfg.visitor;
          api.customStyle = { visibility: { mobile: { position: "br", xOffset: 12, yOffset: 12 + bottomOffset } } };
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
    // Leaving the signed-in shell (e.g. classroom mode, admin): hide rather than tear down, so an open chat survives.
    return () => { live = false; window.Tawk_API?.hideWidget?.(); };
  }, [bottomOffset]);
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
