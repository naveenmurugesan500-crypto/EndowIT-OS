import { notFound } from "next/navigation";
import { StudentDetailView } from "@/components/academics/StudentDetailView";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getStudentProfile } from "@/modules/academics/students/queries";
import { uuidSchema } from "@/lib/validations/common";

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.students.view", "students:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view student profiles.
        </CardContent>
      </Card>
    );
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const profile = await getStudentProfile(parsedId.data);
  if (!profile) {
    notFound();
  }

  return (
    <div>
      <PageHeader
        title="Student Profile"
        description="Complete learner dossier, protected documents, CRM origin, enrollments, and activity history."
      />

      <StudentDetailView
        student={profile.student as never}
        documents={profile.documents}
        activities={profile.activities}
        enrollments={profile.enrollments}
        canManage={hasAnyPermission(user, [
          "academics.students.manage",
          "students:create",
          "students:update",
        ])}
      />
    </div>
  );
}
