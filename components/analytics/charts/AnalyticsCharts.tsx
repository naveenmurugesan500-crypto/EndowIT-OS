"use client";

import * as React from "react";
import { ANALYTICS_PALETTE } from "@/components/analytics/charts/ChartContainer";

export interface SeriesConfig {
  key: string;
  label: string;
  color?: string;
}

export interface TimePoint {
  label: string;
  [metricKey: string]: string | number;
}

export interface SliceDatum {
  label: string;
  value: number;
  color?: string;
  hint?: string;
}

export interface FunnelStepDatum {
  stageKey: string;
  label: string;
  count: number;
}

const f2 = (n: number) => n.toFixed(2);

function defaultNumFormat(val: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(val);
}

/** Responsive Multi-Series Line / Area Chart with SVG gridlines & interactive hover tooltips. */
function BaseCartesianLineOrArea({
  data,
  series,
  filled,
  height = 220,
  valueFormatter = defaultNumFormat,
}: {
  data: TimePoint[];
  series: SeriesConfig[];
  filled: boolean;
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = React.useState<number | null>(null);
  const width = 640;
  const padL = 46;
  const padR = 16;
  const padT = 14;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => series.map((s) => Number(d[s.key] ?? 0)))
  );
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;

  const getCoord = (idx: number, val: number) => {
    const x = data.length > 1 ? padL + idx * stepX : padL + plotW / 2;
    const y = padT + plotH - (val / maxVal) * plotH;
    return { x, y };
  };

  const labelStep = Math.max(1, Math.ceil(data.length / 6));

  return (
    <div className="relative w-full">
      <div className="mb-2 flex flex-wrap gap-3 text-[11px] text-slate-600">
        {series.map((s, idx) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color ?? ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length] }}
            />
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={filled ? "Area trend chart" : "Line trend chart"}
      >
        {/* Y-axis gridlines */}
        {yTicks.map((t) => {
          const yPos = padT + plotH - t * plotH;
          const tickVal = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={f2(yPos)}
                x2={width - padR}
                y2={f2(yPos)}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={f2(yPos + 3)}
                textAnchor="end"
                className="fill-slate-400 text-[10px]"
              >
                {valueFormatter(tickVal)}
              </text>
            </g>
          );
        })}

        {/* Area fills & Line paths */}
        {series.map((s, sIdx) => {
          const color = s.color ?? ANALYTICS_PALETTE[sIdx % ANALYTICS_PALETTE.length];
          const pts = data.map((d, idx) => getCoord(idx, Number(d[s.key] ?? 0)));
          const linePath = pts
            .map((p, idx) => `${idx === 0 ? "M" : "L"}${f2(p.x)},${f2(p.y)}`)
            .join(" ");
          const areaPath =
            pts.length > 0
              ? `${linePath} L${f2(pts[pts.length - 1]!.x)},${f2(padT + plotH)} L${f2(
                  pts[0]!.x
                )},${f2(padT + plotH)} Z`
              : "";

          return (
            <g key={s.key}>
              {filled && areaPath ? (
                <path d={areaPath} fill={color} fillOpacity={0.14} />
              ) : null}
              {linePath ? (
                <path
                  d={linePath}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              {pts.map((p, idx) => (
                <circle
                  key={`${s.key}-${idx}`}
                  cx={f2(p.x)}
                  cy={f2(p.y)}
                  r={hoverIdx === idx ? 4.5 : 3}
                  fill={color}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              ))}
            </g>
          );
        })}

        {/* X-axis labels & invisible hover columns */}
        {data.map((d, idx) => {
          const x = data.length > 1 ? padL + idx * stepX : padL + plotW / 2;
          const colW = data.length > 1 ? Math.max(plotW / data.length, 14) : plotW;
          return (
            <g key={`x-${idx}`}>
              {idx % labelStep === 0 || idx === data.length - 1 ? (
                <text
                  x={f2(x)}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px]"
                >
                  {d.label.slice(-5)}
                </text>
              ) : null}
              <rect
                x={f2(Math.max(padL, x - colW / 2))}
                y={padT}
                width={f2(colW)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && data[hoverIdx] ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
          <span className="font-semibold text-slate-800">{data[hoverIdx]!.label}</span>
          {series.map((s) => (
            <span key={s.key} className="text-slate-600">
              {s.label}:{" "}
              <strong className="text-slate-900">
                {valueFormatter(Number(data[hoverIdx]![s.key] ?? 0))}
              </strong>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AnalyticsLineChart(props: {
  data: TimePoint[];
  series: SeriesConfig[];
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  return <BaseCartesianLineOrArea {...props} filled={false} />;
}

export function AnalyticsAreaChart(props: {
  data: TimePoint[];
  series: SeriesConfig[];
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  return <BaseCartesianLineOrArea {...props} filled={true} />;
}

/** Responsive Vertical Bar Chart in EndowIT OS Navy/Blue palette. */
export function AnalyticsBarChart({
  data,
  height = 220,
  valueFormatter = defaultNumFormat,
}: {
  data: SliceDatum[];
  height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = React.useState<number | null>(null);
  const width = 640;
  const padL = 46;
  const padR = 16;
  const padT = 18;
  const padB = 40;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const slotW = plotW / Math.max(data.length, 1);
  const barW = Math.min(44, Math.max(14, slotW * 0.62));

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible" role="img">
        {[0, 0.5, 1].map((t) => {
          const y = padT + plotH - t * plotH;
          return (
            <g key={t}>
              <line x1={padL} y1={f2(y)} x2={width - padR} y2={f2(y)} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padL - 8} y={f2(y + 3)} textAnchor="end" className="fill-slate-400 text-[10px]">
                {valueFormatter(Math.round(maxVal * t))}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const barH = (d.value / maxVal) * plotH;
          const x = padL + idx * slotW + (slotW - barW) / 2;
          const y = padT + plotH - barH;
          const color = d.color ?? ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length];
          return (
            <g
              key={`${d.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <rect
                x={f2(x)}
                y={f2(y)}
                width={f2(barW)}
                height={f2(Math.max(barH, 2))}
                rx={4}
                fill={color}
                fillOpacity={hoverIdx === idx ? 1 : 0.88}
              />
              <text
                x={f2(x + barW / 2)}
                y={f2(Math.max(11, y - 5))}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-medium"
              >
                {valueFormatter(d.value)}
              </text>
              <text
                x={f2(x + barW / 2)}
                y={height - 14}
                textAnchor="middle"
                className="fill-slate-600 text-[10px]"
              >
                {d.label.length > 13 ? `${d.label.slice(0, 12)}…` : d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && data[hoverIdx] ? (
        <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">{data[hoverIdx]!.label}:</span>{" "}
          {valueFormatter(data[hoverIdx]!.value)}
          {data[hoverIdx]!.hint ? ` (${data[hoverIdx]!.hint})` : ""}
        </div>
      ) : null}
    </div>
  );
}

/** Responsive Horizontal Bar Chart for ranked categories (Sources, Courses, Batches). */
export function AnalyticsHorizontalBarChart({
  data,
  valueFormatter = defaultNumFormat,
}: {
  data: SliceDatum[];
  valueFormatter?: (v: number) => string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="space-y-3">
      {data.map((row, idx) => {
        const pct = Math.min(100, Math.round((row.value / maxVal) * 100));
        const color = row.color ?? ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length];
        return (
          <div key={`${row.label}-${idx}`} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-slate-800">{row.label}</span>
              <span className="shrink-0 font-semibold text-slate-900">
                {valueFormatter(row.value)}
                {row.hint ? <span className="ml-1 font-normal text-slate-500">({row.hint})</span> : null}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Shared Pie or Donut Chart with SVG arcs, center summary & accessible legend. */
function BaseRadialChart({
  data,
  donut,
  centerLabel,
  valueFormatter = defaultNumFormat,
}: {
  data: SliceDatum[];
  donut: boolean;
  centerLabel?: string;
  valueFormatter?: (v: number) => string;
}) {
  const [activeIdx, setActiveIdx] = React.useState<number | null>(null);
  const cleanData = data.filter((d) => d.value > 0);
  const total = cleanData.reduce((s, d) => s + d.value, 0);

  if (total <= 0) return null;

  const cx = 80;
  const cy = 80;
  const r = 64;
  const innerR = donut ? 40 : 0;

  const slices = cleanData.reduce<
    Array<SliceDatum & { path: string; pct: number; color: string; nextAngle: number }>
  >((acc, d, idx) => {
    const startAngle = idx === 0 ? -Math.PI / 2 : acc[idx - 1]!.nextAngle;
    const angle = (d.value / total) * Math.PI * 2;
    const endAngle = startAngle + angle;
    const largeArc = angle > Math.PI ? 1 : 0;

    // Avoid full-circle degenerate single-slice arc by clamping just below 2π
    const safeEnd = cleanData.length === 1 ? startAngle + Math.PI * 1.9999 : endAngle;

    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(safeEnd);
    const y2 = cy + r * Math.sin(safeEnd);

    let path = "";
    if (donut) {
      const ix1 = cx + innerR * Math.cos(safeEnd);
      const iy1 = cy + innerR * Math.sin(safeEnd);
      const ix2 = cx + innerR * Math.cos(startAngle);
      const iy2 = cy + innerR * Math.sin(startAngle);
      path = `M${f2(x1)},${f2(y1)} A${r},${r} 0 ${largeArc},1 ${f2(x2)},${f2(y2)} L${f2(ix1)},${f2(iy1)} A${innerR},${innerR} 0 ${largeArc},0 ${f2(ix2)},${f2(iy2)} Z`;
    } else {
      path = `M${cx},${cy} L${f2(x1)},${f2(y1)} A${r},${r} 0 ${largeArc},1 ${f2(x2)},${f2(y2)} Z`;
    }

    acc.push({
      ...d,
      path,
      pct: Math.round((d.value / total) * 1000) / 10,
      color: d.color ?? ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      nextAngle: endAngle,
    });
    return acc;
  }, []);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 160 160" className="h-40 w-40" role="img">
          {slices.map((sl, idx) => (
            <path
              key={`${sl.label}-${idx}`}
              d={sl.path}
              fill={sl.color}
              stroke="#ffffff"
              strokeWidth={1.5}
              fillOpacity={activeIdx === null || activeIdx === idx ? 1 : 0.45}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
            />
          ))}
          {donut ? (
            <>
              <text x={cx} y={cy - 2} textAnchor="middle" className="fill-slate-900 text-sm font-bold">
                {activeIdx !== null && slices[activeIdx]
                  ? valueFormatter(slices[activeIdx]!.value)
                  : valueFormatter(total)}
              </text>
              <text x={cx} y={cy + 13} textAnchor="middle" className="fill-slate-500 text-[9px]">
                {activeIdx !== null && slices[activeIdx]
                  ? slices[activeIdx]!.label.slice(0, 14)
                  : centerLabel ?? "Total"}
              </text>
            </>
          ) : null}
        </svg>
      </div>

      <div className="w-full space-y-1.5">
        {slices.map((sl, idx) => (
          <div
            key={`${sl.label}-leg-${idx}`}
            className="flex items-center justify-between gap-2 rounded px-1.5 py-0.5 text-xs hover:bg-slate-50"
            onMouseEnter={() => setActiveIdx(idx)}
            onMouseLeave={() => setActiveIdx(null)}
          >
            <div className="flex items-center gap-2 truncate">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: sl.color }}
              />
              <span className="truncate text-slate-700">{sl.label}</span>
            </div>
            <span className="shrink-0 font-semibold text-slate-900">
              {valueFormatter(sl.value)} <span className="font-normal text-slate-500">({sl.pct}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsPieChart(props: {
  data: SliceDatum[];
  valueFormatter?: (v: number) => string;
}) {
  return <BaseRadialChart {...props} donut={false} />;
}

export function AnalyticsDonutChart(props: {
  data: SliceDatum[];
  centerLabel?: string;
  valueFormatter?: (v: number) => string;
}) {
  return <BaseRadialChart {...props} donut={true} />;
}

/** Visual Lead Conversion Funnel across authentic CRM stages. */
export function AnalyticsFunnelChart({ steps }: { steps: FunnelStepDatum[] }) {
  const maxCount = Math.max(1, ...steps.map((s) => s.count));

  return (
    <div className="space-y-2">
      {steps.map((step, idx) => {
        const widthPct = Math.max(8, Math.round((step.count / maxCount) * 100));
        const sharePct = Math.round((step.count / Math.max(1, steps[0]?.count || maxCount)) * 1000) / 10;
        const color =
          step.stageKey === "enrolled"
            ? "#059669"
            : step.stageKey === "lost" || step.stageKey === "not_interested"
              ? "#e11d48"
              : ANALYTICS_PALETTE[idx % 6];

        return (
          <div key={step.stageKey} className="grid grid-cols-12 items-center gap-2 text-xs">
            <div className="col-span-4 truncate font-medium text-slate-700 sm:col-span-3">
              {step.label}
            </div>
            <div className="col-span-6 sm:col-span-7">
              <div className="flex h-7 items-center rounded-md bg-slate-100 p-0.5">
                <div
                  className="flex h-full items-center rounded px-2 text-[11px] font-semibold text-white transition-all"
                  style={{ width: `${widthPct}%`, backgroundColor: color }}
                >
                  {step.count > 0 ? step.count : ""}
                </div>
              </div>
            </div>
            <div className="col-span-2 text-right text-[11px] text-slate-600">
              <strong className="text-slate-900">{step.count}</strong> ({sharePct}%)
            </div>
          </div>
        );
      })}
    </div>
  );
}
