"use client";

import * as React from "react";
import { Download, Upload } from "lucide-react";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { parseSpreadsheetFile } from "@/lib/utils/import-parser";
import {
  commitLeadImportAction,
  previewLeadImportAction,
  type ImportPreviewRow,
} from "@/modules/crm/leads/actions";
import type { LeadFormOptions } from "@/modules/crm/leads/queries";
import type { RawImportLeadRow } from "@/modules/crm/leads/schemas";

interface LeadImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (message: string) => void;
  options: LeadFormOptions;
  canAssign: boolean;
}

export function LeadImportModal({
  open,
  onClose,
  onImported,
  options,
  canAssign,
}: LeadImportModalProps) {
  const [filename, setFilename] = React.useState("");
  const [campaignId, setCampaignId] = React.useState("");
  const [assignedTo, setAssignedTo] = React.useState("");
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [committing, setCommitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<{
    previewRows: ImportPreviewRow[];
    counts: { total: number; valid: number; duplicateDb: number; duplicateFile: number; invalid: number };
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState("");

  const handleClose = () => {
    setFilename("");
    setPreview(null);
    setError(null);
    setCampaignId("");
    setAssignedTo("");
    setIdempotencyKey("");
    onClose();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    setPreview(null);
    setLoadingPreview(true);

    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) {
        setError("No data rows found in file. Ensure headers are in row 1.");
        return;
      }

      const res = await previewLeadImportAction({ filename: file.name, rows });
      if (!res.ok) {
        setError(res.error);
        return;
      }

      setFilename(file.name);
      setPreview(res.data);
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse spreadsheet");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    const validRows: RawImportLeadRow[] = preview.previewRows
      .filter((r) => r.status === "valid" && r.mapped !== null)
      .map((r) => r.mapped as RawImportLeadRow);

    if (validRows.length === 0) {
      setError("No valid non-duplicate rows to import.");
      return;
    }

    setCommitting(true);
    setError(null);
    try {
      const res = await commitLeadImportAction({
        filename,
        idempotencyKey,
        campaignId: campaignId || null,
        assignedTo: assignedTo || null,
        rows: validRows,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onImported(
        `Imported ${res.data.inserted} leads from ${filename} (${res.data.skippedDuplicates} duplicates skipped).`
      );
      onClose();
    } finally {
      setCommitting(false);
    }
  };

  const downloadSampleTemplate = () => {
    const csv =
      "\uFEFFfull_name,phone,email,city,source,course,adset_name,ad_name,priority,notes\r\n" +
      "Aarav Kumar,+919876543210,aarav@example.com,Bengaluru,meta_ads,Full Stack Web Development,FSWD-Q4,Reel-01,high,Interested in weekend batch\r\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "endowit-leads-template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title="Import Leads (CSV / Excel)"
      description="Upload a .csv or .xlsx file to preview validation and duplicate phone checks before inserting."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="space-y-1">
            <Label htmlFor="lead-import-file">Select CSV or XLSX file</Label>
            <Input
              id="lead-import-file"
              type="file"
              accept=".csv,.xlsx"
              onChange={handleFileChange}
              disabled={loadingPreview || committing}
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={downloadSampleTemplate}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Sample CSV Template
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="import-campaign">Attribute to Campaign (Optional)</Label>
            <Select
              id="import-campaign"
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
            >
              <option value="">None</option>
              {options.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          {canAssign ? (
            <div className="space-y-1.5">
              <Label htmlFor="import-counsellor">Assign Imported Leads To</Label>
              <Select
                id="import-counsellor"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
              >
                <option value="">Unassigned</option>
                {options.counsellors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>

        {error ? (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        {loadingPreview ? (
          <div className="py-6 text-center text-sm text-slate-500">
            Parsing and checking duplicates...
          </div>
        ) : null}

        {preview ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="default">Total: {preview.counts.total}</Badge>
              <Badge variant="success">Ready to Import: {preview.counts.valid}</Badge>
              <Badge variant="warning">DB Duplicates: {preview.counts.duplicateDb}</Badge>
              <Badge variant="warning">File Duplicates: {preview.counts.duplicateFile}</Badge>
              <Badge variant="danger">Invalid: {preview.counts.invalid}</Badge>
            </div>

            <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2">#</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2">Name</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2">Normalized Phone</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2">Status</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.previewRows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="px-3 py-2 text-slate-500">{row.rowNumber}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {row.rawSummary.fullName || "—"}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {row.normalizedPhone ?? (row.rawSummary.phone || "—")}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            row.status === "valid"
                              ? "success"
                              : row.status === "invalid"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {row.status === "valid"
                            ? "Valid"
                            : row.status === "duplicate_db"
                              ? "Existing Duplicate"
                              : row.status === "duplicate_file"
                                ? "File Duplicate"
                                : "Invalid"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{row.reason ?? "Ready"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!preview || preview.counts.valid === 0 || committing}
            onClick={handleCommit}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {committing
              ? "Importing..."
              : `Confirm Import (${preview?.counts.valid ?? 0})`}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
