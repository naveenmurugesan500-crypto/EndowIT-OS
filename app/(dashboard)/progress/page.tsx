import { ProgressManager } from "@/components/academics/ProgressManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { listBatchOptions } from "@/modules/academics/batches/queries";
import { listStudentProgress } from "@/modules/academics/progress/queries";
import { progressFilterSchema } from "@/modules/academics/progress/schemas";

export default async function StudentProgressPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.progress.view"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view student progress.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = progressFilterSchema.parse({
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    batchId: typeof rawParams.batchId === "string" ? rawParams.batchId : "all",
    eligibility:
      rawParams.eligibility === "eligible" ||
      rawParams.eligibility === "certified" ||
      rawParams.eligibility === "in_progress"
        ? rawParams.eligibility
        : "all",
  });

  const [data, batches] = await Promise.all([listStudentProgress(parsed), listBatchOptions(true)]);

  return (
    <div>
      <PageHeader
        title="Student Progress & Certifications"
        description="Monitor attendance %, syllabus module completion, assessment averages, and issue certificates."
      />

      <ProgressManager
        rows={data.rows}
        summary={data.summary}
        batches={batches}
        search={parsed.search}
        batchFilter={parsed.batchId}
        eligibilityFilter={parsed.eligibility}
        canEditModules={hasAnyPermission(user, [
          "academics.assessments.manage",
          "academics.batches.manage",
        ])}
        canIssueCertificate={hasPermission(user, "academics.certificates.manage")}
      />
    </div>
  );
}
