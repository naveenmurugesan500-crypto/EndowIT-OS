import { EnrollmentsManager } from "@/components/academics/EnrollmentsManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listBatchOptions } from "@/modules/academics/batches/queries";
import { listCourseOptions } from "@/modules/academics/courses/queries";
import { listEnrollments } from "@/modules/academics/enrollments/queries";
import { enrollmentFilterSchema } from "@/modules/academics/enrollments/schemas";
import { listStudentOptions } from "@/modules/academics/students/queries";

export default async function EnrollmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.enrollments.view"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view enrollments.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = enrollmentFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    courseId: typeof rawParams.courseId === "string" ? rawParams.courseId : "all",
    batchId: typeof rawParams.batchId === "string" ? rawParams.batchId : "all",
    status: typeof rawParams.status === "string" ? rawParams.status : "all",
    paymentStatus: typeof rawParams.paymentStatus === "string" ? rawParams.paymentStatus : "all",
  });

  const [data, students, batches, courses] = await Promise.all([
    listEnrollments(parsed),
    listStudentOptions(),
    listBatchOptions(false),
    listCourseOptions(false),
  ]);

  return (
    <div>
      <PageHeader
        title="Enrollment Management"
        description="Assign students to batches atomically with INR fee snapshots, discounts, cancellations, and Finance invoice linkage."
      />

      <EnrollmentsManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        courseFilter={parsed.courseId}
        batchFilter={parsed.batchId}
        statusFilter={parsed.status}
        paymentFilter={parsed.paymentStatus}
        students={students}
        batches={batches}
        courses={courses}
        summary={data.summary}
        canManage={hasAnyPermission(user, [
          "academics.enrollments.manage",
          "students:create",
          "students:update",
        ])}
      />
    </div>
  );
}
