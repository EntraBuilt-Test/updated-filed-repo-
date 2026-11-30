"use client";

// Parcel receive screen (Sample / Input dispatch). For each item the rep
// enters how many arrived in good condition and how many arrived damaged.
// Missing = dispatched - good - damaged (worked out automatically).
//  * Damaged > 0  -> photo of the damaged items is required
//  * Missing > 0  -> bill / courier slip image is required
//  * Any problem  -> a message about what happened is required
// Photos are compressed in the browser and uploaded one by one
// (POST /field/dispatches/:id/photo), then Submit saves everything
// (POST /field/dispatches/:id/receive). Admin sees the reports under
// Despatch -> Parcel Issues.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, CheckCircle2, ChevronDown, ChevronUp, Save, X } from "lucide-react";
import { apiClient, type FieldDispatchDetail, type FieldDispatchItem } from "@/lib/api-client";

type Pic = { dataUrl: string; name: string };
type RowState = { receivedQty: number; damagedQty: number; note: string; damagedPics: Pic[]; billPics: Pic[] };

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// Shrinks a photo to max 1280 px JPEG so it uploads fast on mobile data.
async function compressImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo (JPG / PNG).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("This photo could not be read. Try another one."));
      el.src = url;
    });
    const max = 1280;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    let q = 0.75;
    let out = canvas.toDataURL("image/jpeg", q);
    while (out.length > 1_400_000 && q > 0.3) { q -= 0.15; out = canvas.toDataURL("image/jpeg", q); }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function calc(it: FieldDispatchItem, row: RowState) {
  const diff = it.dispatchQty - row.receivedQty - row.damagedQty;
  return { missing: Math.max(0, diff), excess: Math.max(0, -diff), damaged: row.damagedQty };
}

function PhotoPicker({ label, hint, pics, existing, onAdd, onRemove, error }: {
  label: string; hint: string; pics: Pic[]; existing: number; onAdd: (files: FileList) => void; onRemove: (i: number) => void; error?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10px] font-bold uppercase" style={{ color: error ? "#b91c1c" : "#64748b" }}>{label} *</label>
      <p className="text-[10px] text-slate-500">{hint}</p>
      <div className="flex flex-wrap gap-2 items-center">
        {pics.map((p, i) => (
          <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.dataUrl} alt={p.name} className="w-full h-full object-cover" />
            <button type="button" onClick={() => onRemove(i)} className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full p-0.5" aria-label="Remove photo"><X size={12} /></button>
          </div>
        ))}
        {pics.length < 5 && (
          <label className="w-16 h-16 rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer text-emerald-800 bg-emerald-50/50" style={{ borderColor: error ? "#fca5a5" : "#6ee7b7" }}>
            <Camera size={18} />
            <span className="text-[9px] font-bold mt-0.5">Add</span>
            <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) onAdd(e.target.files); e.target.value = ""; }} />
          </label>
        )}
        {existing > 0 && pics.length === 0 && <span className="text-[10px] font-semibold text-emerald-700">{existing} photo(s) already sent ✓</span>}
      </div>
    </div>
  );
}

export function FieldInventoryDetail({ dispatchId }: { dispatchId: string }) {
  const router = useRouter();
  const [dispatch, setDispatch] = useState<FieldDispatchDetail | null>(null);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [problemCode, setProblemCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setLoading(true);
    setError("");
    apiClient.dispatch(dispatchId)
      .then((r) => {
        setDispatch(r.data);
        const initial: Record<string, RowState> = {};
        for (const it of r.data.items) {
          initial[it.code] = { receivedQty: it.receivedQty ?? it.dispatchQty, damagedQty: it.damagedQty ?? 0, note: it.issueNote ?? "", damagedPics: [], billPics: [] };
        }
        setRows(initial);
        if (r.data.items.length === 1) setExpanded(r.data.items[0].code);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load dispatch"))
      .finally(() => setLoading(false));
  }, [dispatchId]);

  function setRow(code: string, patch: Partial<RowState>) {
    setRows((prev) => ({ ...prev, [code]: { ...prev[code], ...patch } }));
  }
  async function addPics(code: string, key: "damagedPics" | "billPics", files: FileList) {
    setError("");
    try {
      const added: Pic[] = [];
      for (const f of Array.from(files).slice(0, 5)) added.push({ dataUrl: await compressImage(f), name: f.name });
      setRows((prev) => ({ ...prev, [code]: { ...prev[code], [key]: [...prev[code][key], ...added].slice(0, 5) } }));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add the photo"); }
  }

  function problemOf(it: FieldDispatchItem): string | null {
    const row = rows[it.code];
    if (!row) return null;
    const { missing, excess, damaged } = calc(it, row);
    if (damaged > 0 && row.damagedPics.length === 0 && !(it.damagedPhotoCount ?? 0)) return `"${it.name}": add a photo of the ${damaged} damaged item(s).`;
    if (missing > 0 && row.billPics.length === 0 && !(it.billPhotoCount ?? 0)) return `"${it.name}": ${missing} item(s) missing - add the bill image.`;
    if ((missing > 0 || damaged > 0 || excess > 0) && !row.note.trim()) return `"${it.name}": write a message about what happened.`;
    return null;
  }

  async function submit() {
    if (!dispatch) return;
    setError(""); setMessage(""); setProblemCode(null);
    for (const it of dispatch.items) {
      const p = problemOf(it);
      if (p) { setError(p); setProblemCode(it.code); setExpanded(it.code); return; }
    }
    setSubmitting(true);
    try {
      const items = [];
      for (const it of dispatch.items) {
        const row = rows[it.code] ?? { receivedQty: it.dispatchQty, damagedQty: 0, note: "", damagedPics: [], billPics: [] };
        const { missing, damaged } = calc(it, row);
        const upload = async (pics: Pic[], kind: "DAMAGED" | "BILL") => {
          const ids: string[] = [];
          for (let i = 0; i < pics.length; i++) {
            setProgress(`Uploading ${kind === "DAMAGED" ? "damage photo" : "bill image"} ${i + 1}/${pics.length} for ${it.name}...`);
            ids.push((await apiClient.uploadDispatchPhoto(dispatch.id, it.code, kind, pics[i].dataUrl)).data.id);
          }
          return ids;
        };
        const damagedPhotoIds = damaged > 0 && row.damagedPics.length ? await upload(row.damagedPics, "DAMAGED") : damaged > 0 ? undefined : [];
        const billPhotoIds = missing > 0 && row.billPics.length ? await upload(row.billPics, "BILL") : missing > 0 ? undefined : [];
        items.push({
          code: it.code,
          receivedQty: row.receivedQty,
          damagedQty: row.damagedQty,
          issueNote: row.note.trim() || null,
          ...(damagedPhotoIds ? { damagedPhotoIds } : {}),
          ...(billPhotoIds ? { billPhotoIds } : {})
        });
      }
      setProgress("Saving...");
      await apiClient.receiveDispatch(dispatch.id, items);
      const anyIssue = dispatch.items.some((it) => { const r = rows[it.code]; if (!r) return false; const c = calc(it, r); return c.missing > 0 || c.damaged > 0 || c.excess > 0; });
      setMessage(anyIssue ? "Receipt saved. Your message and photos were sent to the admin." : "Receipt saved.");
      setTimeout(() => router.push("/field/master/inventory"), 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save this receipt");
    } finally {
      setSubmitting(false);
      setProgress("");
    }
  }

  if (loading) return <p className="text-sm text-slate-500 px-1">Loading...</p>;
  if (error && !dispatch) return <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-200">{error}</p>;
  if (!dispatch) return null;

  const numCls = "w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-emerald-600";

  return (
    <section className="space-y-3 pb-24">
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-card flex items-center justify-between">
        <div>
          <h3 className="text-xs font-extrabold text-slate-900">{dispatch.type === "SAMPLE" ? "Sample" : "Input"} Dispatch</h3>
          <p className="text-[10px] text-slate-500">Dispatched {formatDate(dispatch.dispatchDate)} · Received {formatDate(dispatch.receivedDate)}</p>
        </div>
        <span className={`px-2 py-1 rounded-full text-[10px] font-black uppercase border ${
          dispatch.status === "Received" ? "bg-emerald-50 text-emerald-800 border-emerald-300" : "bg-amber-50 text-amber-800 border-amber-300"
        }`}>
          {dispatch.status}
        </span>
      </div>

      <p className="text-[11px] text-slate-600 bg-emerald-50/60 border border-emerald-100 rounded-xl p-2.5">
        Open each item and enter what you received. If some items are <strong>missing</strong>, add the <strong>bill image</strong>. If some are <strong>damaged</strong>, add a <strong>photo</strong>. Write a short message so the admin knows what happened.
      </p>

      {error && <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-200">{error}</p>}
      {message && <p className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">{message}</p>}

      <div className="space-y-2">
        {dispatch.items.map((it) => {
          const row = rows[it.code] ?? { receivedQty: it.dispatchQty, damagedQty: 0, note: "", damagedPics: [], billPics: [] };
          const isOpen = expanded === it.code;
          const { missing, excess, damaged } = calc(it, row);
          const hasIssue = missing > 0 || damaged > 0 || excess > 0;
          const flagged = problemCode === it.code;
          return (
            <div key={it.code} className="bg-white rounded-2xl border shadow-card overflow-hidden" style={{ borderColor: flagged ? "#fca5a5" : hasIssue ? "#fcd34d" : "rgba(226,232,240,0.9)" }}>
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : it.code)}
                className="w-full flex items-center justify-between gap-2 p-3.5 text-left"
              >
                <div className="min-w-0">
                  <h4 className="text-xs font-extrabold text-slate-900 truncate">{it.name}</h4>
                  <p className="text-[10px] text-slate-500">
                    Sent: {it.dispatchQty} · Good: {row.receivedQty}
                    {damaged > 0 && <span className="text-amber-700 font-bold"> · Damaged: {damaged}</span>}
                    {missing > 0 && <span className="text-red-600 font-bold"> · Missing: {missing}</span>}
                    {excess > 0 && <span className="text-sky-700 font-bold"> · Extra: {excess}</span>}
                  </p>
                  {it.issueStatus === "RESOLVED" && <p className="text-[10px] text-emerald-700 font-semibold">Admin resolved{it.resolvedNote ? `: ${it.resolvedNote}` : ""}</p>}
                  {it.issueStatus === "OPEN" && <p className="text-[10px] text-amber-700 font-semibold">Reported to admin - waiting for reply</p>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hasIssue ? <AlertTriangle size={15} className="text-amber-600" /> : <CheckCircle2 size={15} className="text-emerald-600" />}
                  {isOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                </div>
              </button>
              {isOpen && (
                <div className="px-3.5 pb-3.5 space-y-3 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Sent</label>
                      <input readOnly value={it.dispatchQty} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-500" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Received (good)</label>
                      <input type="number" min={0} inputMode="numeric" value={row.receivedQty} onChange={(e) => setRow(it.code, { receivedQty: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className={numCls} />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Damaged</label>
                      <input type="number" min={0} inputMode="numeric" value={row.damagedQty} onChange={(e) => setRow(it.code, { damagedQty: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className={numCls} />
                    </div>
                  </div>

                  <div className="rounded-xl px-3 py-2 text-[11px] font-bold" style={missing > 0 ? { background: "#fef2f2", color: "#b91c1c" } : excess > 0 ? { background: "#f0f9ff", color: "#0369a1" } : damaged > 0 ? { background: "#fffbeb", color: "#b45309" } : { background: "#ecfdf5", color: "#047857" }}>
                    {missing > 0 ? `${missing} item(s) MISSING (not in the parcel)` : excess > 0 ? `${excess} item(s) EXTRA (more than sent)` : damaged > 0 ? "All items arrived, some damaged" : "All items received in good condition ✓"}
                  </div>

                  {damaged > 0 && (
                    <PhotoPicker
                      label="Photo of damaged items"
                      hint="Take a clear photo showing the damage."
                      pics={row.damagedPics}
                      existing={it.damagedPhotoCount ?? 0}
                      onAdd={(f) => void addPics(it.code, "damagedPics", f)}
                      onRemove={(i) => setRow(it.code, { damagedPics: row.damagedPics.filter((_, j) => j !== i) })}
                      error={flagged && !row.damagedPics.length && !(it.damagedPhotoCount ?? 0)}
                    />
                  )}
                  {missing > 0 && (
                    <PhotoPicker
                      label="Bill image (for missing items)"
                      hint="Photo of the bill / courier slip that came with the parcel."
                      pics={row.billPics}
                      existing={it.billPhotoCount ?? 0}
                      onAdd={(f) => void addPics(it.code, "billPics", f)}
                      onRemove={(i) => setRow(it.code, { billPics: row.billPics.filter((_, j) => j !== i) })}
                      error={flagged && !row.billPics.length && !(it.billPhotoCount ?? 0)}
                    />
                  )}
                  {hasIssue && (
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase" style={{ color: flagged && !row.note.trim() ? "#b91c1c" : "#64748b" }}>Message to admin *</label>
                      <textarea
                        rows={3}
                        value={row.note}
                        onChange={(e) => setRow(it.code, { note: e.target.value })}
                        placeholder="e.g. Parcel came open, 2 strips missing and 1 box crushed."
                        className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase">Available Inventory</label>
                    <input readOnly value={it.availableInventory} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-500" />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="fixed bottom-[70px] left-0 right-0 px-4">
        <div className="max-w-md mx-auto">
          {progress && <p className="text-[11px] text-center text-slate-600 bg-white/90 rounded-lg py-1 mb-1">{progress}</p>}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submit()}
            className="w-full py-3 flex items-center justify-center gap-2 text-sm font-black text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl shadow-lg disabled:opacity-60"
          >
            <Save size={16} /> {submitting ? "Saving..." : "Submit"}
          </button>
        </div>
      </div>
    </section>
  );
}
