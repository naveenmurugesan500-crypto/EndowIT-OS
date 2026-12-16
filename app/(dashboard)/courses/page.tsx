import { CoursesManager } from "@/components/academics/CoursesManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listCourses } from "@/modules/academics/courses/queries";
import { courseFilterSchema } from "@/modules/academics/courses/schemas";

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.courses.view", "academics:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view courses.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = courseFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    category: typeof rawParams.category === "string" ? rawParams.category : "all",
    deliveryMode: typeof rawParams.deliveryMode === "string" ? rawParams.deliveryMode : "all",
    status:
      rawParams.status === "active" || rawParams.status === "inactive" ? rawParams.status : "all",
  });

  const data = await listCourses(parsed);

  return (
    <div>
      <PageHeader
        title="Course Management"
        description="Manage training programs, syllabus modules, delivery modes, and INR fee structure."
      />

      <CoursesManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        categoryFilter={parsed.category}
        deliveryModeFilter={parsed.deliveryMode}
        statusFilter={parsed.status}
        summary={data.summary}
        canManage={hasAnyPermission(user, ["academics.courses.manage", "academics:courses_manage"])}
      />
    </div>
  );
}
