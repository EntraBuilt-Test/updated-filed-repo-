"use client";

// Dec 2026 -- Today page dashboards, laid out as HR drew them:
//   Sales Dashboard: Monthly / QTR / YTD - each with Target | Sales | % Achievement
//   Coverage Dashboard: Today (Plan | Met) and Month (No. of Dr | Met | Calling)
import { useEffect, useState } from "react";
import { apiClient, type HomeStats, type SalesBlock } from "@/lib/api-client";

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const tone = (p: number | null) => (p === null ? "#64748b" : p >= 100 ? "#047857" : p >= 75 ? "#b45309" : "#b91c1c");

function Cell({ label, value, color, small }: { label: string; value: string; color?: string; small?: string }) {
  return (
    <div className="flex-1 text-center px-1">
      <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">{label}</div>
      <div className="text-sm font-bold mt-0.5" style={{ color: color ?? "#0f172a" }}>{value}</div>
      {small ? <div className="text-[10px] text-slate-400">{small}</div> : null}
    </div>
  );
}

function SalesRow({ title, b }: { title: string; b: SalesBlock }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
      <div className="text-center text-xs font-bold text-slate-800">{title}</div>
      <div className="text-center text-[10px] text-slate-400 mb-1.5">{b.label}</div>
      <div className="flex items-stretch divide-x divide-slate-200">
        <Cell label="Target" value={inr(b.target)} />
        <Cell label="Sales" value={inr(b.sales)} />
        <Cell label="% Achievement" value={b.pct === null ? "-" : `${b.pct}%`} color={tone(b.pct)} />
      </div>
    </div>
  );
}

export function HomeDashboards() {
  const [d, setD] = useState<HomeStats | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { apiClient.homeStats().then((r) => setD(r.data)).catch((e) => setErr(e instanceof Error ? e.message : "Could not load")); }, []);
  if (err) return <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-red-600 text-center">{err}</section>;
  if (!d) return <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-slate-400 text-center">Loading dashboards...</section>;
  const c = d.coverage;
  return (
    <>
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-2">
        <h3 className="text-center text-sm font-bold text-slate-900">Sales Dashboard</h3>
        {d.sales.hq ? <p className="text-center text-[10px] text-slate-400 -mt-1">HQ {d.sales.hq}</p> : null}
        <SalesRow title="Monthly" b={d.sales.month} />
        <SalesRow title="QTR" b={d.sales.quarter} />
        <SalesRow title="YTD" b={d.sales.year} />
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-2">
        <h3 className="text-center text-sm font-bold text-slate-900">Coverage Dashboard</h3>
        <div className="grid grid-cols-5 gap-2">
          <div className="col-span-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5">
            <div className="text-center text-xs font-bold text-slate-800 mb-1.5">Today</div>
            <div className="flex items-stretch divide-x divide-slate-200">
              <Cell label="Plan" value={String(c.today.planned)} />
              <Cell label="Met" value={String(c.today.met)} color={c.today.planned && c.today.metPlanned >= c.today.planned ? "#047857" : undefined} />
            </div>
          </div>
          <div className="col-span-3 rounded-xl border border-slate-100 bg-slate-50 p-2.5">
            <div className="text-center text-xs font-bold text-slate-800 mb-1.5">Month</div>
            <div className="flex items-stretch divide-x divide-slate-200">
              <Cell label="No. of Dr" value={String(c.month.listed)} />
              <Cell label="Met" value={String(c.month.met)} small={c.month.pct === null ? undefined : `${c.month.pct}%`} color={tone(c.month.pct)} />
              <Cell label="Calling" value={String(c.month.callAvg)} small={`${c.month.calls} calls`} />
            </div>
          </div>
        </div>
        <p className="text-center text-[10px] text-slate-400">Calling = doctor calls per field-work day this month ({c.label}).</p>
      </section>
    </>
  );
}
