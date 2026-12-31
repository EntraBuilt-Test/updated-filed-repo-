"use client";

// Dec 2026 -- Today page: Sales Dashboard (monthly / quarterly / yearly target vs sales %) and
// Coverage Dashboard (today planned doctors met, this month listed doctors met %, call average for the day and month).
import { useEffect, useState } from "react";
import { apiClient, type HomeStats, type SalesBlock } from "@/lib/api-client";

const inr = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const tone = (p: number | null) => (p === null ? "#64748b" : p >= 100 ? "#047857" : p >= 75 ? "#b45309" : "#b91c1c");

function Bar({ pct }: { pct: number | null }) {
  return (
    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
      <div className="h-1.5 rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%`, background: tone(pct) }} />
    </div>
  );
}

function SalesCard({ title, b }: { title: string; b: SalesBlock }) {
  return (
    <div className="bg-slate-50 rounded-xl border border-slate-100 p-3 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{title}</span>
        <span className="text-sm font-bold" style={{ color: tone(b.pct) }}>{b.pct === null ? "-" : `${b.pct}%`}</span>
      </div>
      <div className="text-[11px] text-slate-400">{b.label}</div>
      <Bar pct={b.pct} />
      <div className="flex justify-between text-[11px] text-slate-600">
        <span>Target <strong className="text-slate-800">{inr(b.target)}</strong></span>
        <span>Sales <strong className="text-slate-800">{inr(b.sales)}</strong></span>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, pct }: { label: string; value: string; sub?: string; pct?: number | null }) {
  return (
    <div className="bg-slate-50 rounded-xl border border-slate-100 p-3 space-y-1">
      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{label}</div>
      <div className="text-lg font-bold text-slate-900">{value}</div>
      {pct !== undefined ? <Bar pct={pct} /> : null}
      {sub ? <div className="text-[11px] text-slate-500">{sub}</div> : null}
    </div>
  );
}

export function HomeDashboards() {
  const [d, setD] = useState<HomeStats | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { apiClient.homeStats().then((r) => setD(r.data)).catch((e) => setErr(e instanceof Error ? e.message : "Could not load")); }, []);
  const head = (t: string, icon: string, note?: string) => (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200/60 text-[13px]">{icon}</div>
        <span className="text-xs font-bold text-slate-900 tracking-tight">{t}</span>
      </div>
      {note ? <span className="text-[10px] text-slate-400">{note}</span> : null}
    </div>
  );
  if (err) return <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-red-600">{err}</section>;
  if (!d) return <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-slate-400">Loading dashboards...</section>;
  const c = d.coverage;
  const todayPct = c.today.planned ? Math.round((c.today.metPlanned / c.today.planned) * 1000) / 10 : null;
  return (
    <>
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-3">
        {head("Sales Dashboard", "₹", d.sales.hq ? `HQ ${d.sales.hq}` : undefined)}
        <div className="grid grid-cols-1 gap-2">
          <SalesCard title="Monthly target" b={d.sales.month} />
          <SalesCard title="Quarterly target" b={d.sales.quarter} />
          <SalesCard title="Yearly target" b={d.sales.year} />
        </div>
        <p className="text-[10px] text-slate-400">Sales % = sales ÷ target. Sales from {d.sales.source} of your HQ.</p>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-3">
        {head("Coverage Dashboard", "✓", c.label)}
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Today planned Dr met" value={`${c.today.metPlanned} / ${c.today.planned}`} pct={todayPct} sub={c.today.planned ? `${todayPct}% of today's plan` : "No doctors planned for today"} />
          <Stat label="Monthly listed Dr met" value={c.month.pct === null ? "-" : `${c.month.pct}%`} pct={c.month.pct} sub={`${c.month.met} of ${c.month.listed} listed doctors`} />
          <Stat label="Call avg - today" value={String(c.today.calls)} sub="doctor calls today" />
          <Stat label="Call avg - month" value={String(c.month.callAvg)} sub={`${c.month.calls} calls / ${c.month.fieldDays} field day(s)`} />
        </div>
      </section>
    </>
  );
}
