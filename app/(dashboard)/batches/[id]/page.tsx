import { notFound } from "next/navigation";
import { BatchDetailView } from "@/components/academics/BatchDetailView";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { uuidSchema } from "@/lib/validations/common";
import { getBatchDetail } from "@/modules/academics/batches/queries";

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.batches.view", "academics:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view batch details.
        </CardContent>
      </Card>
    );
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const detail = await getBatchDetail(parsedId.data);
  if (!detail) {
    notFound();
  }

  const batch = detail.batch as unknown as {
    id: string;
    code: string;
    name: string;
    start_date: string;
    end_date: string | null;
    schedule_summary: string;
    mode: string;
    capacity: number;
    status: string;
    courses: { id: string; code: string; title: string; base_fee_inr: number } | null;
    profiles: { id: string; full_name: string; email: string } | null;
    branches: { id: string; code: string; name: string; city: string } | null;
  };

  return (
    <div>
      <PageHeader
        title={`${batch.code} — ${batch.name}`}
        description="Student allocation roster, seat occupancy, and audited batch transfers."
      />

      <BatchDetailView
        batch={batch}
        enrollments={detail.enrollments}
        transfers={detail.transfers}
        siblingBatches={detail.siblingBatches}
        canTransfer={hasAnyPermission(user, [
          "academics.batches.manage",
          "academics.enrollments.manage",
        ])}
      />
    </div>
  );
}
