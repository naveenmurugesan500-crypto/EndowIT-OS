import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getISTTodayISO } from "@/lib/utils/date";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listEmployeeOptions } from "@/modules/hr/employees/queries";
import { evaluateWarrantyStatus, type WarrantyStatus } from "@/modules/assets/utils";
import type { BankAccountOption } from "@/modules/hr/payroll/queries";

export interface AssetCategoryRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_individual_tracked: boolean;
  default_warranty_months: number;
  is_active: boolean;
}

export interface AssetRow {
  id: string;
  asset_code: string;
  asset_name: string;
  category: string;
  category_id: string | null;
  category_name: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  purchase_cost_inr: number;
  vendor_id: string | null;
  vendor_name: string | null;
  warranty_start_date: string | null;
  warranty_end_date: string | null;
  warranty_provider: string | null;
  warranty_reference_no: string | null;
  warranty_status: WarrantyStatus;
  warranty_days_remaining: number | null;
  branch_id: string | null;
  branch_name: string | null;
  department_id: string | null;
  department_name: string | null;
  location: string | null;
  condition: string;
  status: string;
  current_assigned_employee_id: string | null;
  assigned_employee_name: string | null;
  assigned_employee_code: string | null;
  is_archived: boolean;
  purchase_journal_entry_id: string | null;
  finance_already_recorded: boolean;
  notes: string | null;
  created_at: string;
}

export interface AssetAssignmentRow {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  employee_profile_id: string | null;
  branch_id: string;
  branch_name: string | null;
  assigned_date: string;
  expected_return_date: string | null;
  returned_date: string | null;
  issued_condition: string;
  accessories_issued: string | null;
  employee_acknowledged: boolean;
  acknowledged_at: string | null;
  returned_condition: string | null;
  return_remarks: string | null;
  status: string;
  notes: string | null;
}

export interface AssetTransferRow {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  transfer_type: string;
  transfer_date: string;
  from_branch_name: string | null;
  to_branch_name: string | null;
  from_department_name: string | null;
  to_department_name: string | null;
  from_employee_name: string | null;
  to_employee_name: string | null;
  from_location: string | null;
  to_location: string | null;
  status: string;
  remarks: string | null;
  created_at: string;
}

export interface AssetMaintenanceRow {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  branch_id: string;
  branch_name: string | null;
  maintenance_category: string;
  service_provider: string;
  problem_description: string;
  scheduled_date: string;
  service_date: string | null;
  next_service_date: string | null;
  repair_cost_inr: number;
  status: string;
  completion_notes: string | null;
  journal_entry_id: string | null;
  finance_already_recorded: boolean;
}

export interface AssetDocumentRow {
  id: string;
  asset_id: string;
  doc_type: string;
  title: string;
  mime_type: string;
  file_size_bytes: number;
  created_at: string;
}

async function fetchLookupMaps() {
  const supabase = await createClient();
  const [branches, catRes, deptRes, empRes, vendorRes, bankRes] = await Promise.all([
    listAccessibleBranches(),
    supabase.from("asset_categories").select("*").order("name", { ascending: true }),
    supabase.from("departments").select("id, name").eq("is_active", true).order("name"),
    listEmployeeOptions(),
    supabase.from("vendors").select("id, name, branch_id").eq("is_active", true).order("name"),
    supabase
      .from("bank_cash_accounts")
      .select("id, name, account_kind, bank_name, branch_id, current_balance_inr")
      .eq("is_active", true)
      .order("account_kind")
      .order("name"),
  ]);

  return {
    branches,
    categories: (catRes.data ?? []) as AssetCategoryRow[],
    departments: (deptRes.data ?? []) as Array<{ id: string; name: string }>,
    employees: empRes,
    vendors: (vendorRes.data ?? []) as Array<{ id: string; name: string; branch_id: string }>,
    bankAccounts: (bankRes.data ?? []).map((b) => ({
      ...b,
      current_balance_inr: Number(b.current_balance_inr),
    })) as BankAccountOption[],
  };
}

/** Fetch asset category settings and counts. */
export async function listAssetSettings() {
  const actor = await requireAnyPermission(["assets.settings.manage", "assets.register.view", "inventory:read"]);
  const supabase = await createClient();
  const [catRes, assetRes] = await Promise.all([
    supabase.from("asset_categories").select("*").order("name", { ascending: true }),
    supabase.from("assets").select("id, category_id"),
  ]);

  const counts = new Map<string, number>();
  for (const a of assetRes.data ?? []) {
    if (a.category_id) {
      counts.set(a.category_id, (counts.get(a.category_id) ?? 0) + 1);
    }
  }

  return {
    categories: (catRes.data ?? []).map((c) => ({
      ...c,
      asset_count: counts.get(c.id) ?? 0,
    })),
    canManageSettings: hasPermission(actor, "assets.settings.manage"),
  };
}

/** Fetch paginated, filtered asset register rows and dropdown lookups. */
export async function listAssetsRegister(filters?: {
  search?: string;
  categoryId?: string;
  branchId?: string;
  departmentId?: string;
  status?: string;
  condition?: string;
  includeArchived?: boolean;
  page?: number;
  pageSize?: number;
}) {
  const actor = await requireAnyPermission(["assets.register.view", "assets.reports.view", "inventory:read"]);
  const supabase = await createClient();
  const todayIst = getISTTodayISO();
  const page = Math.max(filters?.page ?? 1, 1);
  const pageSize = Math.min(Math.max(filters?.pageSize ?? 20, 5), 100);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("assets")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (!filters?.includeArchived) {
    query = query.eq("is_archived", false);
  }
  if (filters?.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.departmentId) query = query.eq("department_id", filters.departmentId);
  if (filters?.status) query = query.eq("status", filters.status);
  if (filters?.condition) query = query.eq("condition", filters.condition);

  const s = sanitizePostgrestSearch(filters?.search ?? "");
  if (s) {
    query = query.or(
      `asset_code.ilike.%${s}%,asset_tag.ilike.%${s}%,asset_name.ilike.%${s}%,name.ilike.%${s}%,brand.ilike.%${s}%,model.ilike.%${s}%,serial_number.ilike.%${s}%`
    );
  }

  const [res, lookups] = await Promise.all([query, fetchLookupMaps()]);
  const catMap = new Map(lookups.categories.map((c) => [c.id, c.name]));
  const branchMap = new Map(lookups.branches.map((b) => [b.id, b.name]));
  const deptMap = new Map(lookups.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(lookups.employees.map((e) => [e.id, e]));

  const rows: AssetRow[] = (res.data ?? []).map((a) => {
    const wEnd = (a.warranty_end_date ?? a.warranty_expiry) as string | null;
    const wInfo = evaluateWarrantyStatus(wEnd, todayIst);
    const emp = a.current_assigned_employee_id ? empMap.get(a.current_assigned_employee_id) : undefined;
    return {
      id: a.id,
      asset_code: a.asset_code ?? a.asset_tag,
      asset_name: a.asset_name ?? a.name,
      category: a.category,
      category_id: a.category_id,
      category_name: (a.category_id ? catMap.get(a.category_id) : null) ?? a.category,
      brand: a.brand,
      model: a.model,
      serial_number: a.serial_number,
      purchase_date: a.purchase_date,
      purchase_cost_inr: Number(a.purchase_cost_inr ?? 0),
      vendor_id: a.vendor_id,
      vendor_name: a.vendor_name,
      warranty_start_date: a.warranty_start_date,
      warranty_end_date: wEnd,
      warranty_provider: a.warranty_provider,
      warranty_reference_no: a.warranty_reference_no,
      warranty_status: wInfo.status,
      warranty_days_remaining: wInfo.daysRemaining,
      branch_id: a.branch_id,
      branch_name: a.branch_id ? (branchMap.get(a.branch_id) ?? null) : null,
      department_id: a.department_id,
      department_name: a.department_id ? (deptMap.get(a.department_id) ?? null) : null,
      location: a.location,
      condition: a.condition,
      status: a.status,
      current_assigned_employee_id: a.current_assigned_employee_id,
      assigned_employee_name: emp?.full_name ?? null,
      assigned_employee_code: emp?.employee_code ?? null,
      is_archived: Boolean(a.is_archived),
      purchase_journal_entry_id: a.purchase_journal_entry_id,
      finance_already_recorded: Boolean(a.finance_already_recorded),
      notes: a.notes,
      created_at: a.created_at,
    };
  });

  return {
    rows,
    totalCount: res.count ?? rows.length,
    page,
    pageSize,
    ...lookups,
    canCreate: hasPermission(actor, "assets.register.create") || hasPermission(actor, "inventory:create"),
    canEdit: hasPermission(actor, "assets.register.edit") || hasPermission(actor, "inventory:update"),
    canArchive: hasPermission(actor, "assets.register.archive") || hasPermission(actor, "inventory:delete"),
    canPostFinance:
      hasPermission(actor, "finance.journals.post") || hasPermission(actor, "finance.expenses.approve"),
  };
}

/** Fetch full detail view for a single asset including documents, history, transfers, and maintenance. */
export async function getAssetDetail(assetId: string) {
  const actor = await requireAnyPermission([
    "assets.register.view",
    "assets.assignments.view",
    "assets.maintenance.view",
    "inventory:read",
  ]);
  const supabase = await createClient();
  const todayIst = getISTTodayISO();

  const { data: a, error } = await supabase.from("assets").select("*").eq("id", assetId).single();
  if (error || !a) return null;

  const [lookups, assignRes, transRes, maintRes, docRes, logRes] = await Promise.all([
    fetchLookupMaps(),
    supabase.from("asset_assignments").select("*").eq("asset_id", assetId).order("created_at", { ascending: false }),
    supabase.from("asset_transfer_history").select("*").eq("asset_id", assetId).order("created_at", { ascending: false }),
    supabase.from("asset_maintenance").select("*").eq("asset_id", assetId).order("created_at", { ascending: false }),
    supabase.from("asset_documents").select("id, asset_id, doc_type, title, mime_type, file_size_bytes, created_at").eq("asset_id", assetId).order("created_at", { ascending: false }),
    supabase.from("asset_activity_logs").select("id, activity_type, summary, created_at").eq("asset_id", assetId).order("created_at", { ascending: false }).limit(50),
  ]);

  const branchMap = new Map(lookups.branches.map((b) => [b.id, b.name]));
  const catMap = new Map(lookups.categories.map((c) => [c.id, c.name]));
  const deptMap = new Map(lookups.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(lookups.employees.map((e) => [e.id, e]));

  const wEnd = (a.warranty_end_date ?? a.warranty_expiry) as string | null;
  const wInfo = evaluateWarrantyStatus(wEnd, todayIst);
  const currentEmp = a.current_assigned_employee_id ? empMap.get(a.current_assigned_employee_id) : undefined;

  const asset: AssetRow = {
    id: a.id,
    asset_code: a.asset_code ?? a.asset_tag,
    asset_name: a.asset_name ?? a.name,
    category: a.category,
    category_id: a.category_id,
    category_name: (a.category_id ? catMap.get(a.category_id) : null) ?? a.category,
    brand: a.brand,
    model: a.model,
    serial_number: a.serial_number,
    purchase_date: a.purchase_date,
    purchase_cost_inr: Number(a.purchase_cost_inr ?? 0),
    vendor_id: a.vendor_id,
    vendor_name: a.vendor_name,
    warranty_start_date: a.warranty_start_date,
    warranty_end_date: wEnd,
    warranty_provider: a.warranty_provider,
    warranty_reference_no: a.warranty_reference_no,
    warranty_status: wInfo.status,
    warranty_days_remaining: wInfo.daysRemaining,
    branch_id: a.branch_id,
    branch_name: a.branch_id ? (branchMap.get(a.branch_id) ?? null) : null,
    department_id: a.department_id,
    department_name: a.department_id ? (deptMap.get(a.department_id) ?? null) : null,
    location: a.location,
    condition: a.condition,
    status: a.status,
    current_assigned_employee_id: a.current_assigned_employee_id,
    assigned_employee_name: currentEmp?.full_name ?? null,
    assigned_employee_code: currentEmp?.employee_code ?? null,
    is_archived: Boolean(a.is_archived),
    purchase_journal_entry_id: a.purchase_journal_entry_id,
    finance_already_recorded: Boolean(a.finance_already_recorded),
    notes: a.notes,
    created_at: a.created_at,
  };

  const assignments: AssetAssignmentRow[] = (assignRes.data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      ...r,
      asset_code: asset.asset_code,
      asset_name: asset.asset_name,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      employee_profile_id: emp?.profile_id ?? null,
      branch_name: branchMap.get(r.branch_id) ?? null,
    };
  });

  const transfers: AssetTransferRow[] = (transRes.data ?? []).map((t) => ({
    id: t.id,
    asset_id: t.asset_id,
    asset_code: asset.asset_code,
    asset_name: asset.asset_name,
    transfer_type: t.transfer_type,
    transfer_date: t.transfer_date,
    from_branch_name: t.from_branch_id ? (branchMap.get(t.from_branch_id) ?? null) : null,
    to_branch_name: t.to_branch_id ? (branchMap.get(t.to_branch_id) ?? null) : null,
    from_department_name: t.from_department_id ? (deptMap.get(t.from_department_id) ?? null) : null,
    to_department_name: t.to_department_id ? (deptMap.get(t.to_department_id) ?? null) : null,
    from_employee_name: t.from_employee_id ? (empMap.get(t.from_employee_id)?.full_name ?? null) : null,
    to_employee_name: t.to_employee_id ? (empMap.get(t.to_employee_id)?.full_name ?? null) : null,
    from_location: t.from_location,
    to_location: t.to_location,
    status: t.status,
    remarks: t.remarks,
    created_at: t.created_at,
  }));

  const maintenance: AssetMaintenanceRow[] = (maintRes.data ?? []).map((m) => ({
    id: m.id,
    asset_id: m.asset_id,
    asset_code: asset.asset_code,
    asset_name: asset.asset_name,
    branch_id: m.branch_id,
    branch_name: branchMap.get(m.branch_id) ?? null,
    maintenance_category: m.maintenance_category,
    service_provider: m.service_provider,
    problem_description: m.problem_description,
    scheduled_date: m.scheduled_date,
    service_date: m.service_date,
    next_service_date: m.next_service_date,
    repair_cost_inr: Number(m.repair_cost_inr ?? 0),
    status: m.status,
    completion_notes: m.completion_notes,
    journal_entry_id: m.journal_entry_id,
    finance_already_recorded: Boolean(m.finance_already_recorded),
  }));

  return {
    asset,
    assignments,
    transfers,
    maintenance,
    documents: (docRes.data ?? []) as AssetDocumentRow[],
    activities: (logRes.data ?? []) as Array<{
      id: string;
      activity_type: string;
      summary: string;
      created_at: string;
    }>,
    ...lookups,
    canEdit: hasPermission(actor, "assets.register.edit") || hasPermission(actor, "inventory:update"),
    canArchive: hasPermission(actor, "assets.register.archive") || hasPermission(actor, "inventory:delete"),
    canAssign: hasPermission(actor, "assets.assignments.manage") || hasPermission(actor, "inventory:update"),
    canTransfer: hasPermission(actor, "assets.transfers.manage") || hasPermission(actor, "inventory:update"),
    canMaintain: hasPermission(actor, "assets.maintenance.manage") || hasPermission(actor, "inventory:update"),
    canPostFinance:
      hasPermission(actor, "finance.journals.post") || hasPermission(actor, "finance.expenses.approve"),
  };
}

/** Fetch assignment register, available assets, and active staff. */
export async function listAssetAssignmentsData() {
  const actor = await requireAnyPermission(["assets.assignments.view", "inventory:read"]);
  const supabase = await createClient();

  const [assignRes, assetRes, lookups] = await Promise.all([
    supabase.from("asset_assignments").select("*").order("created_at", { ascending: false }).limit(250),
    supabase
      .from("assets")
      .select("id, asset_code, asset_tag, asset_name, name, branch_id, status, condition")
      .eq("is_archived", false)
      .eq("status", "available")
      .order("asset_code", { ascending: true }),
    fetchLookupMaps(),
  ]);

  const branchMap = new Map(lookups.branches.map((b) => [b.id, b.name]));
  const empMap = new Map(lookups.employees.map((e) => [e.id, e]));
  const allAssetIds = Array.from(new Set((assignRes.data ?? []).map((a) => a.asset_id)));
  const assetMetaRes =
    allAssetIds.length > 0
      ? await supabase.from("assets").select("id, asset_code, asset_tag, asset_name, name").in("id", allAssetIds)
      : { data: [] };
  const assetMap = new Map((assetMetaRes.data ?? []).map((a) => [a.id, a]));

  const assignments: AssetAssignmentRow[] = (assignRes.data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    const asset = assetMap.get(r.asset_id);
    return {
      ...r,
      asset_code: asset?.asset_code ?? asset?.asset_tag ?? "AST",
      asset_name: asset?.asset_name ?? asset?.name ?? "Asset",
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      employee_profile_id: emp?.profile_id ?? null,
      branch_name: branchMap.get(r.branch_id) ?? null,
    };
  });

  return {
    actorId: actor.id,
    assignments,
    availableAssets: (assetRes.data ?? []).map((a) => ({
      id: a.id as string,
      asset_code: (a.asset_code ?? a.asset_tag) as string,
      asset_name: (a.asset_name ?? a.name) as string,
      branch_id: (a.branch_id as string | null) ?? "",
      condition: a.condition as string,
    })),
    employees: lookups.employees,
    canManage: hasPermission(actor, "assets.assignments.manage") || hasPermission(actor, "inventory:update"),
  };
}

/** Fetch transfer requests and history plus destination lookups. */
export async function listAssetTransfersData() {
  const actor = await requireAnyPermission(["assets.transfers.view", "inventory:read"]);
  const supabase = await createClient();

  const [trRes, assetRes, lookups] = await Promise.all([
    supabase.from("asset_transfer_history").select("*").order("created_at", { ascending: false }).limit(200),
    supabase
      .from("assets")
      .select("id, asset_code, asset_tag, asset_name, name, branch_id, department_id, location, status, current_assigned_employee_id")
      .eq("is_archived", false)
      .not("status", "in", "(retired,disposed)")
      .order("asset_code", { ascending: true }),
    fetchLookupMaps(),
  ]);

  const branchMap = new Map(lookups.branches.map((b) => [b.id, b.name]));
  const deptMap = new Map(lookups.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(lookups.employees.map((e) => [e.id, e]));
  const assetMap = new Map((assetRes.data ?? []).map((a) => [a.id, a]));

  const transfers: AssetTransferRow[] = (trRes.data ?? []).map((t) => {
    const asset = assetMap.get(t.asset_id);
    return {
      id: t.id,
      asset_id: t.asset_id,
      asset_code: asset?.asset_code ?? asset?.asset_tag ?? "AST",
      asset_name: asset?.asset_name ?? asset?.name ?? "Asset",
      transfer_type: t.transfer_type,
      transfer_date: t.transfer_date,
      from_branch_name: t.from_branch_id ? (branchMap.get(t.from_branch_id) ?? null) : null,
      to_branch_name: t.to_branch_id ? (branchMap.get(t.to_branch_id) ?? null) : null,
      from_department_name: t.from_department_id ? (deptMap.get(t.from_department_id) ?? null) : null,
      to_department_name: t.to_department_id ? (deptMap.get(t.to_department_id) ?? null) : null,
      from_employee_name: t.from_employee_id ? (empMap.get(t.from_employee_id)?.full_name ?? null) : null,
      to_employee_name: t.to_employee_id ? (empMap.get(t.to_employee_id)?.full_name ?? null) : null,
      from_location: t.from_location,
      to_location: t.to_location,
      status: t.status,
      remarks: t.remarks,
      created_at: t.created_at,
    };
  });

  return {
    transfers,
    assets: (assetRes.data ?? []).map((a) => ({
      id: a.id as string,
      asset_code: (a.asset_code ?? a.asset_tag) as string,
      asset_name: (a.asset_name ?? a.name) as string,
      branch_id: (a.branch_id as string | null) ?? "",
      department_id: (a.department_id as string | null) ?? null,
      location: (a.location as string | null) ?? null,
      current_assigned_employee_id: (a.current_assigned_employee_id as string | null) ?? null,
      status: a.status as string,
    })),
    branches: lookups.branches,
    departments: lookups.departments,
    employees: lookups.employees,
    canManage: hasPermission(actor, "assets.transfers.manage") || hasPermission(actor, "inventory:update"),
  };
}

/** Fetch maintenance & repair tickets, serviceable assets, and GL posting capability. */
export async function listAssetMaintenanceData() {
  const actor = await requireAnyPermission(["assets.maintenance.view", "inventory:read"]);
  const supabase = await createClient();

  const [maintRes, assetRes, lookups] = await Promise.all([
    supabase.from("asset_maintenance").select("*").order("scheduled_date", { ascending: false }).limit(200),
    supabase
      .from("assets")
      .select("id, asset_code, asset_tag, asset_name, name, branch_id, status")
      .eq("is_archived", false)
      .not("status", "in", "(retired,disposed)")
      .order("asset_code", { ascending: true }),
    fetchLookupMaps(),
  ]);

  const branchMap = new Map(lookups.branches.map((b) => [b.id, b.name]));
  const assetMap = new Map((assetRes.data ?? []).map((a) => [a.id, a]));

  const tickets: AssetMaintenanceRow[] = (maintRes.data ?? []).map((m) => {
    const asset = assetMap.get(m.asset_id);
    return {
      id: m.id,
      asset_id: m.asset_id,
      asset_code: asset?.asset_code ?? asset?.asset_tag ?? "AST",
      asset_name: asset?.asset_name ?? asset?.name ?? "Asset",
      branch_id: m.branch_id,
      branch_name: branchMap.get(m.branch_id) ?? null,
      maintenance_category: m.maintenance_category,
      service_provider: m.service_provider,
      problem_description: m.problem_description,
      scheduled_date: m.scheduled_date,
      service_date: m.service_date,
      next_service_date: m.next_service_date,
      repair_cost_inr: Number(m.repair_cost_inr ?? 0),
      status: m.status,
      completion_notes: m.completion_notes,
      journal_entry_id: m.journal_entry_id,
      finance_already_recorded: Boolean(m.finance_already_recorded),
    };
  });

  return {
    tickets,
    assets: (assetRes.data ?? []).map((a) => ({
      id: a.id as string,
      asset_code: (a.asset_code ?? a.asset_tag) as string,
      asset_name: (a.asset_name ?? a.name) as string,
      status: a.status as string,
    })),
    bankAccounts: lookups.bankAccounts,
    canManage: hasPermission(actor, "assets.maintenance.manage") || hasPermission(actor, "inventory:update"),
    canPostFinance:
      hasPermission(actor, "finance.journals.post") || hasPermission(actor, "finance.expenses.approve"),
  };
}

/** Fetch warranty expiry tracker (expired, <=30d, <=60d, active). */
export async function listWarrantyAlertsData() {
  await requireAnyPermission(["assets.warranty.view", "assets.reports.view", "inventory:read"]);
  const register = await listAssetsRegister({ page: 1, pageSize: 100 });
  const tracked = register.rows.filter((r) => Boolean(r.warranty_end_date));

  return {
    todayIst: getISTTodayISO(),
    expired: tracked.filter((r) => r.warranty_status === "expired"),
    expiring30: tracked.filter((r) => r.warranty_status === "expiring_30"),
    expiring60: tracked.filter((r) => r.warranty_status === "expiring_60"),
    active: tracked.filter((r) => r.warranty_status === "active"),
    allTracked: tracked,
  };
}

/** Fetch real-time Asset & Equipment Dashboard KPIs and breakdowns. */
export async function getAssetDashboardAndReportsData() {
  await requireAnyPermission([
    "assets.dashboard.view",
    "assets.register.view",
    "assets.reports.view",
    "assets.assignments.view",
    "inventory:read",
  ]);
  const supabase = await createClient();
  const todayIst = getISTTodayISO();

  const [assetRes, maintRes, assignRes, lookups] = await Promise.all([
    supabase.from("assets").select("*").eq("is_archived", false).limit(500),
    supabase.from("asset_maintenance").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("asset_assignments").select("*").order("updated_at", { ascending: false }).limit(200),
    fetchLookupMaps(),
  ]);

  const branchMap = new Map(lookups.branches.map((b) => [b.id, b.name]));
  const catMap = new Map(lookups.categories.map((c) => [c.id, c.name]));
  const deptMap = new Map(lookups.departments.map((d) => [d.id, d.name]));
  const empMap = new Map(lookups.employees.map((e) => [e.id, e]));

  const assets = assetRes.data ?? [];
  const assetLookup = new Map(assets.map((a) => [a.id, a]));

  let availableCount = 0;
  let assignedCount = 0;
  let maintenanceCount = 0;
  let retiredCount = 0;
  let totalPurchaseValueInr = 0;
  let expiring30Count = 0;
  let expiring60Count = 0;
  let expiredCount = 0;

  const catBreakdownMap = new Map<string, { label: string; count: number; valueInr: number }>();
  const branchBreakdownMap = new Map<string, { label: string; count: number; valueInr: number }>();

  for (const a of assets) {
    if (a.status === "available") availableCount += 1;
    else if (a.status === "assigned" || a.status === "allocated") assignedCount += 1;
    else if (a.status === "maintenance") maintenanceCount += 1;
    else if (a.status === "retired" || a.status === "disposed") retiredCount += 1;

    const cost = Number(a.purchase_cost_inr ?? 0);
    totalPurchaseValueInr += cost;

    const wInfo = evaluateWarrantyStatus((a.warranty_end_date ?? a.warranty_expiry) as string | null, todayIst);
    if (wInfo.status === "expired") expiredCount += 1;
    else if (wInfo.status === "expiring_30") expiring30Count += 1;
    else if (wInfo.status === "expiring_60") expiring60Count += 1;

    const cLabel = (a.category_id ? catMap.get(a.category_id) : null) ?? a.category;
    const prevC = catBreakdownMap.get(cLabel) ?? { label: cLabel, count: 0, valueInr: 0 };
    prevC.count += 1;
    prevC.valueInr += cost;
    catBreakdownMap.set(cLabel, prevC);

    const bLabel = a.branch_id ? (branchMap.get(a.branch_id) ?? "Campus") : "Unassigned";
    const prevB = branchBreakdownMap.get(bLabel) ?? { label: bLabel, count: 0, valueInr: 0 };
    prevB.count += 1;
    prevB.valueInr += cost;
    branchBreakdownMap.set(bLabel, prevB);
  }

  const totalMaintenanceCostInr = (maintRes.data ?? [])
    .filter((m) => m.status !== "cancelled")
    .reduce((sum, m) => sum + Number(m.repair_cost_inr ?? 0), 0);

  const recentlyAssigned = (assignRes.data ?? [])
    .filter((r) => r.status === "active")
    .slice(0, 6)
    .map((r) => {
      const a = assetLookup.get(r.asset_id);
      const emp = empMap.get(r.employee_id);
      return {
        id: r.id as string,
        asset_code: (a?.asset_code ?? a?.asset_tag ?? "AST") as string,
        asset_name: (a?.asset_name ?? a?.name ?? "Asset") as string,
        employee_name: emp?.full_name ?? "Employee",
        assigned_date: r.assigned_date as string,
      };
    });

  const recentlyReturned = (assignRes.data ?? [])
    .filter((r) => r.status === "returned")
    .slice(0, 6)
    .map((r) => {
      const a = assetLookup.get(r.asset_id);
      const emp = empMap.get(r.employee_id);
      return {
        id: r.id as string,
        asset_code: (a?.asset_code ?? a?.asset_tag ?? "AST") as string,
        asset_name: (a?.asset_name ?? a?.name ?? "Asset") as string,
        employee_name: emp?.full_name ?? "Employee",
        returned_date: (r.returned_date ?? r.assigned_date) as string,
        returned_condition: (r.returned_condition ?? "good") as string,
      };
    });

  const recentMaintenance = (maintRes.data ?? []).slice(0, 6).map((m) => {
    const a = assetLookup.get(m.asset_id);
    return {
      id: m.id as string,
      asset_code: (a?.asset_code ?? a?.asset_tag ?? "AST") as string,
      asset_name: (a?.asset_name ?? a?.name ?? "Asset") as string,
      service_provider: m.service_provider as string,
      repair_cost_inr: Number(m.repair_cost_inr ?? 0),
      status: m.status as string,
      scheduled_date: m.scheduled_date as string,
    };
  });

  const deptBreakdownMap = new Map<string, { label: string; count: number; valueInr: number }>();
  for (const a of assets) {
    const dLabel = a.department_id ? (deptMap.get(a.department_id) ?? "Department") : "General / Shared";
    const prevD = deptBreakdownMap.get(dLabel) ?? { label: dLabel, count: 0, valueInr: 0 };
    prevD.count += 1;
    prevD.valueInr += Number(a.purchase_cost_inr ?? 0);
    deptBreakdownMap.set(dLabel, prevD);
  }

  return {
    kpis: {
      totalAssets: assets.length,
      availableCount,
      assignedCount,
      maintenanceCount,
      retiredCount,
      totalPurchaseValueInr,
      totalMaintenanceCostInr,
      expiring30Count,
      expiring60Count,
      expiredCount,
    },
    recentlyAssigned,
    recentlyReturned,
    recentMaintenance,
    categoryBreakdown: Array.from(catBreakdownMap.values()),
    branchBreakdown: Array.from(branchBreakdownMap.values()),
    departmentBreakdown: Array.from(deptBreakdownMap.values()),
  };
}
