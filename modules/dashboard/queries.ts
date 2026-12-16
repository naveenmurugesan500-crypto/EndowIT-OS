import "server-only";
import { createClient } from "@/lib/supabase/server";
import { hasAnyPermission, hasPermission, type AuthenticatedProfile } from "@/lib/permissions/rbac";

export interface DashboardMetrics {
  leadsCount: number | null;
  pendingFollowUpsCount: number | null;
  activeStudentsCount: number | null;
  ongoingBatchesCount: number | null;
  collectedInr: number | null;
  outstandingInr: number | null;
  activeEmployeesCount: number | null;
  pendingLeavesCount: number | null;
  openJobDrivesCount: number | null;
  activeUsersCount: number | null;
  recentAuditLogs: Array<{
    id: string;
    module: string;
    action: string;
    entity_type: string;
    created_at: string;
    actor_name: string;
  }>;
}

/** Load role-scoped live metrics from PostgreSQL (never uses fake placeholder data). */
export async function getDashboardMetrics(user: AuthenticatedProfile): Promise<DashboardMetrics> {
  const supabase = await createClient();

  const metrics: DashboardMetrics = {
    leadsCount: null,
    pendingFollowUpsCount: null,
    activeStudentsCount: null,
    ongoingBatchesCount: null,
    collectedInr: null,
    outstandingInr: null,
    activeEmployeesCount: null,
    pendingLeavesCount: null,
    openJobDrivesCount: null,
    activeUsersCount: null,
    recentAuditLogs: [],
  };

  const tasks: Promise<void>[] = [];

  if (hasAnyPermission(user, ["crm.leads.view", "crm:read"])) {
    tasks.push(
      (async () => {
        const [leadsRes, followUpsRes] = await Promise.all([
          supabase
            .from("leads")
            .select("id", { count: "exact", head: true })
            .eq("is_archived", false),
          supabase
            .from("follow_ups")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),
        ]);
        if (leadsRes.error) throw new Error(leadsRes.error.message);
        if (followUpsRes.error) throw new Error(followUpsRes.error.message);
        metrics.leadsCount = leadsRes.count ?? 0;
        metrics.pendingFollowUpsCount = followUpsRes.count ?? 0;
      })()
    );
  }

  if (hasPermission(user, "students:read")) {
    tasks.push(
      (async () => {
        const res = await supabase
          .from("students")
          .select("id", { count: "exact", head: true })
          .eq("status", "active");
        if (res.error) throw new Error(res.error.message);
        metrics.activeStudentsCount = res.count ?? 0;
      })()
    );
  }

  if (hasPermission(user, "academics:read")) {
    tasks.push(
      (async () => {
        const res = await supabase
          .from("batches")
          .select("id", { count: "exact", head: true })
          .eq("status", "ongoing");
        if (res.error) throw new Error(res.error.message);
        metrics.ongoingBatchesCount = res.count ?? 0;
      })()
    );
  }

  if (hasPermission(user, "finance:read")) {
    tasks.push(
      (async () => {
        const res = await supabase
          .from("invoices")
          .select("total_inr, paid_inr, status")
          .neq("status", "void");
        if (res.error) throw new Error(res.error.message);
        let collected = 0;
        let outstanding = 0;
        for (const inv of res.data ?? []) {
          const total = Number(inv.total_inr ?? 0);
          const paid = Number(inv.paid_inr ?? 0);
          collected += paid;
          outstanding += Math.max(total - paid, 0);
        }
        metrics.collectedInr = collected;
        metrics.outstandingInr = outstanding;
      })()
    );
  }

  if (hasPermission(user, "hr:read")) {
    tasks.push(
      (async () => {
        const [empRes, leaveRes] = await Promise.all([
          supabase
            .from("employees")
            .select("id", { count: "exact", head: true })
            .eq("status", "active"),
          supabase
            .from("leave_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending"),
        ]);
        if (empRes.error) throw new Error(empRes.error.message);
        if (leaveRes.error) throw new Error(leaveRes.error.message);
        metrics.activeEmployeesCount = empRes.count ?? 0;
        metrics.pendingLeavesCount = leaveRes.count ?? 0;
      })()
    );
  }

  if (hasPermission(user, "placement:read")) {
    tasks.push(
      (async () => {
        const res = await supabase
          .from("job_drives")
          .select("id", { count: "exact", head: true })
          .in("status", ["open", "interviewing"]);
        if (res.error) throw new Error(res.error.message);
        metrics.openJobDrivesCount = res.count ?? 0;
      })()
    );
  }

  if (hasPermission(user, "users:read")) {
    tasks.push(
      (async () => {
        const res = await supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true);
        if (res.error) throw new Error(res.error.message);
        metrics.activeUsersCount = res.count ?? 0;
      })()
    );
  }

  if (hasPermission(user, "audit:read")) {
    tasks.push(
      (async () => {
        const res = await supabase
          .from("audit_logs")
          .select("id, module, action, entity_type, created_at, profiles(full_name)")
          .order("created_at", { ascending: false })
          .limit(8);
        if (res.error) throw new Error(res.error.message);
        metrics.recentAuditLogs = (res.data ?? []).map((row) => {
          const actor = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
          return {
            id: row.id,
            module: row.module,
            action: row.action,
            entity_type: row.entity_type,
            created_at: row.created_at,
            actor_name: actor?.full_name ?? "System",
          };
        });
      })()
    );
  }

  await Promise.all(tasks);
  return metrics;
}
