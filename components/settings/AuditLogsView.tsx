"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Eye } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type { AuditLogRow } from "@/modules/users/queries";

interface AuditLogsViewProps {
  rows: AuditLogRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  moduleFilter: string;
}

const AUDIT_MODULES = [
  "users",
  "settings",
  "crm",
  "academics",
  "students",
  "attendance",
  "finance",
  "hr",
  "inventory",
  "placement",
  "automation",
  "audit",
];

export function AuditLogsView({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  moduleFilter,
}: AuditLogsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = React.useState(search);
  const [inspectRow, setInspectRow] = React.useState<AuditLogRow | null>(null);

  const updateParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (!v || v === "all") params.delete(k);
        else params.set(k, v);
      }
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== search) {
        updateParams({ search: searchInput || null, page: "1" });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, updateParams]);

  const handleExport = (format: "csv" | "xlsx") => {
    const params = new URLSearchParams();
    params.set("format", format);
    if (search) params.set("search", search);
    if (moduleFilter !== "all") params.set("module", moduleFilter);
    triggerDownload(`/api/exports/audit-logs?${params.toString()}`);
  };

  const columns: DataTableColumn<AuditLogRow>[] = [
    {
      key: "created_at",
      header: "Timestamp (IST)",
      cell: (row) => (
        <DateTimeText
          value={row.created_at}
          mode="datetime"
          className="font-mono text-xs text-slate-600 whitespace-nowrap"
        />
      ),
    },
    {
      key: "actor",
      header: "Actor",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.actor_name ?? "System"}</div>
          {row.actor_email ? <div className="text-xs text-slate-500">{row.actor_email}</div> : null}
        </div>
      ),
    },
    {
      key: "module",
      header: "Module",
      cell: (row) => <Badge variant="info">{row.module}</Badge>,
    },
    {
      key: "action",
      header: "Action",
      cell: (row) => <span className="font-mono text-xs text-slate-800">{row.action}</span>,
    },
    {
      key: "entity",
      header: "Entity",
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.entity_type}
          {row.entity_id ? ` · ${row.entity_id.slice(0, 8)}` : ""}
        </span>
      ),
    },
    {
      key: "inspect",
      header: "Payload",
      align: "right",
      cell: (row) => (
        <Button type="button" variant="ghost" size="sm" onClick={() => setInspectRow(row)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Details
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Immutable system audit trail"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search action or entity..."
        filterSlot={
          <Select
            aria-label="Filter by module"
            value={moduleFilter}
            onChange={(e) => updateParams({ module: e.target.value, page: "1" })}
            className="w-44"
          >
            <option value="all">All Modules</option>
            {AUDIT_MODULES.map((m) => (
              <option key={m} value={m}>
                {m.toUpperCase()}
              </option>
            ))}
          </Select>
        }
        onExportCsv={() => handleExport("csv")}
        onExportXlsx={() => handleExport("xlsx")}
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
      />

      <ModalDialog
        open={Boolean(inspectRow)}
        onClose={() => setInspectRow(null)}
        title="Audit Event Snapshot"
        description={
          inspectRow
            ? `${inspectRow.module} · ${inspectRow.action} (${inspectRow.entity_type})`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {inspectRow ? (
          <div className="space-y-4 text-xs">
            <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
              <div>
                <span className="font-semibold text-slate-500">Actor:</span>{" "}
                {inspectRow.actor_name} ({inspectRow.actor_email ?? "—"})
              </div>
              <div>
                <span className="font-semibold text-slate-500">IP:</span>{" "}
                {inspectRow.ip_address ?? "—"}
              </div>
              <div className="sm:col-span-2">
                <span className="font-semibold text-slate-500">Entity ID:</span>{" "}
                <span className="font-mono">{inspectRow.entity_id ?? "—"}</span>
              </div>
            </div>

            {inspectRow.old_data ? (
              <div>
                <div className="mb-1 font-semibold text-slate-700">Previous Data</div>
                <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 text-slate-100">
                  {JSON.stringify(inspectRow.old_data, null, 2)}
                </pre>
              </div>
            ) : null}

            {inspectRow.new_data ? (
              <div>
                <div className="mb-1 font-semibold text-slate-700">New Data</div>
                <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 text-slate-100">
                  {JSON.stringify(inspectRow.new_data, null, 2)}
                </pre>
              </div>
            ) : null}
          </div>
        ) : null}
      </ModalDialog>
    </>
  );
}
