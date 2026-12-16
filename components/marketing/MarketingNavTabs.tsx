"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const TABS = [
  { href: "/marketing", label: "Dashboard", exact: true },
  { href: "/marketing/campaigns", label: "Campaigns" },
  { href: "/marketing/analytics", label: "Analytics" },
  { href: "/marketing/automation", label: "Automation", exact: true },
  { href: "/marketing/automation/rules", label: "Rules" },
  { href: "/marketing/automation/logs", label: "Execution Logs" },
];

export function MarketingNavTabs() {
  const pathname = usePathname();
  return (
    <nav className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const active = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
      <Link
        href="/settings/integrations"
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
      >
        <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        Configure Integrations in Settings
      </Link>
    </nav>
  );
}
