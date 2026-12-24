"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import ComboInput from "@/components/ComboInput";
import { loadRfiDetail, reloadRecordSet, reviseRecord, saveRfiPrintInfo, type RecordSet, type RfiSummary, type RfiWeld } from "@/lib/weldQualityClient";
import WeldAcceptanceRecordPages, { acceptancePrintCss, Ed, EdViDate, ultrasoundAcceptancePrintDate, type RecordEditor, type RecordKind } from "@/components/WeldAcceptanceRecordPages";
import { exportPagesPdf, isTouchDevice, printOrPdfAcceptance } from "@/lib/pdfExport";
import { fieldWeldCode, parseCoordinateCode, replacePrintedSystemWeldCodes } from "@/lib/weldCode";
import { ACCEPTANCE_TECHNICIAN, SITE_COMMANDER, RFI_PRINT_SAVED_KEYS, rfiScope, SIGNER_KEYS, BBNTCV_SIGNER_KEYS, SIGNER_PARTIES, loadSignerDefaults, saveSignerDefaults } from "@/lib/weldAcceptance";
import { loadPersonnelPickerRows } from "@/lib/personnelCertificatesDb";
import { loadJournalMachineOptions } from "@/lib/machineRunSchedulesDb";
import { loadRfiSignatures, saveRfiSignature, uploadSignatureImage, type SignatureKey, type SignatureStore } from "@/lib/rfiSignatures";

export type DocKind = "rfi" | "hoan-thanh" | "phu-luc" | "giai-doan";

type View = { kind: DocKind; rfi?: { rfi: RfiSummary; welds: RfiWeld[]; projectName: string }; record?: RecordSet };

const TITLES: Record<DocKind, string> = {
  rfi: "PHIẾU YÊU CẦU NGHIỆM THU (RFI)",
  "phu-luc": "BIÊN BẢN NGHIỆM THU MỐI HÀN CHẢY GIÁP MÉP",
  "giai-doan": "BIÊN BẢN NGHIỆM THU CÔNG VIỆC XÂY DỰNG",
  "hoan-thanh": "BIÊN BẢN NGHIỆM THU HOÀN THÀNH GIAI ĐOẠN THI CÔNG",
};
const css = `/* Ô sửa trực tiếp trên mẫu: viền gợi ý chỉ có trên màn hình. */
.weld-rfi .ed-field { outline: none; cursor: text; border-bottom: 1px dashed #60a5fa; background: rgba(96, 165, 250, 0.10); min-width: 1.5em; }
.weld-rfi .ed-field:focus { background: #fef9c3; }
.weld-rfi .ed-field:empty::before { content: attr(data-ph); }
.weld-rfi .ed-block { display: block; white-space: pre-wrap; min-height: 1.4em; }
@media print {
  .weld-rfi .ed-field { border-bottom: 0 !important; background: none !important; }
  .weld-rfi .sig-empty { display: none !important; }
  /* Khối chữ ký và ô Tư vấn giám sát không bị cắt đôi giữa hai trang. */
  .weld-rfi .rfi-sign { break-inside: avoid; page-break-inside: avoid; }
  body * { visibility: hidden !important; }
  #weld-doc-print, #weld-doc-print * { visibility: visible !important; }
  #weld-doc-print { position: absolute; left: 0; top: 0; width: 100%; padding: 0; background: #fff; }
  .weld-doc-actions { display: none !important; }
  #weld-doc-print table { page-break-inside: auto; } #weld-doc-print tr { page-break-inside: avoid; }
  #weld-doc-print thead { display: table-header-group; }
  /* Phiếu YCNT 1 trang: lề trang = 0 để trình duyệt tự bỏ đầu trang / cuối trang (ngày giờ, tiêu đề); lề thật đặt bằng padding. */
  @page { size: A4; margin: 0; }
  #weld-doc-print { box-sizing: border-box; padding: 15mm 10mm 10mm 20mm !important; max-width: none !important; }
}`;

const LOAI: Record<DocKind, string> = { rfi: "", "hoan-thanh": "Hoàn thành công việc", "phu-luc": "Phụ lục công việc", "giai-doan": "Giai đoạn xây dựng" };

/** Thông tin / thời gian trên mẫu — sửa được ở bản xem trước (để trống = tự lấy từ dữ liệu đã chốt). */
const PRINT_INFO_KEYS: string[] = ["ngay_nghiem_thu", "gio_bat_dau", "gio_ket_thuc", "ca_han", "bien_phap", "tuyen", "ten_tho_han", "id_tho_han", "may_han", "goong", "kmFrom", "kmTo", "so_bb", "ngay_ky_tvgs", "ngay_ky_ntc", "ngay_ky_ntp", ...SIGNER_KEYS, ...BBNTCV_SIGNER_KEYS];

/** Mục 5 (a–g) của BB nghiệm thu hoàn thành: nhập tay, lưu qua bản sửa đổi thông tin in. */
const FREE_TEXT_FIELDS: [string, string][] = [
  ["tai_lieu_can_cu", "a) Các tài liệu căn cứ nghiệm thu"],
  ["danh_gia_chat_luong", "b) Đánh giá chất lượng công trình so với thiết kế được phê duyệt"],
  ["dieu_chinh", "c) Những điều chỉnh, thay đổi bổ sung trong quá trình thi công"],
  ["so_voi_thiet_ke", "d) Chất lượng hạng mục — so với thiết kế, chỉ dẫn kỹ thuật"],
  ["so_voi_hop_dong", "d) Chất lượng hạng mục — so với hợp đồng"],
  ["ket_qua_thi_nghiem", "e) Kết quả thí nghiệm, kiểm tra, kiểm định, chạy thử"],
  ["tuan_thu_phccc", "f) Tuân thủ quy định phòng cháy chữa cháy, bảo vệ môi trường"],
  ["y_kien_khac", "g) Các ý kiến khác (nếu có)"],
];

const flagOn = (v: unknown) => v === true || v === "1" || v === "true";

/** Nội dung in của phiếu YCNT: bản đã lưu theo phiếu > bản nháp trên máy > nhớ theo loại HH/SA. Dùng cho cả xem từng phiếu và in hàng loạt. */
export function initialRfiOverrides(r: { rfi: RfiSummary; projectName: string }): RfiOverrides {
  const rfiKey = `rfi-print:${r.rfi.id}`;
    const info = (r.rfi.thong_tin ?? {}) as Record<string, unknown>;
    const scopeKey = rfiPrintScopeKey(info);
    let local: RfiOverrides = {}, remembered: RfiOverrides = {}, legacy: RfiOverrides = {};
    try { local = JSON.parse(window.localStorage.getItem(rfiKey) ?? "{}") as RfiOverrides; } catch { /* bỏ qua */ }
    try { remembered = JSON.parse(window.localStorage.getItem(rfiPrintDefaultsKey(scopeKey)) ?? "{}") as RfiOverrides; } catch { /* bỏ qua */ }
    try { legacy = JSON.parse(window.localStorage.getItem(RFI_PRINT_DEFAULTS) ?? "{}") as RfiOverrides; } catch { /* bỏ qua */ }
    const saved: RfiOverrides = {};
    const localOverrides: RfiOverrides = {};
    for (const key of RFI_PRINT_SAVED_KEYS) {
      const value = r.rfi.thong_tin?.[`in_${key}`];
      if (value) saved[key] = value;
      const draft = local?.[key];
      if (typeof draft === "string") localOverrides[key] = draft;
    }
    // Mục 1 chứa danh sách mối của từng phiếu, không dùng lại làm mặc định chung.
    const doiTuong = [saved.doi_tuong, localOverrides.doi_tuong]
      .map((value) => normalizeUltrasoundTitle(value))
      .find((value) => doiTuongFitsScope(value, info));
    const tvgsName = saved.nguoi_nhan || localOverrides.nguoi_nhan || (/phú quốc/i.test(r.projectName) ? "Trần Văn Thanh" : "");
    const kinhGuiRaw = sanitizeKinhGui(saved.kinh_gui ?? localOverrides.kinh_gui, tvgsName);
    // Kính gửi chỉ giữ tổ chức — bỏ tên người nhận nếu bản cũ còn gắn sau dòng TVGS.
    const kinhGui = kinhGuiRaw
      ? stripTvgsPersonName(kinhGuiRaw.split("\n").map((line) => line.replace(/^-\s*/, "").trim()).filter(Boolean), tvgsName)
        .map((line) => `- ${line}`).join("\n")
      : "";
    const merged: RfiOverrides = {
      noi_dung: remembered?.noi_dung || legacy?.noi_dung,
      ...localOverrides,
      ...saved,
      ...(doiTuong ? { doi_tuong: doiTuong } : { doi_tuong: "" }),
      ...(kinhGui ? { kinh_gui: kinhGui } : { kinh_gui: "" }),
    };
    // Để trống = dùng nội dung tự sinh theo loại phiếu (không giữ bản HH lệch loại).
    if (!doiTuong) delete merged.doi_tuong;
    if (!kinhGui) delete merged.kinh_gui;
    return merged;
}

export default function WeldAcceptanceDocument({ view, onClose, onEditRfi, loadInviteCodes }: {
  view: View;
  onClose: () => void;
  loadInviteCodes?: () => Promise<Pick<RfiWeld, "moi_han_id" | "ma_hien_truong">[]>;
  /** Mở form sửa phiếu YCNT (chỉ khi xem RFI). */
  onEditRfi?: (rfi: RfiSummary) => void;
}) {
  const { kind } = view;
  const [record, setRecord] = useState(view.record);
  const ultrasoundPrintDate = ultrasoundAcceptancePrintDate(record);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({ dia_diem: "", thanh_phan: "", ly_do: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [updatedCodes, setUpdatedCodes] = useState<Map<string, string | null | undefined>>();
  const [codeStatus, setCodeStatus] = useState("");
  const [signatures, setSignatures] = useState<SignatureStore>({});
  // Hai bản in phiếu YCNT: có chữ ký dán sẵn (phát hành ngay) / không dán chữ ký (in ra ký trực tiếp).
  const [withSignatures, setWithSignatures] = useState(true);
  const [sigOpen, setSigOpen] = useState(false);
  const [pickers, setPickers] = useState<{ people: { name: string; code: string }[]; machines: string[] }>({ people: [], machines: [] });
  const [sigError, setSigError] = useState("");
  const [sigLoadError, setSigLoadError] = useState("");
  const [sigLinks, setSigLinks] = useState<Partial<Record<SignatureKey, string>>>({});
  // Sửa nội dung in của phiếu YCNT ngay trên bản xem trước (lưu theo phiếu trên máy này; để trống = tự lấy).
  const rfiKey = view.rfi ? `rfi-print:${view.rfi.rfi.id}` : "";
  const [rfiEditOpen, setRfiEditOpen] = useState(false);
  const [printSaved, setPrintSaved] = useState("");
  const printSaveTimer = useRef<number | null>(null);
  // Ưu tiên: nội dung đã lưu theo phiếu (dùng chung mọi máy) > bản nháp trên máy > nhớ theo loại HH/SA (không lẫn nhau).
  const [rfiOverrides, setRfiOverrides] = useState<RfiOverrides>(() => (view.rfi ? initialRfiOverrides(view.rfi) : {}));
  function persistOverrides(next: RfiOverrides, immediate = false) {
    try { window.localStorage.setItem(rfiKey, JSON.stringify(next)); } catch { /* bỏ qua khi không lưu được */ }
    // Chỉ nhớ nội dung tại vị trí theo loại phiếu.
    try {
      const scopeKey = rfiPrintScopeKey((view.rfi?.rfi.thong_tin ?? {}) as Record<string, unknown>);
      window.localStorage.setItem(rfiPrintDefaultsKey(scopeKey), JSON.stringify({ noi_dung: next.noi_dung ?? "" }));
    } catch { /* bỏ qua */ }
    if (printSaveTimer.current) window.clearTimeout(printSaveTimer.current);
    setPrintSaved("Đang lưu…");
    printSaveTimer.current = window.setTimeout(() => {
      const values = Object.fromEntries(RFI_PRINT_SAVED_KEYS.map((k) => [k, next[k] ?? ""]));
      saveRfiPrintInfo(view.rfi!.rfi.id, values).then(() => setPrintSaved("Đã lưu cho phiếu này")).catch(() => setPrintSaved("Chưa lưu được lên máy chủ (vẫn nhớ trên máy này)"));
    }, immediate ? 0 : 700);
  }
  // Giữ bản mới nhất trong ref: nhiều ô sửa liên tiếp (chưa kịp vẽ lại) không ghi đè nhau bằng trạng thái cũ.
  const overridesRef = useRef(rfiOverrides);
  function setOverride(key: keyof RfiOverrides, value: string) {
    const next = { ...overridesRef.current, [key]: value };
    overridesRef.current = next;
    setRfiOverrides(next);
    persistOverrides(next);
  }
  function resetOverrides() {
    overridesRef.current = {};
    setRfiOverrides({});
    persistOverrides({});
    try { window.localStorage.removeItem(rfiKey); } catch { /* bỏ qua */ }
  }

  function printVersion(signed: boolean) {
    flushSync(() => setWithSignatures(signed));
    // Điện thoại: window.print() không ra bản in A4 đúng → xuất thẳng file PDF A4 như trên máy tính.
    if (isTouchDevice()) { void downloadPdf(); return; }
    window.print();
  }

  async function downloadPdf() {
    const src = document.getElementById("weld-doc-print");
    if (!src) return;
    setBusy(true);
    try {
      await exportPagesPdf([src], view.rfi?.rfi.so_phieu ?? "Phieu-YCNT", "width:794px;max-width:none;box-sizing:border-box;padding:15mm 10mm 10mm 20mm");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được PDF.");
    } finally { setBusy(false); }
  }

  async function printAcceptance() {
    setBusy(true);
    try { await printOrPdfAcceptance(TITLES[kind]); }
    catch (e) { setError(e instanceof Error ? e.message : "Không xuất được PDF."); }
    finally { setBusy(false); }
  }

  async function changeSignatureLink(key: SignatureKey, url: string) {
    setSigError(""); setBusy(true);
    try {
      setSignatures(await saveRfiSignature(key, url));
      setSigLinks((cur) => ({ ...cur, [key]: "" }));
    } catch (e) { setSigError(e instanceof Error ? e.message : "Không lưu được link."); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!editing || kind === "rfi") return;
    let live = true;
    void Promise.all([loadPersonnelPickerRows().catch(() => []), loadJournalMachineOptions().catch(() => [])]).then(([people, machines]) => {
      if (!live) return;
      setPickers({
        people: people.filter((p) => (p.trang_thai || "Hoạt động") !== "Khóa").map((p) => ({ name: p.ho_ten, code: p.ma_nhan_su ?? "" })),
        machines: [...new Set(machines.map((m) => m.name?.trim() || m.code).filter(Boolean))],
      });
    });
    return () => { live = false; };
  }, [editing, kind]);
  const hoSo = record?.ho_so.find((h) => h.loai === LOAI[kind]);
  const revisions = (record?.sua_doi ?? []).filter((r) => r.ho_so_id === hoSo?.id);
  const latest = revisions[revisions.length - 1];

  useEffect(() => {
    if (kind === "rfi") loadRfiSignatures().then((v) => { setSignatures(v); setSigLoadError(""); }).catch((e) => setSigLoadError(e instanceof Error ? e.message : "Không tải được chữ ký"));
  }, [kind]);

  async function changeSignature(key: SignatureKey, file: File | null) {
    setSigError(""); setBusy(true);
    try {
      setSignatures(await saveRfiSignature(key, file ? await uploadSignatureImage(file) : null));
    } catch (e) { setSigError(e instanceof Error ? e.message : "Không lưu được chữ ký."); } finally { setBusy(false); }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function saveRevision() {
    if (!hoSo || !record) return;
    setBusy(true); setError("");
    try {
      const { ly_do, ...thongTin } = form;
      saveSignerDefaults(thongTin); // nhớ người ký cho các lần in sau
      await reviseRecord(hoSo.id, thongTin, ly_do.trim() || "Cập nhật nội dung nhập tay");
      setRecord(await reloadRecordSet(record));
      setEditing(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Không lưu được bản sửa đổi."); } finally { setBusy(false); }
  }

  async function refreshCodes() {
    setBusy(true);
    setCodeStatus("Đang cập nhật mã hiện trường…");
    try {
      if (view.rfi) {
        const welds = loadInviteCodes ? await loadInviteCodes() : (await loadRfiDetail(view.rfi.rfi.id)).welds;
        setUpdatedCodes(new Map(welds.map((weld) => [weld.moi_han_id, weld.ma_hien_truong])));
      } else if (record) {
        setRecord(await reloadRecordSet(record));
      }
      setCodeStatus("Đã cập nhật mã hiện trường.");
    } catch {
      setCodeStatus("Không cập nhật được mã hiện trường. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${kind === "rfi" ? "" : "acceptance-print-root"} fixed inset-0 z-[100] overflow-auto bg-slate-900/70 p-3 sm:p-4`} role="dialog" aria-modal="true" aria-label={TITLES[kind]}>
      <style>{kind === "rfi" ? css : acceptancePrintCss}</style>
      <div className="weld-doc-actions sticky top-0 z-[110] mx-auto mb-3 flex max-w-3xl flex-nowrap items-center justify-end-safe gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
        {(view.rfi || record) && <button type="button" disabled={busy} onClick={() => void refreshCodes()} className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold disabled:opacity-50">Cập nhật mã hiện trường</button>}
        {kind === "rfi" && view.rfi && onEditRfi ? (
          <button type="button" onClick={() => onEditRfi(view.rfi!.rfi)} className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
            Sửa phiếu
          </button>
        ) : null}
        {kind === "rfi" && view.rfi ? (
          <button type="button" onClick={() => setRfiEditOpen((v) => !v)} className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">Sửa nội dung in</button>
        ) : null}
        {kind === "rfi" ? (
          <button type="button" onClick={() => setSigOpen((v) => !v)} className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">Chữ ký</button>
        ) : null}
        {hoSo && (
          <button type="button" onClick={() => { setForm({ dia_diem: String(latest?.thong_tin.dia_diem ?? ((record?.dot.thong_tin as Record<string, string> | undefined)?.dia_diem ?? "")), thanh_phan: String(latest?.thong_tin.thanh_phan ?? ((record?.dot.thong_tin as Record<string, string> | undefined)?.thanh_phan ?? "")), ...Object.fromEntries(FREE_TEXT_FIELDS.map(([k]) => [k, String(latest?.thong_tin[k] ?? "")])), ...Object.fromEntries(PRINT_INFO_KEYS.map((k) => {
            const saved = latest?.thong_tin[k];
            if (saved) return [k, String(saved)];
            if (k === "ngay_nghiem_thu") return [k, String(record?.dot.ngay_nghiem_thu ?? "").slice(0, 10)];
            return [k, String(loadSignerDefaults()[k] ?? "")];
          })), ly_do: "" }); setEditing((v) => !v); }}
            className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">Sửa thông tin in</button>
        )}
        {kind === "rfi" ? (
          <>
            <button type="button" disabled={busy} onClick={() => printVersion(true)} title="Chữ ký nhà thầu chính / phụ đã dán sẵn trên phiếu — dùng để phát hành ngay" className="h-9 whitespace-nowrap rounded-lg bg-[#0047AB] px-3 text-[13px] font-semibold text-white cursor-pointer hover:bg-[#00388A]">In có chữ ký</button>
            <button type="button" disabled={busy} onClick={() => printVersion(false)} title="Không dán chữ ký — in ra để ký trực tiếp" className="h-9 whitespace-nowrap rounded-lg border border-[#0047AB] bg-white px-3 text-[13px] font-semibold text-[#0047AB] cursor-pointer hover:bg-blue-50">In ký tay</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => void printAcceptance()} className="h-9 whitespace-nowrap rounded-lg bg-[#0047AB] disabled:opacity-50 px-3 text-[13px] font-semibold text-white cursor-pointer hover:bg-[#00388A]">In / Lưu PDF</button>
        )}
        <button type="button" onClick={onClose} className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-100 px-3 text-[13px] font-semibold text-slate-900 cursor-pointer hover:bg-slate-200">Thoát</button>
      </div>
      {codeStatus && <p role="status" className="weld-doc-actions mx-auto mb-3 max-w-3xl rounded-lg bg-white p-2 text-sm">{codeStatus}</p>}
      {kind === "rfi" && sigLoadError && (
        <p role="alert" className="weld-doc-actions mx-auto mb-3 max-w-3xl rounded-lg bg-red-50 p-2 text-sm text-red-700">Không tải được chữ ký đã lưu: {sigLoadError}</p>
      )}
      {kind === "rfi" && view.rfi && rfiEditOpen && (
        <div className="weld-doc-actions mx-auto mb-3 max-w-3xl space-y-2 rounded-xl bg-white p-4 text-sm">
          <p className="text-xs text-slate-600">Sửa giá trị trên phiếu trước khi in. Để trống = tự lấy theo dữ liệu. Nội dung sửa được lưu vào hệ thống theo phiếu, dùng lâu dài trên mọi máy.</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {RFI_OVERRIDE_FIELDS.map(([key, label, type, placeholder]) => (
              <label key={key} className={`block text-xs font-semibold text-slate-700 ${type === "textarea" ? "sm:col-span-3" : ""}`}>{label}
                {type === "textarea"
                  ? <textarea rows={2} placeholder={placeholder} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm font-normal" value={rfiOverrides[key] ?? ""} onChange={(e) => setOverride(key, e.target.value)} />
                  : <input type={type} placeholder={placeholder} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={rfiOverrides[key] ?? ""} onChange={(e) => setOverride(key, e.target.value)} />}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => persistOverrides(rfiOverrides, true)} className="h-9 rounded-lg bg-[#0047AB] px-4 text-xs font-semibold text-white cursor-pointer hover:bg-[#00388A]">Lưu</button>
            <button type="button" onClick={resetOverrides} className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold cursor-pointer hover:bg-slate-50">Về mặc định</button>
            {printSaved && <span className="text-xs text-slate-500">{printSaved}</span>}
          </div>
        </div>
      )}
      {kind === "rfi" && sigOpen && (
        <div className="weld-doc-actions mx-auto mb-3 max-w-3xl space-y-2 rounded-xl bg-white p-4 text-sm">
          <p className="text-xs text-slate-600">Chữ ký hiện trên phiếu của dự án Phú Quốc. Chọn ảnh PNG/JPG (nền trắng); ảnh được tải lên Cloudinary một lần và lưu lại để mọi máy dùng chung, không cần tải lại.</p>
          {(["chi-huy-truong", "nha-thau-phu", "gach-trang-tri"] as SignatureKey[]).map((key) => (
            <div key={key} className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2">
              <span className="w-44 font-semibold">{SIG_LABELS[key]}</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {signatures[key] ? <img src={signatures[key]} alt="" className="h-10 max-w-[8rem] object-contain" /> : <span className="text-xs text-slate-500">Chưa có</span>}
              <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">
                {signatures[key] ? "Đổi ảnh" : "Tải ảnh lên"}
                <input type="file" accept="image/png,image/jpeg" disabled={busy} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void changeSignature(key, f); }} />
              </label>
              {signatures[key] && <button type="button" disabled={busy} onClick={() => void changeSignature(key, null)} className="text-xs font-semibold text-rose-600 cursor-pointer">Xóa</button>}
              <div className="flex w-full gap-2">
                <input type="url" inputMode="url" placeholder="Hoặc dán link ảnh (https://…)" value={sigLinks[key] ?? ""} onChange={(e) => setSigLinks((cur) => ({ ...cur, [key]: e.target.value }))}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-xs" />
                <button type="button" disabled={busy || !(sigLinks[key] ?? "").trim()} onClick={() => void changeSignatureLink(key, (sigLinks[key] ?? "").trim())}
                  className="h-9 rounded-lg bg-[#0047AB] px-3 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer">Lưu link</button>
              </div>
            </div>
          ))}
          {sigError && <p role="alert" className="text-red-600">{sigError}</p>}
        </div>
      )}
      {editing && (
        <div className="weld-doc-actions mx-auto mb-3 max-w-3xl space-y-2 rounded-xl bg-white p-4 text-sm">
          <p className="text-xs text-slate-600">Sửa địa điểm, thành phần tham dự, thông tin và thời gian trên mẫu, và các mục nhập tay (BB hoàn thành). Số đo và danh sách mối đã chốt không thay đổi; bản sửa đổi được lưu kèm lý do và người sửa.</p>
          <input className="h-9 w-full rounded-lg border border-slate-300 px-2" placeholder="Địa điểm" value={form.dia_diem} onChange={(e) => setForm({ ...form, dia_diem: e.target.value })} />
          <input className="h-9 w-full rounded-lg border border-slate-300 px-2" placeholder="Thành phần tham dự" value={form.thanh_phan} onChange={(e) => setForm({ ...form, thanh_phan: e.target.value })} />
          {kind !== "rfi" && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Thông tin và thời gian trên mẫu</p>
              <p className="text-xs text-slate-500">Chọn hoặc nhập để in lên mẫu; để trống thì mẫu tự lấy theo dữ liệu mối hàn / Nhật ký hàn.</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-700">Ngày nghiệm thu
                  <input type="date" className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" readOnly={Boolean(ultrasoundPrintDate)} value={ultrasoundPrintDate || form.ngay_nghiem_thu || ""} onChange={(e) => setForm({ ...form, ngay_nghiem_thu: e.target.value })} />
                </label>
                {kind !== "phu-luc" && (<>
                  <label className="block text-xs font-semibold text-slate-700">Bắt đầu (giờ)
                    <input type="time" className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.gio_bat_dau ?? ""} onChange={(e) => setForm({ ...form, gio_bat_dau: e.target.value })} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Kết thúc (giờ)
                    <input type="time" className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.gio_ket_thuc ?? ""} onChange={(e) => setForm({ ...form, gio_ket_thuc: e.target.value })} />
                  </label>
                </>)}
              </div>
              {kind === "giai-doan" && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 sm:max-w-xs">Số biên bản (để trống = tự đặt FBW/số RFI/BBNTCV)
                    <input className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" placeholder="020-FBW/BBNTCV" value={form.so_bb ?? ""} onChange={(e) => setForm({ ...form, so_bb: e.target.value })} />
                  </label>
                  <p className="text-xs font-semibold text-slate-700">Người ký BBNTCV <span className="font-normal text-slate-500">— khác Phụ lục; nhớ cho các lần in sau, đổi khi cần.</span></p>
                  {SIGNER_PARTIES.map(([party, label]) => (
                    <div key={party} className="rounded-lg border border-slate-200 bg-white p-2">
                      <p className="mb-1 text-xs font-semibold text-slate-600">{label}</p>
                      {[1, 2].map((i) => (
                        <div key={i} className="mb-1 grid gap-2 sm:grid-cols-2">
                          <input aria-label={`BBNTCV ${label} người ${i}: họ tên`} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" placeholder={`Ông (người ${i})`} readOnly={party === "ntc" && i === 1} value={party === "ntc" && i === 1 ? ACCEPTANCE_TECHNICIAN.ten : form[`bbntcv_nguoi_${party}_${i}_ten`] ?? ""} onChange={(e) => setForm({ ...form, [`bbntcv_nguoi_${party}_${i}_ten`]: e.target.value })} />
                          <input aria-label={`BBNTCV ${label} người ${i}: chức vụ`} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" placeholder="Chức vụ" readOnly={party === "ntc" && i === 1} value={party === "ntc" && i === 1 ? ACCEPTANCE_TECHNICIAN.chucVu : form[`bbntcv_nguoi_${party}_${i}_cv`] ?? ""} onChange={(e) => setForm({ ...form, [`bbntcv_nguoi_${party}_${i}_cv`]: e.target.value })} />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              {kind === "phu-luc" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700">Ca hàn
                    <select className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.ca_han ?? ""} onChange={(e) => setForm({ ...form, ca_han: e.target.value })}>
                      <option value="">Tự động theo nhật ký</option><option value="ngay">Ngày</option><option value="dem">Đêm</option><option value="ngay-dem">Ngày và đêm</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Biện pháp hàn
                    <select className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.bien_phap ?? ""} onChange={(e) => setForm({ ...form, bien_phap: e.target.value })}>
                      <option value="">Tự động theo máy</option><option value="co-dinh">Hàn cố định</option><option value="di-dong">Hàn di động</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Tuyến
                    <select className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.tuyen ?? ""} onChange={(e) => setForm({ ...form, tuyen: e.target.value })}>
                      <option value="">Tự động theo mã mối hàn</option><option value="thuong">Tuyến thượng</option><option value="ha">Tuyến hạ</option><option value="ca-hai">Tuyến thượng và tuyến hạ</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Goòng phẳng
                    <input className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" placeholder="KPS25-L8" value={form.goong ?? ""} onChange={(e) => setForm({ ...form, goong: e.target.value })} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Tên thợ hàn (chọn từ Nhân sự hoặc nhập)
                    <ComboInput className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.ten_tho_han ?? ""} options={pickers.people.map((p) => ({ value: p.name, hint: p.code }))}
                      onChange={(name, match) => setForm((cur) => ({ ...cur, ten_tho_han: name, ...(match?.hint ? { id_tho_han: match.hint } : {}) }))} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">ID thợ hàn
                    <input className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.id_tho_han ?? ""} onChange={(e) => setForm({ ...form, id_tho_han: e.target.value })} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Máy hàn (chọn từ danh sách hoặc nhập)
                    <ComboInput className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form.may_han ?? ""} options={pickers.machines.map((m) => ({ value: m }))} onChange={(v) => setForm((cur) => ({ ...cur, may_han: v }))} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Vị trí: Km đầu
                    <input className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" placeholder="3+862.74" value={form.kmFrom ?? ""} onChange={(e) => setForm({ ...form, kmFrom: e.target.value })} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Vị trí: Km cuối
                    <input className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" placeholder="4+087.42" value={form.kmTo ?? ""} onChange={(e) => setForm({ ...form, kmTo: e.target.value })} />
                  </label>
                  <p className="text-xs font-semibold text-slate-700 sm:col-span-2">Khung chữ ký cuối phụ lục <span className="font-normal text-slate-500">— để trống ngày = lấy ngày nghiệm thu ở trên.</span></p>
                  {SIGNER_PARTIES.map(([party, label]) => (
                    <div key={party} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:col-span-2 sm:grid-cols-2">
                      <label className="block text-xs font-semibold text-slate-600">{label}: họ và tên
                        <input className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" value={form[`nguoi_${party}_1_ten`] ?? ""} onChange={(e) => setForm({ ...form, [`nguoi_${party}_1_ten`]: e.target.value })} />
                      </label>
                      <label className="block text-xs font-semibold text-slate-600">{label}: ngày
                        <input type="date" className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-sm font-normal" readOnly={Boolean(ultrasoundPrintDate)} value={ultrasoundPrintDate || form[`ngay_ky_${party}`] || ""} onChange={(e) => setForm({ ...form, [`ngay_ky_${party}`]: e.target.value })} />
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {kind === "hoan-thanh" && FREE_TEXT_FIELDS.map(([key, label]) => (
            <label key={key} className="block text-xs font-semibold text-slate-700">{label}
              <textarea rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm font-normal" value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </label>
          ))}
          <input className="h-9 w-full rounded-lg border border-slate-300 px-2" placeholder="Lý do sửa đổi (không bắt buộc)" value={form.ly_do} onChange={(e) => setForm({ ...form, ly_do: e.target.value })} />
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <button type="button" disabled={busy} onClick={() => void saveRevision()} className="h-9 rounded-lg bg-[#0047AB] px-4 font-semibold text-white disabled:opacity-50 cursor-pointer">Lưu bản sửa đổi</button>
        </div>
      )}
      {kind === "rfi" && view.rfi ? <RfiForm {...view.rfi} welds={view.rfi.welds.map((weld) => updatedCodes?.has(weld.moi_han_id) ? { ...weld, ma_hien_truong: updatedCodes.get(weld.moi_han_id) } : weld)} o={rfiOverrides} editor={{ draft: {}, set: (k, v) => setOverride(k as keyof RfiOverrides, v) }} signatures={withSignatures ? signatures : { ...signatures, "chi-huy-truong": undefined, "nha-thau-phu": undefined }} /> : (
      record ? <WeldAcceptanceRecordPages record={record} kind={kind as RecordKind} /> : null)}
    </div>
  );
}

const PQ = {
  duAn: "Tuyến tàu điện đô thị đoạn 1", goiThau: "Gói thầu XL03: Cung cấp và thi công lắp đặt hệ thống ray", diaDiem: "Đặc khu Phú Quốc, Tỉnh An Giang", noiLap: "Phú Quốc",
  kinhGui: ["Ban Quản lý dự án - Công ty TNHH MTV BOT tàu điện Phú Quốc;", "Tư vấn giám sát – Công ty CP TVTK XDCT GT Miền Bắc (Tedi North)."],
  chinh: { ...SITE_COMMANDER, key: "chi-huy-truong" as SignatureKey },
  phu: { ten: "Trần Công Tiến", chucVu: "Chỉ huy trưởng", key: "nha-thau-phu" as SignatureKey },
};
const DOTS = "……………";
const SIG_LABELS: Record<SignatureKey, string> = { "chi-huy-truong": "Chữ ký Nhà thầu chính", "nha-thau-phu": "Chữ ký Nhà thầu phụ", "gach-trang-tri": "Gạch trang trí dưới tiêu đề" };

/** Khối ký của nhà thầu: chữ ký ảnh dán sẵn (chỉ có cho dự án Phú Quốc), phần còn lại để trống cho nhà thầu khác. */
function Signer({ title, org, who, ten, chucVu, signatures, party, editor }: { title: string; org: string; who?: { ten: string; chucVu: string; key: SignatureKey }; ten?: string; chucVu?: string; signatures: SignatureStore; party?: "ntp"; editor?: RecordEditor }) {
  // Ô nhập tay > mặc định của dự án (Phú Quốc) > không in.
  const name = ten?.trim() || who?.ten, role = chucVu?.trim() || who?.chucVu;
  if (editor && party) {
    // Sửa trực tiếp: luôn hiện dòng Tên / Chức vụ; khi in mà cả hai trống thì ẩn dòng (như mẫu cũ).
    return (
      <div className="text-center">
        <p className="font-bold">{title}</p>
        <p className="italic">({org})</p>
        <div className="flex h-20 items-center justify-center overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {who && signatures[who.key] && <img key={signatures[who.key]} src={signatures[who.key]} alt="" className="block h-20 w-auto max-w-full object-contain" />}
        </div>
        <p className={`italic ${!name && !role ? "sig-empty" : ""}`}><b>Tên:</b> <Ed k={`${party}_ten`} v={name ?? ""} editor={editor} ph="" />&nbsp;<b>Chức vụ:</b> <Ed k={`${party}_chuc_vu`} v={role ?? ""} editor={editor} ph="" /></p>
      </div>
    );
  }
  return (
    <div className="text-center">
      <p className="font-bold">{title}</p>
      <p className="italic">({org})</p>
      <div className="flex h-20 items-center justify-center overflow-hidden">
        {/* Kích thước cố định (không dùng % chiều cao) để ảnh luôn hiện khi in; không hiệu ứng blend. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {who && signatures[who.key] && <img key={signatures[who.key]} src={signatures[who.key]} alt="" className="block h-20 w-auto max-w-full object-contain" />}
      </div>
      {(name || role) && <p className="italic">{name && <><b>Tên:</b> {name}</>}{name && role && <>&nbsp;</>}{role && <><b>Chức vụ:</b> {role}</>}</p>}
    </div>
  );
}

const RFI_PRINT_DEFAULTS = "rfi-print-defaults";
type RfiOverrides = Partial<Record<(typeof RFI_PRINT_SAVED_KEYS)[number], string>>;

/** Khóa nhớ theo loại phiếu — HH và SA không dùng chung nội dung đối tượng. */
function rfiPrintScopeKey(info: Record<string, unknown> = {}) {
  if (info.loai_rfi === "theo-doi") return "theo-doi";
  const scope = rfiScope(info);
  if (scope.geometry && !scope.ultrasound) return "hh";
  if (scope.ultrasound && !scope.geometry) return "sa";
  if (scope.geometry && scope.ultrasound) return "ca-hai";
  return "khac";
}
function rfiPrintDefaultsKey(scopeKey: string) {
  return `${RFI_PRINT_DEFAULTS}:${scopeKey}`;
}
/** Bản in cũ ghi «Nghiệm thu siêu âm mối hàn» — phiếu SA nay in «Nghiệm thu mối hàn». */
function normalizeUltrasoundTitle(text: string | undefined) {
  return (text ?? "").replace(/Nghiệm thu siêu âm mối hàn/g, "Nghiệm thu mối hàn");
}

function refreshRfiWeldList(text: string, codes: string) {
  if (!codes) return undefined;
  let foundWeldList = false;
  const refreshedText = text.replace(
    /(^[ \t]*(?:-[ \t]*)?Nghiệm thu (?:kích thước hình học, trực quan )?mối hàn[ \t]+)((?:[\w]+-)*(?:FBW|ATW)\s*-?\s*\d[\d\s-]*\d(?:\s*,\s*(?:[\w]+-)*(?:FBW|ATW)\s*-?\s*\d[\d\s-]*\d)*)/gim,
    (_, heading: string) => {
      foundWeldList = true;
      return heading + codes;
    },
  );
  return foundWeldList ? refreshedText : undefined;
}
/** Nội dung mục 1 phải khớp loại phiếu: SA không được mang chữ hình học; HH không được mang chữ siêu âm. */
function doiTuongFitsScope(text: string | undefined, info: Record<string, unknown>) {
  const raw = (text ?? "").trim();
  if (!raw) return false;
  if (info.loai_rfi === "theo-doi") return true;
  const lower = raw.toLocaleLowerCase("vi");
  const hasGeo = /hình học|truc quan|trực quan/.test(lower);
  const hasUs = /siêu âm|sieu am/.test(lower);
  const scope = rfiScope(info);
  if (scope.ultrasound && !scope.geometry) return !hasGeo && (hasUs || /nghiệm thu mối hàn|nghiem thu moi han/.test(lower));
  if (scope.geometry && !scope.ultrasound) return hasGeo && !hasUs;
  return true;
}
/** Kính gửi phải là tổ chức; một dòng chỉ có tên người (vd Trần Văn Thanh) là sai — tên nằm ở ô Người nhận. */
function sanitizeKinhGui(text: string | undefined, nguoiNhan?: string) {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  const rows = raw.split("\n").map((line) => line.replace(/^-\s*/, "").replace(/;+\s*$/, "").trim()).filter(Boolean);
  if (!rows.length) return "";
  const looksPerson = (value: string) => {
    const v = value.trim();
    if (!v) return true;
    if (nguoiNhan?.trim() && v.localeCompare(nguoiNhan.trim(), "vi", { sensitivity: "accent" }) === 0) return true;
    if (/ban quản|công ty|tư vấn|liên danh|bot|tedi|vnr|crcc|ban qlda/i.test(v)) return false;
    return !/\d/.test(v) && v.split(/\s+/).length <= 4 && v.length < 40;
  };
  if (rows.every(looksPerson)) return "";
  return rows.map((row) => `- ${row}`).join("\n");
}
/** Bỏ tên người nhận khỏi dòng «Tư vấn giám sát» — Kính gửi chỉ giữ tổ chức. */
function stripTvgsPersonName(rows: string[], nguoiNhan?: string) {
  const who = (nguoiNhan ?? "").trim();
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const norm = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return rows.map((row) => {
    let text = row.replace(/^-\s*/, "").trim();
    if (!/tu\s*van\s*giam\s*sat/.test(norm(text))) return text;
    if (who) text = text.replace(new RegExp(`[–—\\-]\\s*${escape(who)}\\.?\\s*$`, "i"), "").trim();
    // Bản cũ mặc định «…(Tedi North) – Trần Văn Thanh».
    text = text.replace(/[–—\-]\s*Trần Văn Thanh\.?\s*$/i, "").trim();
    // Hậu tố tên người sau dấu gạch (2–4 từ, không phải công ty).
    text = text.replace(/\s*[–—-]\s*(?!công\s*ty)[\p{L}][\p{L}'’]*(?:\s+[\p{L}][\p{L}'’]*){1,3}\.?\s*$/iu, "").trim();
    return text.replace(/\s+$/u, "") || row.replace(/^-\s*/, "").trim();
  });
}
const RFI_OVERRIDE_FIELDS: [keyof RfiOverrides, string, "text" | "date" | "time" | "textarea", string][] = [
  ["so_phieu", "Số phiếu", "text", "007/PYC-HR"],
  ["ngay_lap", "Ngày lập phiếu", "date", ""],
  ["noi_lap", "Nơi lập", "text", "Phú Quốc"],
  ["ngay_nt", "Ngày nghiệm thu (mục 2)", "date", ""],
  ["gio", "Giờ nghiệm thu (mặc định 8h00)", "time", ""],
  ["ngay_nhan", "Ngày nhận (TVGS)", "date", ""],
  ["km_dau", "Lý trình", "text", "4+486.85"],
  ["noi_dung", "Nội dung tại vị trí (mục 2) — nhập một lần, tự nhớ", "text", "Giám sát thi công hàn ray"],
  ["dia_diem", "Địa điểm", "text", ""],
  ["hang_muc", "Hạng mục", "text", ""],
  ["nguoi_nhan", "Người nhận (TVGS)", "text", ""],
  ["chuc_vu_nhan", "Chức vụ người nhận", "text", "Tư vấn giám sát trưởng"],
  // 4 ô dưới: để trống thì không in dòng tương ứng ở khối ký.
  ["ntp_ten", "Nhà thầu phụ — tên", "text", ""],
  ["ntp_chuc_vu", "Nhà thầu phụ — chức vụ", "text", ""],
  ["kinh_gui", "Kính gửi (mỗi dòng một bên)", "textarea", ""],
  ["doi_tuong", "Đối tượng nghiệm thu (mỗi dòng một mục, thay toàn bộ mục 1)", "textarea", ""],
];
/** Nơi lập tự lấy từ địa điểm của phiếu: chỉ tên nơi (bỏ chữ «Địa điểm:», phần sau dấu phẩy, và đoạn lý trình/Km). */
function placeName(v?: string) {
  const p = (v ?? "").replace(/^\s*địa điểm\s*:?\s*/i, "").split(",")[0].trim();
  return /\d|lý trình/i.test(p) ? "" : p;
}

export function RfiForm({ rfi, welds, projectName, signatures, o = {}, editor, batch }: { rfi: RfiSummary; welds: RfiWeld[]; projectName: string; signatures: SignatureStore; o?: RfiOverrides; editor?: RecordEditor; batch?: boolean }) {
  const t = rfi.thong_tin ?? {}, pq = /phú quốc/i.test(projectName) ? PQ : null;
  const monitoring = t.loai_rfi === "theo-doi";
  const ultrasoundOnly = !monitoring && (() => { const sc = rfiScope(t); return sc.ultrasound && !sc.geometry; })();
  const lines = (v?: string) => (v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const [y, m, d] = (o.ngay_lap?.trim() || rfi.ngay_moi).split("-");
  const km = welds.map((w) => w.ly_trinh).filter((v): v is string => !!v)
    .flatMap((v) => { const p = /(\d+)\+(\d+(?:\.\d+)?)/.exec(v); return p ? [{ v, n: Number(p[1]) * 1000 + Number(p[2]) }] : []; })
    .sort((a, b) => a.n - b.n);
  const tvgsName = o.nguoi_nhan?.trim() || (pq ? "Trần Văn Thanh" : "");
  const benNhanRaw = sanitizeKinhGui((t.ben_nhan ?? "").replace(/;/g, "\n"), tvgsName);
  const benNhanLines = lines(benNhanRaw);
  const overrideKinhGui = sanitizeKinhGui(o.kinh_gui, tvgsName);
  const kinhGuiBase = lines(overrideKinhGui).length ? lines(overrideKinhGui) : benNhanLines.length ? benNhanLines : pq?.kinhGui ?? [DOTS];
  const kinhGui = stripTvgsPersonName(kinhGuiBase, tvgsName);
  const routes = welds.map((w) => parseCoordinateCode(w.ma_diem ?? "")?.prefix);
  const autoUpper = routes.some((r) => r === "TT" || r === "TP");
  const autoLower = routes.some((r) => r === "HT" || r === "HP");
  const hasRouteOverride = "tuyen_thuong" in t || "tuyen_ha" in t;
  const upper = hasRouteOverride ? flagOn(t.tuyen_thuong) : autoUpper;
  const lower = hasRouteOverride ? flagOn(t.tuyen_ha) : autoLower;
  const missingRoutes = welds.filter((_, i) => !routes[i]);
  const tuyen = upper && lower ? "tuyến thượng và tuyến hạ" : upper ? "tuyến thượng" : lower ? "tuyến hạ" : `tuyến ${DOTS}`;
  // Giờ nghiệm thu: chưa nhập thì gợi ý sẵn 8h00 (sửa được ở «Sửa nội dung in»).
  const gio = (o.gio?.trim() || t.gio_bat_dau || "08:00").trim();
  // Ngày nghiệm thu (mục 2) = ngày phát phiếu + 1.
  const ntIso = o.ngay_nt?.trim() || (() => {
    const next = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d) + 1));
    return !y || !m || !d || Number.isNaN(next.getTime()) ? "" : next.toISOString().slice(0, 10);
  })();
  const blankDate = { d: "……", m: "……", y: "……" };
  // Mục 1: dòng tự sinh (hoặc dòng đã sửa) dạng chữ để vừa in vừa sửa trực tiếp được.
  const codes = welds.map((w) => fieldWeldCode(null, w.ma_hien_truong) || "Chưa có mã hiện trường").join(", ");
  const doiTuongAuto: string[] = [
    ...((monitoring || t.loai_rfi === "ca-hai") ? [`${t.cong_viec === "gtus" ? "Giám sát và nghiệm thu giải toả ứng suất ray" : "Giám sát thi công hàn ray"} ${t.giam_sat?.trim() || tuyen}${t.pham_vi ? ` (${t.pham_vi})` : ""}`] : []),
    ...(!monitoring ? (() => { const s = rfiScope(t), pv = t.pham_vi ? ` (${t.pham_vi})` : "";
      return [...(s.geometry ? [`Nghiệm thu kích thước hình học, trực quan mối hàn ${codes}${pv}`] : []), ...(s.ultrasound ? [`Nghiệm thu mối hàn ${codes}${pv}`] : [])]; })() : []),
  ];
  // Chỉ dùng bản sửa khi khớp loại phiếu (SA không giữ chữ hình học từ phiếu HH).
  const savedText = normalizeUltrasoundTitle(o.doi_tuong);
  const refreshedText = monitoring ? undefined : refreshRfiWeldList(savedText, codes);
  const doiTuongSaved = refreshedText
    ?? replacePrintedSystemWeldCodes(savedText, welds.map((w) => ({ systemCode: w.ma_lich_su, fieldCode: w.ma_hien_truong })));
  const doiTuong = doiTuongFitsScope(doiTuongSaved, t)
    ? lines(doiTuongSaved).map((x) => x.replace(/^-\s*/, ""))
    : doiTuongAuto;
  const heading = "mt-3 font-bold";
  return (
    <article id={batch ? undefined : "weld-doc-print"} className="weld-rfi mx-auto max-w-3xl bg-white p-10 text-[11pt] leading-[1.55] text-black" style={{ fontFamily: "'Times New Roman', serif" }}>
      <div className="text-center font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM<br />Độc lập - Tự do - Hạnh phúc</div>
      {signatures["gach-trang-tri"] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={signatures["gach-trang-tri"]} alt="" className="mx-auto my-0.5 block h-[5.3mm] w-[55mm] max-w-full object-cover contrast-125" />
      ) : (
        <p className="text-center font-bold leading-none" style={{ fontFamily: "'Segoe UI Symbol', 'Noto Sans Symbols2', 'Times New Roman', serif" }} aria-hidden="true">
          ----------- ☙★❧ -----------
        </p>
      )}
      <p className="mt-3 text-right italic"><Ed k="noi_lap" v={o.noi_lap?.trim() || pq?.noiLap || placeName(o.dia_diem?.trim() || t.dia_diem) || ""} editor={editor} ph={DOTS} />, <EdViDate k="ngay_lap" iso={o.ngay_lap?.trim() || rfi.ngay_moi || ""} fallback={blankDate} editor={editor} /></p>
      <h2 className="mt-3 text-center font-bold">PHIẾU YÊU CẦU NGHIỆM THU</h2>
      <p className="text-center">Số: <Ed k="so_phieu" v={o.so_phieu?.trim() || `${rfi.so_phieu.replace(/^RFI-(?:HH-|SA-)?/i, "")}/PYC-HR`} editor={editor} ph={DOTS} /></p>
      <dl className="mt-3 grid grid-cols-[6rem_1fr] font-bold">
        <dt>Dự án</dt><dd className="font-normal">: {pq?.duAn ?? projectName ?? DOTS}</dd>
        <dt>Hạng mục</dt><dd className="font-normal">: <Ed k="hang_muc" v={o.hang_muc?.trim() || pq?.goiThau || ""} editor={editor} ph={DOTS} /></dd>
        <dt>Địa điểm</dt><dd className="font-normal">: <Ed k="dia_diem" v={[o.dia_diem?.trim(), t.dia_diem?.trim()].find((x) => x && !/^\s*lý trình/i.test(x)) || pq?.diaDiem || ""} editor={editor} ph={DOTS} /></dd>
      </dl>
      <div className="mt-2 flex gap-2 pl-[6rem]"><b className="shrink-0 whitespace-nowrap italic">Kính gửi:</b>
        {editor
          ? <div className="min-w-0 flex-1 font-bold"><Ed block k="kinh_gui" v={kinhGui.map((k) => `- ${k.replace(/^-\s*/, "")}`).join("\n")} editor={editor} ph={DOTS} /></div>
          : <div className="min-w-0 flex-1 font-bold">{kinhGui.map((k) => <p key={k}>- {k.replace(/^-\s*/, "")}</p>)}</div>}</div>
      <p className={heading}>1. Đối tượng nghiệm thu:</p>
      {editor
        ? <Ed block k="doi_tuong" v={doiTuong.map((x) => `- ${x}`).join("\n")} editor={editor} ph={DOTS} />
        : doiTuong.map((x) => <p key={x}>- {x}</p>)}
      {missingRoutes.length > 0 && !hasRouteOverride && <p className="weld-doc-actions text-red-600">Chưa xác định tuyến: {missingRoutes.map((w) => (fieldWeldCode(null, w.ma_hien_truong) || "Chưa có mã hiện trường")).join(", ")}</p>}
      <p className={`${heading} mt-6`}>2. Thời gian và vị trí nghiệm thu: <EdViDate lead="Ngày" k="ngay_nt" iso={ntIso} fallback={blankDate} editor={editor} /></p>
      <p className="pl-3"><Ed time k="gio" v={gio} editor={editor} ph="…h…" /> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Km<Ed k="km_dau" v={(o.km_dau?.trim() || (monitoring ? t.kmFrom : km[0]?.v) || "").replace(/^\s*km\s*/i, "")} editor={editor} ph={DOTS} />{(o.noi_dung?.trim() || editor) ? <>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; <Ed k="noi_dung" v={o.noi_dung?.trim() ?? ""} editor={editor} ph="" /></> : null}</p>
      <p className={`${heading} mt-6`}>3. Đánh giá công việc:</p>
        <p className="text-justify">- Nhà thầu cam kết hạng mục trên đã đáp ứng yêu cầu chất lượng theo hồ sơ thiết kế, chỉ dẫn kỹ thuật, Hợp đồng thi công xây dựng và các tài liệu có liên quan khác;</p>
        <p className="mt-2 text-justify">- Công việc chuẩn bị hồ sơ, thủ tục đã đầy đủ sẵn sàng để kiểm tra nghiệm thu;</p>
        <p className="mt-2 text-justify">- Đề nghị Tư vấn giám sát đến công trường kiểm tra, nghiệm thu các công việc đề nghị nêu trên để nhà thầu triển khai các công việc tiếp theo.</p>
      <div className="rfi-sign mt-6 grid grid-cols-2 gap-4">
        {/* Phiếu nghiệm thu siêu âm (không kèm hình học) chỉ có Nhà thầu chính ký; để trống bên trái giữ vị trí chữ ký bên phải. */}
        {ultrasoundOnly ? <div aria-hidden /> : <Signer title="NHÀ THẦU PHỤ" org="Công ty CP công trình Thành Phát" who={pq?.phu} ten={o.ntp_ten} chucVu={o.ntp_chuc_vu} signatures={signatures} party="ntp" editor={editor} />}
        <Signer title="NHÀ THẦU CHÍNH" org="Liên danh VNR-CRCC16" who={pq?.chinh} ten={SITE_COMMANDER.ten} chucVu={SITE_COMMANDER.chucVu} signatures={signatures} />
      </div>
      <table className="rfi-sign mt-3 w-full border-collapse border border-black">
        <tbody>
          <tr className="h-28">
            <td className="w-1/4 border border-black text-center font-bold">TƯ VẤN<br />GIÁM SÁT</td>
            <td className="w-[40%] border border-black p-1 align-top">
              <div className="flex h-full min-h-[6.5rem] flex-col justify-between">
                <span>Người nhận: <Ed k="nguoi_nhan" v={o.nguoi_nhan?.trim() || (pq ? "Trần Văn Thanh" : "")} editor={editor} ph={DOTS} /></span>
                <span>Ngày nhận: <EdViDate lead="" k="ngay_nhan" iso={o.ngay_nhan?.trim() || o.ngay_lap?.trim() || rfi.ngay_moi || ""} fallback={blankDate} editor={editor} /></span>
              </div>
            </td>
            <td className="border border-black p-1 align-top">
              <div className="flex h-full min-h-[6.5rem] flex-col justify-between">
                <span>Chức vụ: <Ed k="chuc_vu_nhan" v={o.chuc_vu_nhan?.trim() || "Tư vấn giám sát trưởng"} editor={editor} ph="" /></span>
                <span>Chữ ký:..........................................</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}
