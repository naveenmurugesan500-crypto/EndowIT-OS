import { BatchesManager } from "@/components/academics/BatchesManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listBatches, listTrainerOptions } from "@/modules/academics/batches/queries";
import { batchFilterSchema } from "@/modules/academics/batches/schemas";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listCourseOptions } from "@/modules/academics/courses/queries";

export default async function BatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.batches.view", "academics:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view batches.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = batchFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    courseId: typeof rawParams.courseId === "string" ? rawParams.courseId : "all",
    branchId: typeof rawParams.branchId === "string" ? rawParams.branchId : "all",
    status: typeof rawParams.status === "string" ? rawParams.status : "all",
  });

  const [data, courses, trainers, branches] = await Promise.all([
    listBatches(parsed),
    listCourseOptions(true),
    listTrainerOptions(),
    listAccessibleBranches(),
  ]);

  return (
    <div>
      <PageHeader
        title="Batch Management"
        description="Configure cohorts, capacities, faculty assignments, branch isolation, and batch transfers."
      />

      <BatchesManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        courseFilter={parsed.courseId}
        branchFilter={parsed.branchId}
        statusFilter={parsed.status}
        courses={courses}
        trainers={trainers}
        branches={branches}
        canSelectAnyBranch={Boolean(user.canAccessAllBranches)}
        defaultBranchId={user.branchId ?? branches[0]?.id ?? null}
        summary={data.summary}
        canManage={hasAnyPermission(user, [
          "academics.batches.manage",
          "academics:batches_manage",
        ])}
      />
    </div>
  );
}
