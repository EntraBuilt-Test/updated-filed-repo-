"use client";

// Dec 2026 -- My HR (moved from the HR portal's Employee Login). Leave stays on the Field app's own Leave page.
import Link from "next/link";
import { MyHr } from "@/components/my-hr";
import { myHrApi } from "@/lib/api-client";

export default function FieldMyHrPage() {
  return (
    <div className="px-4 py-4 flex flex-col gap-3">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">My HR</div>
        <h1 className="text-lg font-bold text-slate-900">Salary, loans & documents</h1>
        <p className="text-xs text-slate-500">To apply for leave, use the <Link href="/field/leave" className="text-emerald-800 font-semibold underline">Leave</Link> tab.</p>
      </div>
      <MyHr api={myHrApi} accent="#065f46" showLeave={false} />
    </div>
  );
}
