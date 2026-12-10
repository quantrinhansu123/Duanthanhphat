"use client";

import { useEffect, useMemo, useState } from "react";
import { loadSplitRecords, type SplitRecordSummary } from "@/lib/weldQualityClient";

type Summary = { id: string; number: string; date: string; route: string; range: string; count: number };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

function summarize(ticket: SplitRecordSummary): Summary {
  const fallbackNumber = /\d+/.exec(ticket.so_phieu)?.[0];
  return ticket.summary ?? {
    id: ticket.id,
    number: fallbackNumber ? `${fallbackNumber.padStart(3, "0")}-FBW/BBNTCV` : ticket.so_phieu,
    date: String(ticket.ngay_nghiem_thu).slice(0, 10),
    route: "—",
    range: "Chưa đủ lý trình",
    count: ticket.dat,
  };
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
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bảng tổng hợp nghiệm thu</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:14px "Times New Roman",serif;color:#000}header{display:grid;grid-template-columns:25mm 1fr 1fr;align-items:center;text-align:center;margin-bottom:8mm}.logo{width:20mm;height:20mm;object-fit:contain}.nation{font-weight:bold;font-size:12px}.motto{font-weight:bold;font-size:12px;border-bottom:1px solid;padding-bottom:3px}.title{font-weight:bold;font-size:16px;text-align:center;margin:5mm 0}.project{text-align:center;margin-bottom:4mm}table{width:100%;table-layout:fixed;border-collapse:collapse}th,td{border:1px solid #000;padding:5px 4px;text-align:center;vertical-align:middle;white-space:normal;overflow-wrap:anywhere;word-break:normal;line-height:1.2}th{font-weight:bold}th:nth-child(1){width:5%}th:nth-child(2){width:20%}th:nth-child(3){width:7%}th:nth-child(4){width:9%}th:nth-child(5){width:14%}th:nth-child(6){width:12%}th:nth-child(7){width:9%}th:nth-child(8){width:24%}td:nth-child(2){white-space:normal;overflow-wrap:anywhere}td:last-child{white-space:normal;overflow-wrap:anywhere}@media print{tr{break-inside:avoid}}</style></head><body><header><img class="logo" src="${window.location.origin}/logo.png"><div class="nation">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM<br><span class="motto">Độc lập - Tự do - Hạnh phúc</span></div><div><b>CÔNG TY CỔ PHẦN<br>THÀNH PHÁT</b></div></header><div class="title">BẢNG TỔNG HỢP KHỐI LƯỢNG NGHIỆM THU</div><div class="project">Dự án: ${escapeHtml(projectName || "")}</div><table><thead><tr><th>STT</th><th>Đối tượng nghiệm thu</th><th>Đơn vị</th><th>Khối lượng</th><th>MHBB</th><th>Ngày nghiệm thu</th><th>Tuyến</th><th>Lý trình nghiệm thu</th></tr></thead><tbody>${rowsHtml}</tbody></table><script>window.onload=()=>{const image=document.querySelector('.logo');if(image.complete)window.print();else image.onload=()=>window.print()}</script></body></html>`);
    printWindow.document.close();
  }
  return <div className="space-y-4">
    <div className="space-y-3"><div><h2 className="text-lg font-bold text-slate-900">Tổng hợp nghiệm thu</h2><p className="text-sm text-slate-600">Chọn biên bản siêu âm đã nghiệm thu để lập danh sách tổng hợp.</p></div></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="overflow-x-auto rounded-lg border border-slate-200"><div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white p-3"><span className="mr-auto text-sm font-semibold">Đã chọn {chosen.length} biên bản · {chosen.reduce((sum, row) => sum + row.count, 0)} mối</span><button type="button" onClick={() => void exportExcel()} disabled={chosen.length === 0} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">Tải Excel</button><button type="button" onClick={printSelected} disabled={chosen.length === 0} className="rounded-md bg-slate-800 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">In bảng</button></div><table className="w-full min-w-[900px] text-sm"><thead className="bg-slate-100 text-left"><tr><th className="p-3"><input type="checkbox" aria-label="Chọn tất cả biên bản" checked={rows.length > 0 && selected.size === rows.length} onChange={(event) => setSelected(event.target.checked ? new Set(rows.map((row) => row.id)) : new Set())} /></th>{["STT", "Đối tượng nghiệm thu", "Đơn vị", "Khối lượng", "MHBB", "Ngày nghiệm thu", "Tuyến", "Lý trình nghiệm thu"].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id} className="border-t border-slate-200"><td className="p-3"><input type="checkbox" aria-label={`Chọn biên bản ${row.number}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} /></td><td className="p-3">{index + 1}</td><td className="p-3">Mối hàn ray và thí nghiệm siêu âm</td><td className="p-3">mối</td><td className="p-3">{row.count}</td><td className="p-3 font-semibold">{row.number}</td><td className="p-3">{row.date.split("-").reverse().join("/")}</td><td className="p-3">{row.route}</td><td className="p-3">{row.range}</td></tr>)}</tbody></table>{loading ? <p className="p-5 text-sm text-slate-500">Đang tải biên bản…</p> : !error && rows.length === 0 ? <p className="p-5 text-sm text-slate-500">Chưa có biên bản siêu âm đã nghiệm thu.</p> : null}</div>
  </div>;
}
