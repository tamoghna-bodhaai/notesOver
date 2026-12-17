"use client";

import { ClerkProvider, SignIn, SignUp, useAuth, useClerk } from "@clerk/react";
import { Loader2 } from "lucide-react";
import { BrandTile, Wordmark } from "@/components/Logo";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { DEMO_ACCOUNTS } from "@/lib/demoAccounts";
import { STUDENT_HOME } from "@/lib/studentLinks";
import { clearLocalCache } from "@/lib/store";

type Config = {
  authMode: "demo" | "session";
  clerk: { publishableKey: string } | null;
  devLogin: boolean;
  signupMode: "open" | "invite";
};

function safeNext(path: string | null) {
  if (!path?.startsWith("/")) return "/app";
  const base = "https://xplain.invalid";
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

/** New accounts say who they are first (/welcome), then carry on to where they were going. */
function afterSignIn(result: { destination?: string; needsProfile?: boolean }, next: string) {
  const to = result.destination ?? next;
  return result.needsProfile && to !== "/admin" ? `/welcome${to === "/app" ? "" : `?next=${encodeURIComponent(to)}`}` : to;
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const switching = params.get("switch") === "1";
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: "no-store", signal: controller.signal } as const;
    void (async () => {
      try {
        const [me, settings] = await Promise.all([fetch("/api/me", options), fetch("/api/auth/config", options)]);
        if (!settings.ok) throw new Error("Could not load sign-in settings.");
        const config: Config = await settings.json();
        if (me.ok && !(switching && config.devLogin)) {
          const student = (await me.json()).user?.role === "student";
          router.replace(student && next === "/app" ? STUDENT_HOME : next);
          return;
        }
        setConfig(config);
      } catch {
        if (!controller.signal.aborted) setError("Could not load sign-in settings. Refresh the page to try again.");
      }
    })();
    return () => controller.abort();
  }, [next, router, switching]);

  const signInUrl = `/login?next=${encodeURIComponent(next)}`;
  const signUpUrl = `${signInUrl}&mode=signup`;
  const signingUp = params.get("mode") === "signup";

  return (
    <div className="w-full max-w-[420px]">
      <Link href="/" className="mb-8 flex items-center justify-center gap-2" aria-label="xplAIn home">
        <BrandTile size={36} />
        <Wordmark className="text-[18px]" />
      </Link>
      {config?.signupMode === "invite" && config.clerk && (
        <p className="mb-4 text-center t-small text-fg2">Use the Google account or phone number your invite was sent to.</p>
      )}
      {error && <p role="alert" className="text-center t-small text-red">{error}</p>}
      {!config && !error && <Loading label="Loading sign-in" />}
      {config?.authMode === "demo" && <Button className="w-full" onClick={() => router.replace(next)}>Open the app</Button>}
      {config?.clerk && !(switching && config.devLogin) && (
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
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not finish signing in. Try again.");
      window.location.assign(afterSignIn(result, next));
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
    await signIn(value.trim());
  }

  async function signIn(identity: string) {
    setBusy(true);
    setError(null);
    try {
      await clearLocalCache();
      const response = await fetch("/api/auth/dev", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(identity.includes("@") ? { email: identity } : { phone: identity }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Dev sign-in failed.");
      window.location.assign(afterSignIn(result, next));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Dev sign-in failed.");
      setBusy(false);
    }
  }

  return (
    <form className="mt-6 grid grid-cols-1 gap-2 rounded-[14px] border border-subtle bg-surface p-6" onSubmit={submit}>
      <label className="t-caption text-fg2" htmlFor="dev">Dev sign-in (localhost only)</label>
      <div className="flex gap-2">
        <input id="dev" className="w-0 min-w-0 flex-1 rounded-[8px] border border-subtle bg-raised px-3 t-small" placeholder="Email or +91 phone" value={value} onChange={(event) => setValue(event.target.value)} required />
        <Button type="submit" variant="secondary" disabled={busy}>Go</Button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 t-caption text-fg3">
        {Object.values(DEMO_ACCOUNTS).map((a) => (
          <button key={a.email} type="button" disabled={busy} onClick={() => void signIn(a.email)} title={a.email}
            className="h-8 px-2.5 rounded-[6px] border border-subtle text-fg2 hover:text-fg hover:border-fg3 disabled:opacity-60">{a.label}</button>
        ))}
      </div>
      {error && <p role="alert" className="t-small text-red">{error}</p>}
    </form>
  );
}

function Loading({ label }: { label: string }) {
  return <div role="status" className="grid place-items-center text-fg3"><Loader2 className="animate-spin" size={20} aria-label={label} /></div>;
}
