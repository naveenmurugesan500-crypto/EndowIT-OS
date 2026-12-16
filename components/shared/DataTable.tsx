"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  cell: (row: T) => React.ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  caption: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filterSlot?: React.ReactNode;
  onExportCsv?: () => void;
  onExportXlsx?: () => void;
  page?: number;
  pageSize?: number;
  totalCount?: number;
  onPageChange?: (nextPage: number) => void;
  emptyMessage?: string;
}

/**
 * Reusable accessible, responsive enterprise data table.
 * Uses `@container` queries to collapse to labeled stacked cards on narrow screens.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filterSlot,
  onExportCsv,
  onExportXlsx,
  page = 1,
  pageSize = 20,
  totalCount,
  onPageChange,
  emptyMessage = "No matching records found.",
}: DataTableProps<T>) {
  const captionId = React.useId();
  const total = totalCount ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      {(onSearchChange || filterSlot || onExportCsv || onExportXlsx) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {onSearchChange ? (
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label={searchPlaceholder}
                  placeholder={searchPlaceholder}
                  value={searchValue ?? ""}
                  onChange={(e) => onSearchChange(e.target.value)}
                  className="pl-9"
                />
              </div>
            ) : null}
            {filterSlot}
          </div>

          {(onExportCsv || onExportXlsx) && (
            <div className="flex items-center gap-2">
              {onExportCsv ? (
                <Button type="button" variant="outline" size="sm" onClick={onExportCsv}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export CSV
                </Button>
              ) : null}
              {onExportXlsx ? (
                <Button type="button" variant="outline" size="sm" onClick={onExportXlsx}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export Excel
                </Button>
              ) : null}
            </div>
          )}
        </div>
      )}

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="endowit-table-region max-h-[68vh]"
      >
        <table className="endowit-table text-left text-sm">
          <caption id={captionId} className="visually-hidden">
            {caption}
          </caption>
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    "border-b border-slate-200 px-4 py-3 whitespace-nowrap",
                    col.align === "right" ? "text-right" : "text-left",
                    col.className
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-slate-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-slate-50/70">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      data-label={col.header}
                      className={cn(
                        "px-4 py-3 text-slate-700",
                        col.align === "right" ? "text-right" : "text-left",
                        col.className
                      )}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {onPageChange && total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>
            Showing{" "}
            <strong className="font-medium text-slate-700">
              {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
            </strong>{" "}
            of <strong className="font-medium text-slate-700">{total}</strong> records
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Prev
            </Button>
            <span className="px-2 font-medium text-slate-700">
              Page {page} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label="Next page"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
