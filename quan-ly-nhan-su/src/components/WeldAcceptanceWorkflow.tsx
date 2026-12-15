"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import RowActionsMenu from "@/components/RowActionsMenu";
import GtusBbntPrintDialog from "@/components/GtusBbntPrintDialog";
import GtusRfiDialog from "@/components/GtusRfiDialog";
import PendingDialog from "@/components/PendingDialog";
import { useBbntScan } from "@/components/useBbntScan";
import GtusAcceptanceTab, { gtusTicketNo } from "@/components/GtusAcceptanceTab";
import AcceptanceSummaryTab from "@/components/AcceptanceSummaryTab";
import { loadProjectOptions } from "@/lib/projectsDb";
import { loadGtusCandidates, type GtusCandidate, loadRfiCandidates, loadRfiDetail, loadRfis, loadRfiNumber, deleteRfi, publishRfi, saveWeldPayments, setRfiChildSign, setRfiPending, rfiPendingInfo, bbntScanInfo, updateRfi, type RecordSet, type RfiSummary, type RfiWeld } from "@/lib/weldQualityClient";
import { rfiScope, type RfiCandidate, type RfiCandidateFilter } from "@/lib/weldAcceptance";
import SplitWeldAcceptance, { type SplitKind } from "@/components/SplitWeldAcceptance";
import WeldAcceptanceDocument, { type DocKind } from "@/components/WeldAcceptanceDocument";
import WeldAcceptancePrintPack from "@/components/WeldAcceptancePrintPack";
import WeldAcceptanceBatchPrint from "@/components/WeldAcceptanceBatchPrint";
import WeldAcceptanceRfiBatchPrint from "@/components/WeldAcceptanceRfiBatchPrint";
import RfiIssuedListDocument from "@/components/RfiIssuedListDocument";
import RfiSummaryTableDocument from "@/components/RfiSummaryTableDocument";
import ThuBaoDocument from "@/components/ThuBaoDocument";
import { fieldWeldCode, parseCoordinateCode } from "@/lib/weldCode";

const input = "min-h-11 min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-2 text-base sm:text-sm";
const btn = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";
const primary = `${btn} bg-[#0047AB] text-white hover:bg-[#00388A]`;
const secondary = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const today = () => new Date().toLocaleDateString("sv-SE");
const message = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi xảy ra.");

const LS_PROJECT = "weld-acceptance-project-id";
const rfiDraftKey = (projectId: string) => `weld-rfi-draft:${projectId}`;

type Project = { id: string; name: string };
type View = { kind: DocKind; rfi?: { rfi: RfiSummary; welds: RfiWeld[]; projectName: string }; record?: RecordSet } | null;
type RfiThongTin = {
  dia_diem: string;
  ben_moi: string;
  ben_nhan: string;
  pham_vi: string;
  giam_sat: string;
  tuyen_thuong: boolean;
  tuyen_ha: boolean;
  gio_bat_dau: string;
  nt_hinh_hoc: boolean;
  nt_sieu_am: boolean;
  /** "gtus" = phiếu giám sát và nghiệm thu giải toả ứng suất ray (theo tuyến, không cần chọn mối). */
  cong_viec: string;
  /** Phiếu GTUS: id và mã các thanh LWR đã chọn (cách nhau bằng dấu phẩy). */
  lwr_ids: string;
  lwr_codes: string;
};

const emptyThongTin = (): RfiThongTin => ({
  dia_diem: "", ben_moi: "", ben_nhan: "", pham_vi: "", giam_sat: "",
  // Giờ nghiệm thu gợi ý sẵn 8h00 cho mọi loại phiếu (nghiệm thu / theo dõi / cả giám sát và nghiệm thu).
  tuyen_thuong: false, tuyen_ha: false, gio_bat_dau: "08:00", nt_hinh_hoc: true, nt_sieu_am: true, cong_viec: "", lwr_ids: "", lwr_codes: "",
});

function thongTinToPayload(t: RfiThongTin): Record<string, string> {
  return {
    dia_diem: t.dia_diem,
    ben_moi: t.ben_moi,
    ben_nhan: t.ben_nhan,
    pham_vi: t.pham_vi,
    giam_sat: t.giam_sat,
    tuyen_thuong: t.tuyen_thuong ? "1" : "",
    tuyen_ha: t.tuyen_ha ? "1" : "",
    gio_bat_dau: t.gio_bat_dau,
    nt_hinh_hoc: t.nt_hinh_hoc ? "1" : "",
    nt_sieu_am: t.nt_sieu_am ? "1" : "",
    cong_viec: t.cong_viec,
    lwr_ids: t.lwr_ids,
    lwr_codes: t.lwr_codes,
  };
}

function thongTinFromStored(raw: Record<string, string> | undefined): RfiThongTin {
  const t = raw ?? {};
  return {
    dia_diem: t.dia_diem ?? "",
    ben_moi: t.ben_moi ?? "",
    ben_nhan: t.ben_nhan ?? "",
    pham_vi: t.pham_vi ?? "",
    giam_sat: t.giam_sat ?? "",
    tuyen_thuong: t.tuyen_thuong === "1" || t.tuyen_thuong === "true",
    tuyen_ha: t.tuyen_ha === "1" || t.tuyen_ha === "true",
    gio_bat_dau: t.gio_bat_dau ?? "",
    nt_hinh_hoc: t.nt_hinh_hoc == null ? true : t.nt_hinh_hoc === "1",
    nt_sieu_am: t.nt_sieu_am == null ? true : t.nt_sieu_am === "1",
    cong_viec: t.cong_viec ?? "",
    lwr_ids: t.lwr_ids ?? "",
    lwr_codes: t.lwr_codes ?? "",
  };
}

function loadRfiDraft(projectId: string): Partial<RfiThongTin> | null {
  try {
    const raw = window.localStorage.getItem(rfiDraftKey(projectId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<RfiThongTin>;
    const gtusLeft = /^\s*[HT][TP]\d{4}/.test(String(draft.giam_sat ?? ""));
    return { ...draft, cong_viec: "", lwr_ids: "", lwr_codes: "", ...(gtusLeft ? { giam_sat: "", tuyen_thuong: false, tuyen_ha: false } : {}) };
  } catch {
    return null;
  }
}

function saveRfiDraft(projectId: string, t: RfiThongTin) {
  try {
    window.localStorage.setItem(rfiDraftKey(projectId), JSON.stringify({
      // Lựa chọn thanh của phiếu GTUS (giám sát, tuyến, LWR) chỉ thuộc phiếu GTUS đó, không nhớ sang phiếu khác.
      dia_diem: t.dia_diem, ben_moi: t.ben_moi, ben_nhan: t.ben_nhan, pham_vi: t.pham_vi, giam_sat: t.cong_viec === "gtus" ? "" : t.giam_sat,
      tuyen_thuong: t.cong_viec === "gtus" ? false : t.tuyen_thuong, tuyen_ha: t.cong_viec === "gtus" ? false : t.tuyen_ha, gio_bat_dau: t.gio_bat_dau,
      nt_hinh_hoc: t.nt_hinh_hoc, nt_sieu_am: t.nt_sieu_am, cong_viec: "",
    }));
  } catch { /* ignore */ }
}

function inferRoutes(welds: { ma_diem?: string | null }[]): { upper: boolean; lower: boolean } {
  const routes = welds.map((w) => parseCoordinateCode(w.ma_diem ?? "")?.prefix);
  return {
    upper: routes.some((r) => r === "TT" || r === "TP"),
    lower: routes.some((r) => r === "HT" || r === "HP"),
  };
}

export default function WeldAcceptanceWorkflow() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState("");
  type Mode = "rfi" | SplitKind | "gtus" | "tong-hop";
  const [mode, setMode] = useState<Mode>("rfi");
  // Modal «Duyệt siêu âm luôn?» → Có: sang tab siêu âm và mở sẵn phiếu vừa chuyển.
  const [openUltrasoundId, setOpenUltrasoundId] = useState<string | null>(null);
  const goToUltrasound = useCallback((id: string) => { setOpenUltrasoundId(id); setMode("sieu-am"); }, []);
  const clearOpenUltrasound = useCallback(() => setOpenUltrasoundId(null), []);
  const [view, setView] = useState<View>(null);
  const [editRfiId, setEditRfiId] = useState<string | null>(null);
  const [issuedList, setIssuedList] = useState<{ rfis: RfiSummary[]; unassigned: RfiCandidate[] } | null>(null);
  const [printPack, setPrintPack] = useState<RecordSet | null>(null);
  const [printBatch, setPrintBatch] = useState<{ records: RecordSet[]; onPrinted?: () => void } | null>(null);
  const consumeEditRfi = useCallback(() => setEditRfiId(null), []);

  useEffect(() => {
    const remembered = (() => {
      try { return window.localStorage.getItem(LS_PROJECT) || ""; } catch { return ""; }
    })();
    loadProjectOptions().then((list) => {
      setProjects(list);
      const phuQuoc = list.find((project) => project.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes("phu quoc"));
      setProjectId((cur) => cur || phuQuoc?.id || (remembered && list.some((p) => p.id === remembered) ? remembered : list[0]?.id) || "");
    }).catch(() => setProjects([]));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    try { window.localStorage.setItem(LS_PROJECT, projectId); } catch { /* ignore */ }
  }, [projectId]);

  const projectName = projects.find((p) => p.id === projectId)?.name ?? "";

  async function openRfi(rfi: RfiSummary) {
    const d = await loadRfiDetail(rfi.id);
    setView({ kind: "rfi", rfi: { rfi: d.rfi, welds: d.welds, projectName } });
  }
  function startEditRfi(rfi: RfiSummary) {
    setView(null);
    setMode("rfi");
    setEditRfiId(rfi.id);
  }

  return (
    <div className="px-4 sm:px-6 pb-8 no-print-root">
      <div className="no-print mb-3">
        <select
          className={`${input} w-full`}
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          aria-label="Dự án"
        >
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {/* Thẻ kiểu sổ: tab bo góc phía trên, tab đang chọn liền khối với khung nội dung bên dưới. */}
      <div role="tablist" aria-label="Phương án nghiệm thu" className="no-print -mx-4 flex items-end gap-1 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-1">
        {([
          ["rfi", "Phát phiếu RFI"],
          ["hinh-hoc", "Nghiệm thu Hình Học"],
          ["sieu-am", "Nghiệm thu Siêu âm"],
          ["gtus", "Giải toả ứng suất"],
          ["tong-hop", "Tổng hợp nghiệm thu"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
            className={`relative shrink-0 cursor-pointer rounded-t-xl border-2 border-b-0 px-3 text-xs font-bold transition-colors sm:px-4 sm:text-sm ${mode === id
              ? "z-10 -mb-[2px] border-[#0047AB] bg-white py-3 text-[#0047AB]"
              : "border-slate-200 bg-slate-100 py-2.5 text-slate-600 hover:bg-white hover:text-slate-900"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="rounded-b-xl rounded-tr-xl border-2 border-[#0047AB] bg-white p-3 sm:p-4">
        {!projectId ? <p className="text-sm text-slate-500">Chọn dự án.</p> : (<>
        {mode === "gtus" && <GtusAcceptanceTab key={projectId} projectId={projectId} projectName={projectName} />}
        {mode === "tong-hop" && <AcceptanceSummaryTab key={projectId} projectId={projectId} projectName={projectName} />}
        {mode !== "rfi" && mode !== "gtus" && mode !== "tong-hop" && (
          <div className="mb-4">
            {/* Phiếu được phát trong tab RFI; hai tab chuyên môn dùng để duyệt và xem hồ sơ. */}
            <SplitWeldAcceptance key={projectId + mode} project={projectId} projectName={projectName}
              kind={mode} stage="duyet" onPrintRecord={setPrintPack} onPrintRecords={(records, onPrinted) => setPrintBatch({ records, onPrinted })}
              onGoToUltrasound={mode === "hinh-hoc" ? goToUltrasound : undefined}
              initialTicketId={mode === "sieu-am" ? openUltrasoundId : null} onInitialTicketOpened={clearOpenUltrasound} />
          </div>
        )}
        {mode === "rfi" && (
          <div className="no-print">
            <RfiPanel
              key={projectId}
              projectId={projectId}
              projects={projects}
              onProjectChange={setProjectId}
              editRfiId={editRfiId}
              onEditConsumed={consumeEditRfi}
              onOpen={openRfi}
              onOpenIssuedList={setIssuedList}
            />
          </div>
        )}
        </>)}
      </div>
      {view && createPortal(
        <WeldAcceptanceDocument
          view={view}
          onClose={() => setView(null)}
          onEditRfi={view.kind === "rfi" ? startEditRfi : undefined}
        />,
        document.body,
      )}
      {issuedList && createPortal(
        <RfiIssuedListDocument projectName={projectName} {...issuedList} onClose={() => setIssuedList(null)} />,
        document.body,
      )}
      {printBatch?.records.length ? createPortal(
        <WeldAcceptanceBatchPrint records={printBatch.records} onClose={() => setPrintBatch(null)} onPrinted={printBatch.onPrinted} />,
        document.body,
      ) : null}
      {printPack && createPortal(
        <WeldAcceptancePrintPack record={printPack} onClose={() => setPrintPack(null)} />,
        document.body,
      )}
    </div>
  );
}


function RfiPanel({
  projectId,
  editRfiId,
  onEditConsumed,
  onOpen,
  onOpenIssuedList,
  projects,
  onProjectChange,
}: {
  projectId: string;
  /** Danh sách dự án + đổi dự án ngay trong bộ lọc chọn mối. */
  projects?: { id: string; name: string }[];
  onProjectChange?: (id: string) => void;
  editRfiId: string | null;
  onEditConsumed: () => void;
  onOpen: (r: RfiSummary) => unknown;
  onOpenIssuedList: (list: { rfis: RfiSummary[]; unassigned: RfiCandidate[] }) => void;
}) {
  const [kind, setKind] = useState<"nghiem-thu" | "theo-doi" | "ca-hai">("nghiem-thu");
  const [gtusPrint, setGtusPrint] = useState<RfiSummary | null>(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [pendingDlg, setPendingDlg] = useState<RfiSummary | null>(null);
  const [gtusManage, setGtusManage] = useState<RfiSummary | null>(null);
  const monitoring = kind === "theo-doi";
  const [filters, setFilters] = useState<RfiCandidateFilter>({});
  const [rows, setRows] = useState<RfiCandidate[]>([]);
  const [info, setInfo] = useState<{
    missing: string[];
    excluded: Record<string, number>;
    total: number;
    maiXongInRfi: number;
    heldRfis: { id: string; so_phieu: string; ngay_moi: string; total: number; maiXong: number }[];
  } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rfis, setRfis] = useState<RfiSummary[]>([]);
  const [rfiPick, setRfiPick] = useState<string[]>([]);
  const [rfiBatch, setRfiBatch] = useState<RfiSummary[] | null>(null);
  const [unassigned, setUnassigned] = useState<RfiCandidate[]>([]);
  const [soPhieu, setSoPhieu] = useState("");
  const [ngayMoi, setNgayMoi] = useState(today());
  const [thongTin, setThongTin] = useState<RfiThongTin>(() => {
    const draft = loadRfiDraft(projectId);
    return { ...emptyThongTin(), ...draft };
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [rfiTab, setRfiTab] = useState<"publish" | "issued" | "thu-bao">("publish");
  const [publishStep, setPublishStep] = useState<"kind" | "welds" | "details">("kind");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const projectName = projects?.find((p) => p.id === projectId)?.name ?? "";
  // Thanh toán theo phiếu: áp cho các mối đã nghiệm thu Đạt của RFI (tỷ lệ 30/50/70/100%).
  const [payment, setPayment] = useState<{ rfi: RfiSummary; ids: string[]; rate: string; note: string } | null>(null);
  const paymentDialog = useRef<HTMLDialogElement | null>(null);
  const paymentOpen = Boolean(payment);
  useEffect(() => {
    if (paymentOpen) paymentDialog.current?.showModal();
    else paymentDialog.current?.close();
  }, [paymentOpen]);
  const requestId = useRef(crypto.randomUUID());
  const editFormRef = useRef<HTMLDivElement | null>(null);
  const publishDialogRef = useRef<HTMLDialogElement | null>(null);

  // Danh sách phiếu đã phát (nặng) chỉ tải khi mở tab «Danh sách phiếu đã phát»; tab «Phát phiếu» chỉ cần số phiếu + mối.
  const [listLoading, setListLoading] = useState(false);
  const listFresh = useRef(false);
  const rfiTabRef = useRef<"publish" | "issued" | "thu-bao">("publish");
  rfiTabRef.current = rfiTab;
  const loadList = useCallback(async () => {
    setListLoading(true);
    try {
      const { rfis } = await loadRfis(projectId);
      setRfis(rfis);
      listFresh.current = true;
    } finally { setListLoading(false); }
  }, [projectId]);
  const refresh = useCallback(async (keepSoPhieu = false) => {
    listFresh.current = false;
    const tasks: Promise<unknown>[] = [
      loadRfiCandidates(projectId, {}).then((c) => setUnassigned(c.rows)),
    ];
    if (!keepSoPhieu) tasks.push(loadRfiNumber(projectId).then(({ so_phieu }) => setSoPhieu(so_phieu)));
    if (rfiTabRef.current === "issued") tasks.push(loadList());
    const results = await Promise.allSettled(tasks);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) throw failed.reason;
  }, [projectId, loadList]);
  useEffect(() => {
    if (rfiTab === "issued" && !listFresh.current) loadList().catch((e) => setError(message(e)));
  }, [rfiTab, loadList]);
  const scan = useBbntScan({ onDone: async (m) => { setOkMsg(m); await refresh(true); }, onError: setError });

  async function bulkChildSigning(signed: boolean) {
    setBusy(true); setError("");
    try {
      const todo = rfis.filter((r) => rfiPick.includes(r.id) && r.child_signing?.canSign && Boolean(r.child_signing.allSigned) !== signed);
      for (const r of todo) await setRfiChildSign(r.id, signed ? "Đã ký" : "Chờ ký");
      setOkMsg(`Đã ${signed ? "đánh dấu cả bộ đã ký" : "đặt lại chờ ký"} ${todo.length} phiếu.`);
      setRfiPick([]);
      await refresh(true);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  async function toggleChildSigning(rfi: RfiSummary) {
    setBusy(true); setError("");
    try {
      await setRfiChildSign(rfi.id, rfi.child_signing?.allSigned ? "Chờ ký" : "Đã ký");
      await refresh(true);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    setRows([]); setInfo(null); setSelected(new Set()); setError(""); setOkMsg("");
    setEditingId(null);
    setRfis([]); listFresh.current = false;
    requestId.current = crypto.randomUUID();
    const draft = loadRfiDraft(projectId);
    setThongTin({ ...emptyThongTin(), ...draft });
    refresh().catch((e) => setError(message(e)));
  }, [projectId, refresh]);

  useEffect(() => {
    setRows([]); setInfo(null); setSelected(new Set());
  }, [kind]);

  useEffect(() => {
    if (!editRfiId) return;
    let live = true;
    setBusy(true);
    loadRfiDetail(editRfiId)
      .then((d) => {
        if (!live) return;
        setRfiTab("publish");
        setEditingId(d.rfi.id);
        setSoPhieu(d.rfi.so_phieu);
        setNgayMoi(d.rfi.ngay_moi);
        const info = thongTinFromStored(d.rfi.thong_tin);
        const inferred = inferRoutes(d.welds);
        setThongTin({
          ...info,
          tuyen_thuong: d.rfi.thong_tin?.tuyen_thuong == null ? inferred.upper : info.tuyen_thuong,
          tuyen_ha: d.rfi.thong_tin?.tuyen_ha == null ? inferred.lower : info.tuyen_ha,
        });
        setKind(d.rfi.thong_tin?.loai_rfi === "theo-doi" ? "theo-doi" : d.rfi.thong_tin?.loai_rfi === "ca-hai" ? "ca-hai" : "nghiem-thu");
        setOkMsg(`Đang sửa phiếu ${d.rfi.so_phieu}. Lưu sẽ cập nhật thông tin in (không đổi danh sách mối).`);
        setBusy(false);
        onEditConsumed();
        requestAnimationFrame(() => editFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      })
      .catch((e) => setError(message(e)))
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [editRfiId, onEditConsumed]);

  useEffect(() => {
    saveRfiDraft(projectId, thongTin);
  }, [projectId, thongTin]);

  async function search() {
    setBusy(true); setError(""); setOkMsg("");
    try {
      const r = await loadRfiCandidates(projectId, filters);
      setRows(r.rows);
      setInfo({
        missing: r.missingChainage,
        excluded: r.excluded,
        total: r.total,
        maiXongInRfi: r.maiXongInRfi ?? 0,
        heldRfis: r.heldRfis ?? [],
      });
      // Tự chọn toàn bộ kết quả tìm được để sẵn sàng phát phiếu mới.
      setSelected(new Set(r.rows.map((row) => row.id)));
      if (!r.rows.length) {
        const held = (r.heldRfis ?? []).slice(0, 3).map((t) => `${t.so_phieu} (${t.maiXong} Mài xong, mời ${t.ngay_moi})`).join("; ");
        setOkMsg(r.total > 0
          ? `Có ${r.total} mối đủ điều kiện nhưng không khớp bộ lọc. Ô ngày là ngày hàn (không phải ngày mời) — xoá lọc ngày rồi tìm lại.`
          : (r.maiXongInRfi ?? 0) > 0
            ? `${r.maiXongInRfi} mối Mài xong đã nằm trong RFI còn hiệu lực${held ? `: ${held}` : ""}. Vào tab phiếu đã phát → sửa ngày mời thành ngày mai, hoặc nghiệm thu/xoá phiếu cũ — không phát phiếu mới trùng mối.`
            : "Không có mối đủ điều kiện. Kiểm tra nhật ký hàn / kiểm tra chất lượng.");
      }
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }

  async function publish() {
    setBusy(true); setError(""); setOkMsg("");
    try {
      const payload = thongTinToPayload(thongTin);
      if (editingId) {
        await updateRfi({ id: editingId, so_phieu: soPhieu, ngay_moi: ngayMoi, thong_tin: payload });
        setOkMsg(`Đã cập nhật phiếu ${soPhieu}.`);
        setEditingId(null);
        requestId.current = crypto.randomUUID();
        await refresh();
        return;
      }
      await publishRfi({
        id: requestId.current,
        du_an_id: projectId,
        so_phieu: soPhieu,
        ngay_moi: ngayMoi,
        moi_han_ids: monitoring ? [] : [...selected],
        thong_tin: payload,
        loai_rfi: kind,
        filters,
      });
      const weldCount = selected.size;
      requestId.current = crypto.randomUUID();
      setSelected(new Set());
      await refresh();
      if (!monitoring) {
        await search();
      }
      setRfiTab("issued");
      setPublishStep("kind");
      setOkMsg(monitoring ? "Đã phát phiếu theo dõi mới." : `Đã phát phiếu yêu cầu mới (${weldCount} mối).`);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }

  function beginEdit(r: RfiSummary) {
    setBusy(true);
    setError("");
    setOkMsg("");
    loadRfiDetail(r.id)
      .then((d) => {
        setRfiTab("publish");
        setKind(d.rfi.thong_tin?.loai_rfi === "theo-doi" ? "theo-doi" : d.rfi.thong_tin?.loai_rfi === "ca-hai" ? "ca-hai" : "nghiem-thu");
        setEditingId(d.rfi.id);
        setSoPhieu(d.rfi.so_phieu);
        setNgayMoi(d.rfi.ngay_moi);
        const info = thongTinFromStored(d.rfi.thong_tin);
        const inferred = inferRoutes(d.welds);
        setThongTin({
          ...info,
          tuyen_thuong: d.rfi.thong_tin?.tuyen_thuong == null ? inferred.upper : info.tuyen_thuong,
          tuyen_ha: d.rfi.thong_tin?.tuyen_ha == null ? inferred.lower : info.tuyen_ha,
        });
        setOkMsg(`Đang sửa phiếu ${d.rfi.so_phieu}. Đổi thông tin bên dưới rồi bấm «Lưu sửa phiếu».`);
        requestAnimationFrame(() => editFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      })
      .catch((e) => setError(message(e)))
      .finally(() => setBusy(false));
  }

  function cancelEdit() {
    setEditingId(null);
    setOkMsg("");
    refresh().catch((e) => setError(message(e)));
  }

  /** Mở hộp thoại Pending (huỷ / không thực hiện) hoặc Phát lại với ngày mới; số phiếu giữ nguyên. */
  function togglePending(r: RfiSummary) { if (!busy) setPendingDlg(r); }
  async function submitPending(r: RfiSummary, input: { ly_do?: string; ngay_moi?: string }) {
    const pend = rfiPendingInfo(r.thong_tin);
    await setRfiPending({ id: r.id, kind: "rfi", hanh_dong: pend ? "phat-lai" : "hoan", ...input });
    setError("");
    setOkMsg(pend ? `Đã phát lại phiếu ${r.so_phieu} (ngày mời ${input.ngay_moi}).` : `Phiếu ${r.so_phieu} chuyển sang Pending.`);
    await refresh(true);
  }
  async function removeRfi(r: RfiSummary) {
    if (busy || !window.confirm(`Xóa phiếu ${r.so_phieu}?\n\nHồ sơ nháp liên quan sẽ bị xóa. Các mối hàn được giữ lại để phát phiếu mới. Không thể hoàn tác.`)) return;
    setBusy(true); setError(""); setOkMsg("");
    try {
      await deleteRfi(r.id);
      setRfis((current) => current.filter((item) => item.id !== r.id));
      if (editingId === r.id) {
        setEditingId(null);
        requestId.current = crypto.randomUUID();
      }
      setRows([]); setInfo(null); setSelected(new Set());
      setOkMsg(`Đã xóa phiếu ${r.so_phieu}.`);
      await refresh(editingId !== null && editingId !== r.id);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }

  const toggle = (id: string) => setSelected((cur) => {
    const n = new Set(cur);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const set = (k: keyof RfiCandidateFilter) => (e: React.ChangeEvent<HTMLInputElement>) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  const gtus = monitoring && thongTin.cong_viec === "gtus";
  // Phiếu GTUS: tìm các thanh LWR đã hoàn thành (đã đưa lên track map) thay cho nhập tay tuyến / nội dung.
  const [gtusCandidates, setGtusCandidates] = useState<GtusCandidate[]>([]);
  const [gtusError, setGtusError] = useState("");
  useEffect(() => {
    if (!gtus || !projectId) return;
    let active = true;
    loadGtusCandidates(projectId).then((r) => { if (active) { setGtusCandidates(r.candidates); setGtusError(""); } })
      .catch((e) => { if (active) setGtusError(e instanceof Error ? e.message : "Không tải được danh sách thanh LWR."); });
    return () => { active = false; };
  }, [gtus, projectId]);
  const gtusSelected = new Set(thongTin.lwr_ids.split(",").filter(Boolean));
  const kmText = (m: number) => `Km${Math.floor(m / 1000)}+${(Math.round((m % 1000) * 100) / 100).toFixed(2).padStart(6, "0")}`;
  function toggleGtus(id: string, on: boolean) {
    const next = new Set(gtusSelected);
    if (on) next.add(id); else next.delete(id);
    const chosen = gtusCandidates.filter((c) => next.has(c.id));
    const from = chosen.length ? Math.min(...chosen.map((c) => c.startMetres)) : 0;
    const to = chosen.length ? Math.max(...chosen.map((c) => c.endMetres)) : 0;
    setThongTin((t) => ({
      ...t,
      lwr_ids: chosen.map((c) => c.id).join(","),
      // Phiếu GTUS ghi theo TÊN LWR của thanh (HT0001, HP0001, HT0002…), không dùng mã ô thanh (HT-41…).
      lwr_codes: chosen.map((c) => c.lwr).join(", "),
      tuyen_thuong: chosen.some((c) => c.route === "thuong"),
      tuyen_ha: chosen.some((c) => c.route === "ha"),
      giam_sat: chosen.length ? `${chosen.map((c) => c.lwr).join(", ")} (${kmText(from)} – ${kmText(to)})` : "",
    }));
  }
  const routeMissing = gtus ? !thongTin.lwr_ids : monitoring && !thongTin.tuyen_thuong && !thongTin.tuyen_ha && !thongTin.giam_sat.trim();
  const canPublishNew = monitoring || selected.size > 0;
  const scopeMissing = !thongTin.nt_hinh_hoc && !thongTin.nt_sieu_am;
  const activeStep = editingId ? "details" : publishStep;
  const tooManyWelds = !monitoring && !editingId && selected.size > 200;
  const publishDisabled = busy || routeMissing || tooManyWelds || (!editingId && !canPublishNew) || !soPhieu.trim() || !ngayMoi;

  return (
    <section className="space-y-4">
      <div role="tablist" aria-label="Phát hành RFI" className="grid grid-cols-3 gap-2">
        {([["publish", "Phát phiếu"], ["issued", "Danh sách phiếu đã phát"], ["thu-bao", "Thư báo"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`rfi-tab-${id}`} aria-controls={`rfi-panel-${id}`}
            aria-selected={rfiTab === id}
            onClick={() => setRfiTab(id)}
            className={rfiTab === id ? primary : secondary}>
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {okMsg && <p role="status" className="text-sm text-emerald-700">{okMsg}</p>}
      <dialog ref={paymentDialog} aria-labelledby="rfi-payment-title"
        onCancel={(e) => { e.preventDefault(); if (!busy) { setPayment(null); setError(""); } }}
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40">
        {payment && <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          setBusy(true); setError("");
          void saveWeldPayments(projectId, payment.ids, today(), Number(payment.rate), payment.note)
            .then((saved) => { setPayment(null); setOkMsg(`Đã lưu thanh toán ${payment.rate}% cho ${saved.count} mối Đạt của phiếu ${payment.rfi.so_phieu}.`); return refresh(); })
            .catch((err) => setError(message(err)))
            .finally(() => setBusy(false));
        }}>
          <h3 id="rfi-payment-title" className="text-lg font-bold">Thanh toán phiếu {payment.rfi.so_phieu}</h3>
          <p className="text-sm text-slate-600">Áp dụng cho {payment.ids.length} mối đã nghiệm thu Đạt của phiếu; thay thế thông tin thanh toán đã lưu của các mối đó.</p>
          <label className="grid gap-1 text-sm">Phần trăm
            <select className={input} required disabled={busy} value={payment.rate} onChange={(e) => setPayment({ ...payment, rate: e.target.value })}>
              <option value="">Chọn tỷ lệ</option>
              {[30, 50, 70, 100].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Ghi chú
            <textarea className={input} rows={3} maxLength={500} disabled={busy} value={payment.note} onChange={(e) => setPayment({ ...payment, note: e.target.value })} />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={secondary} disabled={busy} onClick={() => { setPayment(null); setError(""); }}>Hủy</button>
            <button type="submit" className={primary} disabled={busy || !payment.rate}>Lưu thanh toán</button>
          </div>
        </form>}
      </dialog>
      <div role="tabpanel" id="rfi-panel-publish" aria-labelledby="rfi-tab-publish" hidden={rfiTab !== "publish"} className="space-y-4">
      <div className="rounded-xl border border-[#0047AB]/25 bg-[#0047AB]/5 p-4">
        <h2 className="text-sm font-bold text-slate-900">Phát phiếu yêu cầu nghiệm thu mới</h2>
        <p className="mt-1 text-xs text-slate-600">
          {editingId
            ? `Đang sửa phiếu đã phát · ${soPhieu}. Thông tin in có thể đổi; danh sách mối giữ nguyên.`
            : "Làm lần lượt: (1) chọn loại phiếu → (2) tìm & chọn mối → (3) điền số phiếu / ngày / địa điểm → (4) bấm Phát phiếu yêu cầu mới."}
        </p>
      </div>

      <div role="tablist" aria-label="Các bước phát phiếu RFI" className="grid w-full grid-cols-3 gap-1.5 sm:gap-2">
        {([["kind", "1. Loại phiếu"], ["welds", "2. Chọn mối"], ["details", "3. Thông tin phiếu"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`rfi-step-${id}`} aria-controls={`rfi-step-panel-${id}`}
            aria-selected={activeStep === id} disabled={busy || (Boolean(editingId) && id !== "details") || (monitoring && id === "welds")}
            onClick={() => setPublishStep(id)}
            className={`${activeStep === id ? primary : secondary} h-auto min-h-10 w-full px-1.5 py-2 text-center text-[11px] leading-tight sm:px-2 sm:text-xs`}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="rfi-step-panel-kind" aria-labelledby="rfi-step-kind" hidden={activeStep !== "kind"} className="space-y-3">
      <div role="group" aria-label="Loại phiếu" className="-mx-1 flex flex-nowrap gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] sm:flex-wrap sm:overflow-visible">
        <button type="button" disabled={busy || !!editingId} aria-pressed={kind === "nghiem-thu"} onClick={() => { setKind("nghiem-thu"); setThongTin((t) => t.cong_viec === "gtus" ? { ...t, cong_viec: "", giam_sat: "", lwr_ids: "", lwr_codes: "", tuyen_thuong: false, tuyen_ha: false } : { ...t, cong_viec: "" }); }} className={`${kind === "nghiem-thu" ? primary : secondary} shrink-0 whitespace-nowrap px-3 text-[11px] sm:px-4 sm:text-xs`}>1. Phiếu yêu cầu nghiệm thu</button>
        <button type="button" disabled={busy || !!editingId} aria-pressed={monitoring && thongTin.cong_viec !== "gtus"} onClick={() => { setKind("theo-doi"); setThongTin((t) => t.cong_viec === "gtus" ? { ...t, cong_viec: "", giam_sat: "", lwr_ids: "", lwr_codes: "", tuyen_thuong: false, tuyen_ha: false } : { ...t, cong_viec: "" }); }} className={`${monitoring && thongTin.cong_viec !== "gtus" ? primary : secondary} shrink-0 whitespace-nowrap px-3 text-[11px] sm:px-4 sm:text-xs`}>2. Phiếu theo dõi công việc hàn</button>
        <button type="button" disabled={busy || !!editingId} aria-pressed={kind === "ca-hai"} onClick={() => { setKind("ca-hai"); setThongTin((t) => t.cong_viec === "gtus" ? { ...t, cong_viec: "", giam_sat: "", lwr_ids: "", lwr_codes: "", tuyen_thuong: false, tuyen_ha: false } : { ...t, cong_viec: "" }); }} className={`${kind === "ca-hai" ? primary : secondary} shrink-0 whitespace-nowrap px-3 text-[11px] sm:px-4 sm:text-xs`}>Cả giám sát và nghiệm thu</button>
        <button type="button" disabled={busy || !!editingId} aria-pressed={monitoring && thongTin.cong_viec === "gtus"} onClick={() => { setKind("theo-doi"); setThongTin((t) => ({ ...t, cong_viec: "gtus" })); }} className={`${monitoring && thongTin.cong_viec === "gtus" ? primary : secondary} shrink-0 whitespace-nowrap px-3 text-[11px] sm:px-4 sm:text-xs`}>3. Giải toả ứng suất (GTUS)</button>
      </div>
      {monitoring && <p className="text-sm text-slate-600">{thongTin.cong_viec === "gtus" ? "Phiếu giám sát và nghiệm thu giải toả ứng suất: chọn các thanh ray màu xám trên track map ở bước Thông tin phiếu; tuyến và lý trình tự lấy đúng theo từng thanh đã chọn." : "Phiếu theo dõi có thể phát ngay mà không cần chọn mối."}</p>}
      <button type="button" className={secondary} disabled={busy} onClick={() => setPublishStep(monitoring ? "details" : "welds")}>Tiếp tục</button>
      </div>
      <dialog ref={publishDialogRef} aria-labelledby="rfi-publish-title" className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border-0 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40">
        <form method="dialog" className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          if (publishDisabled || scopeMissing) return;
          publishDialogRef.current?.close();
          void publish();
        }}>
          <h3 id="rfi-publish-title" className="text-base font-bold">Nội dung nghiệm thu</h3>
          <p className="text-sm text-slate-700">Phiếu <b>{soPhieu}</b> · {selected.size} mối</p>
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-2 text-slate-600">Chọn một hoặc cả hai nội dung</legend>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={thongTin.nt_hinh_hoc} onChange={(e) => setThongTin({ ...thongTin, nt_hinh_hoc: e.target.checked })} />
              Hình học, trực quan
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={thongTin.nt_sieu_am} onChange={(e) => setThongTin({ ...thongTin, nt_sieu_am: e.target.checked })} />
              Siêu âm
            </label>
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondary} onClick={() => publishDialogRef.current?.close()}>Hủy</button>
            <button type="submit" className={primary} disabled={publishDisabled || scopeMissing}>Phát yêu cầu mới</button>
          </div>
        </form>
      </dialog>
      <div role="tabpanel" id="rfi-step-panel-welds" aria-labelledby="rfi-step-welds" hidden={activeStep !== "welds"} className="space-y-3">
      {!monitoring && !editingId && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-3">
          <h3 className="text-xs font-bold text-slate-500">Tìm các mối đủ điều kiện Hình học và Siêu âm</h3>
          <p className="text-xs text-slate-600">Chọn mối rồi bấm phát để chọn Hình học, Siêu âm hoặc cả hai. <span className="font-semibold text-slate-700">Ngày mời</span> (vd. ngày mai) chọn ở bước thông tin phiếu — không dùng ô lọc ngày bên dưới.</p>
          {tooManyWelds && <p role="alert" className="text-sm text-amber-800">Chọn tối đa 200 mối cho một phiếu để có thể duyệt đầy đủ.</p>}
          <div className="grid grid-cols-2 items-end gap-2 md:flex md:flex-wrap">
            <select aria-label="Lọc theo dự án" title="Lọc theo dự án" className={`${input} col-span-2 w-full min-w-0 md:col-auto md:min-w-52 md:w-auto`} value={projectId} onChange={(e) => onProjectChange?.(e.target.value)} disabled={!onProjectChange || busy}>
              {(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input className={`${input} col-span-2 w-full min-w-0 md:col-auto md:w-auto`} placeholder="Tìm mã mối" value={filters.query ?? ""} onChange={set("query")} />
            <label className="grid min-w-0 gap-0.5 text-[11px] font-semibold text-slate-600">Từ ngày hàn
              <input className={`${input} w-full`} type="date" title="Lọc theo ngày hàn (không phải ngày mời)" value={filters.dateFrom ?? ""} onChange={set("dateFrom")} />
            </label>
            <label className="grid min-w-0 gap-0.5 text-[11px] font-semibold text-slate-600">Đến ngày hàn
              <input className={`${input} w-full`} type="date" title="Lọc theo ngày hàn (không phải ngày mời)" value={filters.dateTo ?? ""} onChange={set("dateTo")} />
            </label>
            <input className={`${input} w-full min-w-0`} placeholder="Từ mối" value={filters.nameFrom ?? ""} onChange={set("nameFrom")} />
            <input className={`${input} w-full min-w-0`} placeholder="Đến mối" value={filters.nameTo ?? ""} onChange={set("nameTo")} />
            <input className={`${input} w-full min-w-0 md:w-28`} placeholder="Từ Km0+000" value={filters.kmFrom ?? ""} onChange={set("kmFrom")} />
            <input className={`${input} w-full min-w-0 md:w-28`} placeholder="Đến Km2+000" value={filters.kmTo ?? ""} onChange={set("kmTo")} />
            <button type="button" className={`${secondary} w-full md:w-auto`} disabled={busy || !Object.values(filters).some(Boolean)} onClick={() => setFilters({})}>Xoá lọc</button>
            <button type="button" className={`${primary} col-span-2 w-full md:col-auto md:w-auto`} disabled={busy} onClick={() => void search()}>Tìm mối đủ điều kiện</button>
          </div>
          {(filters.dateFrom || filters.dateTo) && (filters.dateFrom ?? "") >= today() && (
            <p role="status" className="text-xs text-amber-800">Ô lọc ngày đang ≥ hôm nay — đây là <b>ngày hàn</b>, không phải ngày mời. Mối mài xong hôm nay/hôm trước sẽ không khớp. Xoá lọc ngày rồi tìm lại.</p>
          )}
          {info && (
            <div className="text-xs text-slate-600 space-y-1">
              <p>{rows.length}/{info.total} mối đủ điều kiện khớp bộ lọc. Đã chọn <b>{selected.size}</b> — sẽ đưa vào phiếu mới.</p>
              {info.missing.length > 0 && <p className="text-amber-700">{info.missing.length} mối thiếu lý trình nên không nằm trong khoảng Km (vẫn tìm được bằng mã).</p>}
              {Object.keys(info.excluded).length > 0 && <p>Chưa đủ điều kiện: {Object.entries(info.excluded).map(([k, v]) => `${k} (${v})`).join("; ")}.</p>}
              {!rows.length && info.total > 0 && (
                <p className="text-amber-800">Có {info.total} mối đủ điều kiện nhưng <b>không khớp bộ lọc</b> (ngày hàn / mã / Km). Xoá lọc ngày nếu đang chọn ngày mai.</p>
              )}
              {!rows.length && info.total === 0 && info.maiXongInRfi > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 space-y-1">
                  <p><b>{info.maiXongInRfi} mối Mài xong</b> đang nằm trong RFI còn hiệu lực — không phát phiếu mới trùng mối.</p>
                  {info.heldRfis.length > 0 && (
                    <ul className="list-disc pl-4">
                      {info.heldRfis.slice(0, 8).map((t) => (
                        <li key={t.id}>
                          <button type="button" className="font-semibold text-[#0047AB] underline-offset-2 hover:underline" onClick={() => {
                            setRfiTab("issued");
                            setOkMsg(`Mở danh sách phiếu đã phát — tìm ${t.so_phieu} để sửa ngày mời hoặc nghiệm thu (${t.maiXong} Mài xong · mời ${t.ngay_moi}).`);
                          }}>
                            {t.so_phieu}
                          </button>
                          {" · "}{t.maiXong} Mài xong · ngày mời {t.ngay_moi}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p>Muốn mời ngày mai: <b>sửa ngày mời</b> trên phiếu trên, hoặc nghiệm thu/xoá phiếu cũ rồi phát lại.</p>
                </div>
              )}
            </div>
          )}
          {!info && (
            <p className="text-xs text-amber-800">Chưa tìm mối — nút phát phiếu sẽ hiện “(0 mối)” và bị khóa cho đến khi có mối được chọn.</p>
          )}
          {rows.length > 0 && (
            <>
              <div className="flex gap-2">
                <button type="button" className={secondary} onClick={() => setSelected(new Set(rows.map((r) => r.id)))}>Chọn tất cả kết quả lọc</button>
                <button type="button" className={secondary} onClick={() => setSelected(new Set())}>Bỏ chọn</button>
              </div>
              <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50"><tr><th className="p-2 w-8" /><th className="p-2 text-left">Mã mối</th><th className="p-2 text-left">Ngày hàn</th><th className="p-2 text-left">Lý trình</th><th className="p-2 text-left">Tình trạng</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="p-2"><input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={fieldWeldCode(r.ma_lich_su, r.ma_hien_truong)} /></td>
                      <td className="p-2" title={r.ma_lich_su}>{fieldWeldCode(r.ma_lich_su, r.ma_hien_truong)}</td><td className="p-2">{r.ngay_thuc_hien ?? "—"}</td><td className="p-2">{r.ly_trinh ?? "—"}</td><td className="p-2">{r.tinh_trang}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
      <button type="button" className={secondary} disabled={busy || !selected.size || tooManyWelds} onClick={() => setPublishStep("details")}>
        Tiếp tục · {selected.size} mối đã chọn
      </button>
      </div>

      <div role="tabpanel" id="rfi-step-panel-details" aria-labelledby="rfi-step-details" hidden={activeStep !== "details"} className="space-y-3">
      {gtus && !editingId && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Chọn thanh ray màu xám trên track map (đã rải, chưa giải toả)</h3>
          {gtusError && <p role="alert" className="text-xs text-red-700">{gtusError}</p>}
          {!gtusError && gtusCandidates.length === 0 && <p className="text-xs text-slate-600">Chưa có thanh ray xám nào trên track map của dự án này. Rải thanh ray lên track map rồi quay lại.</p>}
          {("thuong,ha".split(",") as ("thuong" | "ha")[]).map((route) => {
            const list = gtusCandidates.filter((c) => c.route === route);
            if (!list.length) return null;
            return (
              <fieldset key={route} className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2">
                <legend className="px-1 text-xs font-semibold text-slate-700">{route === "ha" ? "Tuyến hạ" : "Tuyến thượng"}</legend>
                {list.map((c) => (
                  <label key={c.id} className={`flex min-h-9 items-center gap-2 text-sm ${c.used ? "opacity-50" : "cursor-pointer"}`}>
                    <input type="checkbox" disabled={Boolean(c.used)} checked={gtusSelected.has(c.id)} onChange={(e) => toggleGtus(c.id, e.target.checked)} />
                    <span className="font-mono font-semibold">{c.code}</span>
                    <span>{c.rail === "trai" ? "Ray trái" : "Ray phải"}{` · LWR ${c.lwr}${c.lwrPlanned ? " (dự kiến)" : ""}`} · {kmText(c.startMetres)} – {kmText(c.endMetres)} · {(Math.round(c.lengthMetres * 100) / 100).toLocaleString("vi-VN")} m</span>
                    {c.used ? <span className="text-xs text-amber-800">đã có phiếu {c.used}</span> : null}
                  </label>
                ))}
              </fieldset>
            );
          })}
          {thongTin.lwr_codes && <p className="text-xs text-slate-700">Đã chọn: <b>{thongTin.lwr_codes}</b> → {thongTin.giam_sat}</p>}
        </div>
      )}
      {monitoring && !gtus && !editingId && (
        <div className="grid grid-cols-2 items-end gap-2 rounded-lg border border-slate-200 p-3 md:flex md:flex-wrap">
          <input className={`${input} w-full min-w-0`} placeholder="Từ mối" value={filters.nameFrom ?? ""} onChange={set("nameFrom")} />
          <input className={`${input} w-full min-w-0`} placeholder="Đến mối" value={filters.nameTo ?? ""} onChange={set("nameTo")} />
          <input className={`${input} w-full min-w-0 md:w-28`} placeholder="Từ Km0+000" value={filters.kmFrom ?? ""} onChange={set("kmFrom")} />
          <input className={`${input} w-full min-w-0 md:w-28`} placeholder="Đến Km2+000" value={filters.kmTo ?? ""} onChange={set("kmTo")} />
        </div>
      )}


      <div ref={editFormRef} className={`space-y-2 rounded-lg border p-3 ${editingId ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          {editingId ? `Sửa phiếu đã phát · ${soPhieu}` : "Bước 3 — Thông tin phiếu & phát hành"}
        </h3>
        {editingId && (
          <p className="text-xs text-amber-900">
            Đang sửa phiếu đã phát. Có thể đổi số phiếu, ngày, giờ, địa điểm, bên mời/nhận, phạm vi và tuyến — <b>không đổi danh sách mối</b>.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <input className={input} value={soPhieu} onChange={(e) => setSoPhieu(e.target.value)} placeholder="Số phiếu" aria-label="Số phiếu" />
          <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-500">Ngày mời
            <input className={input} type="date" value={ngayMoi} onChange={(e) => setNgayMoi(e.target.value)} />
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-500">Giờ yêu cầu NT
            <input className={input} type="time" value={thongTin.gio_bat_dau} onChange={(e) => setThongTin({ ...thongTin, gio_bat_dau: e.target.value })} />
          </label>
          {!gtus && <fieldset className={`flex flex-wrap items-center gap-3 rounded-lg border px-3 text-xs font-semibold text-slate-700 ${routeMissing ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
            <legend className="px-1">Tuyến {monitoring ? "(bắt buộc)" : ""}</legend>
            <label className="inline-flex min-h-11 items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={thongTin.tuyen_thuong} onChange={(e) => setThongTin({ ...thongTin, tuyen_thuong: e.target.checked })} />
              Tuyến thượng
            </label>
            <label className="inline-flex min-h-11 items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={thongTin.tuyen_ha} onChange={(e) => setThongTin({ ...thongTin, tuyen_ha: e.target.checked })} />
              Tuyến hạ
            </label>
          </fieldset>}
          <button
            type="button"
            className={primary}
            disabled={publishDisabled}
            title={!editingId && !monitoring && !selected.size ? "Cần tìm và chọn ít nhất 1 mối trước khi phát phiếu mới" : undefined}
            onClick={() => {
              if (editingId || monitoring) void publish();
              else publishDialogRef.current?.showModal();
            }}
          >
            {editingId
              ? "Lưu sửa phiếu"
              : monitoring
                ? "Phát phiếu theo dõi mới"
                : `Phát phiếu yêu cầu mới (${selected.size} mối)`}
          </button>
          {editingId ? <button type="button" className={secondary} disabled={busy} onClick={cancelEdit}>Hủy sửa — phát phiếu mới</button> : null}
        </div>
        {routeMissing && <p className="text-xs text-amber-800">{gtus ? "Chọn ít nhất một thanh ray xám trước khi phát phiếu giải toả ứng suất." : "Chọn tuyến hoặc nhập nội dung giám sát trước khi phát phiếu theo dõi."}</p>}
        {!editingId && !monitoring && !selected.size && (
          <p className="text-xs text-amber-800">Mở tab <b>2. Chọn mối</b> để tìm và chọn các mối trước khi phát phiếu.</p>
        )}
      </div>

      </div>
      </div>
      <div role="tabpanel" id="rfi-panel-issued" aria-labelledby="rfi-tab-issued" hidden={rfiTab !== "issued"} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <h3 className="text-sm font-bold">Danh sách phiếu yêu cầu nghiệm thu đã phát</h3>
        <span className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondary}
          disabled={!rfis.length && !unassigned.length}
          onClick={() => onOpenIssuedList({ rfis, unassigned })}
          title="Xem và in danh sách toàn bộ phiếu đã phát theo dự án"
        >
          Xem / In danh sách
        </button>
        <button type="button" className={secondary} disabled={!rfiPick.length} onClick={() => setRfiBatch(rfis.filter((r) => rfiPick.includes(r.id)))}>In hàng loạt phiếu ({rfiPick.length})</button>
        <button type="button" className={secondary} disabled={busy || !rfiPick.length} onClick={() => void bulkChildSigning(true)}>Đã ký cả bộ ({rfiPick.length})</button>
        <button type="button" className={secondary} disabled={busy || !rfiPick.length} onClick={() => void bulkChildSigning(false)}>Đặt lại chờ ký</button>
        <button type="button" className={secondary} onClick={() => setSummaryOpen(true)} title="Bảng tổng hợp nghiệm thu mối hàn: phiếu HH và SA trong một bảng">
          Tổng hợp HH + SA
        </button>
        </span>
        {rfiBatch && createPortal(
          <WeldAcceptanceRfiBatchPrint rfis={rfiBatch} projectName={projectName} onClose={() => setRfiBatch(null)} onPrinted={() => setRfiPick([])} />,
          document.body,
        )}
        {summaryOpen && createPortal(
          <RfiSummaryTableDocument projectId={projectId} projectName={projects?.find((p) => p.id === projectId)?.name ?? ""} onClose={() => setSummaryOpen(false)} />,
          document.body,
        )}
      </div>
      {unassigned.length > 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Có <b>{unassigned.length} mối sẵn sàng chưa có RFI</b>. Mở “Xem / In danh sách” để đối soát mã mối và KM, hoặc sang tab “Phát phiếu” để chọn mối.
      </p>}
      <div className="overflow-auto rounded-lg border border-slate-200">
        {scan.node}
        <label className="flex items-center gap-2 p-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />Chỉ hiện phiếu Pending ({rfis.filter((r) => rfiPendingInfo(r.thong_tin)).length})</label>
        <table className="w-full whitespace-nowrap text-xs sm:text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="p-2 w-8"><input type="checkbox" aria-label="Chọn tất cả phiếu" checked={rfis.length > 0 && rfis.every((r) => rfiPick.includes(r.id))} onChange={(e) => setRfiPick(e.target.checked ? rfis.map((r) => r.id) : [])} /></th>
              <th className="p-2 w-10 text-left">STT</th>
              <th className="p-2 text-left">Số phiếu</th>
              <th className="p-2 text-left">Ngày phát</th>
              <th className="p-2 text-left">Loại</th>
              <th className="p-2 text-center" title="Số mối trong RFI">Mối</th>
              <th className="p-2 text-center" title="Nghiệm thu đạt / chờ ký / đã ký">Đạt / Chờ ký / Đã ký</th>
              <th className="p-2 text-center" title="Chưa nghiệm thu / Không đạt">Chưa NT / K.đạt</th>
              <th className="p-2 text-left" title="Lý trình các mối nghiệm thu đạt">KM đạt</th>
              <th className="p-2 text-left">Trạng thái</th>
              <th className="p-2 w-40" />
            </tr>
          </thead>
          <tbody>
            {rfis.filter((r) => !pendingOnly || rfiPendingInfo(r.thong_tin)).map((r, i) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="p-2"><input type="checkbox" aria-label={`Chọn phiếu ${r.so_phieu}`} checked={rfiPick.includes(r.id)} onChange={(e) => setRfiPick(e.target.checked ? [...rfiPick, r.id] : rfiPick.filter((id) => id !== r.id))} /></td>
                <td className="p-2">{i + 1}</td>
                <td className="p-2 font-medium">{r.so_phieu}</td>
                <td className="p-2">{r.ngay_moi}{r.thong_tin?.gio_bat_dau ? ` ${r.thong_tin.gio_bat_dau}` : ""}</td>
                <td className="p-2">{r.thong_tin?.loai_rfi === "theo-doi" ? (r.thong_tin?.cong_viec === "gtus" ? "Giải toả ứng suất" : "Theo dõi") : (() => { const sc = rfiScope(r.thong_tin ?? {}); return sc.geometry && sc.ultrasound ? "Hình học + siêu âm" : sc.geometry ? "Nghiệm thu hình học" : "Nghiệm thu siêu âm"; })()}</td>
                <td className="p-2 text-center">{r.thong_tin?.loai_rfi === "theo-doi" ? "—" : r.tong_moi}</td>
                <td className="p-2 text-center">{r.thong_tin?.loai_rfi === "theo-doi" ? "—" : `${r.tracking?.da_nghiem_thu ?? 0} / ${r.tracking?.cho_ky ?? 0} / ${r.tracking?.da_ky ?? 0}`}</td>
                <td className="p-2 text-center">{r.thong_tin?.loai_rfi === "theo-doi" ? "—" : `${r.tracking?.chua_nghiem_thu ?? r.con_lai} / ${r.tracking?.khong_dat ?? 0}`}</td>
                <td className="p-2">{r.tracking?.km_nghiem_thu ?? "—"}{!!r.tracking?.thieu_ly_trinh && <p className="text-amber-800">{r.tracking.thieu_ly_trinh} mối thiếu KM</p>}</td>
                <td className="p-2">{rfiPendingInfo(r.thong_tin) ? <span className="rounded-full bg-orange-100 px-2 py-0.5 font-bold text-orange-800" title={rfiPendingInfo(r.thong_tin)?.ly_do || "Hoãn / không thực hiện — chờ phát lại"}>Pending</span> : (r.child_signing?.status ?? r.trang_thai)}{(() => { const sc = bbntScanInfo(r.thong_tin); return sc ? <a href={sc.url} target="_blank" rel="noopener" title={"Biên bản đã ký: " + (sc.ten ?? "")} className="ml-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 hover:underline">📎 Đã scan</a> : null; })()}</td>
                <td className="whitespace-nowrap p-2 text-right">
                  <RowActionsMenu
                    label={`Thao tác phiếu ${r.so_phieu}`}
                    actions={[
                      { label: "Sửa", disabled: busy, onSelect: () => beginEdit(r) },
                      ...(r.thong_tin?.cong_viec === "gtus" && r.thong_tin?.lwr_ids ? [
                        { label: "Nghiệm thu / thanh toán GTUS", onSelect: () => setGtusManage(r) },
                        { label: "In BBNT - GTUS", onSelect: () => setGtusPrint(r) },
                      ] : []),
                      { label: "Xem / In", onSelect: () => { void Promise.resolve(onOpen(r)).catch((e) => setError(message(e))); } },
                      ...(r.child_signing ? [{
                        label: r.child_signing.allSigned ? "Đặt lại cả bộ: Chờ ký" : "Đánh dấu cả bộ: Đã ký",
                        disabled: busy || !r.child_signing.canSign, onSelect: () => void toggleChildSigning(r),
                      }] : []),
                      (() => {
                        const paidIds = (r.tracking?.moi ?? []).filter((m) => m.ket_qua === "Đạt").map((m) => m.moi_han_id);
                        return {
                          label: paidIds.length ? "Thanh toán" : "Thanh toán (sau khi nghiệm thu)",
                          disabled: busy || !paidIds.length,
                          onSelect: () => { setError(""); setOkMsg(""); setPayment({ rfi: r, ids: paidIds, rate: "", note: "" }); },
                        };
                      })(),
                      ...(r.child_signing?.allSigned || bbntScanInfo(r.thong_tin) ? scan.actions({ id: r.id, kind: "rfi", so_phieu: r.so_phieu, thong_tin: r.thong_tin }, busy) : []),
                      { label: rfiPendingInfo(r.thong_tin) ? "Phát lại (ngày mới)" : "Pending (hoãn / không thực hiện)", disabled: busy, onSelect: () => void togglePending(r) },
                      { label: "Xóa", danger: true, disabled: busy, onSelect: () => removeRfi(r) },
                    ]}
                  />
                </td>
              </tr>
            ))}
            {!rfis.length && (
              <tr><td colSpan={11} className="p-3 text-slate-500">{listLoading ? "Đang tải danh sách phiếu…" : "Chưa có phiếu. Mở tab “Phát phiếu” để tạo phiếu mới."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      </div>
      <div role="tabpanel" id="rfi-panel-thu-bao" aria-labelledby="rfi-tab-thu-bao" hidden={rfiTab !== "thu-bao"} className="space-y-3">
        {rfiTab === "thu-bao" ? (
          <ThuBaoDocument
            embedded
            projectId={projectId}
            projectName={projectName}
            onClose={() => setRfiTab("publish")}
          />
        ) : null}
      </div>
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
      {gtusManage && (
        <GtusRfiDialog rfiId={gtusManage.id} onClose={() => setGtusManage(null)} onPrint={() => setGtusPrint(gtusManage)} />
      )}
      {gtusPrint && (
        <GtusBbntPrintDialog
          projectId={projectId}
          projectName={projectName}
          cellIds={String(gtusPrint.thong_tin?.lwr_ids ?? "").split(",").filter(Boolean)}
          pycSo={gtusTicketNo(String(gtusPrint.so_phieu ?? "")).replace(/^RFI-/i, "")}
          onClose={() => setGtusPrint(null)}
        />
      )}
    </section>
  );
}
