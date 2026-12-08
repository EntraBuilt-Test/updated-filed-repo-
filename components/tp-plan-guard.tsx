"use client";

// Tour Plan reminder / lock (client rule, 30 Nov - 1 Dec 2026).
// A rep must always have a complete, submitted Tour Plan:
//  1. THIS month - if it is not planned (every date from today to the end of
//     the month), every screen except Tour Plan is locked, on any day.
//  2. NEXT month - 20th to 25th: popup "Plan your Tour Plan for <next month>"
//     with "Okay, plan now" / "Later" (Later hides it for the rest of that day).
//     From the 26th: no "Later" - locked until next month is fully planned.
// "Planned" = plans that are SUBMITTED or APPROVED (a rejected plan must be
// fixed and submitted again) and together have at least one Day for every
// required date (use "Recharge Day" for holidays / weekly off).
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarClock, Lock } from "lucide-react";
import type { TourPlan } from "@zivira/types";
import { apiClient, clearToken } from "@/lib/api-client";

export const TP_UPDATED_EVENT = "zivira:tp-updated";
const REMIND_FROM = 20;
const LOCK_FROM = 26;
const TP_PATH = "/field/tour-plan";

const pad = (n: number) => String(n).padStart(2, "0");
function monthInfo(y: number, m0: number, fromDay = 1) {
  const days = new Date(y, m0 + 1, 0).getDate();
  const key = `${y}-${pad(m0 + 1)}`;
  const label = new Date(y, m0, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
  // Sundays are holidays: not planned and not required.
  const dates = Array.from({ length: days - fromDay + 1 }, (_, i) => `${key}-${pad(fromDay + i)}`)
    .filter((d) => new Date(`${d}T00:00:00`).getDay() !== 0);
  return { key, label, dates };
}

type Coverage = { key: string; label: string; planned: number; total: number; missing: string[]; rejected: boolean; current: boolean };

function coverageFor(plans: TourPlan[], info: ReturnType<typeof monthInfo>, current: boolean): Coverage {
  const active = plans.filter((t) => t.month === info.key && (t.status === "SUBMITTED" || t.status === "APPROVED"));
  const covered = new Set<string>();
  for (const t of active) for (const l of t.locations ?? []) if (l.date) covered.add(String(l.date).slice(0, 10));
  const missing = info.dates.filter((d) => !covered.has(d));
  const rejected = !active.length && plans.some((t) => t.month === info.key && t.status === "REJECTED");
  return { key: info.key, label: info.label, planned: info.dates.length - missing.length, total: info.dates.length, missing, rejected, current };
}

export function TpPlanGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const [cur, setCur] = useState<Coverage | null>(null);
  const [nxt, setNxt] = useState<Coverage | null>(null);
  const [laterToday, setLaterToday] = useState(false);

  const day = now.getDate();
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(day)}`;

  const refresh = useCallback(async () => {
    const d = new Date();
    const thisMonth = monthInfo(d.getFullYear(), d.getMonth(), d.getDate());
    const nextMonth = monthInfo(d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(), (d.getMonth() + 1) % 12);
    try {
      const r = await apiClient.tourPlans();
      setCur(coverageFor(r.data, thisMonth, true));
      setNxt(coverageFor(r.data, nextMonth, false));
    } catch {
      setCur(null); setNxt(null); // offline / error: never lock the rep out
    }
  }, []);

  useEffect(() => { setNow(new Date()); void refresh(); }, [pathname, refresh]);
  useEffect(() => {
    const on = () => void refresh();
    window.addEventListener(TP_UPDATED_EVENT, on);
    return () => window.removeEventListener(TP_UPDATED_EVENT, on);
  }, [refresh]);
  useEffect(() => {
    try { setLaterToday(localStorage.getItem("zivira.tpLater") === todayKey); } catch { /* storage blocked */ }
  }, [todayKey]);

  const curIncomplete = !!cur && cur.planned < cur.total;
  const nextIncomplete = day >= REMIND_FROM && !!nxt && nxt.planned < nxt.total;
  // The month that needs planning now: this month first, then next month.
  const target: Coverage | null = curIncomplete ? cur : nextIncomplete ? nxt : null;
  const locked = curIncomplete || (nextIncomplete && day >= LOCK_FROM);
  const onTpPage = pathname?.startsWith(TP_PATH);
  const goPlan = () => target && router.push(`${TP_PATH}?month=${target.key}`);

  function later() {
    try { localStorage.setItem("zivira.tpLater", todayKey); } catch { /* ignore */ }
    setLaterToday(true);
  }

  const missingText = target && target.missing.length
    ? target.missing.length > 8 ? `${target.missing.length} dates still empty.` : `Empty dates: ${target.missing.map((d) => Number(d.slice(8))).join(", ")}.`
    : "";

  const banner = target && onTpPage ? (
    <div className="rounded-2xl border px-3.5 py-3 text-xs" style={locked ? { background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" } : { background: "#fffbeb", borderColor: "#fde68a", color: "#92400e" }}>
      <div className="font-black flex items-center gap-1.5">{locked ? <Lock size={14} /> : <CalendarClock size={14} />} {target.label} Tour Plan: {target.planned} of {target.total} days planned</div>
      <div className="mt-1">
        {locked ? "Other screens are locked until this Tour Plan is complete and submitted." : `Please plan every date of ${target.label} and submit before the 25th.`}
        {" "}Select month <strong>{target.label}</strong>, add a Day for each {target.current ? "remaining " : ""}date (Sundays are skipped automatically; use &quot;Recharge Day&quot; for other holidays) and submit. {missingText}
      </div>
      {target.rejected && <div className="mt-1 font-bold">Your plan for {target.label} was rejected - correct it and submit again.</div>}
    </div>
  ) : null;

  if (locked && target && !onTpPage) {
    return (
      <div className="fixed inset-0 z-[95] bg-slate-950/90 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-800 to-teal-800 text-white px-4 py-3.5 flex items-center gap-2">
            <Lock size={18} />
            <div>
              <h2 className="text-sm font-black">Tour Plan required</h2>
              <p className="text-[11px] text-emerald-100">{target.current ? `You have no complete Tour Plan for ${target.label}.` : "The last date to plan was the 25th."}</p>
            </div>
          </div>
          <div className="p-4 space-y-3">
            <p className="text-xs text-slate-700">
              Plan your Tour Plan for <strong>{target.label}</strong> ({target.current ? "every remaining date except Sundays" : "every date except Sundays"}) and submit it. Other screens stay locked until it is done.
            </p>
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-bold text-rose-800">
              {target.planned} of {target.total} days planned{target.rejected ? " · last plan was rejected" : ""}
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
      {target && !locked && !onTpPage && !laterToday && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-teal-800 text-white px-4 py-3.5 flex items-center gap-2">
              <CalendarClock size={18} />
              <h2 className="text-sm font-black">Plan your Tour Plan for {target.label}</h2>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-slate-700">
                Please plan every date of <strong>{target.label}</strong> and submit it by the <strong>25th</strong>. From the 26th the app will be locked until it is done.
              </p>
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-800">
                {target.planned} of {target.total} days planned · {Math.max(0, LOCK_FROM - 1 - day)} day(s) left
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
