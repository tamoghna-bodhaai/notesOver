import { redirect } from "next/navigation";
import { safePath } from "@/lib/labels";

/** Older bookmarks may include the destination saved by the former intro. */
export default async function Onboarding({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const path = typeof next === "string" && safePath(next);
  redirect(path && !path.startsWith("/onboarding") ? path : "/app");
}
