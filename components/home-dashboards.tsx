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

// light colour per block (HR, Dec 2026)
const SHADE: Record<string, { bg: string; border: string; title: string }> = {
  Monthly: { bg: "#eff6ff", border: "#bfdbfe", title: "#1d4ed8" },
  QTR: { bg: "#f5f3ff", border: "#ddd6fe", title: "#6d28d9" },
  YTD: { bg: "#fffbeb", border: "#fde68a", title: "#b45309" },
  Today: { bg: "#ecfdf5", border: "#a7f3d0", title: "#047857" },
  Month: { bg: "#f0f9ff", border: "#bae6fd", title: "#0369a1" }
};

// % Achievement = Sales / Target x 100
export const achievement = (sales: number, target: number) => (target > 0 ? Math.round((sales / target) * 1000) / 10 : null);

function SalesRow({ title, b }: { title: string; b: SalesBlock }) {
  const sh = SHADE[title];
  const pct = achievement(b.sales, b.target);
  return (
    <div className="rounded-xl border p-2.5" style={{ background: sh.bg, borderColor: sh.border }}>
      <div className="text-center text-xs font-bold" style={{ color: sh.title }}>{title}</div>
      <div className="text-center text-[10px] text-slate-400 mb-1.5">{b.label}</div>
      <div className="flex items-stretch divide-x divide-slate-200">
        <Cell label="Target" value={inr(b.target)} />
        <Cell label="Sales" value={inr(b.sales)} />
        <Cell label="% Achievement" value={pct === null ? "-" : `${pct}%`} color={tone(pct)} />
      </div>
    </div>
  );
}

// sample numbers for testing (?demo=1): Monthly 30/40 = 75%, QTR 21/20 = 105%, YTD 35/50 = 70%
const SAMPLE: HomeStats = {
  sales: {
    month: { label: "December 2026", target: 40, sales: 30, pct: 75 },
    quarter: { label: "Q3 (Oct - Dec)", target: 20, sales: 21, pct: 105 },
    year: { label: "YTD (Apr 2026 - Dec 2026)", target: 50, sales: 35, pct: 70 },
    hq: "SAMPLE", source: "sample numbers"
  },
  coverage: { today: { planned: 8, metPlanned: 6, met: 6, calls: 6 }, month: { listed: 40, met: 30, pct: 75, calls: 48, fieldDays: 12, callAvg: 4 }, label: "December 2026" }
};

export function HomeDashboards() {
  const [d, setD] = useState<HomeStats | null>(null);
  const [err, setErr] = useState("");
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    // testing: open /field/today?demo=1 to see sample numbers (only on that screen, nothing is saved)
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1") { setDemo(true); setD(SAMPLE); return; }
    apiClient.homeStats().then((r) => setD(r.data)).catch((e) => setErr(e instanceof Error ? e.message : "Could not load"));
  }, []);
  if (err) return <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-red-600 text-center">{err}</section>;
  if (!d) return <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-slate-400 text-center">Loading dashboards...</section>;
  const c = d.coverage;
  return (
    <>
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-2">
        <h3 className="text-center text-sm font-bold text-slate-900">Sales Dashboard</h3>
        {demo ? <p className="text-center"><span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "#fef3c7", color: "#92400e" }}>SAMPLE NUMBERS - TESTING ONLY</span></p> : null}
        {d.sales.hq ? <p className="text-center text-[10px] text-slate-400 -mt-1">HQ {d.sales.hq}</p> : null}
        <SalesRow title="Monthly" b={d.sales.month} />
        <SalesRow title="QTR" b={d.sales.quarter} />
        <SalesRow title="YTD" b={d.sales.year} />
        <p className="text-center text-[10px] text-slate-400">% Achievement = Sales ÷ Target × 100</p>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-2">
        <h3 className="text-center text-sm font-bold text-slate-900">Coverage Dashboard</h3>
        <div className="grid grid-cols-5 gap-2">
          <div className="col-span-2 rounded-xl border p-2.5" style={{ background: SHADE.Today.bg, borderColor: SHADE.Today.border }}>
            <div className="text-center text-xs font-bold mb-1.5" style={{ color: SHADE.Today.title }}>Today</div>
            <div className="flex items-stretch divide-x divide-slate-200">
              <Cell label="Plan" value={String(c.today.planned)} />
              <Cell label="Met" value={String(c.today.met)} color={c.today.planned && c.today.metPlanned >= c.today.planned ? "#047857" : undefined} />
            </div>
          </div>
          <div className="col-span-3 rounded-xl border p-2.5" style={{ background: SHADE.Month.bg, borderColor: SHADE.Month.border }}>
            <div className="text-center text-xs font-bold mb-1.5" style={{ color: SHADE.Month.title }}>Month</div>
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
