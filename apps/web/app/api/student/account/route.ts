import { withUser } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { clearStudentData } from "@/lib/server/studentHome";

export const runtime = "nodejs";

const studentsOnly = () => Response.json({ error: "This page is for student accounts." }, { status: 403 });

/** DELETE — clear the student's lessons, progress and saved doubts. Their old invite links stop working. */
export const DELETE = withUser(async (req, user) => {
  if (user.role !== "student") return studentsOnly();
  await clearStudentData(user.id);
  await audit({ actorId: user.id, action: "student.clear_data", targetType: "user", targetId: user.id, req });
  return Response.json({ ok: true });
});
