// Quy tắc thuần cho chọn mối phát RFI (giai đoạn 4). Dùng chung cho server và test; không import server-only.
import { weldCodeMatches } from "@/lib/weldCode";

export function rfiScope(info: Record<string, unknown> = {}) {
  const explicit = "nt_hinh_hoc" in info || "nt_sieu_am" in info;
  const on = (value: unknown) => value === "1" || value === true || value === "true";
  return { geometry: explicit ? on(info.nt_hinh_hoc) : true, ultrasound: explicit ? on(info.nt_sieu_am) : true };
}

export function rfiAcceptanceTitle(info: Record<string, unknown> = {}) {
  const scope = rfiScope(info);
  return scope.geometry && scope.ultrasound ? "Nghiệm thu kích thước hình học và siêu âm mối hàn"
    : scope.geometry ? "Nghiệm thu kích thước hình học mối hàn" : "Nghiệm thu mối hàn";
}

export function rfiChildSigning(children: { loai: string; ngay_nghiem_thu: string | null; da_ky: boolean | null }[]) {
  if (!children.length) return null;
  const ultrasoundSigned = children.some(child => child.loai === "sieu-am" && child.da_ky);
  const geometrySigned = children.some(child => child.loai === "hinh-hoc" && child.da_ky);
  const canSign = children.every(child => Boolean(child.ngay_nghiem_thu));
  const allSigned = children.every(child => child.da_ky === true);
  return {
    status: ultrasoundSigned ? "Đã ký đầy đủ" : geometrySigned ? "Chờ siêu âm" : canSign ? "Chờ ký" : "Chờ nghiệm thu",
    canSign, allSigned,
  };
}

export type RfiCandidate = {
  id: string;
  ma_lich_su: string;
  /** Mã hiện trường (nhật ký hàn) — mã in/hiển thị; mối chưa có thì dùng mã hệ thống. */
  ma_hien_truong?: string | null;
  ngay_thuc_hien: string | null;
  ly_trinh: string | null;
  phien_ban: number;
  tinh_trang: string;
};

export type RfiCandidateFilter = {
  query?: string;
  nameFrom?: string;
  nameTo?: string;
  dateFrom?: string;
  dateTo?: string;
  kmFrom?: string;
  kmTo?: string;
};

/** "Km12+345", "12+345", "12345", "12,5" (km) → mét. Không hiểu thì null. */
export function parseChainageMeters(value: string | null | undefined): number | null {
  const text = (value ?? "").trim().toLowerCase().replace(/^km\s*/, "");
  if (!text) return null;
  const plus = /^(\d+)\s*\+\s*(\d{1,3}(?:[.,]\d+)?)$/.exec(text);
  if (plus) return Number(plus[1]) * 1000 + Number(plus[2].replace(",", "."));
  if (/^\d+(?:[.,]\d+)?$/.test(text)) return Number(text.replace(",", ".")) * 1000;
  return null;
}

/** So sánh tự nhiên: "PQ-2" đứng trước "PQ-10". */
export function compareWeldCodes(a: string, b: string): number {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

export function validateMonitoringRange(range: { nameFrom: string; nameTo: string; kmFrom: string; kmTo: string }) {
  const byName = Boolean(range.nameFrom || range.nameTo), byKm = Boolean(range.kmFrom || range.kmTo);
  if (!byName && !byKm) throw new Error("Nhập khoảng từ mối – đến mối và/hoặc từ Km – đến Km.");
  if (byName && (!range.nameFrom || !range.nameTo)) throw new Error("Nhập đủ từ mối và đến mối.");
  if (byName && compareWeldCodes(range.nameFrom, range.nameTo) > 0) throw new Error("Từ mối phải đứng trước hoặc bằng đến mối.");
  if (byKm) {
    const from = parseChainageMeters(range.kmFrom), to = parseChainageMeters(range.kmTo);
    if (from == null || to == null || !Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      throw new Error("Nhập đủ khoảng lý trình hợp lệ, từ Km không lớn hơn đến Km.");
    }
  }
}

export function filterRfiCandidates(rows: RfiCandidate[], f: RfiCandidateFilter) {
  const q = (f.query ?? "").trim().toLowerCase();
  const kmFrom = f.kmFrom ? parseChainageMeters(f.kmFrom) : null;
  const kmTo = f.kmTo ? parseChainageMeters(f.kmTo) : null;
  if ((f.kmFrom && kmFrom == null) || (f.kmTo && kmTo == null)) throw new Error("Lý trình không hợp lệ (ví dụ Km12+345).");
  const byKm = kmFrom != null || kmTo != null;
  const missingChainage: string[] = [];
  // Người dùng nhìn thấy mã hiện trường nên gõ tìm/khoảng theo mã đó; vẫn nhận mã hệ thống.
  const codesOf = (r: RfiCandidate) => [r.ma_hien_truong?.trim(), r.ma_lich_su].filter((c): c is string => Boolean(c));
  const out = rows.filter((r) => {
    const codes = codesOf(r);
    if (q && !codes.some((c) => weldCodeMatches(c, q))) return false;
    if (f.nameFrom && !codes.some((c) => compareWeldCodes(c, f.nameFrom!) >= 0)) return false;
    if (f.nameTo && !codes.some((c) => compareWeldCodes(c, f.nameTo!) <= 0)) return false;
    if (f.dateFrom && (!r.ngay_thuc_hien || r.ngay_thuc_hien < f.dateFrom)) return false;
    if (f.dateTo && (!r.ngay_thuc_hien || r.ngay_thuc_hien > f.dateTo)) return false;
    if (byKm) {
      const m = parseChainageMeters(r.ly_trinh);
      if (m == null) { missingChainage.push(r.id); return false; } // thiếu lý trình không lọt vào khoảng km
      if (kmFrom != null && m < kmFrom) return false;
      if (kmTo != null && m > kmTo) return false;
    }
    return true;
  });
  // Mối hàn gần nhất lên đầu: ngày hàn mới nhất trước (không có ngày xuống cuối), cùng ngày thì mã lớn hơn trước.
  out.sort((a, b) => (b.ngay_thuc_hien ?? "").localeCompare(a.ngay_thuc_hien ?? "") || compareWeldCodes(codesOf(b)[0], codesOf(a)[0]));
  return { rows: out, missingChainage };
}

/** Trạng thái được phép đưa vào phiếu RFI nghiệm thu (kể cả đã NDT Đạt nhưng chưa có RFI). */
export const RFI_ELIGIBLE_STATUSES = ["Mài xong", "Chờ siêu âm và nghiệm thu", "Chờ siêu âm", "Chờ nghiệm thu", "Chờ thí nghiệm"] as const;

export function isRfiEligibleStatus(tinhTrang: string): boolean {
  return (RFI_ELIGIBLE_STATUSES as readonly string[]).includes(tinhTrang);
}

/** Lý do mối chưa được phát RFI, theo tình trạng chất lượng. */
export function rfiBlockReason(tinhTrang: string): string {
  switch (tinhTrang) {
    case "Đạt":
    case "Nghiệm thu đạt": return "Đã nghiệm thu đạt";
    case "Không đạt": return "Kiểm tra không đạt";
    case "Không thí nghiệm": return "Không thuộc diện thí nghiệm/nghiệm thu";
    case "Hàn":
    case "Chưa có dữ liệu chất lượng": return "Chưa ghi nhận kiểm tra";
    case "Chờ mài": return "Chưa mài hoặc thiếu trực quan/số đo";
    case "Sửa chữa/khắc phục": return "Đang sửa chữa/khắc phục sau trực quan hoặc độ lệch";
    case "Chờ siêu âm và nghiệm thu":
    case "Chờ thí nghiệm": return "Chưa có siêu âm đạt";
    case "Chờ siêu âm": return "Đã duyệt hình học — đang chờ siêu âm";
    case "Mài xong": return "Đã mài xong — đang chờ nghiệm thu";
    case "Chờ nghiệm thu": return "Hình học + siêu âm đạt — đang chờ nghiệm thu";
    case "Chờ ký biên bản": return "Đã nghiệm thu — đang chờ ký biên bản";
    default: return "Chưa đủ điều kiện (thiếu trực quan, hình học hoặc NDT theo tiêu chí)";
  }
}

export type AcceptanceDecision = { moi_han_id: string; phien_ban: number; ket_qua: "Đạt" | "Không đạt" | "Chưa nghiệm thu"; ly_do?: string };

export function acceptanceBlockReason(status: string, missingGrindingLength: boolean): string {
  if (missingGrindingLength) return "Thiếu chiều dài mài hoàn thiện (mm). Nhập số đo thực tế và lưu trước khi chọn Đạt.";
  if (status === "Chờ siêu âm và nghiệm thu" || status === "Chờ thí nghiệm") return "Chưa có kết quả NDT đạt và ngày thí nghiệm; kiểm tra lại dữ liệu chất lượng.";
  if (status === "Chờ siêu âm") return "Đã nghiệm thu hình học — cần kết quả siêu âm Đạt và ngày thí nghiệm.";
  if (status === "Mài xong" || status === "Chờ nghiệm thu") return "Đã mài xong — bấm «Trực quan đạt» (tự điền sai số max); có siêu âm đạt thì nghiệm thu toàn bộ.";
  if (status === "Chờ ký biên bản") return "Đã nghiệm thu Đạt — chuyển sang Hồ sơ để ký bộ biên bản.";
  return rfiBlockReason(status);
}

/** Trạng thái bất thường trên phiếu RFI đã phát — không nên còn «Chờ mài». */
export function isAnomalousRfiWeldStatus(tinhTrang: string): boolean {
  return tinhTrang === "Chờ mài" || tinhTrang === "Hàn" || tinhTrang === "Chưa có dữ liệu chất lượng";
}

/** Mặc định "Đạt" chỉ khi đủ điều kiện nghiệm thu; còn lại "Chưa nghiệm thu" kèm lý do theo tình trạng. */
export function defaultDecisions(welds: {
  moi_han_id: string;
  phien_ban: number;
  du_dieu_kien_nghiem_thu: boolean;
  tinh_trang?: string;
  ly_do_chua_du_dieu_kien?: string;
}[]): AcceptanceDecision[] {
  return welds.map((w) => {
    if (w.du_dieu_kien_nghiem_thu) {
      return { moi_han_id: w.moi_han_id, phien_ban: w.phien_ban, ket_qua: "Đạt" };
    }
    const status = w.tinh_trang ?? "";
    const ly_do = isAnomalousRfiWeldStatus(status)
      ? `Bất thường trên RFI: đang «${status}» — cần Kiểm tra (mài/trực quan/số đo) trước khi nghiệm thu`
      : (w.ly_do_chua_du_dieu_kien || (status ? rfiBlockReason(status) : "Chưa đủ điều kiện nghiệm thu"));
    return { moi_han_id: w.moi_han_id, phien_ban: w.phien_ban, ket_qua: "Chưa nghiệm thu", ly_do };
  });
}

export function summarizeDecisions(d: AcceptanceDecision[]) {
  return {
    total: d.length,
    accepted: d.filter((x) => x.ket_qua === "Đạt").length,
    failed: d.filter((x) => x.ket_qua === "Không đạt").length,
    deferred: d.filter((x) => x.ket_qua === "Chưa nghiệm thu").length,
  };
}

/** Thành phần ký trên biên bản nghiệm thu công việc: mỗi bên 2 người (họ tên + chức vụ). */
export const SIGNER_PARTIES = [["tvgs", "Tư vấn Giám sát"], ["ntc", "Nhà thầu chính"], ["ntp", "Nhà thầu phụ"]] as const;
export const SIGNER_KEYS: string[] = SIGNER_PARTIES.flatMap(([party]) => [1, 2].flatMap((i) => [`nguoi_${party}_${i}_ten`, `nguoi_${party}_${i}_cv`]));
/** Người ký BBNTCV (tờ 2) — tách riêng khỏi khung ký Phụ lục; nhớ trên máy, đổi khi cần. */
export const BBNTCV_SIGNER_KEYS: string[] = SIGNER_PARTIES.flatMap(([party]) => [1, 2].flatMap((i) => [`bbntcv_nguoi_${party}_${i}_ten`, `bbntcv_nguoi_${party}_${i}_cv`]));
const ALL_SIGNER_KEYS = [...SIGNER_KEYS, ...BBNTCV_SIGNER_KEYS];
/** Người ký mặc định khi chưa có bản sửa / chưa nhớ. Sửa ở «Sửa thông tin in» trước khi in. */
export const ACCEPTANCE_TECHNICIAN = { ten: "Nguyễn Minh Đức", chucVu: "Cán bộ kỹ thuật" } as const;
export const SITE_COMMANDER = { ten: "Nguyễn Tất Đạt", chucVu: "Chỉ huy trưởng" } as const;

export const RFI_PRINT_SAVED_KEYS = ["doi_tuong", "noi_dung", "ngay_nt", "gio", "km_dau", "km_cuoi", "so_phieu", "ngay_lap", "noi_lap", "ngay_nhan", "dia_diem", "hang_muc", "nguoi_nhan", "chuc_vu_nhan", "kinh_gui", "ntp_ten", "ntp_chuc_vu"] as const;

export const DEFAULT_SIGNERS: Record<string, string> = {
  nguoi_ntp_1_ten: "Trần Công Tiến",
  bbntcv_nguoi_ntp_1_ten: "Trần Công Tiến",
  bbntcv_nguoi_ntp_1_cv: "Chỉ huy trưởng",
};
const SIGNER_STORAGE = "weld-acceptance-signers";
const BB_SEQ_KEY = "bbntcv-print-seq";

/** Người ký nhập gần nhất (nhớ trên máy này) — tự điền cho các lần in sau; người khác ký thì nhập lại ở «Sửa thông tin in». */
export function loadSignerDefaults(): Record<string, string> {
  try {
    if (typeof window === "undefined") return {};
    const raw = JSON.parse(window.localStorage.getItem(SIGNER_STORAGE) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(ALL_SIGNER_KEYS.flatMap((key) => {
      const value = raw[key];
      if (typeof value !== "string" || !value) return [];
      return [[key, value]];
    }));
  } catch { return {}; }
}
export function saveSignerDefaults(values: Record<string, string | undefined>) {
  try {
    if (typeof window === "undefined") return;
    const next = { ...loadSignerDefaults(), ...Object.fromEntries(ALL_SIGNER_KEYS.flatMap((k) => (values[k]?.trim() ? [[k, values[k]!.trim()]] : []))) };
    window.localStorage.setItem(SIGNER_STORAGE, JSON.stringify(next));
  } catch { /* bỏ qua khi không lưu được */ }
}

function bbSeqStorageKey(scope: string) {
  return `${BB_SEQ_KEY}:${scope.trim() || "chung"}`;
}

/** Số thứ tự BBNTCV kế tiếp trên máy này (bắt đầu từ 1). Mỗi dự án một dãy. */
export function nextBbntcvSeq(scope: string): number {
  try {
    if (typeof window === "undefined") return 1;
    const n = Number(window.localStorage.getItem(bbSeqStorageKey(scope)));
    return Number.isInteger(n) && n >= 1 ? n : 1;
  } catch { return 1; }
}

export function formatBbntcvNo(tech: "FBW" | "ATW", seq: number) {
  return `${tech}/${String(seq).padStart(2, "0")}/BBNTCV`;
}

/** Số BBNTCV đang in: đã gõ hoặc đã lưu thì giữ; chưa có thì FBW/01, FBW/02… theo số kế tiếp (cơ sở dữ liệu). */
export function bbntcvSo(saved: string, tech: "FBW" | "ATW", seq: number) {
  const custom = saved.trim();
  if (custom) return custom;
  const n = Number.isInteger(seq) && seq >= 1 ? seq : 1;
  return formatBbntcvNo(tech, n);
}

/** Sau mỗi lần in tờ BBNTCV: lần sau lấy số vừa in + 1. In lại số cũ nhỏ hơn thì không lùi dãy. */
export function advanceBbntcvSeq(printed: string, scope: string) {
  const matched = /\/(\d+)\/BBNTCV/i.exec(printed.trim()) ?? /(\d+)\s*$/.exec(printed.trim());
  if (!matched || typeof window === "undefined") return;
  const n = Number(matched[1]);
  if (!Number.isInteger(n) || n < 1) return;
  try { window.localStorage.setItem(bbSeqStorageKey(scope), String(Math.max(nextBbntcvSeq(scope), n + 1))); } catch { /* bỏ qua khi không lưu được */ }
}

/** Tờ in mặc định hàn ray: HH → chỉ Phụ lục; SA → Phụ lục + BBNTCV. Tờ 3 (hoàn thành tổng hợp) không mặc định — vẫn chọn được khi cần. */
export function defaultAcceptancePrintKinds(info: Record<string, unknown> = {}): ("phu-luc" | "giai-doan" | "hoan-thanh")[] {
  const scope = rfiScope(info);
  if (scope.geometry && !scope.ultrasound) return ["phu-luc"];
  return ["phu-luc", "giai-doan"];
}
