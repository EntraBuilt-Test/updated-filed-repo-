"use client";

// Next-month Tour Plan reminder / lock (30 Nov 2026 client rule).
// Every rep must plan the WHOLE next month (every date has at least one
// stop - use "Recharge Day" for holidays / weekly off) and submit it.
//  * 20th - 25th: a popup "Plan your Tour Plan for <next month>" with
//    "Plan now" and "Later" (Later hides it for the rest of that day).
//  * 26th onwards: the popup has no "Later". Every screen except Tour Plan
//    is locked until next month's plan is submitted and covers all dates.
// Counts only plans that are SUBMITTED or APPROVED (a rejected plan must be
// fixed and submitted again).
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarClock, Lock } from "lucide-react";
import { apiClient, clearToken } from "@/lib/api-client";

export const TP_UPDATED_EVENT = "zivira:tp-updated";
const REMIND_FROM = 20;
const LOCK_FROM = 26;
const TP_PATH = "/field/tour-plan";

const pad = (n: number) => String(n).padStart(2, "0");
function nextMonthInfo(now: Date) {
  const y = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const m = (now.getMonth() + 1) % 12; // 0-based next month
  const days = new Date(y, m + 1, 0).getDate();
  const key = `${y}-${pad(m + 1)}`;
  const label = new Date(y, m, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
  const dates = Array.from({ length: days }, (_, i) => `${key}-${pad(i + 1)}`);
  return { key, label, days, dates };
}

type Coverage = { planned: number; total: number; missing: string[]; rejected: boolean };

export function TpPlanGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [laterToday, setLaterToday] = useState(false);

  const day = now.getDate();
  const next = nextMonthInfo(now);
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(day)}`;
  const inWindow = day >= REMIND_FROM;

  const refresh = useCallback(async () => {
    const info = nextMonthInfo(new Date());
    try {
      const r = await apiClient.tourPlans();
      const active = r.data.filter((t) => t.month === info.key && (t.status === "SUBMITTED" || t.status === "APPROVED"));
      const covered = new Set<string>();
      for (const t of active) for (const l of t.locations ?? []) if (l.date) covered.add(String(l.date).slice(0, 10));
      const rejected = !active.length && r.data.some((t) => t.month === info.key && t.status === "REJECTED");
      setCoverage({ planned: info.dates.filter((d) => covered.has(d)).length, total: info.days, missing: info.dates.filter((d) => !covered.has(d)), rejected });
    } catch {
      setCoverage(null); // offline / error: never lock the rep out
    }
  }, []);

  useEffect(() => {
    setNow(new Date());
    if (new Date().getDate() >= REMIND_FROM) void refresh();
  }, [pathname, refresh]);
  useEffect(() => {
    const on = () => void refresh();
    window.addEventListener(TP_UPDATED_EVENT, on);
    return () => window.removeEventListener(TP_UPDATED_EVENT, on);
  }, [refresh]);
  useEffect(() => {
    try { setLaterToday(localStorage.getItem("zivira.tpLater") === todayKey); } catch { /* storage blocked */ }
  }, [todayKey]);

  const incomplete = inWindow && coverage !== null && coverage.planned < coverage.total;
  const locked = incomplete && day >= LOCK_FROM;
  const onTpPage = pathname?.startsWith(TP_PATH);
  const goPlan = () => router.push(`${TP_PATH}?month=${next.key}`);

  function later() {
    try { localStorage.setItem("zivira.tpLater", todayKey); } catch { /* ignore */ }
    setLaterToday(true);
  }

  const missingText = coverage && coverage.missing.length
    ? coverage.missing.length > 8 ? `${coverage.missing.length} dates still empty` : `Empty dates: ${coverage.missing.map((d) => Number(d.slice(8))).join(", ")}`
    : "";

  // Banner on the Tour Plan page while next month is not complete.
  const banner = incomplete && onTpPage ? (
    <div className="rounded-2xl border px-3.5 py-3 text-xs" style={locked ? { background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" } : { background: "#fffbeb", borderColor: "#fde68a", color: "#92400e" }}>
      <div className="font-black flex items-center gap-1.5">{locked ? <Lock size={14} /> : <CalendarClock size={14} />} {next.label} Tour Plan: {coverage!.planned} of {coverage!.total} days planned</div>
      <div className="mt-1">
        {locked ? "Other screens are locked until you plan every date of next month and submit." : `Please plan every date of ${next.label} and submit before the 25th.`}
        {" "}Select month <strong>{next.label}</strong>, add a stop for each date (use &quot;Recharge Day&quot; for holidays / weekly off) and submit. {missingText}
      </div>
      {coverage!.rejected && <div className="mt-1 font-bold">Your plan for {next.label} was rejected - correct it and submit again.</div>}
    </div>
  ) : null;

  if (locked && !onTpPage) {
    return (
      <div className="fixed inset-0 z-[95] bg-slate-950/90 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-800 to-teal-800 text-white px-4 py-3.5 flex items-center gap-2">
            <Lock size={18} />
            <div>
              <h2 className="text-sm font-black">Tour Plan required</h2>
              <p className="text-[11px] text-emerald-100">The last date to plan was the 25th.</p>
            </div>
          </div>
          <div className="p-4 space-y-3">
            <p className="text-xs text-slate-700">
              Plan your Tour Plan for <strong>{next.label}</strong> (every date) and submit it. Other screens stay locked until it is done.
            </p>
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-bold text-rose-800">
              {coverage!.planned} of {coverage!.total} days planned{coverage!.rejected ? " · last plan was rejected" : ""}
            </div>
            <button type="button" onClick={goPlan} className="w-full py-3 rounded-xl text-sm font-black text-white bg-emerald-800 hover:bg-emerald-900">Plan Tour Plan now</button>
            <button type="button" onClick={() => { clearToken(); window.location.href = "/field/login"; }} className="w-full text-[11px] text-slate-500 underline">Sign out</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {banner}
      {children}
      {incomplete && !locked && !onTpPage && !laterToday && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-teal-800 text-white px-4 py-3.5 flex items-center gap-2">
              <CalendarClock size={18} />
              <h2 className="text-sm font-black">Plan your Tour Plan for {next.label}</h2>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-slate-700">
                Please plan every date of <strong>{next.label}</strong> and submit it by the <strong>25th</strong>. From the 26th the app will be locked until it is done.
              </p>
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-800">
                {coverage!.planned} of {coverage!.total} days planned · {Math.max(0, LOCK_FROM - 1 - day)} day(s) left
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={later} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-slate-700 border border-slate-300 hover:bg-slate-50">Later</button>
                <button type="button" onClick={goPlan} className="flex-[2] py-2.5 rounded-xl text-sm font-black text-white bg-emerald-800 hover:bg-emerald-900">Okay, plan now</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
