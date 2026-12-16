import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { formatISTDateTime } from "@/lib/utils/date";
import { AppError } from "@/lib/utils/errors";
import {
  generateReportCSV,
  generateReportPDF,
  generateReportXLSX,
} from "@/lib/utils/export";
import {
  ANALYTICS_REPORT_CATALOG,
  generateAnalyticsReportPayload,
  type AnalyticsReportKey,
} from "@/modules/analytics/reports-engine";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("analytics.reports.export");
    const sp = request.nextUrl.searchParams;
    const reportKey = (sp.get("report") ?? "") as AnalyticsReportKey;
    const formatRaw = sp.get("format") ?? "csv";
    const format =
      formatRaw === "xlsx" ? "xlsx" : formatRaw === "pdf" ? "pdf" : "csv";

    const reportMeta = ANALYTICS_REPORT_CATALOG.find((r) => r.key === reportKey);
    if (!reportMeta) {
      return NextResponse.json(
        { error: `Unknown analytics report: ${reportKey}` },
        { status: 404 }
      );
    }

    // Enforce granular domain permission on every sensitive export
    await requireAnyPermission(reportMeta.requiredPermissionsAny);

    const payload = await generateAnalyticsReportPayload(reportKey, {
      preset: sp.get("preset") ?? "last_30_days",
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      branchId: sp.get("branchId") ?? undefined,
      courseId: sp.get("courseId") ?? undefined,
      campaignId: sp.get("campaignId") ?? undefined,
      sourceId: sp.get("sourceId") ?? undefined,
    });

    const generatedAtIST = formatISTDateTime(new Date());
    const metaHeader = {
      title: payload.title,
      filtersSummary: payload.filtersSummary,
      generatedAtIST,
    };

    await writeAuditLog({
      actorId: actor.id,
      module: "analytics",
      action: `export_${format}`,
      entityType: `analytics_report_${reportKey}`,
      newData: {
        row_count: payload.rows.length,
        filters: payload.filtersSummary,
      },
    });

    const filenameBase = `endowit-${reportKey}`;
    if (format === "pdf") {
      const pdfBytes = await generateReportPDF(metaHeader, payload.columns, payload.rows);
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filenameBase}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "xlsx") {
      const xlsxBytes = await generateReportXLSX(
        metaHeader,
        payload.sheetName,
        payload.columns,
        payload.rows
      );
      return new NextResponse(Buffer.from(xlsxBytes), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filenameBase}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const csv = generateReportCSV(metaHeader, payload.columns, payload.rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filenameBase}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode }
      );
    }
    const msg = error instanceof Error ? error.message : "Report export failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
