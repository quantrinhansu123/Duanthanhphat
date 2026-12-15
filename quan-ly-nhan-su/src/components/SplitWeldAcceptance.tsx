"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadHeldWelds, loadHeldRecord, markHeldIssued, type HeldWeld, loadGeometryRecord, loadQualityInspection, loadRfiNumber, markQualityPass, removeBbntScan, saveQualityInspection, saveTicketPayments, signSplitRecord, setRfiPending, rfiPendingInfo, bbntScans, type RecordSet, notifyWeldQualityChanged, qualityRequest } from "@/lib/weldQualityClient";
import RowActionsMenu from "@/components/RowActionsMenu";
import PendingDialog from "@/components/PendingDialog";
import { useBbntScan } from "@/components/useBbntScan";
import { useActorNames } from "@/lib/useActorNames";
import { fieldWeldCode } from "@/lib/weldCode";
import { filterRfiCandidates, type RfiCandidateFilter } from "@/lib/weldAcceptance";
import { GEOMETRY_CRITERIA, GEOMETRY_LABELS, type GeometryMeasurements } from "@/lib/weldQuality";
import WeldAcceptanceDocument from "@/components/WeldAcceptanceDocument";

export type SplitKind = "hinh-hoc" | "sieu-am";
type Candidate = { moi_han_id: string; ma_lich_su: string; ngay_mai: string | null; da_nt_truc_quan: boolean; truc_quan?: string | null; ly_trinh?: string | null };
type TicketInfo = { dia_diem: string; ben_moi: string; ben_nhan: string; pham_vi: string; tuyen_thuong: boolean; tuyen_ha: boolean; gio_bat_dau: string };
type Ticket = { id: string; so_phieu: string; ngay_moi: string; ngay_nghiem_thu: string | null; nguoi_lap: string; nguoi_nghiem_thu: string | null;
  thong_tin?: Record<string, string> | null; phieu_rfi_id?: string | null; da_ky?: boolean | null; nguoi_ky?: string | null; payment_rates?: number[]; payment_notes?: string[]; nhat_ky_theo_ngay_sieu_am?: boolean };
// Giờ nghiệm thu gợi ý sẵn 8h00 như RFI chính.
const emptyInfo = (): TicketInfo => ({ dia_diem: "", ben_moi: "", ben_nhan: "", pham_vi: "", tuyen_thuong: false, tuyen_ha: false, gio_bat_dau: "08:00" });
const infoFromTicket = (t: Ticket): TicketInfo => {
  const v = t.thong_tin ?? {};
  return { dia_diem: v.dia_diem ?? "", ben_moi: v.ben_moi ?? "", ben_nhan: v.ben_nhan ?? "", pham_vi: v.pham_vi ?? "",
    tuyen_thuong: v.tuyen_thuong === "1", tuyen_ha: v.tuyen_ha === "1", gio_bat_dau: v.gio_bat_dau || "08:00" };
};
type Evidence = { co_the_dat: boolean; ngay_mai: string; truc_quan: string; gia_tri_do: GeometryMeasurements; ngay_ndt: string | null; ket_qua_ndt: string | null; phuong_phap_ndt: string; ten_tieu_chuan: string | null };
type Item = { moi_han_id: string; ma_lich_su: string; ma_hien_truong?: string | null; ma_diem?: string | null; ly_trinh?: string | null; current?: Evidence | null; version?: number; du_lieu_chot: Evidence; ket_qua: string | null; ly_do: string | null; ngay_sieu_am_thuc_te?: string | null };
type Detail = { ticket: Ticket; items: Item[] };
type List = { candidates: Candidate[]; tickets: Ticket[] };
type Decision = { ket_qua: string; ly_do: string };

function evidenceIsPass(kind: SplitKind, e?: Evidence | null) {
  if (!e) return false;
  // Chỉ gợi ý Đạt khi đúng cột dữ liệu kiểm tra của loại phiếu đã Đạt (sau «Chưa chọn» đã gỡ thì không nhảy lại).
  if (kind === "sieu-am") return e.ket_qua_ndt?.trim() === "Đạt";
  return e.truc_quan?.trim() === "Đạt";
}

/** Gợi ý Đạt khi mở phiếu / sau khi ghi kiểm tra — không ép khi người dùng chọn «Chưa chọn». */
function suggestPassResults(items: Item[], kind: SplitKind): Record<string, Decision> {
  return Object.fromEntries(
    items
      .filter((i) => !i.ket_qua && evidenceIsPass(kind, i.current))
      .map((i) => [i.moi_han_id, { ket_qua: "Đạt", ly_do: "" }]),
  );
}
const field = "min-h-11 rounded-lg border-2 border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-[#0047AB] focus:outline-none";
const button = "min-h-10 rounded-lg border-2 border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:border-[#0047AB]/60 hover:bg-blue-50 disabled:opacity-50";
const primary = "min-h-10 rounded-lg bg-[#0047ab] px-4 text-sm font-bold text-white shadow-md shadow-blue-900/25 hover:bg-[#003a8c] disabled:opacity-50 disabled:shadow-none";
const today = () => new Date().toLocaleDateString("sv-SE");
const errorText = (e: unknown) => e instanceof Error ? e.message : "Không tải được dữ liệu.";
const dateLabel = (v: string | null) => v?.split("-").reverse().join("/") || "—";
const kindName = (kind: SplitKind) => kind === "hinh-hoc" ? "hình học, trực quan" : "siêu âm";

function evidenceText(kind: SplitKind, e?: Evidence | null) {
  if (!e) return "Kiểm tra lại dữ liệu chất lượng của mối.";
  if (kind === "sieu-am") return [e.phuong_phap_ndt, e.ket_qua_ndt || "Chưa có kết quả", dateLabel(e.ngay_ndt)].join(" · ");
  return ["Trực quan " + (e.truc_quan ?? "—"), ...GEOMETRY_CRITERIA.map(k =>
    GEOMETRY_LABELS[k] + " " + (e.gia_tri_do[k] == null ? "—" : e.gia_tri_do[k] + " mm"))].join(" · ");
}

/** Tóm tắt một dòng cho bảng nghiệm thu (đầy đủ xem ở tooltip). */
function evidenceShort(kind: SplitKind, e?: Evidence | null) {
  if (!e) return "Kiểm tra lại dữ liệu chất lượng.";
  if (kind === "sieu-am") return `Siêu âm: ${e.ket_qua_ndt ?? "chưa có"}${e.ngay_ndt ? " · " + dateLabel(e.ngay_ndt) : ""}`;
  const filled = GEOMETRY_CRITERIA.filter(k => e.gia_tri_do[k] != null).length;
  return `Trực quan: ${e.truc_quan ?? "chưa"} · số đo ${filled}/${GEOMETRY_CRITERIA.length}`;
}

/**
 * Luồng 2 tab: "tao" (hình học) phát phiếu & duyệt → chốt tự chuyển mối Đạt sang siêu âm cùng số phiếu;
 * "duyet" (siêu âm) duyệt tiếp phiếu được chuyển tới rồi ký biên bản → mối «Đạt».
 */
export type SplitStage = "tao" | "duyet";

export default function SplitWeldAcceptance({ project, projectName, kind, stage = "tao", onPrintRecord, onPrintRecords, onGoToUltrasound, initialTicketId, onInitialTicketOpened }: {
  project: string; projectName: string; kind: SplitKind; stage?: SplitStage; onPrintRecord?: (record: RecordSet) => void; onPrintRecords?: (records: RecordSet[], onPrinted?: () => void) => void;
  /** Tab 1: sau khi chốt, người dùng chọn «Có» duyệt siêu âm ngay → chuyển sang tab 2 mở phiếu này. */
  onGoToUltrasound?: (sieuAmTicketId: string) => void;
  /** Tab 2: mở sẵn phiếu này khi vào tab (từ modal «Duyệt siêu âm ngay»). */
  initialTicketId?: string | null;
  onInitialTicketOpened?: () => void;
}) {
  const prefix = "RFI";
  const request = useCallback(<T,>(action: string, data: Record<string, unknown> = {}) =>
    qualityRequest<T>({ action, du_an_id: project, loai: kind, ...data }), [project, kind]);
  const [list, setList] = useState<List | null>(null);
  const [filters, setFilters] = useState<RfiCandidateFilter>({});
  const setFilter = (key: keyof RfiCandidateFilter) => (e: React.ChangeEvent<HTMLInputElement>) => setFilters((cur) => ({ ...cur, [key]: e.target.value }));
  const [selected, setSelected] = useState<string[]>([]);
  const [number, setNumber] = useState("");
  const [inviteDate, setInviteDate] = useState(today);
  const [date, setDate] = useState(today);
  const [detail, setDetail] = useState<Detail | null>(null);
  const canWriteDiaryDate = kind === "sieu-am" && typeof detail?.ticket.nhat_ky_theo_ngay_sieu_am === "boolean";
  const [results, setResults] = useState<Record<string, Decision>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doc, setDoc] = useState<"invite" | null>(null);
  // Tick chọn mối trong phiếu để đặt kết quả hàng loạt.
  const [picked, setPicked] = useState<string[]>([]);
  const [diaryDate, setDiaryDate] = useState("");
  const [diaryPicked, setDiaryPicked] = useState<string[]>([]);
  const diaryToday = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  const [bulkReason, setBulkReason] = useState("");
  const [ticketQuery, setTicketQuery] = useState("");
  const actorName = useActorNames();
  const [pendingDlg, setPendingDlg] = useState<Ticket | null>(null);
  const [ticketStatus, setTicketStatus] = useState<"" | "cho" | "xong" | "pending">("");
  // 3 mục con như RFI chính: Phát phiếu YCNT · Nghiệm thu · Hồ sơ nghiệm thu.
  const [sub, setSub] = useState<"rfi" | "accept" | "records">(stage === "tao" ? "rfi" : "accept");
  // Mối treo: đã nghiệm thu Đạt nhưng bị gạt khỏi bộ biên bản khi in (TVGS chưa ký) → gom lại lập biên bản riêng.
  const [held, setHeld] = useState<HeldWeld[]>([]);
  const [heldPick, setHeldPick] = useState<string[]>([]);
  const [heldTick, setHeldTick] = useState(0);
  useEffect(() => {
    if (sub !== "records" || !project) return;
    let live = true;
    loadHeldWelds(project, kind).then((r) => {
      if (!live) return;
      setHeld(r.welds);
      setHeldPick((cur) => cur.filter((id) => r.welds.some((w) => w.moi_han_id === id)));
    }).catch(() => { if (live) setHeld([]); });
    return () => { live = false; };
  }, [sub, project, kind, heldTick]);
  useEffect(() => {
    const reload = () => setHeldTick((n) => n + 1);
    window.addEventListener("weld-quality-changed", reload);
    return () => window.removeEventListener("weld-quality-changed", reload);
  }, []);
  // Mục «Phát phiếu» chia 3 bước dạng tab: Chọn mối · Thông tin phiếu · Phiếu đã phát.
  const [step, setStep] = useState<"chon" | "thong-tin" | "da-phat">("chon");
  const [info, setInfo] = useState<TicketInfo>(emptyInfo);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState("");
  const [payment, setPayment] = useState<{ ticket: Ticket; rate: string; note: string } | null>(null);
  const paymentDialog = useRef<HTMLDialogElement>(null);
  const paymentOpen = Boolean(payment);
  useEffect(() => {
    if (paymentOpen) paymentDialog.current?.showModal();
    else paymentDialog.current?.close();
  }, [paymentOpen]);
  const formRef = useRef<HTMLFormElement>(null);
  /** Modal sau khi chốt tab 1: có duyệt siêu âm luôn không. */
  const [askForward, setAskForward] = useState<{ soPhieu: string; count: number; sieuAmId: string; geometryId: string } | null>(null);
  /** Popup chọn ngày đạt khi nhấn Đạt (không tự lấy ngày nghiệm thu phiếu). */
  const [passDateDlg, setPassDateDlg] = useState<{ title: string; hint?: string; defaultDate: string } | null>(null);
  const [passDateValue, setPassDateValue] = useState(today);
  const passDateResolver = useRef<((value: string | null) => void) | null>(null);
  function askPassDate(opts: { title: string; hint?: string; defaultDate?: string }): Promise<string | null> {
    const fallback = opts.defaultDate || date || today();
    setPassDateValue(fallback);
    setPassDateDlg({ title: opts.title, hint: opts.hint, defaultDate: fallback });
    return new Promise((resolve) => { passDateResolver.current = resolve; });
  }
  function closePassDate(ok: boolean) {
    const resolve = passDateResolver.current;
    passDateResolver.current = null;
    setPassDateDlg(null);
    resolve?.(ok ? passDateValue : null);
  }
  /** Nhật ký mục 3.2 lấy theo ngày siêu âm thực tế = ngày đạt vừa chọn (bật cờ phiếu nếu cần). */
  async function syncUltrasoundDiary(moiHanIds: string[], ngay: string | null) {
    if (kind !== "sieu-am" || !detail || !moiHanIds.length) return;
    if (typeof detail.ticket.nhat_ky_theo_ngay_sieu_am !== "boolean") return;
    await request("split-ultrasound-date", {
      id: detail.ticket.id,
      moi_han_ids: moiHanIds,
      ngay_sieu_am_thuc_te: ngay,
    });
  }

  useEffect(() => {
    let active = true;
    request<List>("split-list").then(data => { if (active) setList(data); })
      .catch(e => { if (active) setError(errorText(e)); });
    // Gợi ý sẵn số phiếu tiếp theo để không phải gõ tay (vẫn sửa được).
    loadRfiNumber(project, kind).then(r => { if (active) setNumber(cur => cur || r.so_phieu); }).catch(() => undefined);
    return () => { active = false; };
  }, [request, project, kind]);

  // Vào tab 2 từ modal «Có»: mở ngay phiếu siêu âm vừa được chuyển tới.
  useEffect(() => {
    if (!initialTicketId) return;
    let active = true;
    setBusy(true);
    request<Detail>("split-detail", { id: initialTicketId })
      .then(next => {
        if (!active) return;
        setDetail(next); setPicked([]); setDiaryPicked([]);
        setResults(next.ticket.ngay_nghiem_thu ? {} : Object.fromEntries(next.items.filter(i => !i.ket_qua && i.current?.co_the_dat).map(i => [i.moi_han_id, { ket_qua: "Đạt", ly_do: "" }])));
        setDate(next.ticket.ngay_nghiem_thu || [today(), next.ticket.ngay_moi].sort()[1]);
      })
      .catch(e => { if (active) setError(errorText(e)); })
      .finally(() => { if (active) { setBusy(false); onInitialTicketOpened?.(); } });
    return () => { active = false; };
  }, [initialTicketId, request, onInitialTicketOpened]);

  async function run(task: () => Promise<void>) {
    setBusy(true); setError(""); setOkMsg("");
    try { await task(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  async function refresh() {
    const next = await request<List>("split-list");
    setList(next);
    setSelected(prev => prev.filter(id => next.candidates.some(c => c.moi_han_id === id)));
  }
  async function openTicket(id: string) {
    const next = await request<Detail>("split-detail", { id });
    setDetail(next); setPicked([]); setDiaryPicked([]);
    // Gợi ý Đạt khi mở phiếu; người dùng chọn «Chưa chọn» thì được giữ (không ép lại).
    setResults(next.ticket.ngay_nghiem_thu ? {} : suggestPassResults(next.items, kind));
    setDate(next.ticket.ngay_nghiem_thu || [today(), next.ticket.ngay_moi].sort()[1]);
  }

  async function saveUltrasoundDiaryDate(newDate: string | null) {
    if (!detail) return;
    const targets = newDate ? diaryPicked : detail.items.filter((i) => i.ngay_sieu_am_thuc_te && diaryPicked.includes(i.moi_han_id)).map((i) => i.moi_han_id);
    const ids = new Set(targets);
    const { count } = await request<{ count: number }>("split-ultrasound-date", {
      id: detail.ticket.id, moi_han_ids: targets, ngay_sieu_am_thuc_te: newDate,
    });
    setDetail((cur) => cur?.ticket.id === detail.ticket.id ? {
      ...cur,
      items: cur.items.map((item) => ids.has(item.moi_han_id) ? { ...item, ngay_sieu_am_thuc_te: newDate } : item),
    } : cur);
    setDiaryPicked([]);
    setOkMsg(newDate ? `Đã ghi ${count} mối siêu âm vào nhật ký ngày ${dateLabel(newDate)}.` : `Đã bỏ ngày siêu âm thực tế của ${count} mối.`);
  }

  /**
   * «Đạt hàng loạt»: hình học → ghi trực quan Đạt; siêu âm → ghi NDT Đạt.
   * Không tick → áp dụng mọi mối còn mở.
   */
  async function passPicked() {
    if (!detail) return;
    setError("");
    let items = detail.items;
    const chosen = new Set(
      picked.length
        ? picked
        : items.filter((i) => !i.ket_qua).map((i) => i.moi_han_id),
    );
    if (!chosen.size) {
      setError("Không còn mối nào để đặt Đạt.");
      return;
    }
    const targets = items.filter((i) => chosen.has(i.moi_han_id) && !i.ket_qua && !evidenceIsPass(kind, i.current));
    if (targets.length) {
      const passDate = await askPassDate({
        title: kind === "hinh-hoc"
          ? `Chọn ngày đạt — ${targets.length} mối (trực quan)`
          : `Chọn ngày đạt — ${targets.length} mối (siêu âm)`,
        hint: kind === "hinh-hoc"
          ? "Ô sai số còn trống tự điền mức tối đa theo tiêu chí. Chiều dài mài nhập theo thực tế."
          : "Ngày này ghi vào dữ liệu kiểm tra và nhật ký thi công (mục 3.2 siêu âm).",
        defaultDate: date,
      });
      if (!passDate) return;
      const response = await markQualityPass(
        targets.map((i) => ({ id: i.moi_han_id, ma_lich_su: i.ma_lich_su, phien_ban: i.version ?? 0 })),
        kind === "hinh-hoc" ? "visual" : "ndt",
        passDate,
        "Siêu âm",
      );
      const failed = response.results.filter((r) => r.error);
      const okIds = targets.filter((t) => !failed.some((f) => f.id === t.moi_han_id)).map((t) => t.moi_han_id);
      if (okIds.length) await syncUltrasoundDiary(okIds, passDate);
      const next = await request<Detail>("split-detail", { id: detail.ticket.id });
      setDetail(next);
      items = next.items;
      if (failed.length) setError(`${failed.length} mối chưa ghi được: ${failed.slice(0, 3).map((f) => `${targets.find((t) => t.moi_han_id === f.id)?.ma_lich_su ?? f.id}: ${f.error}`).join("; ")}`);
    }
    setResults((prev) => {
      const out = { ...prev };
      for (const i of items) {
        if (chosen.has(i.moi_han_id) && !i.ket_qua && evidenceIsPass(kind, i.current)) {
          out[i.moi_han_id] = { ket_qua: "Đạt", ly_do: "" };
        }
      }
      return out;
    });
  }

  /** Đạt lẻ → ghi dữ liệu kiểm tra. «Chưa chọn» → xóa Kết quả và trả dữ liệu kiểm tra về chưa có. */
  async function applyResult(item: Item, ket_qua: string) {
    if (!detail || item.ket_qua) return;
    setError("");
    if (!ket_qua) {
      // «Chưa chọn» = back về: xóa Kết quả + gỡ dữ liệu kiểm tra vừa ghi từ Đạt → cột lại «chưa có».
      const needClear =
        (kind === "sieu-am" && Boolean(item.current?.ket_qua_ndt)) ||
        (kind === "hinh-hoc" && item.current?.truc_quan?.trim() === "Đạt");
      if (needClear) {
        const loaded = await loadQualityInspection(item.moi_han_id);
        if (loaded.inspection) {
          await saveQualityInspection({
            ...loaded.inspection,
            ...(kind === "sieu-am"
              ? { ket_qua_ndt: null, ngay_ndt: null }
              : { truc_quan: null, xu_ly_truc_quan: null }),
          });
        }
        if (kind === "sieu-am") await syncUltrasoundDiary([item.moi_han_id], null);
        const next = await request<Detail>("split-detail", { id: detail.ticket.id });
        setDetail(next);
      }
      setResults((prev) => {
        const next = { ...prev };
        delete next[item.moi_han_id];
        return next;
      });
      return;
    }
    if (ket_qua === "Đạt" && !item.current?.co_the_dat) {
      const passDate = await askPassDate({
        title: kind === "hinh-hoc"
          ? `Chọn ngày đạt — ${fieldWeldCode(item.ma_lich_su)} (trực quan)`
          : `Chọn ngày đạt — ${fieldWeldCode(item.ma_lich_su)} (siêu âm)`,
        hint: kind === "hinh-hoc"
          ? "Ô sai số còn trống tự điền mức tối đa theo tiêu chí."
          : "Ngày này ghi vào dữ liệu kiểm tra và nhật ký thi công (mục 3.2 siêu âm).",
        defaultDate: date,
      });
      if (!passDate) return;
      const response = await markQualityPass(
        [{ id: item.moi_han_id, ma_lich_su: item.ma_lich_su, phien_ban: item.version ?? 0 }],
        kind === "hinh-hoc" ? "visual" : "ndt",
        passDate,
        "Siêu âm",
      );
      const failed = response.results.find((r) => r.error);
      if (!failed?.error) await syncUltrasoundDiary([item.moi_han_id], passDate);
      const next = await request<Detail>("split-detail", { id: detail.ticket.id });
      setDetail(next);
      if (failed?.error) {
        setError(`${fieldWeldCode(item.ma_lich_su)}: ${failed.error}`);
        return;
      }
    } else if (ket_qua === "Đạt" && kind === "sieu-am" && item.current?.co_the_dat) {
      // Đã có siêu âm Đạt: cho đổi lại ngày đạt → cập nhật NDT + nhật ký.
      const passDate = await askPassDate({
        title: `Đổi ngày siêu âm đạt — ${fieldWeldCode(item.ma_lich_su)}`,
        hint: "Ngày này ghi vào dữ liệu kiểm tra và nhật ký thi công (mục 3.2).",
        defaultDate: item.current.ngay_ndt || date,
      });
      if (!passDate) return;
      const response = await markQualityPass(
        [{ id: item.moi_han_id, ma_lich_su: item.ma_lich_su, phien_ban: item.version ?? 0 }],
        "ndt",
        passDate,
        "Siêu âm",
      );
      const failed = response.results.find((r) => r.error);
      if (!failed?.error) await syncUltrasoundDiary([item.moi_han_id], passDate);
      const next = await request<Detail>("split-detail", { id: detail.ticket.id });
      setDetail(next);
      if (failed?.error) {
        setError(`${fieldWeldCode(item.ma_lich_su)}: ${failed.error}`);
        return;
      }
    }
    setResults((prev) => ({ ...prev, [item.moi_han_id]: { ket_qua, ly_do: "" } }));
  }
  /** Đặt kết quả cho các mối đã tick ("" = xoá kết quả + back dữ liệu kiểm tra). Không đạt cần lý do. */
  async function bulkSet(value: "Đạt" | "Không đạt" | "") {
    if (!detail) return;
    if (value === "Không đạt" && !bulkReason.trim()) { setError("Nhập lý do không đạt (ô bên cạnh) trước khi bấm Không đạt hàng loạt."); return; }
    setError("");
    const eligible = new Set(detail.items.filter(i => !i.ket_qua).map(i => i.moi_han_id));
    if (value === "") {
      const targets = detail.items.filter((i) => picked.includes(i.moi_han_id) && eligible.has(i.moi_han_id));
      for (const item of targets) {
        const needClear =
          (kind === "sieu-am" && Boolean(item.current?.ket_qua_ndt)) ||
          (kind === "hinh-hoc" && item.current?.truc_quan?.trim() === "Đạt");
        if (!needClear) continue;
        const loaded = await loadQualityInspection(item.moi_han_id);
        if (!loaded.inspection) continue;
        await saveQualityInspection({
          ...loaded.inspection,
          ...(kind === "sieu-am"
            ? { ket_qua_ndt: null, ngay_ndt: null }
            : { truc_quan: null, xu_ly_truc_quan: null }),
        });
      }
      if (kind === "sieu-am") {
        const clearIds = targets.filter((i) => i.current?.ket_qua_ndt).map((i) => i.moi_han_id);
        if (clearIds.length) await syncUltrasoundDiary(clearIds, null);
      }
      if (targets.some((i) => (kind === "sieu-am" && i.current?.ket_qua_ndt) || (kind === "hinh-hoc" && i.current?.truc_quan?.trim() === "Đạt"))) {
        const next = await request<Detail>("split-detail", { id: detail.ticket.id });
        setDetail(next);
      }
    }
    setResults(prev => {
      const next = { ...prev };
      for (const id of picked) {
        if (!eligible.has(id)) continue;
        if (value === "") delete next[id]; else next[id] = { ket_qua: value, ly_do: value === "Không đạt" ? bulkReason.trim() : "" };
      }
      return next;
    });
  }
  function patch(id: string, data: Partial<Decision>) {
    setResults(prev => ({ ...prev, [id]: { ...(prev[id] ?? { ket_qua: "", ly_do: "" }), ...data } }));
  }
  const tickets = useMemo(() => {
    const q = ticketQuery.trim().toLowerCase();
    return (list?.tickets ?? [])
      .filter((t) => (ticketStatus === "pending" ? Boolean(rfiPendingInfo(t.thong_tin)) : (ticketStatus === "" || (ticketStatus === "xong") === Boolean(t.ngay_nghiem_thu)))
        && (!q || [t.so_phieu, dateLabel(t.ngay_moi), dateLabel(t.ngay_nghiem_thu), actorName(t.nguoi_lap), t.nguoi_lap, actorName(t.nguoi_nghiem_thu), t.nguoi_nghiem_thu ?? ""].some((v) => v.toLowerCase().includes(q))))
      .sort((a, b) => b.ngay_moi.localeCompare(a.ngay_moi) || b.so_phieu.localeCompare(a.so_phieu, "vi", { numeric: true }));
  }, [list, ticketQuery, ticketStatus]);
  const shownStep = editingId && step === "chon" ? "thong-tin" : step;
  const pendingItems = detail?.items.filter(i => !i.ket_qua) ?? [];
  const counts = {
    pass: pendingItems.filter((i) => results[i.moi_han_id]?.ket_qua === "Đạt").length,
    fail: pendingItems.filter((i) => results[i.moi_han_id]?.ket_qua === "Không đạt").length,
    none: pendingItems.filter((i) => !results[i.moi_han_id]?.ket_qua).length,
  };
  const sortTickets = (rows: Ticket[]) => [...rows].sort((a, b) => b.ngay_moi.localeCompare(a.ngay_moi) || b.so_phieu.localeCompare(a.so_phieu, "vi", { numeric: true }));
  const pendingTickets = sortTickets((list?.tickets ?? []).filter((t) => !t.ngay_nghiem_thu));
  const doneTickets = sortTickets((list?.tickets ?? []).filter((t) => t.ngay_nghiem_thu));

  function beginEdit(t: Ticket) {
    setOkMsg(""); setError("");
    setEditingId(t.id); setNumber(t.so_phieu); setInviteDate(t.ngay_moi); setInfo(infoFromTicket(t)); setSub("rfi"); setStep("thong-tin");
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function cancelEdit() {
    setEditingId(null); setInfo(emptyInfo()); setNumber("");
    void loadRfiNumber(project, kind).then(r => setNumber(r.so_phieu)).catch(() => undefined);
  }
  /** Mở hộp thoại Pending (huỷ / không thực hiện) hoặc Phát lại với ngày mới; số phiếu giữ nguyên. */
  async function submitPending(t: Ticket, input: { ly_do?: string; ngay_moi?: string }) {
    const pend = rfiPendingInfo(t.thong_tin);
    await setRfiPending({ id: t.id, kind: "tach", hanh_dong: pend ? "phat-lai" : "hoan", ...input });
    setOkMsg(pend ? `Đã phát lại phiếu ${t.so_phieu} (ngày mời ${input.ngay_moi}).` : `Phiếu ${t.so_phieu} chuyển sang Pending.`);
    await refresh();
  }
  const scan = useBbntScan({ onDone: async (m) => { setOkMsg(m); await refresh(); if (detail) await openTicket(detail.ticket.id); }, onError: setError });
  async function removeTicket(t: Ticket) {
    const message = t.ngay_nghiem_thu
      ? `Xoá phiếu ${t.so_phieu} ĐÃ NGHIỆM THU?\n\nKết quả nghiệm thu của phiếu bị xoá; các mối trở về trạng thái trước nghiệm thu (dữ liệu kiểm tra giữ nguyên). Không thể hoàn tác.`
      : `Xoá phiếu ${t.so_phieu}?\n\nCác mối trong phiếu quay lại danh sách chờ phát phiếu. Không thể hoàn tác.`;
    if (!window.confirm(message)) return;
    await request("split-delete", { id: t.id });
    if (editingId === t.id) cancelEdit();
    setOkMsg(`Đã xoá phiếu ${t.so_phieu}.`);
    await refresh();
  }
  async function toggleSign(t: Ticket) {
    await signSplitRecord(t.id, !t.da_ky);
    setOkMsg(t.da_ky ? `Đã đặt lại phiếu ${t.so_phieu} về Chờ ký.` : `Đã đánh dấu phiếu ${t.so_phieu} đã ký.`);
    await refresh();
  }
  const [batchPick, setBatchPick] = useState<string[]>([]);
  const bulkSign = (signed: boolean) => run(async () => {
    const todo = doneTickets.filter((t) => batchPick.includes(t.id) && Boolean(t.da_ky) !== signed);
    for (const t of todo) await signSplitRecord(t.id, signed);
    setOkMsg(`Đã ${signed ? "đánh dấu đã ký" : "đặt lại chờ ký"} ${todo.length} phiếu.`);
    setBatchPick([]);
    await refresh();
  });
  const printBatch = () => run(async () => { onPrintRecords?.(await Promise.all(batchPick.map((id) => loadGeometryRecord(id))), () => setBatchPick([])); });
  const printRecord = (t: Ticket, draft = false) => run(async () => { if (onPrintRecord) onPrintRecord(await loadGeometryRecord(t.id, draft)); });

  function renderTicketTable(rows: Ticket[], mode: "rfi" | "accept" | "records") {
    if (!rows.length) return null;
    return <div className="overflow-x-auto rounded-lg border border-slate-200">
      {scan.node}
      <table className="w-full min-w-[680px] border-collapse text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
          <tr>{(mode === "records" || mode === "accept") && onPrintRecords && <th className="w-9 px-3 py-2"><input type="checkbox" aria-label="Chọn tất cả phiếu để in hàng loạt" checked={rows.length > 0 && rows.every((t) => batchPick.includes(t.id))} onChange={(e) => setBatchPick(e.target.checked ? rows.map((t) => t.id) : [])} /></th>}<th className="px-3 py-2">STT</th><th className="px-3 py-2">Số phiếu</th>{kind === "hinh-hoc" && <th className="px-3 py-2">Ngày mời</th>}<th className="px-3 py-2">Ngày hoàn thành</th><th className="px-3 py-2">Người lập</th><th className="px-3 py-2">Trạng thái</th><th className="px-3 py-2">Trạng thái scan</th><th className="px-3 py-2">Thanh toán</th><th className="px-3 py-2 text-right">Thao tác</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((t, i) => {
            const done = Boolean(t.ngay_nghiem_thu);
            const pend = rfiPendingInfo(t.thong_tin);
            const signedScans = bbntScans(t.thong_tin);
            const signedScan = signedScans[0];
            const primaryAction = mode === "records"
              ? { label: "In biên bản", onClick: () => printRecord(t) }
              : { label: done ? "Xem" : "Nghiệm thu", onClick: () => run(() => openTicket(t.id)) };
            return <tr key={t.id} className="hover:bg-slate-50">
              {(mode === "records" || mode === "accept") && onPrintRecords && <td className="px-3 py-2"><input type="checkbox" aria-label={`Chọn phiếu ${t.so_phieu}`} checked={batchPick.includes(t.id)} onChange={(e) => setBatchPick(e.target.checked ? [...batchPick, t.id] : batchPick.filter((id) => id !== t.id))} /></td>}
              <td className="px-3 py-2 font-mono text-slate-500">{i + 1}</td>
              <td className="px-3 py-2 font-bold">{t.so_phieu}</td>
              {kind === "hinh-hoc" && <td className="whitespace-nowrap px-3 py-2 font-mono">{dateLabel(t.ngay_moi)}{t.thong_tin?.gio_bat_dau ? ` ${t.thong_tin.gio_bat_dau}` : ""}</td>}
              <td className="whitespace-nowrap px-3 py-2 font-mono">{dateLabel(t.ngay_nghiem_thu)}</td>
              <td className="px-3 py-2">{actorName(t.nguoi_lap) || "—"}</td>
              <td className="px-3 py-2">
                {pend && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800" title={pend.ly_do || "Hoãn / không thực hiện — chờ phát lại"}>Pending</span>}
                <span hidden={Boolean(pend)} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${!done ? "bg-amber-50 text-amber-800" : t.da_ky ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-800"}`}>{!done ? "Chờ nghiệm thu" : t.da_ky ? "Đã ký" : "Đã nghiệm thu · Chờ ký"}</span>
              </td>
              <td className="whitespace-nowrap px-3 py-2">
                {!done ? <span className="text-xs text-slate-400">—</span>
                  : signedScan
                    ? <a href={signedScan.url} target="_blank" rel="noopener" title={`Biên bản đã ký: ${signedScan.ten ?? ""}`} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 hover:underline">📎 Đã scan, lưu{signedScans.length > 1 ? ` (${signedScans.length} file)` : ""}</a>
                    : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800" title="Chưa có bản scan biên bản đã ký — cần scan và tải lên">Chờ hồ sơ lưu</span>}
              </td>
              <td className="whitespace-nowrap px-3 py-2">
                {t.payment_rates?.some(rate => rate > 0)
                  ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">{t.payment_rates.filter(rate => rate > 0).map(rate => `${rate}%`).join(" / ")}</span>
                  : <span className="text-xs text-slate-400">{done ? "Chưa thanh toán" : "—"}</span>}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                <span className="inline-flex items-center gap-1">
                  <button type="button" disabled={busy} className={button} onClick={primaryAction.onClick}>{primaryAction.label}</button>
                  <RowActionsMenu label={`Thao tác phiếu ${t.so_phieu}`} actions={[
                    { label: done ? "Xem chi tiết" : "Mở / nghiệm thu", disabled: busy, onSelect: () => void run(() => openTicket(t.id)) },
                    ...(kind === "sieu-am" && done && typeof t.nhat_ky_theo_ngay_sieu_am === "boolean" ? [{ label: "Ghi ngày siêu âm", disabled: busy, onSelect: () => void run(() => openTicket(t.id)) }] : []),
                    { label: "In phiếu YCNT", disabled: busy, onSelect: () => void run(async () => { await openTicket(t.id); setDoc("invite"); }) },
                    ...(onPrintRecord ? [{ label: done ? "In biên bản" : "In mẫu biên bản (trống)", disabled: busy, onSelect: () => void printRecord(t) }] : []),
                    // Chưa nghiệm thu: in bản NHÁP tạm ghi Đạt để các bên ký trước; bấm Nghiệm thu đúng ngày sau để Nhật ký thi công ghi đúng ngày.
                    ...(onPrintRecord && !done ? [{ label: "In biên bản nháp (tạm ghi Đạt)", disabled: busy, onSelect: () => void printRecord(t, true) }] : []),
                    // Số phiếu siêu âm đi theo phiếu hình học → chỉ sửa ở tab tạo phiếu.
                    ...(stage === "tao" ? [{ label: "Sửa phiếu", disabled: busy, onSelect: () => beginEdit(t) }] : []),
                    // Có file scan thì luôn cho xem/gỡ; đã ký thì thêm mục tải lên.
                    ...(done && (t.da_ky || signedScans.length) ? scan.actions({ id: t.id, kind: "tach", so_phieu: t.so_phieu, thong_tin: t.thong_tin }, busy).filter((a) => t.da_ky || !a.label.startsWith("Tải")) : []),
                    ...(done ? [{ label: t.da_ky ? "Đặt lại: Chờ ký" : "Đánh dấu: Đã ký", disabled: busy, onSelect: () => void run(() => toggleSign(t)) }] : []),
                    // Thanh toán tính theo các mối Đạt của phiếu → phiếu chưa nghiệm thu thì chưa dùng được (hiện mờ để biết có chức năng).
                    { label: done ? "Thanh toán" : "Thanh toán (sau khi nghiệm thu)", disabled: busy || !done, onSelect: () => {
                      setError(""); setOkMsg("");
                      setPayment({ ticket: t, rate: t.payment_rates?.length === 1 && t.payment_rates[0] ? String(t.payment_rates[0]) : "", note: "" });
                    } },
                    ...(!done || pend ? [{ label: pend ? "Phát lại (ngày mới)" : "Pending (hoãn / không thực hiện)", disabled: busy, onSelect: () => setPendingDlg(t) }] : []),
                    // Phiếu con của RFI chính không xoá lẻ — xoá cả RFI ở tab «Phát phiếu RFI» rồi lập lại.
                    ...(t.phieu_rfi_id ? [] : [{ label: "Xoá phiếu", danger: true, disabled: busy || Boolean(t.da_ky), onSelect: () => void run(() => removeTicket(t)) }]),
                  ]} />
                </span>
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>;
  }

  // Ngày mài mới nhất lên đầu; cùng ngày thì mã lớn hơn trước; mối không có ngày xuống cuối.
  // Lọc như RFI chính: tìm mã, khoảng ngày mài, khoảng tên mối, khoảng Km (dùng chung hàm lọc của RFI chính).
  const filtered = (() => {
    const all = list?.candidates ?? [];
    try {
      const rows = filterRfiCandidates(all.map(c => ({ id: c.moi_han_id, ma_lich_su: c.ma_lich_su, ngay_thuc_hien: c.ngay_mai, ly_trinh: c.ly_trinh ?? null, phien_ban: 0, tinh_trang: "" })), filters).rows;
      const keep = new Set(rows.map(r => r.id));
      return { rows: all.filter(c => keep.has(c.moi_han_id)), error: "" };
    } catch (e) { return { rows: all, error: errorText(e) }; }
  })();
  const candidates = [...filtered.rows]
    .sort((x, y) => (y.ngay_mai ?? "").localeCompare(x.ngay_mai ?? "") || y.ma_lich_su.localeCompare(x.ma_lich_su, "vi", { numeric: true }));

  return <section className="space-y-4">
    {error && !payment && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {okMsg && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{okMsg}</p>}
    <dialog ref={paymentDialog} aria-labelledby="split-payment-title"
      onCancel={e => { e.preventDefault(); if (!busy) { setPayment(null); setError(""); } }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40">
      {payment && <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        void run(async () => {
          const saved = await saveTicketPayments(project, payment.ticket.id, today(), Number(payment.rate), payment.note);
          setPayment(null);
          setOkMsg(`Đã lưu thanh toán ${payment.rate}% cho ${saved.count} mối Đạt của phiếu ${payment.ticket.so_phieu}.`);
          await refresh();
        });
      }}>
        <h3 id="split-payment-title" className="text-lg font-bold">Thanh toán phiếu {payment.ticket.so_phieu}</h3>
        <p className="text-sm text-slate-600">Tỷ lệ và ghi chú sẽ thay thế thông tin thanh toán đã lưu của các mối Đạt trong phiếu.</p>
        <label className="grid gap-1 text-sm">Phần trăm
          <select className={field} required disabled={busy} value={payment.rate} onChange={e => setPayment({ ...payment, rate: e.target.value })}>
            <option value="">Chọn tỷ lệ</option>
            {[30, 50, 70, 100].map(rate => <option key={rate} value={rate}>{rate}%</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Ghi chú
          <textarea className={field} rows={3} maxLength={500} disabled={busy} value={payment.note} onChange={e => setPayment({ ...payment, note: e.target.value })} />
        </label>
        {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => { setPayment(null); setError(""); }}>Hủy</button>
          <button type="submit" className={primary} disabled={busy || !payment.rate}>Lưu thanh toán</button>
        </div>
      </form>}
    </dialog>
    {!detail && <div role="tablist" aria-label="Mục phiếu tách" className={`grid gap-2 ${stage === "tao" ? "grid-cols-3" : "grid-cols-2"}`}>
      {(stage === "tao"
        ? [["rfi", "Phát phiếu YCNT"], ["accept", `Nghiệm thu (${pendingTickets.length})`], ["records", `Hồ sơ nghiệm thu (${doneTickets.length})`]] as const
        : [["accept", `Chờ duyệt ${kindName(kind)} (${pendingTickets.length})`], ["records", `Hồ sơ nghiệm thu (${doneTickets.length})`]] as const
      ).map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={sub === id} onClick={() => setSub(id)}
          className={`min-h-12 w-full rounded-xl border-2 px-2 py-2.5 text-center text-xs font-extrabold leading-tight transition-all sm:text-base ${sub === id ? "border-[#0047AB] bg-[#0047AB] text-white shadow-lg shadow-blue-900/25" : "border-slate-300 bg-white text-slate-800 shadow-sm hover:-translate-y-0.5 hover:border-[#0047AB]/60 hover:bg-blue-50"}`}>{label}</button>
      ))}
    </div>}

    {!detail && sub === "rfi" && <>
      <div role="tablist" aria-label="Các bước phát phiếu" className="flex flex-wrap gap-2">
        {([
          ...(editingId ? [] : [["chon", `1. Chọn mối (${selected.length})`] as const]),
          ["thong-tin", editingId ? "Thông tin phiếu (đang sửa)" : "2. Thông tin phiếu"] as const,
          ["da-phat", `${editingId ? "" : "3. "}Phiếu đã phát (${list?.tickets.length ?? 0})`] as const,
        ]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={shownStep === id} onClick={() => setStep(id)}
            className={`cursor-pointer whitespace-nowrap rounded-lg border-2 px-4 py-2.5 text-sm font-extrabold transition-all ${shownStep === id ? "border-[#0047AB] bg-blue-100 text-[#0047AB] shadow-md shadow-blue-900/15" : "border-slate-300 bg-white text-slate-600 hover:border-[#0047AB]/50 hover:bg-blue-50 hover:text-slate-900"}`}>{label}</button>
        ))}
      </div>
      <form ref={formRef} className={`space-y-3 rounded-xl border-2 border-slate-300 bg-white p-4 shadow-sm ${shownStep === "da-phat" ? "hidden" : ""}`} onSubmit={e => {
        e.preventDefault();
        void run(async () => {
          if (editingId) {
            await request("split-update", { id: editingId, so_phieu: number, ngay_moi: inviteDate, thong_tin: info });
            setOkMsg(`Đã cập nhật phiếu ${number}.`);
            setEditingId(null); setInfo(emptyInfo()); setNumber(""); setStep("da-phat");
            await refresh();
            void loadRfiNumber(project, kind).then(r => setNumber(r.so_phieu)).catch(() => undefined);
            return;
          }
          const { id } = await request<{ id: string }>("split-publish", { id: crypto.randomUUID(), so_phieu: number, ngay_moi: inviteDate, moi_han_ids: selected, thong_tin: info });
          setSelected([]); setNumber(""); setStep("da-phat"); await openTicket(id); await refresh();
          void loadRfiNumber(project, kind).then(r => setNumber(r.so_phieu)).catch(() => undefined);
        });
      }}>
        <h3 className="text-lg font-extrabold text-slate-900">{editingId ? `Sửa phiếu ${number}` : `Phát ${prefix} nghiệm thu ${kindName(kind)}`}</h3>
        <p className="text-sm text-slate-600">{editingId ? "Đổi số phiếu / ngày mời / thông tin in. Danh sách mối giữ nguyên." : kind === "hinh-hoc" ? "Chỉ hiện mối «Mài xong» (chưa kết luận trực quan). Khi nghiệm thu bấm «Trực quan đạt» (tự điền sai số max) rồi chọn Đạt → in biên bản hình học; mối Đạt tự chuyển sang tab siêu âm cùng số phiếu." : "Chỉ hiện mối «Chờ siêu âm» (đã nghiệm thu hình học ĐẠT)."}</p>
        {!editingId && <div className={shownStep === "chon" ? "space-y-3" : "hidden"}>
          <p className="text-xs text-slate-600"><span className="font-semibold text-slate-700">Ngày mời</span> (vd. ngày mai) chọn ở bước «Thông tin phiếu». Ô lọc bên dưới là <span className="font-semibold">ngày mài</span> — để trống nếu muốn lấy hết mối Mài xong.</p>
          <div className="flex flex-wrap items-end gap-2">
            <input aria-label="Tìm mã mối hàn" placeholder="Tìm mã mối" className={field} value={filters.query ?? ""} onChange={setFilter("query")} />
            <label className="grid gap-0.5 text-xs font-semibold text-slate-600">Từ ngày mài<input type="date" className={field} title="Lọc theo ngày mài (không phải ngày mời)" value={filters.dateFrom ?? ""} onChange={setFilter("dateFrom")} /></label>
            <label className="grid gap-0.5 text-xs font-semibold text-slate-600">Đến ngày mài<input type="date" className={field} title="Lọc theo ngày mài (không phải ngày mời)" value={filters.dateTo ?? ""} onChange={setFilter("dateTo")} /></label>
            <input aria-label="Từ mối" placeholder="Từ mối" className={field + " w-36"} value={filters.nameFrom ?? ""} onChange={setFilter("nameFrom")} />
            <input aria-label="Đến mối" placeholder="Đến mối" className={field + " w-36"} value={filters.nameTo ?? ""} onChange={setFilter("nameTo")} />
            <input aria-label="Từ Km" placeholder="Từ Km0+000" className={field + " w-28"} value={filters.kmFrom ?? ""} onChange={setFilter("kmFrom")} />
            <input aria-label="Đến Km" placeholder="Đến Km2+000" className={field + " w-28"} value={filters.kmTo ?? ""} onChange={setFilter("kmTo")} />
            <button type="button" className={button} disabled={!Object.values(filters).some(Boolean)} onClick={() => setFilters({})}>Xoá lọc</button>
          </div>
          {filtered.error && <p role="alert" className="text-xs text-amber-800">{filtered.error}</p>}
          {(filters.dateFrom || filters.dateTo) && (filters.dateFrom ?? "") >= today() && (
            <p role="status" className="text-xs text-amber-800">Ô lọc ngày đang ≥ hôm nay — đây là <b>ngày mài</b>, không phải ngày mời. Xoá lọc rồi chọn mối; ngày mời đặt ở bước sau.</p>
          )}
          <p className="text-xs text-slate-600">{candidates.length}/{list?.candidates.length ?? 0} mối khớp bộ lọc (ngày lọc theo ngày mài).</p>
          {!candidates.length && (list?.candidates.length ?? 0) > 0 && (
            <p className="text-xs text-amber-800">Có {list?.candidates.length} mối đủ điều kiện nhưng không khớp bộ lọc — xoá lọc ngày nếu đang chọn ngày mai.</p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {/* Chọn tất cả = các mối đang hiện (theo ô tìm), tối đa 200 mối một phiếu. */}
            <button type="button" className={button} disabled={busy || !candidates.length}
              onClick={() => setSelected(prev => [...new Set([...prev, ...candidates.map(c => c.moi_han_id)])].slice(0, 200))}>
              Chọn tất cả ({Math.min(candidates.length, 200)})
            </button>
            <button type="button" className={button} disabled={busy || !selected.length} onClick={() => setSelected([])}>Bỏ chọn</button>
            <span className="text-slate-600">Đã chọn {selected.length}{candidates.length > 200 ? " · tối đa 200 mối một phiếu" : ""}</span>
          </div>
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {candidates.map(c => <label key={c.moi_han_id} className="flex min-h-10 items-center gap-3 px-3 text-sm">
              <input type="checkbox" checked={selected.includes(c.moi_han_id)} disabled={busy || (selected.length >= 200 && !selected.includes(c.moi_han_id))}
                onChange={e => setSelected(e.target.checked ? [...selected, c.moi_han_id] : selected.filter(id => id !== c.moi_han_id))} />
              <b title={c.ma_lich_su}>{fieldWeldCode(c.ma_lich_su)}</b><span className="text-slate-600">{kind === "hinh-hoc" ? "Mài xong" : "Chờ siêu âm"} · {dateLabel(c.ngay_mai)}</span>
            </label>)}
            {!candidates.length && <p className="p-3 text-sm text-slate-600">{list ? "Không tìm thấy mối đủ điều kiện." : error ? "Chưa tải được danh sách." : "Đang tải danh sách…"}</p>}
          </div>
        </div>}
        <div className={`space-y-2 rounded-lg border-2 border-slate-300 p-3 ${shownStep === "thong-tin" ? "" : "hidden"}`}>
          <h4 className="-mx-3 -mt-3 mb-1 rounded-t-md bg-slate-200 px-3 py-2 text-sm font-extrabold uppercase tracking-wide text-slate-800">Thông tin phiếu & phát hành</h4>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="grid gap-1 text-sm font-semibold text-slate-800">Số phiếu {prefix}<input maxLength={80} placeholder={kind === "hinh-hoc" ? "RFI-HH-001" : "RFI-SA-001"} className={field} value={number} onChange={e => setNumber(e.target.value)} /></label>
            <label className="grid gap-1 text-sm font-semibold text-slate-800">Ngày mời<input type="date" className={field} value={inviteDate} onChange={e => setInviteDate(e.target.value)} /></label>
            <label className="grid gap-1 text-sm font-semibold text-slate-800">Giờ bắt đầu<input type="time" className={field} value={info.gio_bat_dau} onChange={e => setInfo({ ...info, gio_bat_dau: e.target.value })} /></label>
            <input aria-label="Địa điểm" placeholder="Địa điểm" className={field} value={info.dia_diem} onChange={e => setInfo({ ...info, dia_diem: e.target.value })} />
            <input aria-label="Bên mời (nhà thầu)" placeholder="Bên mời (nhà thầu)" className={field} value={info.ben_moi} onChange={e => setInfo({ ...info, ben_moi: e.target.value })} />
            <input aria-label="Bên nhận (TVGS/CĐT)" placeholder="Bên nhận (TVGS/CĐT)" className={field} value={info.ben_nhan} onChange={e => setInfo({ ...info, ben_nhan: e.target.value })} />
            <input aria-label="Phạm vi" placeholder="Phạm vi" className={field + " sm:col-span-2"} value={info.pham_vi} onChange={e => setInfo({ ...info, pham_vi: e.target.value })} />
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-semibold">Tuyến</span>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={info.tuyen_thuong} onChange={e => setInfo({ ...info, tuyen_thuong: e.target.checked })} />Tuyến thượng</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={info.tuyen_ha} onChange={e => setInfo({ ...info, tuyen_ha: e.target.checked })} />Tuyến hạ</label>
            </div>
          </div>
          <p className="text-xs text-slate-500">Bỏ trống tuyến thì phiếu tự xác định theo mã điểm của mối.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || !number.trim() || !inviteDate || (!editingId && !selected.length)} className={primary}>{editingId ? "Lưu sửa phiếu" : `Phát ${prefix} (${selected.length} mối)`}</button>
          {shownStep === "chon" && <button type="button" className={button} onClick={() => setStep("thong-tin")}>Tiếp: Thông tin phiếu →</button>}
          {shownStep === "thong-tin" && !editingId && <button type="button" className={button} onClick={() => setStep("chon")}>← Chọn mối</button>}
          {editingId && <button type="button" className={button} disabled={busy} onClick={cancelEdit}>Huỷ sửa</button>}
        </div>
        {!number.trim() && selected.length > 0 && <p role="status" className="text-sm text-amber-800">Nhập số phiếu {prefix} thì mới phát được.</p>}
      </form>
      <div className={`space-y-3 rounded-xl border-2 border-slate-300 bg-white p-4 shadow-sm ${shownStep === "da-phat" ? "" : "hidden"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-extrabold text-slate-900">Phiếu đã phát <span className="font-mono text-xs font-semibold text-slate-500">{tickets.length}/{list?.tickets.length ?? 0}</span></h3>
          <button className={button} disabled={busy} onClick={() => run(refresh)}>Tải lại</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Tìm phiếu" placeholder="Tìm số phiếu, ngày, người lập / nghiệm thu…" className={field + " min-w-0 flex-1"} value={ticketQuery} onChange={e => setTicketQuery(e.target.value)} />
          <select aria-label="Lọc trạng thái phiếu" className={field} value={ticketStatus} onChange={e => setTicketStatus(e.target.value as typeof ticketStatus)}>
            <option value="">Tất cả trạng thái</option><option value="cho">Chờ nghiệm thu</option><option value="xong">Đã nghiệm thu</option><option value="pending">Pending</option>
          </select>
        </div>
        {renderTicketTable(tickets, "rfi")}
        {pendingDlg && (
          <PendingDialog
            mode={rfiPendingInfo(pendingDlg.thong_tin) ? "phat-lai" : "hoan"}
            soPhieu={pendingDlg.so_phieu}
            oldDate={pendingDlg.ngay_moi}
            reason={rfiPendingInfo(pendingDlg.thong_tin)?.ly_do}
            onSubmit={(input) => submitPending(pendingDlg, input)}
            onClose={() => setPendingDlg(null)}
          />
        )}
        {list?.tickets.length === 0 && <p className="text-sm text-slate-500">Chưa có phiếu {prefix} trong nhánh này.</p>}
      </div>
    </>}

    {!detail && sub === "accept" && <div className="space-y-3 rounded-xl border-2 border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold text-slate-900">Phiếu chờ nghiệm thu {kindName(kind)}</h3>
        <div className="flex flex-wrap gap-2">
          {onPrintRecords && <button className={primary} disabled={busy || !batchPick.length} onClick={() => void printBatch()}>In mẫu trống hàng loạt ({batchPick.length} phiếu)</button>}
          <button className={button} disabled={busy} onClick={() => run(refresh)}>Tải lại</button>
        </div>
      </div>
      <p className="text-sm text-slate-600">{kind === "hinh-hoc" ? "Ghi kết quả từng mối rồi chốt nghiệm thu để lập biên bản và chuyển các mối Đạt sang siêu âm." : "Mở phiếu siêu âm, ghi kết quả từng mối rồi chốt. Ký biên bản trong mục Hồ sơ nghiệm thu."}</p>
      {renderTicketTable(pendingTickets, "accept")}
      {!pendingTickets.length && <p className="text-sm text-slate-500">Không có phiếu chờ duyệt. Sang tab <b>Phát phiếu RFI</b> để phát phiếu.</p>}
    </div>}

    {!detail && sub === "records" && <div className="space-y-3 rounded-xl border-2 border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold text-slate-900">Hồ sơ nghiệm thu {kindName(kind)}</h3>
        <div className="flex flex-wrap gap-2">
          {onPrintRecords && <button className={primary} disabled={busy || !batchPick.length} onClick={() => void printBatch()}>In hàng loạt ({batchPick.length} phiếu)</button>}
          <button className={button} disabled={busy || !batchPick.length} onClick={() => void bulkSign(true)}>Đánh dấu đã ký ({batchPick.length})</button>
          <button className={button} disabled={busy || !batchPick.length} onClick={() => void bulkSign(false)}>Đặt lại chờ ký</button>
          <button className={button} disabled={busy} onClick={() => { setHeldTick((n) => n + 1); void run(refresh); }}>Tải lại</button>
        </div>
      </div>
      {held.length > 0 && <div className="space-y-2 rounded-lg border-2 border-amber-300 bg-amber-50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-amber-900">Mối treo — chờ TVGS ký ({held.length})</h4>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy} onClick={() => setHeldPick(heldPick.length === held.length ? [] : held.map((w) => w.moi_han_id))}>{heldPick.length === held.length ? "Bỏ chọn hết" : "Chọn tất cả"}</button>
            <button className={primary} disabled={busy || !heldPick.length || !onPrintRecord}
              onClick={() => run(async () => { onPrintRecord?.(await loadHeldRecord(project, kind, heldPick)); })}>In biên bản riêng ({heldPick.length} mối)</button>
            <button className={button} disabled={busy || !heldPick.length} title="Sau khi biên bản riêng đã ký: đưa các mối này ra khỏi danh sách treo"
              onClick={() => run(async () => {
                if (!window.confirm(`Đánh dấu ${heldPick.length} mối đã lập biên bản riêng? Các mối này sẽ ra khỏi danh sách treo.`)) return;
                const r = await markHeldIssued(project, kind, heldPick);
                setOkMsg(`Đã đưa ${r.count} mối ra khỏi danh sách treo.`);
                setHeldPick([]);
                setHeldTick((n) => n + 1);
              })}>Đã lập biên bản riêng</button>
          </div>
        </div>
        <p className="text-xs text-amber-900">Các mối đã Đạt nhưng được gạt khỏi bộ biên bản khi in. Chọn mối (có thể từ nhiều phiếu) rồi «In biên bản riêng» để gom thành một biên bản; ký xong bấm «Đã lập biên bản riêng».</p>
        <div className="grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">
          {held.map((w) => <label key={w.moi_han_id} className={`flex cursor-pointer items-center gap-2 rounded-lg border bg-white px-2 py-1.5 text-sm ${heldPick.includes(w.moi_han_id) ? "border-amber-500" : "border-slate-200"}`}>
            <input type="checkbox" checked={heldPick.includes(w.moi_han_id)} disabled={busy}
              onChange={(e) => setHeldPick(e.target.checked ? [...heldPick, w.moi_han_id] : heldPick.filter((id) => id !== w.moi_han_id))} />
            <span className="font-semibold">{w.ma}</span>
            <span className="text-slate-500">{w.ly_trinh ?? ""}</span>
            <span className="ml-auto text-xs text-slate-500">{w.so_phieu}</span>
          </label>)}
        </div>
      </div>}
      <p className="text-sm text-slate-600">{kind === "sieu-am" ? "In biên bản, ký xong bấm «Đánh dấu: Đã ký» → mối (đã đạt hình học) chuyển «Đạt»." : "In biên bản hình học; đánh dấu đã ký để theo dõi hồ sơ."}</p>
      {renderTicketTable(doneTickets, "records")}
      {!doneTickets.length && <p className="text-sm text-slate-500">Chưa có phiếu đã nghiệm thu.</p>}
    </div>}
    {detail && <div className="space-y-3 rounded-xl border-2 border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button className={button} disabled={busy} onClick={() => { setDetail(null); void run(refresh); }}>← Danh sách</button>
        <button className={button} onClick={() => setDoc("invite")}>Xem phiếu {prefix}</button>
        {kind === "hinh-hoc" && detail.ticket.ngay_nghiem_thu && onGoToUltrasound && detail.items.some(i => i.ket_qua === "Đạt") &&
          <button type="button" className={button} disabled={busy} onClick={() => run(async () => {
            const next = await request<{ sieu_am_id?: string; canh_bao?: string }>("split-forward-ultrasound", { id: detail.ticket.id });
            if (next.canh_bao) { setError(next.canh_bao); return; }
            if (next.sieu_am_id) onGoToUltrasound(next.sieu_am_id);
          })}>Mở hoặc tạo phiếu siêu âm</button>}
        {!detail.ticket.ngay_nghiem_thu && <button className={button} disabled={busy} onClick={() => run(() => openTicket(detail.ticket.id))}>Tải lại số đo</button>}
        {onPrintRecord && <button className={primary} disabled={busy} onClick={() => run(async () => onPrintRecord(await loadGeometryRecord(detail.ticket.id)))}>In biên bản {kindName(kind)}</button>}
        {onPrintRecord && !detail.ticket.ngay_nghiem_thu && <button className={button} disabled={busy} title="In bản nháp tạm ghi Đạt để các bên ký; chưa chốt nghiệm thu nên Nhật ký thi công chưa ghi" onClick={() => run(async () => onPrintRecord(await loadGeometryRecord(detail.ticket.id, true)))}>In biên bản nháp (tạm Đạt)</button>}
        {detail.ticket.ngay_nghiem_thu && (() => {
          const saved = bbntScans(detail.ticket.thong_tin);
          const target = { id: detail.ticket.id, kind: "tach" as const, so_phieu: detail.ticket.so_phieu, thong_tin: detail.ticket.thong_tin };
          return <>
            {scan.node}
            {saved.map((file, i) => (
              <span key={file.url + i} className="inline-flex items-center gap-1">
                <button type="button" className={button} onClick={() => window.open(file.url, "_blank", "noopener")} title={file.ten}>{saved.length > 1 ? `Xem biên bản ${i + 1}` : "Xem biên bản đã lưu"}</button>
                <button type="button" className={`${button} text-rose-700`} disabled={busy} title="Gỡ file scan khỏi phiếu" onClick={() => void run(async () => {
                  if (!window.confirm(`Gỡ ${saved.length > 1 ? `file ${i + 1}` : "biên bản đã ký"} của phiếu ${detail.ticket.so_phieu}? File vẫn còn trong kho lưu trữ.`)) return;
                  await removeBbntScan(target, String(file.doc_id || file.url));
                  setOkMsg(`Đã gỡ ${saved.length > 1 ? `file ${i + 1}` : "biên bản đã ký"} của phiếu ${detail.ticket.so_phieu}.`);
                  await refresh();
                  await openTicket(detail.ticket.id);
                })}>Gỡ</button>
              </span>
            ))}
            {detail.ticket.da_ky && <button className={button} disabled={busy} onClick={() => scan.pick(target)}>{saved.length ? "Tải thêm biên bản đã ký" : "Tải lên biên bản đã ký"}</button>}
          </>;
        })()}
      </div>
      <h3 className="text-lg font-extrabold text-slate-900">{detail.ticket.so_phieu} · Nghiệm thu {kindName(kind)}</h3>
      {kind === "sieu-am" && !canWriteDiaryDate && <p className="text-sm text-slate-600">Chức năng ghi ngày siêu âm đang chờ cập nhật dữ liệu.</p>}
      {canWriteDiaryDate && <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3">
        <h4 className="font-bold text-slate-900">Ghi ngày siêu âm vào nhật ký thi công</h4>
        <p className="text-sm text-slate-700">Chọn các mối đã thực hiện ở cột «Nhật ký siêu âm». Sau lần ghi đầu tiên, mục 3.2 chỉ lấy các mối có ngày siêu âm thực tế của phiếu này.</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700">
            Ngày siêu âm thực tế
            <input type="date" className={field} max={diaryToday} disabled={busy} value={diaryDate} onChange={(e) => setDiaryDate(e.target.value)} />
          </label>
          <button type="button" className={primary} disabled={busy || !diaryPicked.length || !diaryDate || diaryDate > diaryToday}
            onClick={() => void run(() => saveUltrasoundDiaryDate(diaryDate))}>Ghi nhật ký ({diaryPicked.length} mối)</button>
          <button type="button" className={button} disabled={busy || !detail.items.some((i) => i.ngay_sieu_am_thuc_te && diaryPicked.includes(i.moi_han_id))}
            onClick={() => void run(() => saveUltrasoundDiaryDate(null))}>Bỏ ngày đã ghi</button>
        </div>
      </div>}
      <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        void run(async () => {
          let items = detail.items;
          // Mối chọn Đạt nhưng chưa có kết quả kiểm tra → tự ghi (hình học: trực quan Đạt + điền sai số max; siêu âm: siêu âm Đạt) theo ngày nghiệm thu rồi mới chốt.
          const decided = items.filter((i) => !i.ket_qua && (results[i.moi_han_id]?.ket_qua === "Đạt" || results[i.moi_han_id]?.ket_qua === "Không đạt"));
          if (!decided.length) throw new Error("Chọn kết quả ít nhất một mối để xác nhận (được phép chốt lẻ).");
          const need = decided.filter((i) => results[i.moi_han_id]?.ket_qua === "Đạt" && !i.current?.co_the_dat);
          if (need.length) {
            const passDate = await askPassDate({
              title: kind === "hinh-hoc"
                ? `Chọn ngày đạt trước khi chốt — ${need.length} mối`
                : `Chọn ngày siêu âm đạt trước khi chốt — ${need.length} mối`,
              hint: kind === "sieu-am"
                ? "Ghi dữ liệu kiểm tra và nhật ký mục 3.2 theo ngày bạn chọn."
                : "Các mối Đạt chưa có dữ liệu kiểm tra sẽ ghi theo ngày bạn chọn.",
              defaultDate: date,
            });
            if (!passDate) return;
            const response = await markQualityPass(need.map(i => ({ id: i.moi_han_id, ma_lich_su: i.ma_lich_su, phien_ban: i.version ?? 0 })), kind === "hinh-hoc" ? "visual" : "ndt", passDate, "Siêu âm");
            const failed = response.results.find(r => r.error);
            if (failed) throw new Error(`${fieldWeldCode(need.find(i => i.moi_han_id === failed.id)?.ma_lich_su ?? "")}: ${failed.error}`);
            await syncUltrasoundDiary(need.map((i) => i.moi_han_id), passDate);
            const next = await request<Detail>("split-detail", { id: detail.ticket.id });
            setDetail(next);
            items = next.items;
            const still = items.filter((i) => results[i.moi_han_id]?.ket_qua === "Đạt" && !i.ket_qua && !i.current?.co_the_dat);
            if (still.length) throw new Error(`Đã ghi kết quả Đạt nhưng ${still.map(i => fieldWeldCode(i.ma_lich_su)).join(", ")} vẫn chưa đủ điều kiện theo tiêu chí — bổ sung trong Kiểm tra chất lượng.`);
          }
          const payload = items
            .filter((i) => !i.ket_qua && (results[i.moi_han_id]?.ket_qua === "Đạt" || results[i.moi_han_id]?.ket_qua === "Không đạt"))
            .map((i) => ({ id: i.moi_han_id, phien_ban: i.version, ...results[i.moi_han_id] }));
          const done = await request<{ so_moi_chuyen?: number; sieu_am_id?: string; canh_bao?: string; saved?: number; remaining?: number }>("split-complete", {
            id: detail.ticket.id, ngay_nghiem_thu: date, results: payload,
          });
          notifyWeldQualityChanged();
          await openTicket(detail.ticket.id); await refresh();
          if (done.canh_bao) setError(done.canh_bao);
          if ((done.remaining ?? 0) > 0) {
            setOkMsg(`Đã xác nhận ${done.saved ?? payload.length} mối; còn ${done.remaining} mối chưa chọn — có thể chốt lẻ tiếp.`);
            return;
          }
          if (done.so_moi_chuyen) setOkMsg(`Đã chuyển phiếu ${detail.ticket.so_phieu} (${done.so_moi_chuyen} mối Đạt) sang tab «Nghiệm thu Siêu âm».`);
          else if (kind === "sieu-am") setOkMsg(`Đã duyệt phiếu ${detail.ticket.so_phieu}; ký biên bản ở mục Hồ sơ nghiệm thu.`);
          // Tab 1 đã chuyển mối Đạt sang siêu âm → hỏi duyệt siêu âm luôn (Không thì in biên bản như cũ).
          if (done.so_moi_chuyen && done.sieu_am_id && onGoToUltrasound) {
            setAskForward({ soPhieu: detail.ticket.so_phieu, count: done.so_moi_chuyen, sieuAmId: done.sieu_am_id, geometryId: detail.ticket.id });
            return;
          }
          // Chốt xong: mở ngay bộ biên bản để in (mối Đạt chuyển trạng thái tiếp theo).
          if (onPrintRecord && Object.values(results).some((r) => r.ket_qua === "Đạt")) onPrintRecord(await loadGeometryRecord(detail.ticket.id));
        });
      }}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700">
            Ngày hoàn thành / nghiệm thu
            <input type="date" required className={field} min={detail.ticket.ngay_moi}
              disabled={Boolean(detail.ticket.ngay_nghiem_thu) || busy} value={date} onChange={e => setDate(e.target.value)}
              title="Ngày chốt nghiệm thu phiếu" />
          </label>
          {!detail.ticket.ngay_nghiem_thu && date !== today() && today() >= detail.ticket.ngay_moi ? (
            <button type="button" className={button} disabled={busy} onClick={() => setDate(today())}
              title="Đặt ngày hoàn thành phiếu là hôm nay">
              Hôm nay
            </button>
          ) : null}
          <span className="text-sm text-slate-600">{detail.items.length} mối</span>
          {!detail.ticket.ngay_nghiem_thu && <span className="text-sm text-slate-600">· Đạt {counts.pass} · Không đạt {counts.fail} · Chưa chọn {counts.none}</span>}
        </div>
        {!detail.ticket.ngay_nghiem_thu ? (
          <p className="text-xs text-slate-500">
            {kind === "sieu-am" ? "Chọn ngày nghiệm thu phiếu trước khi chốt." : "Chọn ngày nghiệm thu thực tế để ghi vào mục 3.2 nhật ký thi công."}
          </p>
        ) : (
          <p className="text-xs text-emerald-800">
            Đã hoàn thành ngày {dateLabel(detail.ticket.ngay_nghiem_thu)}.
          </p>
        )}
        {!detail.ticket.ngay_nghiem_thu && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm">
          <button type="button" className={button} disabled={busy} onClick={() => setPicked(pendingItems.map(i => i.moi_han_id))}>Tick tất cả</button>
          <button type="button" className={button} disabled={busy || !picked.length} onClick={() => setPicked([])}>Bỏ tick</button>
          <span className="text-slate-600">Đã tick {picked.length}</span>
          <button type="button" className={primary} disabled={busy || !pendingItems.length} onClick={() => run(passPicked)} title="Đặt Đạt cho mối đã tick (hoặc tất cả nếu chưa tick). Dữ liệu kiểm tra Đạt → Kết quả tự nhảy Đạt.">Đạt hàng loạt</button>
          <input aria-label="Lý do không đạt hàng loạt" placeholder="Lý do (cho Không đạt hàng loạt)" className={field + " min-w-0 flex-1"} value={bulkReason} onChange={e => setBulkReason(e.target.value)} />
          <button type="button" className={button} disabled={busy || !picked.length} onClick={() => void run(() => bulkSet("Không đạt"))}>Không đạt hàng loạt</button>
          <button type="button" className={button} disabled={busy || !picked.length} onClick={() => void run(() => bulkSet(""))}>Xoá kết quả</button>
        </div>}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                {!detail.ticket.ngay_nghiem_thu && <th className="w-9 px-3 py-2"><input type="checkbox" aria-label="Tick tất cả" checked={pendingItems.length > 0 && picked.length === pendingItems.length} onChange={e => setPicked(e.target.checked ? pendingItems.map(i => i.moi_han_id) : [])} /></th>}
                <th className="px-3 py-2">Mã mối</th><th className="px-3 py-2">Lý trình</th><th className="px-3 py-2">Dữ liệu kiểm tra</th><th className="w-64 px-3 py-2">Kết quả</th>
                {canWriteDiaryDate && <th className="whitespace-nowrap px-3 py-2">
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" aria-label="Chọn tất cả mối để ghi nhật ký" disabled={busy || !detail.items.length}
                      checked={detail.items.length > 0 && diaryPicked.length === detail.items.length}
                      onChange={(e) => setDiaryPicked(e.target.checked ? detail.items.map((i) => i.moi_han_id) : [])} />
                    Nhật ký siêu âm
                  </label>
                </th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {detail.items.map(i => {
                const data = detail.ticket.ngay_nghiem_thu ? i.du_lieu_chot : i.current;
                const canPass = kind === "sieu-am"
                  ? i.current?.ket_qua_ndt?.trim() !== "Không đạt"
                  : Boolean(i.current?.co_the_dat) || i.current?.truc_quan?.trim() !== "Đạt";
                const res = results[i.moi_han_id];
                return <tr key={i.moi_han_id} className="hover:bg-slate-50">
                  {!detail.ticket.ngay_nghiem_thu && <td className="px-3 py-1.5">{!i.ket_qua && <input type="checkbox" aria-label={"Tick " + fieldWeldCode(i.ma_lich_su)} checked={picked.includes(i.moi_han_id)} onChange={e => setPicked(e.target.checked ? [...picked, i.moi_han_id] : picked.filter(id => id !== i.moi_han_id))} />}</td>}
                  <td className="whitespace-nowrap px-3 py-1.5 font-bold" title={i.ma_lich_su}>{fieldWeldCode(i.ma_lich_su)}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 font-mono text-xs">{i.ly_trinh ?? "—"}</td>
                  <td className="px-3 py-1.5 text-xs text-slate-600" title={evidenceText(kind, data)}>{evidenceShort(kind, data)}</td>
                  <td className="px-3 py-1.5">
                    {i.ket_qua ? <span className={`inline-block rounded-md px-2 py-1 text-xs font-semibold ${i.ket_qua === "Đạt" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{i.ket_qua}{i.ly_do ? ` · ${i.ly_do}` : ""}</span> : <div className="flex flex-col gap-1">
                      <select
                        aria-label={"Kết quả " + i.ma_lich_su}
                        disabled={busy}
                        className={field + " min-h-9 w-full py-1"}
                        value={res?.ket_qua || ""}
                        onChange={(e) => void run(() => applyResult(i, e.target.value))}
                      >
                        <option value="">Chưa chọn</option><option disabled={!canPass} value="Đạt">Đạt</option><option value="Không đạt">Không đạt</option>
                      </select>
                      {res?.ket_qua === "Không đạt" && <input required maxLength={1000} aria-label={"Lý do " + i.ma_lich_su} placeholder="Lý do không đạt → Sửa chữa/khắc phục" className={field + " min-h-9 w-full py-1"} value={res.ly_do || ""} onChange={e => patch(i.moi_han_id, { ly_do: e.target.value })} />}
                      {!canPass && !res?.ket_qua && <span className="text-xs text-amber-800">{kind === "hinh-hoc" ? "Số đo / chiều dài mài chưa đạt — bổ sung trong Kiểm tra chất lượng." : "Siêu âm đã ghi Không đạt."}</span>}
                    </div>}
                  </td>
                  {canWriteDiaryDate && <td className="whitespace-nowrap px-3 py-1.5">
                    <label className="inline-flex min-h-9 items-center gap-2">
                      <input type="checkbox" aria-label={`Ghi nhật ký mối ${fieldWeldCode(i.ma_lich_su)}`} disabled={busy}
                        checked={diaryPicked.includes(i.moi_han_id)} onChange={(e) => setDiaryPicked(e.target.checked ? [...diaryPicked, i.moi_han_id] : diaryPicked.filter((id) => id !== i.moi_han_id))} />
                      {i.ngay_sieu_am_thuc_te ? dateLabel(i.ngay_sieu_am_thuc_te) : "Chưa ghi"}
                    </label>
                  </td>}
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        {!detail.ticket.ngay_nghiem_thu && (
          <button
            className={primary}
            disabled={busy || counts.pass + counts.fail === 0}
            title={counts.none > 0
              ? `Xác nhận ${counts.pass + counts.fail} mối đã chọn (còn ${counts.none} mối — chốt lẻ được).`
              : `Chốt nghiệm thu phiếu ngày ${dateLabel(date)}`}
          >
            {counts.none > 0
              ? `Xác nhận ${counts.pass + counts.fail} mối đã chọn (${dateLabel(date)})`
              : `Nghiệm thu → hoàn thành (${dateLabel(date)})`}
          </button>
        )}
        {!detail.ticket.ngay_nghiem_thu && counts.none > 0 && counts.pass + counts.fail > 0 && (
          <p className="text-xs text-amber-800">Còn {counts.none} mối chưa chọn — được phép xác nhận lẻ các mối đã chọn; phiếu chỉ đóng khi chọn hết.</p>
        )}
        {!detail.ticket.ngay_nghiem_thu && counts.pass + counts.fail === 0 && (
          <p className="text-xs text-amber-800">Chọn kết quả từng mối hoặc «Đạt hàng loạt» — dữ liệu kiểm tra Đạt sẽ tự nhảy Kết quả Đạt.</p>
        )}
      </form>
    </div>}
    {doc === "invite" && detail && createPortal(<WeldAcceptanceDocument onClose={() => setDoc(null)} loadInviteCodes={async () => (await request<Detail>("split-detail", { id: detail.ticket.id })).items} view={{ kind: "rfi", rfi: {
      projectName,
      rfi: { ...detail.ticket, trang_thai: detail.ticket.ngay_nghiem_thu ? "Đã hoàn thành" : "Đã phát hành", created_at: "",
        tong_moi: detail.items.length, con_lai: detail.ticket.ngay_nghiem_thu ? 0 : detail.items.length,
        thong_tin: { ...(detail.ticket.thong_tin ?? {}), loai_rfi: detail.ticket.thong_tin?.loai_rfi === "ca-hai" ? "ca-hai" : "nghiem-thu", nt_hinh_hoc: kind === "hinh-hoc" ? "1" : "", nt_sieu_am: kind === "sieu-am" ? "1" : "" } },
      welds: detail.items.map(i => ({ moi_han_id: i.moi_han_id, ma_lich_su: i.ma_lich_su, ma_hien_truong: i.ma_hien_truong, ly_trinh: i.ly_trinh ?? null, ma_diem: i.ma_diem ?? null,
        con_hieu_luc: !detail.ticket.ngay_nghiem_thu, ngay_thuc_hien: null, vi_do: null, kinh_do: null,
        phien_ban: i.version ?? 0, tinh_trang: i.ket_qua ?? "Chưa nghiệm thu", du_dieu_kien_nghiem_thu: Boolean(i.current?.co_the_dat) })),
    } }} />, document.body)}
    {askForward && createPortal(
      <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ask-forward-title">
        <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
          <h2 id="ask-forward-title" className="text-lg font-extrabold text-slate-900">Duyệt siêu âm luôn?</h2>
          <p className="text-sm text-slate-700">
            Phiếu <b>{askForward.soPhieu}</b> đã duyệt hình học xong, <b>{askForward.count} mối Đạt</b> đã chuyển sang tab «Nghiệm thu Siêu âm».
            Bạn có muốn duyệt siêu âm cho phiếu này ngay không?
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => {
              const { geometryId } = askForward;
              setAskForward(null);
              // Không: ở lại tab 1, in biên bản hình học như trước.
              if (onPrintRecord) void run(async () => onPrintRecord(await loadGeometryRecord(geometryId)));
            }}>Không</button>
            <button type="button" className={primary} disabled={busy} autoFocus onClick={() => {
              const { sieuAmId } = askForward;
              setAskForward(null);
              onGoToUltrasound?.(sieuAmId);
            }}>Có, duyệt ngay</button>
          </div>
        </div>
      </div>,
      document.body,
    )}
    {passDateDlg && createPortal(
      <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="pass-date-title">
        <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
          <h2 id="pass-date-title" className="text-lg font-extrabold text-slate-900">{passDateDlg.title}</h2>
          {passDateDlg.hint ? <p className="text-sm text-slate-600">{passDateDlg.hint}</p> : null}
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            Ngày đạt
            <input
              type="date"
              autoFocus
              className={field}
              value={passDateValue}
              max={today()}
              onChange={(e) => setPassDateValue(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={button} onClick={() => closePassDate(false)}>Hủy</button>
            <button
              type="button"
              className={primary}
              disabled={!passDateValue}
              onClick={() => closePassDate(true)}
            >
              Xác nhận
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )}
  </section>;
}
