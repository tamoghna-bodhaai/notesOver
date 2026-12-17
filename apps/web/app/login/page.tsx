import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main id="main" className="min-h-dvh grid grid-cols-1 place-items-center bg-canvas px-4 py-10">
      <Suspense><LoginForm /></Suspense>
    </main>
  );
}
