"use client";

import { useEffect, useMemo, useState } from "react";
import { loadSplitRecords, type SplitRecordSummary } from "@/lib/weldQualityClient";
import { parseChainageMeters } from "@/lib/weldAcceptance";

type Summary = { id: string; number: string; date: string; route: string; range: string; count: number };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

function summarize(ticket: SplitRecordSummary, record: RecordSet): Summary {
  const document = record.ho_so.find((item) => item.loai === "Giai đoạn xây dựng");
  const revision = (record.sua_doi ?? []).filter((item) => item.ho_so_id === document?.id).sort((a, b) => b.phien_ban - a.phien_ban)[0];
  const info = { ...((record.dot.phieu_yeu_cau_nghiem_thu.thong_tin ?? {}) as Record<string, string>), ...((record.dot.thong_tin ?? {}) as Record<string, string>), ...(revision?.thong_tin ?? {}) };
  const excluded = new Set(String(info.bo_moi ?? "").split(",").map((value) => value.trim()).filter(Boolean));
  const welds = record.moi.filter((item) => item.ket_qua === "Đạt" && !excluded.has(item.moi_han_id));
  const points = welds.map((item) => item.du_lieu_chot.moi_han ?? {});
  const kms = points.map((point) => String(point.ly_trinh ?? "").trim()).map((value) => ({ value, metres: parseChainageMeters(value) })).filter((item): item is { value: string; metres: number } => item.metres !== null).sort((a, b) => a.metres - b.metres);
  const km = (value: string) => /^km/i.test(value.trim()) ? value.trim() : `Km${value.trim()}`;
  const upper = points.some((point) => /^(TT|TP)/i.test(String(point.ma_diem ?? "")));
  const lower = points.some((point) => /^(HT|HP)/i.test(String(point.ma_diem ?? "")));
  const route = String(info.tuyen ?? "").trim() || (upper && lower ? "Thượng, Hạ" : upper ? "Thượng" : lower ? "Hạ" : "—");
  const tech = points.some((point) => point.cong_nghe_han === "ATW") ? "ATW" : "FBW";
  const digits = /\d+/.exec(String(info.rfi_sieu_am_so || ticket.so_phieu))?.[0];
  const saved = String(info.so_bb ?? "").trim();
  const number = saved && !/^[A-Z]+\/\d+\/BBNTCV$/i.test(saved) ? saved : digits ? `${digits.padStart(3, "0")}-${tech}/BBNTCV` : "Chưa có số";
  const first = info.kmFrom || kms[0]?.value || "";
  const last = info.kmTo || kms.at(-1)?.value || "";
  return { id: ticket.id, number, date: String(info.ngay_nghiem_thu || ticket.ngay_nghiem_thu).slice(0, 10), route, range: first && last ? `${km(first)} - ${km(last)}` : "Chưa đủ lý trình", count: welds.length };
}

export default function AcceptanceSummaryTab({ projectId, projectName }: { projectId: string; projectName?: string }) {
  const [rows, setRows] = useState<Summary[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError(""); setRows([]); setSelected(new Set());
      try {
        const { records } = await loadSplitRecords(projectId, "sieu-am");
        if (!cancelled) setRows(records.map(summarize).filter((row) => row.count > 0).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, "vi", { numeric: true })));
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được biên bản nghiệm thu."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load(); return () => { cancelled = true; };
  }, [projectId]);
  const chosen = useMemo(() => rows.filter((row) => selected.has(row.id)), [rows, selected]);
  function toggle(id: string) { setSelected((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
  async function exportExcel() {
    const XLSX = await import("xlsx");
    const data = chosen.map((row, index) => ({
      STT: index + 1,
      "Đối tượng nghiệm thu": "Mối hàn ray và thí nghiệm siêu âm",
      "Đơn vị": "mối",
      "Khối lượng": row.count,
      MHBB: row.number,
      "Ngày nghiệm thu": row.date.split("-").reverse().join("/"),
      Tuyến: row.route,
      "Lý trình nghiệm thu": row.range,
    }));
    const sheet = XLSX.utils.json_to_sheet(data);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Tong hop nghiem thu");
    XLSX.writeFile(book, `tong-hop-nghiem-thu-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }
  function printSelected() {
    if (!chosen.length) return;
    const rowsHtml = chosen.map((row, index) => `<tr><td>${index + 1}</td><td>Mối hàn ray và thí nghiệm siêu âm</td><td>mối</td><td>${row.count}</td><td>${escapeHtml(row.number)}</td><td>${row.date.slice(2).split("-").reverse().join("-")}</td><td>${escapeHtml(row.route)}</td><td>${escapeHtml(row.range)}</td></tr>`).join("");
    const printWindow = window.open("", "_blank", "width=1100,height=800");
    if (!printWindow) return;
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bảng tổng hợp nghiệm thu</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:14px "Times New Roman",serif;color:#000}header{display:grid;grid-template-columns:25mm 1fr 1fr;align-items:center;text-align:center;margin-bottom:8mm}.logo{width:20mm;height:20mm;object-fit:contain}.nation{font-weight:bold;font-size:12px}.motto{font-weight:bold;font-size:12px;border-bottom:1px solid;padding-bottom:3px}.title{font-weight:bold;font-size:16px;text-align:center;margin:5mm 0} .project{text-align:center;margin-bottom:4mm}table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:5px 4px;text-align:center;vertical-align:middle}th{font-weight:bold}td:nth-child(2){width:19%}td:last-child{white-space:nowrap}@media print{tr{break-inside:avoid}}</style></head><body><header><img class="logo" src="${window.location.origin}/logo.png"><div class="nation">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM<br><span class="motto">Độc lập - Tự do - Hạnh phúc</span></div><div><b>CÔNG TY CỔ PHẦN<br>THÀNH PHÁT</b></div></header><div class="title">BẢNG TỔNG HỢP KHỐI LƯỢNG NGHIỆM THU</div><div class="project">Dự án: ${escapeHtml(projectName || "")}</div><table><thead><tr><th>STT</th><th>Đối tượng nghiệm thu</th><th>Đơn vị</th><th>Khối lượng</th><th>MHBB</th><th>Ngày nghiệm thu</th><th>Tuyến</th><th>Lý trình nghiệm thu</th></tr></thead><tbody>${rowsHtml}</tbody></table><script>window.onload=()=>{const image=document.querySelector('.logo');if(image.complete)window.print();else image.onload=()=>window.print()}</script></body></html>`);
    printWindow.document.close();
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-lg font-bold text-slate-900">Tổng hợp nghiệm thu</h2><p className="text-sm text-slate-600">Chọn biên bản siêu âm đã nghiệm thu để lập danh sách tổng hợp.</p></div><div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end"><span className="text-sm font-semibold">Đã chọn {chosen.length} biên bản · {chosen.reduce((sum, row) => sum + row.count, 0)} mối</span><button type="button" onClick={() => void exportExcel()} disabled={chosen.length === 0} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">Tải Excel</button><button type="button" onClick={printSelected} disabled={chosen.length === 0} className="rounded-md bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">In bảng</button></div></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-100 text-left"><tr><th className="p-3"><input type="checkbox" aria-label="Chọn tất cả biên bản" checked={rows.length > 0 && selected.size === rows.length} onChange={(event) => setSelected(event.target.checked ? new Set(rows.map((row) => row.id)) : new Set())} /></th>{["STT", "Đối tượng nghiệm thu", "Đơn vị", "Khối lượng", "MHBB", "Ngày nghiệm thu", "Tuyến", "Lý trình nghiệm thu"].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id} className="border-t border-slate-200"><td className="p-3"><input type="checkbox" aria-label={`Chọn biên bản ${row.number}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} /></td><td className="p-3">{index + 1}</td><td className="p-3">Mối hàn ray và thí nghiệm siêu âm</td><td className="p-3">mối</td><td className="p-3">{row.count}</td><td className="p-3 font-semibold">{row.number}</td><td className="p-3">{row.date.split("-").reverse().join("/")}</td><td className="p-3">{row.route}</td><td className="p-3">{row.range}</td></tr>)}</tbody></table>{loading ? <p className="p-5 text-sm text-slate-500">Đang tải biên bản…</p> : !error && rows.length === 0 ? <p className="p-5 text-sm text-slate-500">Chưa có biên bản siêu âm đã nghiệm thu.</p> : null}</div>
  </div>;
}
