import { AssessmentsManager } from "@/components/academics/AssessmentsManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { listAssessments } from "@/modules/academics/assessments/queries";
import { assessmentFilterSchema } from "@/modules/academics/assessments/schemas";
import { listBatchOptions } from "@/modules/academics/batches/queries";

export default async function AssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.assessments.view"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view assessments.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = assessmentFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    batchId: typeof rawParams.batchId === "string" ? rawParams.batchId : "all",
    assessmentType:
      typeof rawParams.assessmentType === "string" ? rawParams.assessmentType : "all",
  });

  const [data, batches] = await Promise.all([listAssessments(parsed), listBatchOptions(true)]);

  return (
    <div>
      <PageHeader
        title="Assessment Management"
        description="Assign batch tests & projects, record student marks, and monitor pass performance."
      />

      <AssessmentsManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        batchFilter={parsed.batchId}
        typeFilter={parsed.assessmentType}
        batches={batches}
        canManage={hasPermission(user, "academics.assessments.manage")}
      />
    </div>
  );
}
