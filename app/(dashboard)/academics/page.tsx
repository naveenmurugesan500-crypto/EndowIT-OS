import Link from "next/link";
import {
  Award,
  BookOpen,
  Calendar,
  CalendarCheck,
  ClipboardCheck,
  GraduationCap,
  Layers,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getAcademicsDashboardData } from "@/modules/academics/dashboard/queries";

const QUICK_LINKS = [
  { href: "/courses", label: "Courses & Syllabus", icon: BookOpen },
  { href: "/students", label: "Students Directory", icon: GraduationCap },
  { href: "/batches", label: "Batches & Transfers", icon: Layers },
  { href: "/enrollments", label: "Enrollments & Fees", icon: UserCheck },
  { href: "/attendance", label: "Class Attendance", icon: CalendarCheck },
  { href: "/timetable", label: "Weekly Timetable", icon: Calendar },
  { href: "/assessments", label: "Assessments & Marks", icon: ClipboardCheck },
  { href: "/progress", label: "Progress & Certificates", icon: TrendingUp },
] as const;

export default async function AcademicsDashboardPage() {
  const user = await requireAuth();

  if (
    !hasAnyPermission(user, [
      "academics.courses.view",
      "academics.batches.view",
      "academics.students.view",
      "academics:read",
    ])
  ) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to access the Academics dashboard.
        </CardContent>
      </Card>
    );
  }

  const data = await getAcademicsDashboardData();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academics Dashboard"
        description="Live branch-scoped overview of EndowIT Academy courses, batches, learners, attendance, and certifications."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Courses</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">
            {data.kpis.activeCourses}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Batches</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">
            {data.kpis.runningBatches}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Students</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">
            {data.kpis.activeStudents}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Enrollments</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">
            {data.kpis.activeEnrollments}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Avg Attendance</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">
            {data.kpis.avgAttendancePct}%
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1 text-xs font-medium text-slate-500">
              <Award className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              Certificates
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">
            {data.kpis.certificatesIssued}
          </CardContent>
        </Card>
      </div>

      {/* Quick Module Shortcuts */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/40"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upcoming & Ongoing Batch Capacity</CardTitle>
          </CardHeader>
          <CardContent>
            {data.batchCapacity.length === 0 ? (
              <p className="text-sm text-slate-500">No upcoming or ongoing batches.</p>
            ) : (
              <div className="space-y-3">
                {data.batchCapacity.map((b) => {
                  const pct = Math.min(100, Math.round((b.enrolled / Math.max(1, b.capacity)) * 100));
                  return (
                    <div key={b.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <Link
                          href={`/batches/${b.id}`}
                          className="font-semibold text-slate-900 hover:text-blue-600"
                        >
                          {b.code} — {b.name}
                        </Link>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-600">
                            {b.enrolled}/{b.capacity}
                          </span>
                          <StatusBadge status={b.status} />
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={pct >= 90 ? "h-full bg-amber-600" : "h-full bg-blue-600"}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Student Academic Activity</CardTitle>
          </CardHeader>
          <CardContent>
            {data.recentActivities.length === 0 ? (
              <p className="text-sm text-slate-500">No student activity logged yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {data.recentActivities.map((act) => (
                  <li
                    key={act.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <Link
                        href={`/students/${act.studentId}`}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {act.studentCode} — {act.studentName}
                      </Link>
                      <p className="text-slate-700">{act.summary}</p>
                    </div>
                    <DateTimeText value={act.createdAt} mode="datetime" className="shrink-0 text-slate-500" />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
