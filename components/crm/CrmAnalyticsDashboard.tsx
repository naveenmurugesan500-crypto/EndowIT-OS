import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CrmAnalyticsData } from "@/modules/crm/dashboard/queries";

export function CrmAnalyticsDashboard({ data }: { data: CrmAnalyticsData }) {
  const { kpis } = data;
  const maxPipelineCount = Math.max(...data.pipelineDistribution.map((d) => d.count), 1);
  const maxTrendCount = Math.max(...data.dailyTrends.map((d) => d.count), 1);

  const kpiCards = [
    { label: "Total Leads", value: kpis.totalLeads, tone: "text-slate-900" },
    { label: "New Leads", value: kpis.newLeads, tone: "text-blue-700" },
    { label: "Today's Follow-ups", value: kpis.todaysFollowUps, tone: "text-amber-700" },
    { label: "Overdue Follow-ups", value: kpis.overdueFollowUps, tone: "text-rose-600" },
    { label: "Interested Leads", value: kpis.interestedLeads, tone: "text-amber-700" },
    { label: "Enrolled Students", value: kpis.enrolledStudents, tone: "text-emerald-700" },
    { label: "Lost Leads", value: kpis.lostLeads, tone: "text-rose-600" },
    { label: "Conversion Rate", value: `${kpis.conversionRatePct}%`, tone: "text-emerald-700" },
  ];

  return (
    <div className="space-y-6">
      {/* 8 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => (
          <Card key={card.label}>
            <CardHeader className="border-b-0 pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {card.label}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className={`text-2xl font-semibold tabular-nums ${card.tone}`}>
                {typeof card.value === "number" ? card.value.toLocaleString("en-IN") : card.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Pipeline Distribution + Daily Lead Trends */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Pipeline Distribution</CardTitle>
            <CardDescription>Active lead count and expected INR fee value per stage</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.pipelineDistribution.map((stage) => {
              const pct = Math.round((stage.count / maxPipelineCount) * 100);
              return (
                <div key={stage.stage} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700">{stage.label}</span>
                    <span className="font-mono text-slate-600">
                      {stage.count} · <CurrencyText value={stage.expectedValueInr} decimals={false} />
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${stage.count === 0 ? 0 : Math.max(pct, 4)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Daily Lead Trends (Last 14 Days · IST)</CardTitle>
            <CardDescription>Daily new inquiry volume in Asia/Kolkata calendar days</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex h-52 items-end gap-1.5 border-b border-slate-200 pb-2">
              {data.dailyTrends.map((day) => {
                const heightPct = day.count === 0 ? 4 : Math.max(Math.round((day.count / maxTrendCount) * 100), 10);
                return (
                  <div
                    key={day.dateIst}
                    className="flex flex-1 flex-col items-center justify-end gap-1"
                    title={`${day.dateIst}: ${day.count} leads`}
                  >
                    <span className="font-mono text-[10px] text-slate-500">{day.count}</span>
                    <div
                      className={`w-full rounded-t ${day.count > 0 ? "bg-blue-600" : "bg-slate-200"}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-slate-500">
              <DateTimeText value={data.dailyTrends[0]?.dateIst} />
              <DateTimeText value={data.dailyTrends[data.dailyTrends.length - 1]?.dateIst} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Source Breakdown + Course Distribution */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Lead Source Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5">Source</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Leads</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Enrolled</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Conv. %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.sourceBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">
                      No leads recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.sourceBreakdown.map((item) => (
                    <tr key={item.source}>
                      <td className="px-4 py-2.5 font-medium capitalize text-slate-800">
                        {item.source.replace("_", " ")}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{item.count}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-emerald-700">{item.enrolled}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{item.conversionPct}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Course-wise Lead Distribution</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5">Course</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Leads</th>
                  <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Pipeline Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.courseDistribution.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-xs text-slate-500">
                      No course inquiries yet.
                    </td>
                  </tr>
                ) : (
                  data.courseDistribution.map((item) => (
                    <tr key={item.course}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{item.course}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{item.count}</td>
                      <td className="px-4 py-2.5 text-right">
                        <CurrencyText value={item.expectedValueInr} decimals={false} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {/* Counsellor Performance */}
      <Card>
        <CardHeader>
          <CardTitle>Counsellor Performance</CardTitle>
          <CardDescription>Leads handled, conversions, and pending follow-ups per staff member</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5">Counsellor</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Total Leads</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Interested</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Enrolled</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Lost</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Pending Follow-ups</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Conv. Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.counsellorPerformance.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-xs text-slate-500">
                    No counsellor performance data yet.
                  </td>
                </tr>
              ) : (
                data.counsellorPerformance.map((row) => (
                  <tr key={row.counsellor}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{row.counsellor}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{row.total}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700">{row.interested}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-700">{row.enrolled}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-rose-600">{row.lost}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{row.pendingFollowUps}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium">
                      {row.conversionPct}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
