import { eq } from "drizzle-orm";
import { withUser } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { db, schema } from "@/lib/server/db";
import { clearStudentData } from "@/lib/server/studentHome";

export const runtime = "nodejs";

const studentsOnly = () => Response.json({ error: "This page is for student accounts." }, { status: 403 });

/** PATCH {name} — a student renames themself (teachers see this name). */
export const PATCH = withUser(async (req, user) => {
  if (user.role !== "student") return studentsOnly();
  const b = await req.json().catch(() => null);
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 80) return Response.json({ error: "Enter a name up to 80 characters." }, { status: 400 });
  await db().update(schema.users).set({ name, updatedAt: new Date() }).where(eq(schema.users.id, user.id));
  return Response.json({ ok: true, name });
});

/** DELETE — clear the student's lessons, progress and saved doubts. Their old invite links stop working. */
export const DELETE = withUser(async (req, user) => {
  if (user.role !== "student") return studentsOnly();
  await clearStudentData(user.id);
  await audit({ actorId: user.id, action: "student.clear_data", targetType: "user", targetId: user.id, req });
  return Response.json({ ok: true });
});
