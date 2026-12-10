import { claimCookie, currentUserFromCookies } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { claimInvite, ClaimError } from "@/lib/server/lessonInvites";
import { studentJson } from "@/lib/server/studentProgress";

export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * POST — save an invite link to a student account.
 * Signed in: claims now and returns the lesson's /s URL. Signed out: remembers the token for sign-in
 * (an HttpOnly cookie read by /api/auth/*) and returns the sign-in URL.
 */
export async function POST(_req: Request, { params }: Context) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return studentJson({ error: "Only personal invite links can be saved to an account." }, 400);
  const user = await currentUserFromCookies();
  if (!user) {
    return Response.json({ next: "/login?next=%2Fs&mode=signup" }, { headers: { "set-cookie": claimCookie(token), "Cache-Control": "no-store" } });
  }
  try {
    const { lessonId } = await db().transaction((tx) => claimInvite(tx, user.id, token));
    return studentJson({ next: `/s/lessons/${lessonId}` });
  } catch (e) {
    if (e instanceof ClaimError) return studentJson({ error: e.message }, e.status);
    throw e;
  }
}
