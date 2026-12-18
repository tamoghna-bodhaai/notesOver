import { createHmac } from "node:crypto";
import { withUser } from "@/lib/server/auth";
import { env } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/support/config — settings for the support chat bubble (served at runtime, so no rebuild per environment).
 * `{ provider: null }` when support chat is off. With TAWK_API_KEY set, the visitor's email is signed (tawk.to secure mode),
 * so the support inbox can trust who wrote in.
 */
export const GET = withUser(async (_req, user) => {
  const e = env();
  if (e.TAWK_ENABLED !== "1" || !e.TAWK_PROPERTY_ID) return Response.json({ provider: null });
  const label = user.name || user.email || user.phone || "xplAIn user";
  const name = user.phone && !user.email ? `${label} (${user.phone})` : label;
  const email = user.email ?? undefined;
  const hash = email && e.TAWK_API_KEY ? createHmac("sha256", e.TAWK_API_KEY).update(email).digest("hex") : undefined;
  return Response.json({
    provider: "tawk",
    propertyId: e.TAWK_PROPERTY_ID,
    widgetId: e.TAWK_WIDGET_ID,
    visitor: { name, email, hash },
  }, { headers: { "Cache-Control": "private, no-store" } });
});
