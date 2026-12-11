/** In-app "video ready / failed" toasts. Any code can post one; the BloomToaster in the app shell shows them. */
export type Bloom = {
  id: string;
  kind: "ready" | "failed" | "update";
  title: string;
  detail?: string;
  /** Where the button goes. Without one (an announcement with no link) the button just dismisses. */
  href?: string;
  /** Button text; defaults to "Watch" for ready, "Open" for failed and updates with a link, "Got it" without. */
  action?: string;
};

const MAX = 3;
let blooms: Bloom[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/**
 * Videos announced in the last minute, so the lesson page and the app-wide poll
 * never toast the same finish twice. It expires, so a retry that fails again
 * still gets its own toast.
 */
const announced = new Map<string, number>();
const DEDUPE_MS = 60_000;

export function showBloom({ videoIds, ...bloom }: Omit<Bloom, "id"> & { id?: string; videoIds?: string[] }) {
  if (videoIds?.length) {
    const keys = videoIds.map((v) => `${bloom.kind}:${v}`);
    const now = Date.now();
    if (keys.every((k) => now - (announced.get(k) ?? 0) < DEDUPE_MS)) return;
    keys.forEach((k) => announced.set(k, now));
  }
  const id = bloom.id ?? `${bloom.kind}:${bloom.href}:${bloom.title}`;
  blooms = [{ ...bloom, id }, ...blooms.filter((b) => b.id !== id)].slice(0, MAX);
  emit();
}

export function dismissBloom(id: string) {
  blooms = blooms.filter((b) => b.id !== id);
  emit();
}

export function subscribeBlooms(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getBlooms = () => blooms;
const none: Bloom[] = [];
export const getServerBlooms = () => none;
