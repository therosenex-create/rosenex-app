"use client";

import { useMemo, useState } from "react";
import { money } from "@/lib/format";
import type { MonthPoint, NamedCount } from "@/lib/dashboard";

const INK = "#1A1917";
const BRONZE = "#96764E";
const GREEN = "#214235";
const STONE = "#C9C2B4";
const MUTED = "#6B675F";

function niceMax(n: number) {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / p) * p;
}

export function Sparkline({ values, tone = "bronze" }: { values: number[]; tone?: "bronze" | "green" | "ink" }) {
  const w = 88;
  const h = 28;
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const color = tone === "green" ? GREEN : tone === "ink" ? INK : BRONZE;
  if (!values.length || values.every((v) => v === 0)) {
    return <svg width={w} height={h} aria-hidden className="text-line"><path d={`M2 ${h / 2} H${w - 2}`} stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>;
  }
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? w / 2 : 2 + (i * (w - 4)) / (values.length - 1);
    const y = h - 3 - ((v - min) / span) * (h - 6);
    return `${x},${y}`;
  });
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function ProportionBar({ value, total }: { value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-paper-2" title={total ? `${value} of ${total}` : "No records"}>
      <div className="h-full rounded-full bg-ok transition-[width] duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Ring({ value, total }: { value: number; total: number }) {
  const r = 14;
  const c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="#E5E1D8" strokeWidth="3" />
      <circle cx="18" cy="18" r={r} fill="none" stroke={GREEN} strokeWidth="3" strokeDasharray={`${c * pct} ${c}`} strokeLinecap="round" transform="rotate(-90 18 18)" />
    </svg>
  );
}

type Tip = { x: number; y: number; label: string } | null;

export function FinancialChart({ series }: { series: MonthPoint[] }) {
  const [range, setRange] = useState<"3" | "6" | "ytd" | "all">("6");
  const [tip, setTip] = useState<Tip>(null);
  const shown = useMemo(() => {
    if (range === "all") return series;
    if (range === "ytd") {
      const year = series.at(-1)?.key.slice(0, 4);
      return series.filter((p) => p.key.startsWith(year ?? ""));
    }
    return series.slice(-Number(range));
  }, [range, series]);
  const max = niceMax(Math.max(0, ...shown.flatMap((p) => [p.revenue, p.expenses, p.cashIn, p.cashOut])));
  const w = 640;
  const h = 360;
  const pad = { l: 8, r: 8, t: 8, b: 8 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const group = shown.length ? innerW / shown.length : innerW;
  const barW = Math.max(6, Math.min(16, group / 5));
  const empty = shown.every((p) => !p.revenue && !p.expenses && !p.cashIn && !p.cashOut);

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3 text-[12px] text-mut">
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-ok" /> Revenue</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-bronze" /> Expenses</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-ink" /> Cash in</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: STONE }} /> Cash out</span>
        </div>
        <div className="flex gap-1">
          {([["3", "3M"], ["6", "6M"], ["ytd", "YTD"], ["all", "All"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setRange(id)} className={`min-h-8 rounded-md px-2.5 text-[12px] font-medium ${range === id ? "bg-ink-2 text-white" : "text-mut hover:bg-paper-2 hover:text-ink"}`}>{label}</button>
          ))}
        </div>
      </div>
      {empty ? (
        <p className="mt-8 text-[14px] text-mut">No ledger or payment rows in this range. Current period has no recorded activity yet.</p>
      ) : (
        <div className="relative mt-3 w-full min-w-0">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-stretch gap-2">
          <div className="relative text-right text-[12px] tabular-nums text-mut sm:text-[13px]">
            <div className="invisible whitespace-nowrap">{money(max, 0)}</div>
            {[1, 0.5, 0].map((t) => (
              <span key={t} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${((pad.t + innerH - t * innerH) / h) * 100}%` }}>{money(max * t, 0)}</span>
            ))}
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full max-w-full" role="img" aria-label="Monthly financial performance">
            {[0, 0.5, 1].map((t) => {
              const y = pad.t + innerH - t * innerH;
              return <line key={t} x1={pad.l} x2={w - pad.r} y1={y} y2={y} stroke="#E5E1D8" />;
            })}
            {shown.map((p, i) => {
              const x = pad.l + i * group + group / 2;
              const bars = [
                { v: p.revenue, c: GREEN, dx: -1.6 },
                { v: p.expenses, c: BRONZE, dx: -0.5 },
                { v: p.cashIn, c: INK, dx: 0.6 },
                { v: p.cashOut, c: STONE, dx: 1.7 },
              ];
              return (
                <g key={p.key}
                  onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, label: `${p.label}: revenue ${money(p.revenue)} · expenses ${money(p.expenses)} · cash in ${money(p.cashIn)} · cash out ${money(p.cashOut)}` })}
                  onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: `${p.label}: revenue ${money(p.revenue)} · expenses ${money(p.expenses)} · cash in ${money(p.cashIn)} · cash out ${money(p.cashOut)}` })}
                  onMouseLeave={() => setTip(null)}
                >
                  {bars.map((b) => {
                    const bh = (b.v / max) * innerH;
                    return <rect key={b.c + b.dx} x={x + b.dx * barW - barW / 2} y={pad.t + innerH - bh} width={barW} height={Math.max(bh, b.v ? 1 : 0)} fill={b.c} rx="1" />;
                  })}
                </g>
              );
            })}
          </svg>
          </div>
          <div className="mt-1 grid gap-2 text-center text-[11px] text-mut sm:text-[12px]" style={{ gridTemplateColumns: `auto repeat(${Math.max(shown.length, 1)}, minmax(0, 1fr))` }}>
            <span className="invisible whitespace-nowrap pr-2 text-[12px] sm:text-[13px]">{money(max, 0)}</span>
            {shown.map((p) => {
              const [month, year] = p.label.split(" ");
              return (
                <span key={p.key} className="leading-tight">
                  <span className="block">{month}</span>
                  {year ? <span className="block">{year}</span> : null}
                </span>
              );
            })}
          </div>
          {tip && (
            <div className="pointer-events-none fixed z-50 max-w-xs rounded-md border border-line bg-white px-2.5 py-1.5 text-[12px] text-ink shadow-lg" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.label}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBars({ rows, active, onSelect }: { rows: NamedCount[]; active?: string; onSelect?: (key: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="text-[14px] text-mut">No projects recorded yet.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" onClick={() => onSelect?.(r.key)} className={`w-full rounded-md px-1 py-1 text-left transition hover:bg-paper-2 ${active === r.key ? "bg-paper-2" : ""}`}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-medium text-ink">{r.label}</span>
              <span className="tabular-nums text-mut">{r.count}{r.value ? ` · ${money(r.value, 0)}` : " · Not entered"}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper-2">
              <div className="h-full rounded-full bg-ink-2" style={{ width: `${(r.count / max) * 100}%` }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Donut({ rows }: { rows: NamedCount[] }) {
  const total = rows.reduce((t, r) => t + r.count, 0);
  const colors = [GREEN, BRONZE, INK, STONE, "#7F623E", "#8A8478"];
  const r = 42;
  const c = 2 * Math.PI * r;
  const slices = rows.map((row, i) => ({
    row,
    color: colors[i % colors.length],
    len: total ? (row.count / total) * c : 0,
    dash: rows.slice(0, i).reduce((sum, prev) => sum + (total ? (prev.count / total) * c : 0), 0),
  }));
  if (!total) return <p className="text-[14px] text-mut">No status distribution yet.</p>;
  return (
    <div className="flex items-center gap-4">
      <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden>
        {slices.map((slice) => (
          <circle key={slice.row.key} cx="60" cy="60" r={r} fill="none" stroke={slice.color} strokeWidth="14" strokeDasharray={`${slice.len} ${c - slice.len}`} strokeDashoffset={-slice.dash} transform="rotate(-90 60 60)" />
        ))}
        <text x="60" y="64" textAnchor="middle" fontSize="16" fill={INK} className="tabular-nums">{total}</text>
      </svg>
      <ul className="min-w-0 flex-1 space-y-1 text-[13px]">
        {rows.map((row, i) => (
          <li key={row.key} className="flex justify-between gap-2"><span className="truncate"><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: colors[i % colors.length] }} />{row.label}</span><span className="tabular-nums text-mut">{row.count}</span></li>
        ))}
      </ul>
    </div>
  );
}

const COUNT_COLORS = [GREEN, BRONZE, INK, STONE, "#7F623E", "#8A8478"];

export function CountBars({ rows, empty }: { rows: { key: string; label: string; count: number }[]; empty: string }) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const max = niceMax(Math.max(0, ...rows.map((r) => r.count)));
  if (!rows.length || total <= 0) return <p className="text-[14px] text-mut">{empty}</p>;
  const w = 640;
  const h = 248;
  const pad = { l: 36, r: 12, t: 18, b: 64 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const group = innerW / rows.length;
  const barW = Math.max(10, Math.min(36, group * 0.46));
  const r = 42;
  const c = 2 * Math.PI * r;
  const slices = rows.map((row, i) => ({
    row,
    color: COUNT_COLORS[i % COUNT_COLORS.length],
    len: (row.count / total) * c,
    dash: rows.slice(0, i).reduce((sum, prev) => sum + (prev.count / total) * c, 0),
  }));
  return (
    <div className="grid items-center gap-5 md:grid-cols-[160px_minmax(0,1fr)]">
      <div className="flex items-center gap-3 md:block">
        <svg width="132" height="132" viewBox="0 0 120 120" role="img" aria-label="Stored count share">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#EDE6DA" strokeWidth="14" />
          {slices.map((slice) => (
            <circle key={slice.row.key} cx="60" cy="60" r={r} fill="none" stroke={slice.color} strokeWidth="14" strokeDasharray={`${slice.len} ${c - slice.len}`} strokeDashoffset={-slice.dash} transform="rotate(-90 60 60)" />
          ))}
          <text x="60" y="58" textAnchor="middle" fontSize="18" fill={INK} className="tabular-nums">{total}</text>
          <text x="60" y="74" textAnchor="middle" fontSize="9" fill={MUTED}>stored</text>
        </svg>
        <ul className="min-w-0 flex-1 space-y-1 text-[12px] md:mt-3">
          {rows.map((row, i) => (
            <li key={row.key} className="flex justify-between gap-2">
              <span className="min-w-0 break-words"><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: COUNT_COLORS[i % COUNT_COLORS.length] }} />{row.label}</span>
              <span className="tabular-nums text-mut">{row.count}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 overflow-x-auto">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full max-w-full" role="img" aria-label="Stored counts">
          {[0, 0.5, 1].map((t) => {
            const y = pad.t + innerH - t * innerH;
            return (
              <g key={t}>
                <line x1={pad.l} x2={w - pad.r} y1={y} y2={y} stroke="#E5E1D8" />
                <text x={pad.l - 6} y={y + 3} textAnchor="end" fontSize="10" fill={MUTED}>{Math.round(max * t)}</text>
              </g>
            );
          })}
          {rows.map((row, i) => {
            const x = pad.l + i * group + group / 2;
            const bh = (row.count / max) * innerH;
            return (
              <g key={row.key}>
                <rect x={x - barW / 2} y={pad.t + innerH - bh} width={barW} height={Math.max(bh, row.count ? 2 : 0)} rx="6" fill={COUNT_COLORS[i % COUNT_COLORS.length]} />
                <text x={x} y={pad.t + innerH - bh - 6} textAnchor="middle" fontSize="11" fill={INK} className="tabular-nums">{row.count}</text>
                <text x={x} y={h - 36} textAnchor="middle" fontSize="11" fill={MUTED}>
                  {row.label.length > 14 ? (
                    <>
                      <tspan x={x} dy="0">{row.label.slice(0, row.label.lastIndexOf(" ", 14) > 0 ? row.label.lastIndexOf(" ", 14) : 14)}</tspan>
                      <tspan x={x} dy="13">{row.label.slice((row.label.lastIndexOf(" ", 14) > 0 ? row.label.lastIndexOf(" ", 14) : 14)).trim()}</tspan>
                    </>
                  ) : row.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function SignedBars({ rows, empty }: { rows: { key: string; label: string; value: number }[]; empty: string }) {
  const max = niceMax(Math.max(0, ...rows.map((r) => Math.abs(r.value))));
  if (!rows.length || max <= 0) return <p className="text-[14px] text-mut">{empty}</p>;
  const w = 640;
  const h = 240;
  const pad = { l: 84, r: 16, t: 16, b: 32 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const zero = pad.t + innerH / 2;
  const group = innerW / rows.length;
  const barW = Math.max(12, Math.min(42, group * 0.42));
  return (
    <div className="min-w-0 overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[240px] w-full max-w-full" role="img" aria-label="Stored amounts">
        {[-1, -0.5, 0, 0.5, 1].map((t) => {
          const y = zero - t * (innerH / 2);
          return (
            <g key={t}>
              <line x1={pad.l} x2={w - pad.r} y1={y} y2={y} stroke={t === 0 ? "#C9C2B4" : "#E5E1D8"} />
              <text x={pad.l - 8} y={y + 3} textAnchor="end" fontSize="10" fill={MUTED}>{money(max * t, 0)}</text>
            </g>
          );
        })}
        {rows.map((row) => {
          const i = rows.indexOf(row);
          const x = pad.l + i * group + group / 2;
          const bh = (Math.abs(row.value) / max) * (innerH / 2);
          const y = row.value < 0 ? zero : zero - bh;
          return (
            <g key={row.key}>
              <rect x={x - barW / 2} y={y} width={barW} height={Math.max(bh, row.value ? 2 : 0)} rx="6" fill={row.value < 0 ? BRONZE : GREEN} />
              <text x={x} y={row.value < 0 ? y + bh + 14 : y - 6} textAnchor="middle" fontSize="10" fill={INK} className="tabular-nums">{money(row.value)}</text>
              <text x={x} y={h - 10} textAnchor="middle" fontSize="10" fill={MUTED}>{row.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function Funnel({ rows }: { rows: NamedCount[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="text-[14px] text-mut">No inquiries in the pipeline yet.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="font-medium">{r.label}</span>
            <span className="tabular-nums text-mut">{r.count} · {r.value ? money(r.value, 0) : "Not entered"}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-sm bg-paper-2">
            <div className="h-full bg-bronze" style={{ width: `${(r.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function HoursChart({ days }: { days: { key: string; label: string; hours: number }[] }) {
  const [tip, setTip] = useState<Tip>(null);
  const max = niceMax(Math.max(0, ...days.map((d) => d.hours)));
  const empty = days.every((d) => !d.hours);
  if (empty) return <p className="text-[14px] text-mut">No crew hours recorded for this week yet.</p>;
  return (
    <div className="relative">
      <div className="flex h-36 items-end gap-2">
        {days.map((d) => (
          <div key={d.key} className="flex flex-1 flex-col items-center gap-1"
            onMouseEnter={(e) => setTip({ x: e.clientX, y: e.clientY, label: `${d.key}: ${d.hours.toFixed(1)} h` })}
            onMouseLeave={() => setTip(null)}
          >
            <div className="w-full rounded-sm bg-ok/90" style={{ height: `${Math.max(4, (d.hours / max) * 112)}px` }} />
            <span className="text-[11px] tabular-nums text-mut">{d.label}</span>
          </div>
        ))}
      </div>
      {tip && <div className="pointer-events-none fixed z-50 rounded-md border border-line bg-white px-2.5 py-1.5 text-[12px] shadow-lg" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.label}</div>}
    </div>
  );
}
