import { notFound, redirect } from "next/navigation";
import { currentUserFromCookies } from "./auth";
import { AdminError, adminScope } from "./admin";

/** For admin server pages: the signed-in admin and their scope (the layout already gates, this keeps pages self-sufficient). */
export async function requireAdmin() {
  const user = await currentUserFromCookies();
  if (!user) redirect("/login?next=/admin");
  const scope = await adminScope(user);
  if (!scope) redirect("/app");
  return { user, scope };
}

/** Run an admin read; an out-of-scope or missing record is a 404 page. */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try { return await p; }
  catch (e) { if (e instanceof AdminError && e.status === 404) notFound(); throw e; }
}
