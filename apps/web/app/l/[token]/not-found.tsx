import { EmptyState } from "@/components/ui";

export const metadata = { title: "Lesson link not active" };

/** Students land here from a revoked or mistyped link: explain it in their terms, with no app chrome. */
export default function SharedLessonNotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="t-h1 text-center">This lesson link isn&apos;t active</h1>
      <EmptyState title="Your teacher may have stopped sharing it, or the link was copied incompletely."
        body="Ask your teacher for a new link." />
    </div>
  );
}
