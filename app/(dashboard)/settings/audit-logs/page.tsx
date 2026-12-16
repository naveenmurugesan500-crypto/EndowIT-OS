import { PageHeader } from "@/components/shared/PageHeader";
import { AuditLogsView } from "@/components/settings/AuditLogsView";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAuditLogs } from "@/modules/users/queries";
import { auditFilterSchema } from "@/modules/users/schemas";

export default async function SettingsAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasPermission(user, "audit:read")) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission (`audit:read`) to view system audit logs.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = auditFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    module: typeof rawParams.module === "string" ? rawParams.module : "all",
  });

  const { rows, totalCount } = await listAuditLogs(parsed);

  return (
    <div>
      <PageHeader
        title="System Audit Logs"
        description="Immutable security and business mutation history displayed in Asia/Kolkata (IST)."
      />

      <AuditLogsView
        rows={rows}
        totalCount={totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        moduleFilter={parsed.module}
      />
    </div>
  );
}
