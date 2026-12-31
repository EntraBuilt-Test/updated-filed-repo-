"use client";

import type { Attendance, Dcr, FieldDashboard } from "@zivira/types";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { NoticeCard, QuoteCard } from "@/components/info-popups";
import { decidedText, decisionRemarks } from "@/lib/approval-display";
import { HomeDashboards } from "@/components/home-dashboards";

const CATEGORY_PRIORITY: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

function dcrDoctorId(dcr: Dcr): string | undefined {
  return typeof dcr.doctorId === "string" ? dcr.doctorId : dcr.doctorId?.id;
}

function todayKey(employeeCode: string) {
  return `zivira.field.attendance.${employeeCode}.${new Date().toISOString().slice(0, 10)}`;
}

// The backend only exposes POST check-in / POST check-out — there is no GET
// endpoint to re-fetch today's attendance record, so `attendance` state
// (and therefore the Check in/Check out button) resets to nothing on every
// page reload even though the person is still checked in for the day. This
// is the real bug behind "check in/out button not working": after a
// refresh the button silently forgets what already happened. Persist the
// two real timestamps the API actually returns, scoped to today's date, so
// a reload restores the true state instead of losing it.
function readTodayAttendance(employeeCode: string): { checkInAt?: string; checkOutAt?: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(todayKey(employeeCode));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveTodayAttendance(employeeCode: string, data: { checkInAt?: string; checkOutAt?: string }) {
  try { window.localStorage.setItem(todayKey(employeeCode), JSON.stringify(data)); } catch { /* ignore */ }
}

function formatTime(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export function TodayPanel() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<FieldDashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [highPriorityOnly, setHighPriorityOnly] = useState(false);
  const [visitTab, setVisitTab] = useState<"all" | "pending" | "completed">("all");
  const [routeOptimized, setRouteOptimized] = useState(false);
  // Notice Board / Quote cards read the shared Information Upload feed (components/info-popups); Flash shows only as the ticker.
  const [talkToUs, setTalkToUs] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError("");
    try {
      const response = await apiClient.dashboard();
      setDashboard(response.data);
      try {
        const annRes = await apiClient.announcements();
        setTalkToUs(annRes.data.talkToUs?.content?.trim() || null);
      } catch {
        setTalkToUs(null);
      }
    } catch (dashboardError) {
      setError(dashboardError instanceof Error ? dashboardError.message : "Unable to load today's plan");
    } finally {
      setLoading(false);
    }
  }

  async function checkIn() {
    setError("");
    setSubmitting(true);
    try {
      const response = await apiClient.checkIn();
      setAttendance(response.data);
      if (dashboard?.profile.employeeCode && response.data?.checkInAt) {
        saveTodayAttendance(dashboard.profile.employeeCode, { checkInAt: response.data.checkInAt });
      }
      setConfirmMessage("Attendance marked successfully.");
      await loadDashboard();
    } catch (checkInError) {
      setError(checkInError instanceof Error ? checkInError.message : "Unable to mark attendance");
    } finally {
      setSubmitting(false);
    }
  }

  async function checkOut() {
    setError("");
    setSubmitting(true);
    try {
      const response = await apiClient.checkOut();
      if (!response.data) {
        // The backend only updates an existing attendance row for today —
        // it never creates one on check-out. If none exists (e.g. the
        // person never actually checked in today), it returns no record
        // instead of an error, which used to look like a silent no-op.
        setError("You haven't marked attendance today yet, so there's nothing to check out of.");
        return;
      }
      setAttendance(response.data);
      if (dashboard?.profile.employeeCode) {
        const existing = readTodayAttendance(dashboard.profile.employeeCode) ?? {};
        saveTodayAttendance(dashboard.profile.employeeCode, { ...existing, checkOutAt: response.data.checkOutAt });
      }
      setConfirmMessage("You have checked out successfully.");
      await loadDashboard();
    } catch (checkOutError) {
      setError(checkOutError instanceof Error ? checkOutError.message : "Unable to check out");
    } finally {
      setSubmitting(false);
    }
  }

  // keep the Notice Board / Quote cards current without a reload: re-read on focus and every minute
  useEffect(() => {
    const refresh = () => {
      apiClient.announcements().then((annRes) => {
        setTalkToUs(annRes.data.talkToUs?.content?.trim() || null);
      }).catch(() => undefined);
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, []);

  // Restore today's real check-in/check-out timestamps once we know who
  // the signed-in field rep is (the backend has no GET for this, so this
  // is the only way a page reload doesn't lose that state — see the
  // comment on readTodayAttendance above).
  useEffect(() => {
    const code = dashboard?.profile.employeeCode;
    // `attendance` is read only to short-circuit once it's already set (by
    // this effect, or by a real check-in/check-out elsewhere) — it's safe
    // to list as a dep: re-running this effect after attendance changes
    // just re-checks the guard and returns immediately without calling
    // setAttendance again, so there's no re-render loop.
    if (!code || attendance) return;
    const saved = readTodayAttendance(code);
    if (saved) setAttendance(saved as Attendance);
  }, [dashboard?.profile.employeeCode, attendance]);

  const hasCheckedIn = Boolean(attendance?.checkInAt) || Boolean(dashboard?.today.attendanceMarked);
  const hasCheckedOut = Boolean(attendance?.checkOutAt);
  const showCheckOut = hasCheckedIn && !hasCheckedOut;

  const toggleCardExpand = (id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const today = new Date().toDateString();
  const visitedTodayIds = new Set(
    (dashboard?.recentDcrs ?? [])
      .filter((dcr) => new Date(dcr.visitDate).toDateString() === today)
      .map((dcr) => dcrDoctorId(dcr))
      .filter((id): id is string => Boolean(id))
  );

  const searchFilteredDoctors = (dashboard?.doctors ?? []).filter((doctor) => {
    const query = search.trim().toLowerCase();
    const matchesSearch =
      !query ||
      doctor.name.toLowerCase().includes(query) ||
      doctor.specialty.toLowerCase().includes(query) ||
      doctor.city.toLowerCase().includes(query);
    const matchesPriority = !highPriorityOnly || doctor.category === "A" || doctor.category === "B";
    return matchesSearch && matchesPriority;
  });

  const allCount = searchFilteredDoctors.length;
  const pendingCount = searchFilteredDoctors.filter((doctor) => !visitedTodayIds.has(doctor.id)).length;
  const completedCount = searchFilteredDoctors.filter((doctor) => visitedTodayIds.has(doctor.id)).length;

  let visibleDoctors = searchFilteredDoctors.filter((doctor) => {
    if (visitTab === "pending") return !visitedTodayIds.has(doctor.id);
    if (visitTab === "completed") return visitedTodayIds.has(doctor.id);
    return true;
  });

  if (routeOptimized) {
    visibleDoctors = [...visibleDoctors].sort((a, b) => {
      const priorityDiff = (CATEGORY_PRIORITY[a.category] ?? 4) - (CATEGORY_PRIORITY[b.category] ?? 4);
      if (priorityDiff !== 0) return priorityDiff;
      return a.name.localeCompare(b.name);
    });
  }

  return (
    <>
      <div className="space-y-1.5 mb-2">
        <NoticeCard />
        <QuoteCard />
        {talkToUs && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <span className="font-bold uppercase tracking-wide mr-1">Talk to Us</span>{talkToUs}
            </div>
          )}
        </div>
      {/* Floating Toast Notification */}
      {(confirmMessage || error) && (
        <div className="fixed top-4 inset-x-4 max-w-sm mx-auto z-50 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-900/95 text-white text-xs font-medium shadow-xl backdrop-blur-md border border-slate-800 animate-toast">
          <span className={error ? "text-rose-400" : "text-emerald-400"}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5"></path>
            </svg>
          </span>
          <span>{confirmMessage || error}</span>
          <button onClick={() => { setConfirmMessage(null); setError(""); }} className="ml-auto text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Hero Plan Header */}
      <section className="space-y-2.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-[11px]">
            <div className="flex items-center gap-1.5 text-emerald-800 font-bold tracking-wider uppercase text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
              <span>{dashboard?.profile.employeeCode ?? "—"} • Today&apos;s Briefing</span>
            </div>
            <div className="flex items-center gap-2 text-slate-500 font-medium text-[10px]">
              <span className="bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 font-semibold">{dashboard?.profile.division ?? "—"}</span>
            </div>
          </div>
          <div className="pt-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-xl font-black text-slate-900 tracking-tight leading-tight">{(() => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; })()}{dashboard?.profile.name ? `, ${dashboard.profile.name.split(" ")[0]}` : ""}</h2>
              <p className="text-xs text-slate-500 font-normal leading-relaxed mt-0.5">
                {dashboard?.today.plannedVisits ?? 0} doctors assigned • {dashboard?.today.completedDcrs ?? 0} calls logged today
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Today</span>
              <span className="text-base font-black text-emerald-800 leading-none">{dashboard?.today.completedDcrs ?? 0} calls</span>
            </div>
          </div>
          <div className="flex items-center space-x-2 pt-3.5">
            {showCheckOut ? (
              <button
                className="flex-[2] inline-flex items-center justify-center space-x-2 py-2.5 px-4 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-xl shadow-md active:scale-95 transition-all duration-150 cursor-pointer disabled:opacity-70"
                onClick={checkOut}
                disabled={submitting}
              >
                {submitting ? "Processing..." : "Check out"}
              </button>
            ) : (
              <button
                className="flex-[2] inline-flex items-center justify-center space-x-2 py-2.5 px-4 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-xl shadow-md hover:shadow-lg active:scale-95 active:ring-2 active:ring-emerald-600 transition-all duration-150 ease-out cursor-pointer disabled:opacity-70"
                onClick={checkIn}
                disabled={submitting || hasCheckedIn}
              >
                <svg className="w-4 h-4 text-emerald-200 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2"></path>
                </svg>
                <span>{submitting ? "Processing..." : (hasCheckedIn ? "Attendance Marked" : "Mark Attendance")}</span>
              </button>
            )}
            <button
              aria-label="Log a DCR"
              title="Log a DCR"
              onClick={() => router.push("/field/dcr")}
              className="p-2.5 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 text-slate-600 rounded-xl shadow-xs active:scale-90 transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"></path>
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* 2x2 Daily Metric Summary Grid */}
      <section className="grid grid-cols-2 gap-3">
        <article className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer active:scale-[0.98] group relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Planned</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
            </div>
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 tracking-tight">{dashboard?.today.plannedVisits ?? 0}</span>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60">Target</span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span className="truncate">Assigned doctors</span>
            <span className="text-[10px] font-semibold text-slate-400">100% load</span>
          </div>
        </article>

        <article className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer active:scale-[0.98] group relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Completed</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 inline-flex items-center gap-1 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
              <span>In Queue</span>
            </span>
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 tracking-tight transition-all">{dashboard?.today.completedDcrs ?? 0}</span>
            <span className="text-xs font-semibold text-slate-400">/ {dashboard?.today.plannedVisits ?? 0}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">{(dashboard?.today.plannedVisits ? Math.round(((dashboard?.today.completedDcrs ?? 0) / dashboard.today.plannedVisits) * 100) : 0)}% coverage</span>
            <span className="text-[10px] font-semibold text-amber-700">Pending</span>
          </div>
        </article>

        <article className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer active:scale-[0.98] group relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Attendance</span>
            {!hasCheckedIn && (
              <button disabled={submitting} onClick={checkIn} className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors shadow-xs disabled:opacity-60">Punch In</button>
            )}
            {hasCheckedIn && !hasCheckedOut && (
              <button disabled={submitting} onClick={checkOut} className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors shadow-xs disabled:opacity-60">Punch Out</button>
            )}
            {hasCheckedOut && (
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-slate-100 text-slate-500 border border-slate-200">Done</span>
            )}
          </div>
          <div className="my-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900 tracking-tight transition-colors duration-200">{hasCheckedIn ? "Yes" : "No"}</span>
            {!hasCheckedIn && <span className="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="transition-colors duration-200 truncate">{hasCheckedOut ? "Checked Out" : hasCheckedIn ? "Checked In" : "Shift punch pending"}</span>
            <span className="text-[10px] font-semibold text-slate-400">{hasCheckedOut ? formatTime(attendance?.checkOutAt) : hasCheckedIn ? formatTime(attendance?.checkInAt) : "—"}</span>
          </div>
        </article>

        <article className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer active:scale-[0.98] group relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Territory</span>
          </div>
          <div className="my-2">
            <span className="text-lg font-black text-slate-900 leading-snug tracking-tight block truncate">{dashboard?.profile.territory ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span className="truncate">{dashboard?.profile.division ?? "—"}</span>
          </div>
        </article>
      </section>

      {/* Dec 2026 -- Route Waypoints, doctor search, report decisions and the visit list replaced by the dashboards */}
      <HomeDashboards />
    </>
  );
}
