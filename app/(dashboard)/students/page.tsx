import { StudentsManager } from "@/components/academics/StudentsManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listStudents } from "@/modules/academics/students/queries";
import { studentFilterSchema } from "@/modules/academics/students/schemas";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.students.view", "students:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view students.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = studentFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    status: typeof rawParams.status === "string" ? rawParams.status : "all",
    branchId: typeof rawParams.branchId === "string" ? rawParams.branchId : "all",
  });

  const [data, branches] = await Promise.all([listStudents(parsed), listAccessibleBranches()]);

  return (
    <div>
      <PageHeader
        title="Student Management"
        description="Register students, verify CRM lead conversions, manage protected documents, and export records."
      />

      <StudentsManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        statusFilter={parsed.status}
        branchFilter={parsed.branchId}
        branches={branches}
        canSelectAnyBranch={Boolean(user.canAccessAllBranches)}
        defaultBranchId={user.branchId ?? branches[0]?.id ?? null}
        summary={data.summary}
        canManage={hasAnyPermission(user, [
          "academics.students.manage",
          "students:create",
          "students:update",
        ])}
        canExport={hasAnyPermission(user, ["students:export", "reports:export"])}
      />
    </div>
  );
}
