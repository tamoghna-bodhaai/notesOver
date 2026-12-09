"use client";

import { ClerkProvider, SignIn, SignUp, useAuth, useClerk } from "@clerk/react";
import { Loader2, Sigma } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";

type Config = {
  authMode: "demo" | "session";
  clerk: { publishableKey: string } | null;
  devLogin: boolean;
  signupMode: "open" | "invite";
};

function safeNext(path: string | null) {
  if (!path?.startsWith("/")) return "/app";
  const base = "https://notesover.invalid";
  try {
    const target = new URL(path, base);
    if (target.origin === base && !target.pathname.startsWith("//") && !target.pathname.startsWith("/login")) {
      return target.pathname + target.search + target.hash;
    }
  } catch {
    // Ignore malformed return URLs.
  }
  return "/app";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: "no-store", signal: controller.signal } as const;
    void (async () => {
      try {
        const [me, settings] = await Promise.all([fetch("/api/me", options), fetch("/api/auth/config", options)]);
        if (me.ok) {
          router.replace(next);
          return;
        }
        if (!settings.ok) throw new Error("Could not load sign-in settings.");
        setConfig(await settings.json());
      } catch {
        if (!controller.signal.aborted) setError("Could not load sign-in settings. Refresh the page to try again.");
      }
    })();
    return () => controller.abort();
  }, [next, router]);

  const signInUrl = `/login?next=${encodeURIComponent(next)}`;
  const signUpUrl = `${signInUrl}&mode=signup`;
  const signingUp = params.get("mode") === "signup";

  return (
    <div className="w-full max-w-[420px]">
      <Link href="/" className="mb-8 flex items-center justify-center gap-2" aria-label="notesOver home">
        <span className="grid size-9 place-items-center rounded-[9px] bg-fg text-canvas"><Sigma size={20} strokeWidth={2} /></span>
        <span className="text-[18px] font-semibold tracking-[-0.02em]">notesOver</span>
      </Link>
      {config?.signupMode === "invite" && config.authMode === "session" && (
        <p className="mb-4 text-center t-small text-fg2">Use the Google account or phone number your invite was sent to.</p>
      )}
      {error && <p role="alert" className="text-center t-small text-red">{error}</p>}
      {!config && !error && <Loading label="Loading sign-in" />}
      {config?.authMode === "demo" && <Button className="w-full" onClick={() => router.replace(next)}>Open the app</Button>}
      {config?.clerk && (
        <ClerkProvider
          publishableKey={config.clerk.publishableKey}
          signInUrl={signInUrl}
          signUpUrl={signUpUrl}
          signInForceRedirectUrl={signInUrl}
          signUpForceRedirectUrl={signInUrl}
          appearance={{ elements: { rootBox: "w-full", cardBox: "w-full" } }}
        >
          <ClerkSignIn next={next} signingUp={signingUp} />
        </ClerkProvider>
      )}
      {config?.devLogin && <DevSignIn next={next} />}
    </div>
  );
}

function ClerkSignIn({ next, signingUp }: { next: string; signingUp: boolean }) {
  const { isLoaded, isSignedIn, sessionId } = useAuth();
  if (!isLoaded) return <Loading label="Loading Clerk" />;
  if (isSignedIn) return <FinishSignIn key={sessionId} next={next} />;
  return signingUp ? <SignUp routing="hash" /> : <SignIn routing="hash" />;
}

function FinishSignIn({ next }: { next: string }) {
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const finish = useCallback(async () => {
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your sign-in expired. Sign in again.");
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Could not finish signing in. Try again.");
      }
      window.location.assign(next);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not finish signing in. Try again.");
    }
  }, [getToken, next]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void finish();
  }, [finish]);

  async function switchAccount() {
    setResetting(true);
    try {
      await signOut({ redirectUrl: `/login?next=${encodeURIComponent(next)}` });
    } catch {
      setError("Could not switch accounts. Refresh the page to try again.");
    } finally {
      setResetting(false);
    }
  }

  if (!error) return <Loading label="Finishing sign-in" />;
  return (
    <div className="grid gap-3 rounded-[14px] border border-subtle bg-surface p-6">
      <p role="alert" className="t-small text-red">{error}</p>
      <Button disabled={resetting} onClick={() => void finish()}>Try again</Button>
      <Button variant="secondary" disabled={resetting} onClick={() => void switchAccount()}>Use a different account</Button>
    </div>
  );
}

function DevSignIn({ next }: { next: string }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const identity = value.trim();
    try {
      const response = await fetch("/api/auth/dev", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(identity.includes("@") ? { email: identity } : { phone: identity }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Dev sign-in failed.");
      window.location.assign(next);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Dev sign-in failed.");
      setBusy(false);
    }
  }

  return (
    <form className="mt-6 grid gap-2 rounded-[14px] border border-subtle bg-surface p-6" onSubmit={submit}>
      <label className="t-caption text-fg2" htmlFor="dev">Dev sign-in (localhost only)</label>
      <div className="flex gap-2">
        <input id="dev" className="min-w-0 flex-1 rounded-[8px] border border-subtle bg-raised px-3 t-small" placeholder="Email or +91 phone" value={value} onChange={(event) => setValue(event.target.value)} required />
        <Button type="submit" variant="secondary" disabled={busy}>Go</Button>
      </div>
      {error && <p role="alert" className="t-small text-red">{error}</p>}
    </form>
  );
}

function Loading({ label }: { label: string }) {
  return <div role="status" className="grid place-items-center text-fg3"><Loader2 className="animate-spin" size={20} aria-label={label} /></div>;
}
