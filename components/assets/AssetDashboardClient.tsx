"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ClipboardCheck,
  GitBranch,
  Package,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface AssetDashboardClientProps {
  kpis: {
    totalAssets: number;
    availableCount: number;
    assignedCount: number;
    maintenanceCount: number;
    retiredCount: number;
    totalPurchaseValueInr: number;
    totalMaintenanceCostInr: number;
    expiring30Count: number;
    expiring60Count: number;
    expiredCount: number;
  };
  recentlyAssigned: Array<{
    id: string;
    asset_code: string;
    asset_name: string;
    employee_name: string;
    assigned_date: string;
  }>;
  recentlyReturned: Array<{
    id: string;
    asset_code: string;
    asset_name: string;
    employee_name: string;
    returned_date: string;
    returned_condition: string;
  }>;
  recentMaintenance: Array<{
    id: string;
    asset_code: string;
    asset_name: string;
    service_provider: string;
    repair_cost_inr: number;
    status: string;
    scheduled_date: string;
  }>;
}

export function AssetDashboardClient({
  kpis,
  recentlyAssigned,
  recentlyReturned,
  recentMaintenance,
}: AssetDashboardClientProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset & Equipment Dashboard"
        description="Real-time campus equipment tracking, employee custody, maintenance spend, and warranty alerts."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Total Equipment
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">{kpis.totalAssets}</p>
            <p className="text-xs text-slate-500">
              {kpis.availableCount} available · {kpis.assignedCount} assigned
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Workshop & Retired
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">{kpis.maintenanceCount}</p>
            <p className="text-xs text-slate-500">
              Under maintenance · {kpis.retiredCount} retired
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Total Purchase Value
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">
              <CurrencyText value={kpis.totalPurchaseValueInr} />
            </p>
            <p className="text-xs text-slate-500">
              Maintenance Spend: <CurrencyText value={kpis.totalMaintenanceCostInr} />
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Warranty Alerts (IST)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-700">
              {kpis.expiring30Count + kpis.expiring60Count}
            </p>
            <p className="text-xs text-slate-500">
              {kpis.expiring30Count} ≤30d · {kpis.expiring60Count} ≤60d · {kpis.expiredCount} expired
            </p>
          </CardContent>
        </Card>
      </div>

      {(kpis.expiring30Count > 0 || kpis.expiredCount > 0) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <span>
              <strong>{kpis.expiring30Count}</strong> asset warranties expiring within 30 days and{" "}
              <strong>{kpis.expiredCount}</strong> already expired.
            </span>
          </div>
          <Link
            href="/assets/warranty"
            className="font-semibold text-amber-900 underline hover:text-amber-700"
          >
            Review Warranty Alerts →
          </Link>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Link
          href="/assets/register"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:bg-slate-50"
        >
          <Package className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Asset Register</p>
            <p className="text-xs text-slate-500">Browse & add equipment</p>
          </div>
        </Link>
        <Link
          href="/assets/assignments"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:bg-slate-50"
        >
          <UserCheck className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Staff Assignments</p>
            <p className="text-xs text-slate-500">Issue & return custody</p>
          </div>
        </Link>
        <Link
          href="/assets/transfers"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:bg-slate-50"
        >
          <GitBranch className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Transfers</p>
            <p className="text-xs text-slate-500">Staff, dept & branch moves</p>
          </div>
        </Link>
        <Link
          href="/assets/maintenance"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:bg-slate-50"
        >
          <ClipboardCheck className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Maintenance</p>
            <p className="text-xs text-slate-500">Repairs & service bills</p>
          </div>
        </Link>
        <Link
          href="/assets/warranty"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:bg-slate-50"
        >
          <ShieldAlert className="h-5 w-5 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Warranty Tracker</p>
            <p className="text-xs text-slate-500">30/60-day expiry view</p>
          </div>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recently Assigned</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {recentlyAssigned.length === 0 ? (
              <p className="text-xs text-slate-500">No active assignments recorded.</p>
            ) : (
              recentlyAssigned.map((item) => (
                <div key={item.id} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0">
                  <div>
                    <p className="font-medium text-slate-900">{item.asset_name}</p>
                    <p className="text-xs text-slate-500">
                      {item.asset_code} → {item.employee_name}
                    </p>
                  </div>
                  <DateTimeText value={item.assigned_date} mode="date" />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recently Returned</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {recentlyReturned.length === 0 ? (
              <p className="text-xs text-slate-500">No returned assets recorded yet.</p>
            ) : (
              recentlyReturned.map((item) => (
                <div key={item.id} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0">
                  <div>
                    <p className="font-medium text-slate-900">{item.asset_name}</p>
                    <p className="text-xs text-slate-500">
                      From {item.employee_name} ({item.returned_condition})
                    </p>
                  </div>
                  <DateTimeText value={item.returned_date} mode="date" />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Maintenance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {recentMaintenance.length === 0 ? (
              <p className="text-xs text-slate-500">No maintenance activity recorded yet.</p>
            ) : (
              recentMaintenance.map((m) => (
                <div key={m.id} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0">
                  <div>
                    <p className="font-medium text-slate-900">{m.asset_name}</p>
                    <p className="text-xs text-slate-500">
                      {m.service_provider} · <CurrencyText value={m.repair_cost_inr} />
                    </p>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
