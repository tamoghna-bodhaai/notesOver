import { redirect } from "next/navigation";

type Search = Promise<Record<string, string | string[] | undefined>>;

/** The syllabus browser now lives in Create lesson; old links and bookmarks land there with their filters. */
export default async function Topics({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const params = new URLSearchParams();
  for (const k of ["board", "grade", "subject"]) {
    const v = Array.isArray(q[k]) ? q[k]![0] : q[k];
    if (v) params.set(k, v);
  }
  redirect(`/lessons/new${params.size ? `?${params}` : ""}`);
}
