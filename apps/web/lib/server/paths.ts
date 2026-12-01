/** Ids come from the browser: only allow short safe tokens (they become storage keys and row ids). */
export function safeId(id: unknown): string | null {
  return typeof id === "string" && /^[a-z0-9_-]{1,40}$/i.test(id) ? id : null;
}
