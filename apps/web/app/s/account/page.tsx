import { StudentId } from "@/components/ProfileFields";
import { ProfileSettings } from "@/components/ProfileSettings";
import { Card } from "@/components/ui";
import { currentUserFromCookies } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { listTeachers } from "@/lib/server/enrollments";
import { env } from "@/lib/server/env";
import { ensureStudentCode } from "@/lib/server/profile";
import { studentContext } from "@/lib/server/studentHome";
import { TeacherList } from "../FromTeachers";
import { AccountForm, Credits } from "./AccountForm";

export const metadata = { title: "Account" };

export default async function StudentAccount() {
  const user = (await currentUserFromCookies())!;
  const [ctx, teachers, code] = await Promise.all([studentContext(user.id), listTeachers(user.id), user.studentCode ?? ensureStudentCode(db(), user.id)]);
  return (
    <div className="max-w-[720px] space-y-4">
      <h1 className="t-h1 mb-6">Account</h1>
      <Card className="p-5 sm:p-6">
        <h2 className="t-h2">Your student ID</h2>
        <p className="mt-1 mb-3 t-small text-fg2">Give this to your teacher so they can add you. You choose whether to accept.</p>
        <StudentId code={code} />
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="t-h2 mb-4">Profile</h2>
        <ProfileSettings />
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="t-h2">Teachers</h2>
        {ctx.schools.length > 0 && <p className="mt-1 t-small text-fg2">School: {ctx.schools.join(", ")}</p>}
        <TeacherList teachers={teachers.filter((t) => t.status === "active").map((t) => ({ id: t.id, name: t.name ?? "Teacher" }))} />
      </Card>
      <Credits />
      <AccountForm signIn={user.email ?? user.phone ?? "this device"} canSignOut={env().AUTH_MODE === "session"} />
    </div>
  );
}
