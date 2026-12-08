import { ButtonLink, EmptyState } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState title="We couldn't find that page."
        body="The link may be old, or the item was deleted."
        cta={<div className="flex flex-wrap justify-center gap-2">
          <ButtonLink href="/app">Go to home</ButtonLink>
          <ButtonLink href="/lessons" variant="secondary">Your lessons</ButtonLink>
        </div>} />
    </div>
  );
}
