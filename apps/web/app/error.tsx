"use client";
import { useEffect } from "react";
import { Button, ButtonLink, EmptyState } from "@/components/ui";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto max-w-xl" role="alert">
      <h1 className="sr-only">Something went wrong</h1>
      <EmptyState title="Something went wrong on this page."
        body="Your lessons and videos are safe. Try again, or go back home."
        cta={<div className="flex flex-wrap justify-center gap-2">
          <Button onClick={reset}>Try again</Button>
          <ButtonLink href="/app" variant="secondary">Go to home</ButtonLink>
        </div>} />
    </div>
  );
}
