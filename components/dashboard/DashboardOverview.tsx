"use client";

import Link from "next/link";
import {
  BarChart3,
  CreditCard,
  GraduationCap,
  Layers,
  PhoneCall,
  Shield,
  Users,
  Wallet,
} from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiPreferences } from "@/components/providers/UiPreferencesProvider";
import type { DashboardMetrics } from "@/modules/dashboard/queries";

interface DashboardOverviewProps {
  metrics: DashboardMetrics;
  roleName: string;
}

export function DashboardOverview({ metrics, roleName }: DashboardOverviewProps) {
  const { prefs } = useUiPreferences();

  const cards: Array<{
    title: string;
    value: React.ReactNode;
    subtitle: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [];

  if (metrics.leadsCount !== null) {
    cards.push({
      title: "CRM Leads",
      value: metrics.leadsCount.toLocaleString("en-IN"),
      subtitle: `${metrics.pendingFollowUpsCount ?? 0} pending follow-ups`,
      href: "/crm",
      icon: PhoneCall,
    });
  }

  if (metrics.activeStudentsCount !== null) {
    cards.push({
      title: "Active Students",
      value: metrics.activeStudentsCount.toLocaleString("en-IN"),
      subtitle:
        metrics.ongoingBatchesCount !== null
          ? `${metrics.ongoingBatchesCount} ongoing batches`
          : "Enrolled learners",
      href: "/students",
      icon: GraduationCap,
    });
  } else if (metrics.ongoingBatchesCount !== null) {
    cards.push({
      title: "Ongoing Batches",
      value: metrics.ongoingBatchesCount.toLocaleString("en-IN"),
      subtitle: "Active training cohorts",
      href: "/batches",
      icon: Layers,
    });
  }

  if (metrics.collectedInr !== null) {
    cards.push({
      title: "Fees Collected",
      value: <CurrencyText value={metrics.collectedInr} />,
      subtitle: "Verified INR receipts",
      href: "/finance",
      icon: CreditCard,
    });
    cards.push({
      title: "Outstanding Dues",
      value: <CurrencyText value={metrics.outstandingInr ?? 0} />,
      subtitle: "Pending invoice balance",
      href: "/finance",
      icon: Wallet,
    });
  }

  if (metrics.activeEmployeesCount !== null) {
    cards.push({
      title: "Active Staff",
      value: metrics.activeEmployeesCount.toLocaleString("en-IN"),
      subtitle: `${metrics.pendingLeavesCount ?? 0} pending leave requests`,
      href: "/hr",
      icon: Users,
    });
  }

  if (metrics.activeUsersCount !== null) {
    cards.push({
      title: "Staff Accounts",
      value: metrics.activeUsersCount.toLocaleString("en-IN"),
      subtitle: "Active EndowIT OS users",
      href: "/settings/users",
      icon: Shield,
    });
  }

  const orderedWidgets = [...prefs.dashboardWidgets]
    .filter((w) => w.visible)
    .sort((a, b) => a.order - b.order);

  const renderWidget = (widgetId: string) => {
    if (widgetId === "kpi_grid") {
      return (
        <div key="kpi_grid" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.title} href={item.href} className="group block">
                <Card className="h-full transition-colors group-hover:border-blue-300">
                  <CardHeader className="flex flex-row items-center justify-between border-b-0 pb-2">
                    <CardTitle className="text-sm font-medium text-slate-600">
                      {item.title}
                    </CardTitle>
                    <Icon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  </CardHeader>
                  <CardContent className="pt-0">
                    <div className="text-2xl font-semibold tracking-tight text-slate-900">
                      {item.value}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{item.subtitle}</p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      );
    }

    if (widgetId === "quick_links") {
      return (
        <Card key="quick_links">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Operations &amp; Intelligence Shortcuts
            </CardTitle>
            <CardDescription>Jump directly to reports, analytics, or workspace appearance.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link
              href="/reports"
              className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Academy Reports Hub
            </Link>
            <Link
              href="/analytics"
              className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Executive Analytics
            </Link>
            <Link
              href="/finance/invoices"
              className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Invoices &amp; Billing
            </Link>
            <Link
              href="/settings/appearance"
              className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Customize Theme &amp; Layout
            </Link>
          </CardContent>
        </Card>
      );
    }

    if (widgetId === "role_scope") {
      return (
        <Card key="role_scope">
          <CardHeader>
            <CardTitle>Role Scope</CardTitle>
            <CardDescription>
              Live KPIs shown above are enforced via PostgreSQL Row Level Security for{" "}
              <strong className="font-medium text-slate-700">{roleName}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-600">
            <p>
              All monetary metrics are stored as fixed-precision INR (₹) and all timestamps render in{" "}
              <span className="font-medium text-slate-800">Asia/Kolkata (IST)</span>.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {metrics.activeUsersCount !== null ? (
                <Link
                  href="/settings/users"
                  className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Manage Staff &amp; Roles
                </Link>
              ) : null}
              {metrics.recentAuditLogs.length > 0 || metrics.activeUsersCount !== null ? (
                <Link
                  href="/settings/audit-logs"
                  className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  View Audit Logs
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>
      );
    }

    if (widgetId === "recent_audits" && metrics.recentAuditLogs.length > 0) {
      return (
        <Card key="recent_audits">
          <CardHeader>
            <CardTitle>Recent Audit Activity</CardTitle>
            <CardDescription>Latest recorded administrative and module events</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0">
            {metrics.recentAuditLogs.map((log) => (
              <div key={log.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900">
                    {log.actor_name}{" "}
                    <span className="font-normal text-slate-500">
                      {log.action} ({log.entity_type})
                    </span>
                  </div>
                  <DateTimeText
                    value={log.created_at}
                    mode="datetime"
                    className="text-[11px] text-slate-500"
                  />
                </div>
                <Badge variant="info">{log.module}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      );
    }

    return null;
  };

  return <div className="space-y-6">{orderedWidgets.map((w) => renderWidget(w.id))}</div>;
}
