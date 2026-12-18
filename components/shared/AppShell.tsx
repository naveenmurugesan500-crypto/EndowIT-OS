"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Code2,
  CreditCard,
  FileClock,
  FileSpreadsheet,
  FileText,
  GitBranch,
  GraduationCap,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Moon,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  Plug,
  Receipt,
  Scale,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TrendingUp,
  UserCheck,
  Users,
  Webhook,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils/cn";
import type { PermissionCode } from "@/lib/permissions/matrix";
import { useUiPreferences } from "@/components/providers/UiPreferencesProvider";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredPermission?: PermissionCode;
  anyPermissions?: PermissionCode[];
  exact?: boolean;
}

interface NavCategory {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  pathPrefixes: string[];
  items: NavItem[];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    id: "dashboard",
    title: "Dashboard",
    icon: LayoutDashboard,
    pathPrefixes: ["/dashboard", "/reports"],
    items: [
      { label: "Home Dashboard", href: "/dashboard", icon: LayoutDashboard, requiredPermission: "dashboard:read", exact: true },
      { label: "Reports Hub", href: "/reports", icon: BarChart3, anyPermissions: ["reports:read", "analytics.reports.export", "finance.reports.view", "assets.reports.view"] },
    ],
  },
  {
    id: "crm",
    title: "CRM",
    icon: Users,
    pathPrefixes: ["/crm"],
    items: [
      { label: "CRM Overview", href: "/crm/dashboard", icon: BarChart3, requiredPermission: "crm.reports.view" },
      { label: "Leads", href: "/crm", icon: Users, requiredPermission: "crm.leads.view", exact: true },
      { label: "Sales Pipeline", href: "/crm/pipeline", icon: GitBranch, requiredPermission: "crm.pipeline.view" },
      { label: "Follow-ups", href: "/crm/follow-ups", icon: PhoneCall, requiredPermission: "crm.followups.view" },
      { label: "Campaigns", href: "/crm/campaigns", icon: Megaphone, requiredPermission: "crm.campaigns.view" },
    ],
  },
  {
    id: "academics",
    title: "Academics",
    icon: GraduationCap,
    pathPrefixes: [
      "/academics",
      "/courses",
      "/students",
      "/batches",
      "/enrollments",
      "/attendance",
      "/timetable",
      "/assessments",
      "/progress",
    ],
    items: [
      { label: "Academics Overview", href: "/academics", icon: BarChart3, requiredPermission: "academics.courses.view", exact: true },
      { label: "Courses", href: "/courses", icon: BookOpen, requiredPermission: "academics.courses.view" },
      { label: "Students", href: "/students", icon: GraduationCap, requiredPermission: "academics.students.view" },
      { label: "Batches", href: "/batches", icon: Layers, requiredPermission: "academics.batches.view" },
      { label: "Enrollments", href: "/enrollments", icon: UserCheck, requiredPermission: "academics.enrollments.view" },
      { label: "Attendance", href: "/attendance", icon: CalendarCheck, requiredPermission: "academics.attendance.view" },
      { label: "Timetable", href: "/timetable", icon: Calendar, requiredPermission: "academics.timetable.view" },
      { label: "Assessments", href: "/assessments", icon: ClipboardCheck, requiredPermission: "academics.assessments.view" },
      { label: "Student Progress", href: "/progress", icon: TrendingUp, requiredPermission: "academics.progress.view" },
    ],
  },
  {
    id: "finance",
    title: "Finance",
    icon: Landmark,
    pathPrefixes: ["/finance"],
    items: [
      {
        label: "Finance Dashboard",
        href: "/finance",
        icon: BarChart3,
        exact: true,
        anyPermissions: [
          "finance.reports.view",
          "finance.accounts.view",
          "finance.journals.view",
          "finance.invoices.view",
          "finance.payments.view",
          "finance.payables.view",
          "finance.expenses.view",
          "finance.banking.view",
          "finance.gst.view",
          "finance:read",
        ],
      },
      { label: "Invoices & Billing", href: "/finance/invoices", icon: Receipt, requiredPermission: "finance.invoices.view" },
      { label: "Payments & Receipts", href: "/finance/payments", icon: CreditCard, requiredPermission: "finance.payments.view" },
      { label: "Accounts Receivable", href: "/finance/receivables", icon: Clock, requiredPermission: "finance.payments.view" },
      { label: "Accounts Payable", href: "/finance/payables", icon: Building2, requiredPermission: "finance.payables.view" },
      { label: "Expenses", href: "/finance/expenses", icon: Package, requiredPermission: "finance.expenses.view" },
      { label: "Bank & Cash", href: "/finance/banking", icon: Landmark, requiredPermission: "finance.banking.view" },
      { label: "Chart of Accounts", href: "/finance/accounts", icon: Scale, requiredPermission: "finance.accounts.view" },
      { label: "Journal Entries", href: "/finance/journals", icon: FileText, requiredPermission: "finance.journals.view" },
      { label: "General Ledger", href: "/finance/ledger", icon: BookOpen, requiredPermission: "finance.journals.view" },
      { label: "GST & Periods", href: "/finance/gst", icon: Scale, requiredPermission: "finance.gst.view" },
      { label: "Financial Reports", href: "/finance/reports", icon: FileSpreadsheet, requiredPermission: "finance.reports.view" },
    ],
  },
  {
    id: "hr",
    title: "HR & Payroll",
    icon: Users,
    pathPrefixes: ["/hr"],
    items: [
      {
        label: "HR Overview",
        href: "/hr",
        icon: Users,
        exact: true,
        anyPermissions: [
          "hr.analytics.view",
          "hr.employees.view",
          "hr.attendance.self",
          "hr.leave.apply",
          "hr.payroll.view",
          "hr.reimbursements.manage",
          "hr:read",
        ],
      },
      { label: "Employees", href: "/hr/employees", icon: Users, requiredPermission: "hr.employees.view" },
      {
        label: "Attendance",
        href: "/hr/attendance",
        icon: CalendarCheck,
        anyPermissions: ["hr.attendance.view", "hr.attendance.self"],
      },
      {
        label: "Leave Management",
        href: "/hr/leave",
        icon: Calendar,
        anyPermissions: ["hr.leave.view", "hr.leave.apply"],
      },
      { label: "Salary & Advances", href: "/hr/salary", icon: CreditCard, requiredPermission: "hr.salary.view" },
      { label: "Payroll Runs", href: "/hr/payroll", icon: FileSpreadsheet, requiredPermission: "hr.payroll.view" },
      {
        label: "Payslips",
        href: "/hr/payslips",
        icon: Receipt,
        anyPermissions: ["hr.payroll.view", "hr.attendance.self", "hr.leave.apply", "hr.reimbursements.manage"],
      },
      {
        label: "Reimbursements",
        href: "/hr/reimbursements",
        icon: FileText,
        anyPermissions: ["hr.reimbursements.approve", "hr.reimbursements.manage"],
      },
      { label: "Org & Policies", href: "/hr/organization", icon: Building2, requiredPermission: "hr.organization.view" },
      { label: "Shifts & Holidays", href: "/hr/shifts", icon: Clock, requiredPermission: "hr.organization.view" },
      { label: "Performance", href: "/hr/performance", icon: ClipboardCheck, requiredPermission: "hr.performance.view" },
      { label: "HR Analytics", href: "/hr/analytics", icon: TrendingUp, requiredPermission: "hr.analytics.view" },
    ],
  },
  {
    id: "assets",
    title: "Assets",
    icon: Package,
    pathPrefixes: ["/assets"],
    items: [
      {
        label: "Asset Dashboard",
        href: "/assets",
        icon: BarChart3,
        exact: true,
        anyPermissions: [
          "assets.dashboard.view",
          "assets.register.view",
          "assets.assignments.view",
          "inventory:read",
        ],
      },
      { label: "Asset Register", href: "/assets/register", icon: Package, requiredPermission: "assets.register.view" },
      { label: "Staff Assignments", href: "/assets/assignments", icon: UserCheck, requiredPermission: "assets.assignments.view" },
      { label: "Transfers", href: "/assets/transfers", icon: GitBranch, requiredPermission: "assets.transfers.view" },
      { label: "Maintenance", href: "/assets/maintenance", icon: ClipboardCheck, requiredPermission: "assets.maintenance.view" },
      { label: "Warranty Alerts", href: "/assets/warranty", icon: Clock, requiredPermission: "assets.warranty.view" },
      { label: "Asset Reports", href: "/assets/reports", icon: FileSpreadsheet, requiredPermission: "assets.reports.view" },
    ],
  },
  {
    id: "marketing",
    title: "Marketing",
    icon: Megaphone,
    pathPrefixes: [
      "/marketing/campaigns",
      "/marketing/analytics",
      "/marketing/automation",
      "/marketing$",
    ],
    items: [
      { label: "Marketing Overview", href: "/marketing", icon: Megaphone, requiredPermission: "marketing.dashboard.view", exact: true },
      { label: "Ad Campaigns", href: "/marketing/campaigns", icon: BarChart3, requiredPermission: "marketing.campaigns.view" },
      { label: "Conversion Analytics", href: "/marketing/analytics", icon: TrendingUp, requiredPermission: "marketing.analytics.view" },
      { label: "Automation Engine", href: "/marketing/automation", icon: ClipboardCheck, requiredPermission: "marketing.automation.view", exact: true },
      { label: "Assignment Rules", href: "/marketing/automation/rules", icon: Scale, requiredPermission: "marketing.automation.view" },
      { label: "Execution Logs", href: "/marketing/automation/logs", icon: FileText, requiredPermission: "marketing.automation.view" },
    ],
  },
  {
    id: "analytics",
    title: "Analytics",
    icon: TrendingUp,
    pathPrefixes: ["/analytics"],
    items: [
      { label: "Executive Overview", href: "/analytics", icon: TrendingUp, requiredPermission: "analytics.view", exact: true },
      { label: "Management Summary", href: "/analytics/management", icon: BarChart3, requiredPermission: "analytics.management.view" },
      { label: "CRM Analytics", href: "/analytics/crm", icon: PhoneCall, requiredPermission: "analytics.crm.view" },
      { label: "Academics Analytics", href: "/analytics/academics", icon: GraduationCap, requiredPermission: "analytics.academics.view" },
      { label: "Marketing Analytics", href: "/analytics/marketing", icon: Megaphone, requiredPermission: "analytics.marketing.view" },
      { label: "Finance Analytics", href: "/analytics/finance", icon: Landmark, requiredPermission: "analytics.finance.view" },
      { label: "HR Analytics", href: "/analytics/hr", icon: Users, requiredPermission: "analytics.hr.view" },
      { label: "Asset Analytics", href: "/analytics/assets", icon: Package, requiredPermission: "analytics.assets.view" },
      { label: "Reports & Exports", href: "/analytics/reports", icon: FileSpreadsheet, requiredPermission: "analytics.reports.export" },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    icon: Settings,
    pathPrefixes: ["/settings", "/marketing/integrations", "/marketing/webhooks", "/marketing/settings"],
    items: [
      { label: "Settings Home", href: "/settings", icon: Settings, exact: true },
      { label: "Appearance & Theme", href: "/settings/appearance", icon: Palette },
      {
        label: "AI & Hugging Face",
        href: "/settings/ai",
        icon: Sparkles,
        anyPermissions: ["ai.settings.manage", "settings:manage_roles"],
      },
      {
        label: "General Settings",
        href: "/settings/general",
        icon: Building2,
        anyPermissions: ["settings.general.manage", "settings:manage_roles"],
      },
      { label: "Users & Accounts", href: "/settings/users", icon: Users, requiredPermission: "users:read" },
      { label: "Roles & Permissions", href: "/settings/roles", icon: Shield, requiredPermission: "settings:manage_roles" },
      {
        label: "Integrations",
        href: "/settings/integrations",
        icon: Plug,
        anyPermissions: ["settings.integrations.view", "marketing.integrations.view"],
      },
      {
        label: "API & Webhooks",
        href: "/settings/webhooks",
        icon: Webhook,
        anyPermissions: ["settings.integrations.view", "marketing.webhooks.view", "automation:manage"],
      },
      {
        label: "Notifications & Email",
        href: "/settings/notifications",
        icon: Mail,
        anyPermissions: ["settings.notifications.manage", "settings:manage_roles"],
      },
      {
        label: "Developer Tools",
        href: "/settings/developer",
        icon: Code2,
        anyPermissions: ["settings.developer.view", "settings:manage_roles"],
      },
      { label: "Audit & Security", href: "/settings/audit-logs", icon: FileClock, requiredPermission: "audit:read" },
      {
        label: "System Configuration",
        href: "/settings/system",
        icon: SlidersHorizontal,
        anyPermissions: [
          "settings.general.manage",
          "settings:manage_roles",
          "marketing.settings.manage",
          "assets.settings.manage",
        ],
      },
    ],
  },
];

function isCategoryActive(cat: NavCategory, pathname: string): boolean {
  if (cat.id === "marketing") {
    return (
      pathname === "/marketing" ||
      pathname.startsWith("/marketing/campaigns") ||
      pathname.startsWith("/marketing/analytics") ||
      pathname.startsWith("/marketing/automation")
    );
  }
  return cat.pathPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

interface AppShellProps {
  user: {
    fullName: string;
    email: string;
    roleName: string;
    roleSlug: string;
    permissions: PermissionCode[];
  };
  children: React.ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { hasProvider, prefs, toggleSidebarCollapsed, updatePersonalPrefs } = useUiPreferences();

  // Standalone fallback state when AppShell is rendered outside UiPreferencesProvider (e.g., isolated unit test)
  const [fallbackCollapsed, setFallbackCollapsed] = React.useState(false);
  const collapsed = hasProvider ? prefs.sidebarCollapsed : fallbackCollapsed;
  const handleToggleCollapse = React.useCallback(() => {
    if (hasProvider) {
      toggleSidebarCollapsed();
    } else {
      setFallbackCollapsed((prev) => !prev);
    }
  }, [hasProvider, toggleSidebarCollapsed]);

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const mobileDrawerRef = React.useRef<HTMLDialogElement>(null);
  const drawerId = React.useId();

  const [userToggles, setUserToggles] = React.useState<Record<string, boolean>>({});
  const permissionSet = React.useMemo(() => new Set(user.permissions), [user.permissions]);

  const canSee = (item: NavItem) => {
    if (user.roleSlug === "super_admin") return true;
    if (item.anyPermissions && item.anyPermissions.length > 0) {
      return item.anyPermissions.some((perm) => permissionSet.has(perm));
    }
    if (!item.requiredPermission) return true;
    return permissionSet.has(item.requiredPermission);
  };

  React.useEffect(() => {
    const dialog = mobileDrawerRef.current;
    if (!dialog) return;
    if (mobileOpen && !dialog.open) {
      dialog.showModal();
    } else if (!mobileOpen && dialog.open) {
      dialog.close();
    }
  }, [mobileOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const toggleGroup = (id: string, currentOpen: boolean) => {
    setUserToggles((prev) => ({ ...prev, [id]: !currentOpen }));
  };

  const expandedWidthClass =
    prefs.sidebarWidth === "narrow"
      ? "w-[232px]"
      : prefs.sidebarWidth === "wide"
        ? "w-72"
        : "w-64";

  const renderNavLinks = (isCollapsed: boolean, onNavigate?: () => void) => (
    <div className="space-y-1.5 px-2.5 py-3">
      {NAV_CATEGORIES.map((category) => {
        const visibleItems = category.items.filter(canSee);
        if (visibleItems.length === 0) return null;

        const CatIcon = category.icon;
        const catActive = isCategoryActive(category, pathname);
        const isExpanded =
          userToggles[category.id] !== undefined ? userToggles[category.id] : catActive;

        if (isCollapsed) {
          const primaryHref = visibleItems[0]?.href ?? "/dashboard";
          return (
            <div key={category.id} className="group relative flex justify-center">
              <Link
                href={primaryHref}
                onClick={onNavigate}
                title={`${category.title} — ${visibleItems[0]?.label ?? ""}`}
                aria-label={category.title}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
                  catActive
                    ? "endowit-accent-soft"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <CatIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          );
        }

        return (
          <div key={category.id} className="rounded-lg">
            <button
              type="button"
              onClick={() => toggleGroup(category.id, isExpanded)}
              aria-expanded={isExpanded}
              data-testid={`sidebar-category-${category.id}`}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold uppercase tracking-wide transition-colors",
                catActive
                  ? "bg-slate-100 text-blue-800"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              )}
            >
              <span className="flex items-center gap-2">
                <CatIcon
                  className={cn("h-4 w-4", catActive ? "text-blue-600" : "text-slate-400")}
                  aria-hidden="true"
                />
                <span>{category.title}</span>
              </span>
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              )}
            </button>

            {isExpanded && (
              <ul className="ml-4 mt-1 space-y-0.5 border-l border-slate-200 pl-2">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = item.exact
                    ? pathname === item.href
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        className={cn(
                          "flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                          active
                            ? "endowit-accent-soft font-semibold"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="visually-hidden focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Full-Height Sidebar with Independent Middle Scroll & Fixed Top/Bottom */}
      <aside
        aria-label="Primary sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        className={cn(
          "hidden h-full min-h-0 shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 lg:flex",
          collapsed ? "w-[68px]" : expandedWidthClass
        )}
      >
        {/* Fixed Top Header & Always-Visible Toggle */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-3">
          {!collapsed ? (
            <>
              <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-slate-900">
                <span className="endowit-accent-bg flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold">
                  E
                </span>
                <span className="tracking-tight">EndowIT OS</span>
              </Link>
              <button
                type="button"
                onClick={handleToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                data-testid="sidebar-collapse-btn"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="flex w-full items-center justify-center">
              <button
                type="button"
                onClick={handleToggleCollapse}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                data-testid="sidebar-expand-btn"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Independently Scrollable Navigation List */}
        <nav
          aria-label="Primary"
          data-testid="sidebar-scroll-nav"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          {renderNavLinks(collapsed)}
        </nav>

        {/* Fixed Bottom Profile & Settings Footer */}
        <div className="shrink-0 border-t border-slate-200 p-2.5">
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Link
                href="/settings/appearance"
                title="Appearance & Settings"
                aria-label="Appearance & Settings"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <Palette className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={handleToggleCollapse}
                aria-label="Expand sidebar footer"
                title="Expand sidebar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900">
                    {user.fullName}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{user.roleName}</div>
                </div>
                <Link
                  href="/settings/appearance"
                  title="Appearance & Customization"
                  aria-label="Appearance & Customization"
                  className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                >
                  <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
                <span>EndowIT Academy</span>
                <span>INR (₹) · IST</span>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer using native <dialog> */}
      <dialog
        ref={mobileDrawerRef}
        id={drawerId}
        aria-label="Navigation menu"
        onClose={() => setMobileOpen(false)}
        onClick={(e) => {
          if (e.target === mobileDrawerRef.current) setMobileOpen(false);
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4">
            <span className="flex items-center gap-2 font-semibold text-slate-900">
              <span className="endowit-accent-bg flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold">
                E
              </span>
              EndowIT OS
            </span>
            <button
              type="button"
              autoFocus
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Mobile primary" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {renderNavLinks(false, () => setMobileOpen(false))}
          </nav>
        </div>
      </dialog>

      {/* Main Column with Sticky/Fixed Header + Independent Scrollable Main Content */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls={drawerId}
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Minimize sidebar"}
              title={collapsed ? "Expand sidebar" : "Minimize sidebar"}
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              IST (Asia/Kolkata)
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {hasProvider && (
              <button
                type="button"
                onClick={() =>
                  void updatePersonalPrefs(
                    { theme: prefs.theme === "dark" ? "light" : "dark" },
                    true
                  )
                }
                aria-label="Toggle light/dark theme"
                title={prefs.theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              >
                {prefs.theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium text-slate-900">{user.fullName}</div>
              <div className="text-xs text-slate-500">{user.roleName}</div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{signingOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          data-testid="main-scroll-content"
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain endowit-main-pad"
        >
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
