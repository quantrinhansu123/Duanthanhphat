"use client";

import type { CSSProperties, FocusEvent } from "react";
import type { RecordSet } from "@/lib/weldQualityClient";
import PrintFrame from "@/components/PrintFrame";
import { ACCEPTANCE_TECHNICIAN, compareWeldCodes, rfiScope, SIGNER_PARTIES, DEFAULT_SIGNERS, loadSignerDefaults, bbntcvSo } from "@/lib/weldAcceptance";
import { fieldWeldCode, replacePrintedSystemWeldCodes } from "@/lib/weldCode";
import { GEOMETRY_CRITERIA, evaluateGeometry, evaluateGeometryCriterion, type GeometryLimits, type GeometryMeasurements } from "@/lib/weldQuality";

export type RecordKind = "phu-luc" | "giai-doan" | "hoan-thanh";
export const ACCEPTANCE_DOCS: { kind: RecordKind; loai: string; title: string }[] = [
  { kind: "phu-luc", loai: "Phụ lục công việc", title: "PHỤ LỤC BIÊN BẢN NGHIỆM THU MỐI HÀN CHẢY GIÁP MÉP" },
  { kind: "giai-doan", loai: "Giai đoạn xây dựng", title: "BIÊN BẢN NGHIỆM THU CÔNG VIỆC XÂY DỰNG" },
  { kind: "hoan-thanh", loai: "Hoàn thành công việc", title: "BIÊN BẢN NGHIỆM THU HOÀN THÀNH GIAI ĐOẠN THI CÔNG" },
];

const BOX = "❐";
// Mỗi trang phụ lục tối đa 30 mối để bảng + chân trang + khối ký luôn nằm vừa 1 tờ A4.
const ROWS_PER_PAGE = 26;
/**
 * Phụ lục tối đa 26 mối/trang (nhiều hơn thì sang trang kế, mỗi trang có khối ký). Co giãn theo số dòng của trang: đủ 26 dòng → hàng 16px, chữ 10px (vừa 1 trang);
 * ít dòng hơn → hàng cao hơn (tối đa 24px, tổng bảng ≤ 380px để chừa chỗ tiêu đề cột), chữ to hơn (tối đa 11px).
 */
function annexSizing(rows: number) {
  const row = rows >= ROWS_PER_PAGE ? 16 : Math.max(16, Math.min(24, Math.floor(380 / Math.max(rows, 1))));
  const font = row >= 22 ? 11 : row >= 19 ? 10.5 : 10;
  return { "--annex-row": `${row}px`, "--annex-font": `${font}px` } as CSSProperties;
}

export const acceptancePrintCss = `
.acceptance-page { box-sizing: border-box; width: 210mm; min-height: 297mm; margin: 0 auto 16px; padding: 12mm 17mm; background: white; color: black; font: 13px/1.35 'Times New Roman', serif; }
.acceptance-page.annex-page { position: relative; width: 210mm; min-height: 297mm; padding: 15mm 5mm 5mm 20mm; font: 11px/1.25 'Times New Roman', serif; }
.acceptance-page.annex-page .page-no { position: absolute; right: 7mm; bottom: 2.5mm; margin: 0; font-size: 11px; }
.acceptance-page h2 { font-size: 15px; font-weight: bold; text-align: center; margin: 12px 0 2px; }
.acceptance-page.annex-page h2 { font-size: 14.5px; margin: 0; padding: 4px 2px; text-transform: uppercase; }
.acceptance-page h3 { font-weight: bold; margin-top: 8px; }
.acceptance-page p { margin: 3px 0; }
.acceptance-page table { width: 100%; border-collapse: collapse; }
.acceptance-page th, .acceptance-page td { border: 1px solid black; padding: 3px; overflow-wrap: anywhere; }
.acceptance-page .annex-sheet { width: 100%; border-collapse: collapse; table-layout: fixed; }
.acceptance-page .annex-sheet > tbody > tr > td { border: 1px solid black; padding: 2px 4px; vertical-align: top; }
.acceptance-page .annex-sheet .title-cell { text-align: center; font-weight: bold; font-size: 16px; text-transform: uppercase; padding: 5px 2px; }
.acceptance-page .annex-sheet .head-left { font-weight: bold; text-transform: uppercase; font-size: 11.5px; line-height: 1.4; white-space: nowrap; }
.acceptance-page .annex-sheet .head-right { width: 17%; font-size: 12px; }
.acceptance-page .annex { font-size: var(--annex-font, 10px); table-layout: fixed; border-collapse: collapse; width: 100%; }
.acceptance-page .annex th { text-align: center; vertical-align: middle; font-weight: bold; padding: 1px; line-height: 1.15; }
.acceptance-page .annex th.serial-heading {
  white-space: nowrap; text-align: center; padding: 2px 3px; box-sizing: border-box;
}
.acceptance-page .annex th.rail-code-heading {
  text-align: center; vertical-align: middle; padding: 2px 2px; line-height: 1.1;
  box-sizing: border-box; max-width: 0; overflow: hidden;
  overflow-wrap: anywhere; word-break: break-word; hyphens: none;
}
.acceptance-page .annex th.rail-code-heading .rail-code-sub {
  display: block; font-size: 0.7em; letter-spacing: -0.04em; line-height: 1.05;
  white-space: normal; max-width: 100%;
}
.acceptance-page .annex td { height: var(--annex-row, 16px); text-align: center; padding: 0 1px; vertical-align: middle; }
.acceptance-page .annex td.weld-name { white-space: nowrap; }
.acceptance-page .annex-meta-grid { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11.5px; }
.acceptance-page .annex-meta-grid td { border: 1px solid black; padding: 2px 4px; vertical-align: middle; }
.acceptance-page .annex-foot { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }
.acceptance-page .annex-foot > tbody > tr > td { border: 1px solid black; padding: 3px 4px; vertical-align: top; }
.acceptance-page .annex-tol { width: 100%; border-collapse: collapse; }
.acceptance-page .annex-tol th, .acceptance-page .annex-tol td { font-size: 11px; padding: 1px 3px; }
.acceptance-page .annex-sign { width: 100%; border-collapse: collapse; margin-top: 0; }
.acceptance-page .annex-sign th, .acceptance-page .annex-sign td { border: 1px solid black; text-align: center; vertical-align: top; padding: 4px 6px; }
.acceptance-page .annex-sign th { font-weight: bold; text-transform: uppercase; font-size: 12px; }
.acceptance-page .annex-sign .sig-img { position: absolute; left: 62px; bottom: 3px; height: 38px; max-width: 55%; object-fit: contain; }
.acceptance-page .annex-sign td { position: relative; height: 82px; font-size: 12px; text-align: left; font-weight: normal; }
.acceptance-page .signature { text-align: center; font-weight: bold; margin-top: 10px; min-height: 95px; }
.acceptance-page .signature small { display: block; font-weight: normal; font-style: italic; }
.acceptance-page .dots { border-bottom: 1px dotted black; min-height: 21px; }
.acceptance-page.work-page { font: 12.5px/1.35 'Times New Roman', serif; }
.acceptance-page.work-page h3 { margin-top: 6px; margin-bottom: 2px; }
.acceptance-page .nation { text-align: center; font-weight: bold; line-height: 1.3; }
.acceptance-page .nation .motto { border-bottom: 1px solid black; display: inline-block; padding: 0 8px 1px; }
.acceptance-page .nation .ornament { margin-top: 2px; font-weight: normal; letter-spacing: 1px; }
.acceptance-page .place-date { text-align: right; font-style: italic; margin: 10px 0 8px; }
.acceptance-page .doc-no { text-align: center; margin: 2px 0 8px; }
.acceptance-page .field-row { margin: 1px 0; }
.acceptance-page .field-label { display: inline-block; min-width: 5.2rem; }
.acceptance-page .party { margin: 4px 0 5px; }
.acceptance-page .party .person { margin: 1px 0 1px 1.2rem; }
.acceptance-page .conclude-line { margin: 3px 0 3px 0.5rem; }
.acceptance-page .work-sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 22px; text-align: center; font-weight: bold; text-transform: uppercase; }
.acceptance-page .work-sign div { display: flex; flex-direction: column; min-height: 120px; }
.acceptance-page .work-sign .auto-sign { display: block; margin-top: auto; }
.acceptance-page .work-sign .auto-sign + .auto-sign { margin-top: 0; }
.acceptance-page .work-sign small { display: block; margin-top: 4px; font-weight: normal; font-style: italic; text-transform: none; }
.acceptance-page .complete-sign { text-align: center; font-weight: bold; text-transform: uppercase; min-height: 88px; margin-top: 4px; }
.acceptance-page .complete-sign small { display: block; margin-top: 4px; font-weight: normal; font-style: italic; text-transform: none; }
.acceptance-page .complete-sign-row { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 4px; }
.acceptance-page .conclude-table { margin: 8px 0 14px; }
.acceptance-page .conclude-table td { padding: 6px 8px; vertical-align: middle; }
.acceptance-page .sign-roster { margin-top: 12px; }
.acceptance-page .sign-roster th, .acceptance-page .sign-roster td { height: 32px; padding: 2px 6px; vertical-align: middle; }
.acceptance-page .sign-roster th { height: 24px; }
/* Ô sửa trực tiếp trên bản xem trước: chỉ có viền gợi ý trên màn hình, khi in chỉ còn chữ. */
.acceptance-page .ed-field { outline: none; cursor: text; border-bottom: 1px dashed #60a5fa; background: rgba(96, 165, 250, 0.10); min-width: 1.5em; }
.acceptance-page .ed-field:focus { background: #fef9c3; }
.acceptance-page .ed-field:empty::before { content: attr(data-ph); }
/* Ô họ tên và chức vụ: một đường chấm dài để viết tay. Không kèm chuỗi dấu chấm, kẻo thành hai đường. */
.acceptance-page .ed-field.ed-write-ten,
.acceptance-page .ed-field.ed-write-cv { display: inline-block; vertical-align: baseline; background: none; }
.acceptance-page .ed-field.ed-write-ten,
.acceptance-page .ed-field.ed-write-cv { min-width: 26ch; }
.acceptance-page .ed-field.ed-write-ten:empty::before,
.acceptance-page .ed-field.ed-write-cv:empty::before { content: none; }
.acceptance-page .ed-block { display: block; white-space: pre-wrap; min-height: 1.4em; }
@media print {
  .acceptance-page .ed-field { border-bottom: 0; background: none; }
  .acceptance-page .ed-field.ed-write-ten,
  .acceptance-page .ed-field.ed-write-cv { border-bottom: 1px dotted #000 !important; background: none !important; }
  body > *:not(.acceptance-print-root) { display: none !important; }
  .acceptance-print-root { position: static !important; overflow: visible !important; padding: 0 !important; background: white !important; }
  .acceptance-print-root .weld-doc-actions, .acceptance-print-root .weld-print-pack-actions { display: none !important; }
  /* Mỗi tờ/mẫu bắt đầu trang mới — không dính liền nhau. */
  .acceptance-page {
    width: auto; min-height: 0; height: auto; margin: 0; padding: 0;
    break-before: page !important; page-break-before: always !important;
    break-after: auto; page-break-after: auto;
    break-inside: avoid; page-break-inside: avoid;
  }
  .acceptance-page:first-of-type {
    break-before: auto !important; page-break-before: auto !important;
  }
  /* PrintFrame áp dụng lề của phụ lục khi in. */
  .acceptance-page.annex-page { padding: 0; min-height: 296mm; }
  .acceptance-page .annex-sign { break-inside: avoid; page-break-inside: avoid; }
  .acceptance-page .annex td.weld-name { white-space: nowrap; }
  .acceptance-page tr { break-inside: avoid; page-break-inside: avoid; }
  /* Mục 7 (BB hoàn thành): khoảng ký gọn để cả biên bản chỉ 2 trang; khối ký không bị cắt giữa chừng. */
  .acceptance-page .sign-block { break-inside: avoid; page-break-inside: avoid; }
  .acceptance-page .sign-block h3 { margin-top: 0; }
  .acceptance-page .sign-roster { break-inside: avoid; page-break-inside: avoid; }
  .acceptance-page thead { display: table-header-group; }
  @page { size: A4 portrait; margin: 0; }
}`;

const blank = "………………";
const show = (v: unknown) => v == null || v === "" ? blank : String(v);
const dateParts = (v: unknown) => {
  const [y, m, d] = String(v ?? "").slice(0, 10).split("-");
  return y && m && d ? { d, m, y } : { d: "……", m: "……", y: "……" };
};
const timeText = (v: unknown) => {
  const raw = String(v ?? "").trim();
  if (!raw) return "………";
  return raw.slice(0, 5);
};
const labels = ["TƯ VẤN GIÁM SÁT", "NHÀ THẦU CHÍNH", "NHÀ THẦU PHỤ"];
const PARTY_KEYS = SIGNER_PARTIES.map(([key]) => key);

/** Số phiếu như in trên phiếu YCNT: bỏ chữ «RFI-» ở đầu, đưa HH/SA xuống đuôi (RFI-SA-004 → 004-SA). */
function pycNumber(rfi: Record<string, unknown>) {
  return stripRfiPrefix(String(rfi.so_phieu ?? ""));
}

function isUltrasoundTicket(rfi: Record<string, unknown>) {
  const scope = rfiScope((rfi.thong_tin ?? {}) as Record<string, unknown>);
  return (scope.ultrasound && !scope.geometry) || /-SA$|^SA-/i.test(pycNumber(rfi));
}

export function ultrasoundAcceptancePrintDate(record?: RecordSet): string {
  const rfi = record?.dot.phieu_yeu_cau_nghiem_thu;
  if (!rfi || !isUltrasoundTicket(rfi)) return "";
  const info = (rfi.thong_tin ?? {}) as Record<string, unknown>;
  for (const value of [info.in_ngay_lap, rfi.ngay_moi]) {
    const iso = String(value ?? "").trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    const date = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) continue;
    date.setUTCDate(date.getUTCDate() + 2);
    return date.toISOString().slice(0, 10);
  }
  return "";
}
/** Chỉnh sửa trực tiếp trên bản xem trước: `draft` là các ô đã sửa chưa lưu, `set` ghi một ô. Không truyền = chỉ xem/in. */
export type RecordEditor = { draft: Record<string, string>; set: (key: string, value: string) => void };
/** Một ô điền được: có `editor` thì gõ trực tiếp (lưu khi rời ô), không thì chỉ in giá trị / dấu chấm. */
export function Ed({ k, v, editor, ph = "……………………", block, date, time, write }: { k: string; v: string; editor?: RecordEditor; ph?: string; block?: boolean; date?: boolean; time?: boolean; write?: "ten" | "cv" }) {
  // date: giá trị lưu dạng ISO yyyy-mm-dd, hiển thị và gõ dạng dd/mm/yyyy.
  // time: giá trị lưu dạng HH:MM, hiển thị và gõ dạng 8h00 (nhận cả 8:00, 8h).
  const shown = date && v ? v.slice(0, 10).split("-").reverse().join("/")
    : time && v.includes(":") ? `${Number(v.split(":")[0])}h${v.split(":")[1] ?? "00"}` : v;
  const dots = write ? "" : ph;
  if (!editor) return <>{shown || (write === "ten" ? "………………………………" : write === "cv" ? "…………………………" : ph)}</>;
  const fieldClass = ["ed-field", block ? "ed-block" : "", write === "ten" ? "ed-write-ten" : "", write === "cv" ? "ed-write-cv" : ""].filter(Boolean).join(" ");
  return (
    <span className={fieldClass} contentEditable suppressContentEditableWarning spellCheck={false} data-ph={dots}
      onKeyDown={(e) => { if (e.key === "Enter" && !block) { e.preventDefault(); e.currentTarget.blur(); } }}
      onBlur={(e) => {
        const raw = (e.currentTarget.innerText ?? "").replace(/ /g, " ").trim();
        if (time) {
          const t = /^(\d{1,2})\s*[h:]\s*(\d{0,2})$/i.exec(raw);
          if (raw && !t) { e.currentTarget.textContent = shown; return; } // không đúng giờ → trả về giá trị cũ
          const hhmm = t ? `${t[1].padStart(2, "0")}:${(t[2] || "0").padStart(2, "0")}` : "";
          if (hhmm !== v) editor.set(k, hhmm);
          return;
        }
        if (!date) { if (raw !== v) editor.set(k, raw); return; }
        const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
        if (raw && !m) { e.currentTarget.textContent = shown; return; } // không đúng dd/mm/yyyy → trả về giá trị cũ
        const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
        if (iso !== v.slice(0, 10)) editor.set(k, iso);
      }}>{shown}</span>
  );
}
/** «ngày dd tháng mm năm yyyy» có ba ô gõ riêng; đủ hợp lệ thì ghi lại thành một ngày ISO vào `k`. */
export function EdViDate({ k, iso, fallback, editor, lead = "ngày" }: { k: string; iso: string; fallback: { d: string; m: string; y: string }; editor?: RecordEditor; lead?: string }) {
  const [y, m, d] = iso ? iso.slice(0, 10).split("-") : [fallback.y, fallback.m, fallback.d];
  const pre = lead ? `${lead} ` : "";
  if (!editor) return <>{pre}{d} tháng {m} năm {y}</>;
  const commit = (e: FocusEvent<HTMLElement>) => {
    const spans = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[data-part]") ?? [])];
    const [dd, mm, yy] = spans.map((s) => (s.innerText ?? "").trim());
    if (/^\d{1,2}$/.test(dd) && /^\d{1,2}$/.test(mm) && /^\d{4}$/.test(yy)) {
      const next = `${yy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
      if (next !== iso.slice(0, 10)) editor.set(k, next);
    } else spans.forEach((s, i) => { s.textContent = [d, m, y][i]; }); // sai định dạng → trả về giá trị cũ
  };
  const part = (text: string, ph: string) => <span className="ed-field" data-part contentEditable suppressContentEditableWarning spellCheck={false} data-ph={ph} onBlur={commit}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}>{text}</span>;
  return <span>{pre}{part(d, "……")} tháng {part(m, "……")} năm {part(y, "……")}</span>;
}
/** Ô nhập nhiều dòng (đánh giá, kết luận…): chưa có chữ thì in sẵn các dòng chấm, ô gõ phủ lên trên. */
function EdLines({ k, v, lines, editor }: { k: string; v: string; lines: number; editor?: RecordEditor }) {
  if (!editor) return v ? <p style={{ whiteSpace: "pre-wrap", margin: "2px 0 4px" }}>{v}</p> : <>{Array.from({ length: lines }, (_, i) => <div className="dots" key={i} />)}</>;
  return (
    <div style={{ position: "relative" }}>
      {!v && Array.from({ length: lines }, (_, i) => <div className="dots" key={i} />)}
      <div style={v ? { whiteSpace: "pre-wrap", margin: "2px 0 4px" } : { position: "absolute", inset: 0 }}><Ed k={k} v={v} editor={editor} ph="" block /></div>
    </div>
  );
}
/** «004-HH, 004-SA»: gộp số phiếu con hình học + siêu âm (bỏ chữ RFI-, không lặp). */
function pycList(values: string[]) {
  return [...new Set(values.flatMap((v) => v.split(",")).map((v) => stripRfiPrefix(v)).filter(Boolean))].join(", ");
}
/**
 * Phụ lục của phiếu SA chỉ ghi số SA của phiếu đang in.
 * Ô đã lưu đúng cặp tự sinh «HH, SA» được in lại chỉ còn SA; số người gõ khác thì giữ.
 */
function annexPycSo(saved: string, geometryRfi: string, ultrasoundRfi: string, ticketNo: string, saTicket: boolean) {
  const sa = pycList([ultrasoundRfi]) || (saTicket ? ticketNo : "");
  const combined = pycList([geometryRfi, ultrasoundRfi]) || ticketNo;
  const savedNorm = saved ? pycList([saved]) : "";
  const stalePair = Boolean(saTicket && sa && savedNorm && savedNorm === combined && combined !== sa);
  if (saved && !stalePair) return saved;
  return saTicket ? (sa || ticketNo) : combined;
}

/** Người ký i (1–2) của một bên: bản sửa của biên bản → người đã nhớ → mặc định. prefix = "bbntcv_" cho tờ BBNTCV (tách khỏi Phụ lục). */
function resolveSigner(t: Record<string, string>, defaults: Record<string, string>, party: string, i: number, prefix = "") {
  if (prefix === "bbntcv_" && party === "ntc" && i === 1) return { ten: ACCEPTANCE_TECHNICIAN.ten, cv: ACCEPTANCE_TECHNICIAN.chucVu };
  const pick = (field: "ten" | "cv") => {
    const key = `${prefix}nguoi_${party}_${i}_${field}`;
    const base = `nguoi_${party}_${i}_${field}`;
    return t[key]?.trim() || defaults[key] || DEFAULT_SIGNERS[key] || DEFAULT_SIGNERS[base] || "";
  };
  return { ten: pick("ten"), cv: pick("cv") };
}
/** Bỏ tiền tố RFI- khi in số phiếu. RFI-SA-004 và RFI-004-SA đều in 004-SA. */
function stripRfiPrefix(value: string) {
  const raw = value.replace(/^RFI-/i, "").trim();
  const prefixed = /^(HH|SA)-(\d+)$/i.exec(raw);
  return prefixed ? `${prefixed[2]}-${prefixed[1].toUpperCase()}` : raw;
}
/** Nhiều số phiếu → «đầu đến cuối» (đã bỏ RFI-); một số thì in như PYC. */
function rfiRange(value: string) {
  const list = value.split(/[,;]\s*/).map((x) => stripRfiPrefix(x)).filter(Boolean);
  if (!list.length) return blank;
  if (list.length < 2) return list[0];
  const sorted = [...list].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  return `${sorted[0]} đến ${sorted[sorted.length - 1]}`;
}
const str = (v: unknown) => (v == null ? "" : String(v));
const unique = (values: unknown[]) => [...new Set(values.map(str).filter(Boolean))];
const kmText = (v: unknown) => {
  const raw = str(v).trim();
  if (!raw) return "…………";
  return raw.replace(/^\s*km\s*/i, "");
};

/** kmText trả dấu chấm khi trống; ô sửa cần chuỗi rỗng thật. */
const kmRaw = (v: string) => (v.startsWith("…") ? "" : v);

/** "Km5+407.01" → mét; null nếu không đọc được. */
function chainageMetres(v: string) {
  const m = /(\d+)\s*\+\s*(\d+(?:[.,]\d+)?)/.exec(v);
  return m ? Number(m[1]) * 1000 + Number(m[2].replace(",", ".")) : null;
}

/**
 * Tên máy trên biên bản: luôn ghi "Máy hàn chảy giáp mép" + mã model (UN5-…, KCM-…).
 * VD "Máy hàn tiếp xúc đối đầu ray lưu động UN5-150ZC2-C6" → "Máy hàn chảy giáp mép UN5-150ZC2-C6".
 */
function machinePrintName(name: string) {
  const cleaned = name.replace(/\s+/g, " ").trim();
  if (!cleaned) return cleaned;
  const model = /\b((?:UN5|KCM|K922)[A-Z0-9./()-]*)\b/i.exec(cleaned)?.[1];
  if (model) return `Máy hàn chảy giáp mép ${model}`;
  if (/máy hàn tiếp xúc|flash\s*butt|đối đầu/i.test(cleaned)) {
    return "Máy hàn chảy giáp mép";
  }
  return cleaned;
}

function mark(on: boolean) {
  return on ? "☑" : BOX;
}

function isDayShift(ca: string) {
  const v = ca.toLocaleLowerCase("vi");
  return /ca\s*1|ngày|sang|day/.test(v);
}
function isNightShift(ca: string) {
  const v = ca.toLocaleLowerCase("vi");
  return /ca\s*[23]|đêm|toi|tối|night/.test(v);
}

/** Mối gạt khỏi bộ biên bản khi in (TVGS chưa ký…): bản nháp > bản sửa đổi mới nhất > dữ liệu đợt. Lưu «bo_moi» = các moi_han_id nối bằng dấu phẩy. */
export function printKey(record: RecordSet, key: string, draft?: Record<string, string>): string {
  const stored = [...(record.sua_doi ?? [])].sort((a, b) => b.phien_ban - a.phien_ban).map((r) => r.thong_tin?.[key]).find((v) => v !== undefined)
    ?? (record.dot.thong_tin as Record<string, string> | null)?.[key];
  return String(draft?.[key] ?? stored ?? "");
}
export function skippedWeldIds(record: RecordSet, draft?: Record<string, string>): Set<string> {
  return new Set(printKey(record, "bo_moi", draft).split(",").map((s) => s.trim()).filter(Boolean));
}
/** «bo_moi_rieng» = 1: chỉ in các mối đã bỏ → biên bản riêng cho mối treo (sau khi TVGS đồng ý ký). */
export const onlySkippedWelds = (record: RecordSet, draft?: Record<string, string>) => printKey(record, "bo_moi_rieng", draft) === "1";

export default function WeldAcceptanceRecordPages({ record, kind, kinds, editor, bbSeq = 1 }: { record: RecordSet; kind?: RecordKind; kinds?: RecordKind[]; editor?: RecordEditor; bbSeq?: number }) {
  const rfi = record.dot.phieu_yeu_cau_nghiem_thu;
  const ultrasoundPrintDate = ultrasoundAcceptancePrintDate(record);
  const project = rfi.du_an ?? {};
  const projectName = String(project.du_an ?? project.ten_du_an ?? project.name ?? "");
  const pq = /phú quốc/i.test(projectName);
  const base = { ...((rfi.thong_tin ?? {}) as Record<string, string>), ...((record.dot.thong_tin ?? {}) as Record<string, string>) };
  const skipped = skippedWeldIds(record, editor?.draft);
  const only = onlySkippedWelds(record, editor?.draft);
  const saTicket = isUltrasoundTicket(rfi);
  const sortCode = (row: RecordSet["moi"][number]) => {
    const weld = row.du_lieu_chot.moi_han;
    const systemCode = str(weld?.ma_lich_su);
    return saTicket ? fieldWeldCode(systemCode, str(weld?.ma_hien_truong)) : systemCode;
  };
  const rows = record.moi
    .filter((m) => skipped.has(m.moi_han_id) === only)
    .sort((a, b) => compareWeldCodes(sortCode(a), sortCode(b)));

  return <>{ACCEPTANCE_DOCS.filter((d) => (!kind || d.kind === kind) && (!kinds || kinds.includes(d.kind))).map((doc) => {
    const hoSo = record.ho_so.find((h) => h.loai === doc.loai);
    const revision = record.sua_doi?.filter((r) => r.ho_so_id === hoSo?.id).sort((a, b) => a.phien_ban - b.phien_ban).at(-1);
    const t = { ...base, ...(revision?.thong_tin ?? {}), ...(editor?.draft ?? {}) };
    const scope = rfiScope(rfi.thong_tin as Record<string, unknown>);
    const ticketNo = pycNumber(rfi);
    const geometryRfi = t.rfi_hinh_hoc_so || (scope.geometry ? String(rfi.so_phieu ?? "") : "");
    // Biên bản chỉ nghiệm thu HÌNH HỌC (chưa có kết quả siêu âm): PYC chỉ hiện số phiếu hình học, không kèm số phiếu siêu âm.
    const hasUltrasound = rows.some((row) => Boolean(String(((row.du_lieu_chot.kiem_tra ?? row.du_lieu_chot) as Record<string, unknown>).ket_qua_ndt ?? "").trim()));
    const ultrasoundRfi = hasUltrasound ? (t.rfi_sieu_am_so || (scope.ultrasound ? String(rfi.so_phieu ?? "") : "")) : "";
    const acceptanceDate = (editor?.draft.ngay_nghiem_thu ?? revision?.thong_tin?.ngay_nghiem_thu) ||
      ultrasoundPrintDate || t.ngay_nghiem_thu || String(record.dot.ngay_nghiem_thu ?? "");
    const parts = dateParts(acceptanceDate || null);
    const day = `${parts.d}/${parts.m}/${parts.y}`;
    // Ngày ở khung chữ ký cuối: bản sửa riêng từng bên → không có thì lấy ngày nghiệm thu ở trên.
    const signDate = (info: Record<string, string>, party: string) => {
      const value = info[`ngay_ky_${party}`] || acceptanceDate;
      if (!value) return "";
      const p = dateParts(value);
      return `${p.d}/${p.m}/${p.y}`;
    };
    // Địa điểm là nơi thi công; lý trình đã có ở mục Vị trí nên không in lại ở đây (kể cả dữ liệu cũ nhập «Lý trình …»).
    const location = (t.dia_diem && !/^s*lý trình/i.test(t.dia_diem) ? t.dia_diem : "") || (pq ? "Phú Quốc - An Giang" : "");
    const packageName = t.goi_thau || (pq ? "Gói thầu XL-03: Cung cấp và thi công lắp đặt hệ thống ray" : "");
    const weldCodes = rows.map((r) => ({ systemCode: str(r.du_lieu_chot.moi_han?.ma_lich_su), fieldCode: str(r.du_lieu_chot.moi_han?.ma_hien_truong) }));
    const pointRows = rows.map((r) => r.du_lieu_chot.moi_han ?? {});
    const chainage = pointRows.map((w) => w.ly_trinh).filter(Boolean).map(String);
    const sortedChainage = chainage
      .map((c) => ({ c, m: chainageMetres(c) }))
      .filter((x): x is { c: string; m: number } => x.m !== null)
      .sort((a, b) => a.m - b.m)
      .map((x) => x.c);
    const kmFrom = kmText(t.kmFrom || sortedChainage[0] || chainage[0]);
    const kmTo = kmText(t.kmTo || sortedChainage.at(-1) || chainage.at(-1));
    if (doc.kind === "phu-luc") {
      const annexRows = saTicket
        ? rows.filter((row) => fieldWeldCode(null, str(row.du_lieu_chot.moi_han?.ma_hien_truong)))
        : rows;
      const pages = Array.from({ length: Math.max(1, Math.ceil(annexRows.length / ROWS_PER_PAGE)) }, (_, i) => annexRows.slice(i * ROWS_PER_PAGE, i * ROWS_PER_PAGE + ROWS_PER_PAGE));
      const shifts = unique(pointRows.map((w) => w.ca_han));
      const dayOn = t.ca_han ? t.ca_han !== "dem" : shifts.some(isDayShift);
      const nightOn = t.ca_han ? t.ca_han !== "ngay" : shifts.some(isNightShift);
      const welders = t.ten_tho_han ? [t.ten_tho_han] : unique(pointRows.map((w) => w.ten_tho_han));
      const welderIds = t.id_tho_han ? [t.id_tho_han] : unique(pointRows.map((w) => w.ma_nhan_su));
      const machines = t.may_han ? [t.may_han] : unique(pointRows.map((w) => w.ten_may || w.ma_may));
      const upper = t.tuyen ? t.tuyen !== "ha" : (t.tuyen_thuong === "1" || pointRows.some((w) => /^(TT|TP)/i.test(str(w.ma_diem))));
      const lower = t.tuyen ? t.tuyen !== "thuong" : (t.tuyen_ha === "1" || pointRows.some((w) => /^(HT|HP)/i.test(str(w.ma_diem))));
      const mobile = t.bien_phap ? t.bien_phap === "di-dong" : /un5|lưu động|di động|mobile/i.test(machines.join(" "));
      const fixed = t.bien_phap ? t.bien_phap === "co-dinh" : /kcm|k922|cố định|fixed/i.test(machines.join(" "));

      return pages.map((page, pageIndex) => (
        <article className="acceptance-page annex-page" key={`${doc.kind}-${pageIndex}`}>
<PrintFrame>
          <table className="annex-sheet">
            <tbody>
              <tr>
                <td className="head-left">
                  DỰ ÁN: {show(projectName).toUpperCase()}<br />
                  {show(packageName).replace(/^Gói thầu\s*/i, "GÓI THẦU ").toUpperCase()}<br />
                  HẠNG MỤC: THI CÔNG HÀN RAY
                </td>
                <td className="head-right"><b>Địa điểm:</b><br /><Ed k="dia_diem" v={location} editor={editor} /></td>
              </tr>
              <tr>
                <td className="title-cell" colSpan={2}>{doc.title}</td>
              </tr>
              <tr>
                <td colSpan={2} style={{ padding: 0 }}>
                  <table className="annex-meta-grid">
                    <colgroup>
                      <col style={{ width: "42%" }} />
                      <col style={{ width: "18%" }} />
                      <col style={{ width: "40%" }} />
                    </colgroup>
                    <tbody>
                      <tr>
                        <td colSpan={2}><b>TÊN TÀI LIỆU:</b> NGHIỆM THU CÔNG TÁC HÀN HIỆN TRƯỜNG (HÀN SẢN XUẤT)</td>
                        <td><b>CA HÀN:</b> {mark(dayOn)} Ngày &nbsp; {mark(nightOn)} Đêm</td>
                      </tr>
                      <tr>
                        <td colSpan={2}><b>PYC số:</b> <Ed k="pyc_so" v={annexPycSo(t.pyc_so?.trim() ?? "", geometryRfi, ultrasoundRfi, ticketNo, saTicket)} editor={editor} /></td>
                        <td><b>BIỆN PHÁP HÀN:</b> {mark(fixed)} Hàn cố định &nbsp; {mark(mobile)} Hàn di động</td>
                      </tr>
                      <tr>
                        <td><b>NGÀY NGHIỆM THU:</b> <Ed date k="ngay_nghiem_thu" v={acceptanceDate.slice(0, 10)} editor={editor} ph="……/……/……" /></td>
                        <td colSpan={2}>
                          <b>TÊN THỢ HÀN:</b> <Ed k="ten_tho_han" v={welders.join(", ")} editor={editor} ph="………………" /> &nbsp;
                          <b>ID:</b> <Ed k="id_tho_han" v={welderIds.join(", ")} editor={editor} ph="…………" />
                        </td>
                      </tr>
                      <tr>
                        <td><b>VỊ TRÍ:</b> {sortedChainage.length || t.kmFrom || t.kmTo || editor ? <>Km<Ed k="kmFrom" v={kmRaw(kmFrom)} editor={editor} ph="…………" /> – Km<Ed k="kmTo" v={kmRaw(kmTo)} editor={editor} ph="…………" /></> : show(t.pham_vi)}</td>
                        <td><b>TUYẾN:</b><br />{mark(upper)} Tuyến thượng<br />{mark(lower)} Tuyến hạ</td>
                        <td>
                          <Ed k="may_han" v={machines.map(machinePrintName).join(", ") || "Máy hàn chảy giáp mép UN5-150ZC2-C6"} editor={editor} />
                          <br />
                          Goòng phẳng: <Ed k="goong" v={t.goong || t.goong_phang || "KPS25-L8"} editor={editor} />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td colSpan={2} style={{ padding: 0 }}>
                  <table className="annex" style={annexSizing(page.length)}>
                    <colgroup>
                      {(t.an_ly_trinh !== "0" ? [3.5, 17, 14, 5, 5, 8, 7, 4, 4, 4, 4, 4, 9, 11.5] : [3.5, 10, 14, 7, 5, 5, 8, 7, 4, 4, 4, 4, 4, 9, 11.5]).map((w, i) => (
                        <col key={i} style={{ width: `${w}%` }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th rowSpan={3} className="serial-heading">STT</th>
                        <th rowSpan={3}>TÊN MỐI HÀN</th>
                        <th rowSpan={3} className="rail-code-heading">MÃ HIỆU<br />RAY<br /><span className="rail-code-sub">60R2<br />U75V</span></th>
                        {t.an_ly_trinh === "0" && <th rowSpan={3}>LÝ TRÌNH<br />MỐI HÀN</th>}
                        <th colSpan={2} rowSpan={2}>RAY</th>
                        <th colSpan={8}>NGHIỆM THU<br />(ĐẠT/KHÔNG ĐẠT)</th>
                        <th rowSpan={3}>GHI CHÚ</th>
                      </tr>
                      <tr>
                        <th rowSpan={2}>KIỂM TRA TỔNG THỂ MỐI HÀN BẰNG MẮT THƯỜNG</th>
                        <th rowSpan={2}>KIỂM TRA SIÊU ÂM</th>
                        <th colSpan={5}>Kiểm tra độ thẳng và độ phẳng của mối hàn</th>
                        <th rowSpan={2}>Nằm trong giới hạn cho phép</th>
                      </tr>
                      <tr>
                        <th>RAY TRÁI</th>
                        <th>RAY PHẢI</th>
                        {[1, 2, 3, 4, 5].map((n) => <th key={n}>{n}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {page.map((row, i) => {
                        const w = row?.du_lieu_chot.moi_han ?? {};
                        // Phiếu con chép dữ liệu chốt ở mức ngoài cùng, phiếu cũ để trong kiem_tra — đọc cả hai.
                        const kt = (row?.du_lieu_chot.kiem_tra ?? row?.du_lieu_chot ?? {}) as NonNullable<typeof row>["du_lieu_chot"]["kiem_tra"] & Record<string, never>;
                        const measurements = (kt.gia_tri_do ?? {}) as Record<string, number | null>;
                        const limits = (row?.du_lieu_chot.tieu_chuan?.dung_sai ?? null) as GeometryLimits | null;
                        const geometry = row
                          ? evaluateGeometry(measurements as GeometryMeasurements, limits)
                          : null;
                        // Số đo chỉ nhập bên trong hệ thống; biên bản không in số đo, chỉ ghi kết quả từng tiêu chí.
                        const cellOf = (k: (typeof GEOMETRY_CRITERIA)[number]) => {
                          const v = measurements[k];
                          if (v == null) return "";
                          return evaluateGeometryCriterion(v, limits?.[k] ?? null) === "Không đạt" ? "Không đạt" : "Đạt";
                        };
                        const code = str(w.ma_diem);
                        const left = /^(TT|HT)/i.test(code) ? "✓" : "";
                        const right = /^(TP|HP)/i.test(code) ? "✓" : "";
                        const inLimit =
                          geometry ?? (row?.ket_qua === "Đạt" || row?.ket_qua === "Không đạt" ? row.ket_qua : "");
                        const passed = inLimit === "Đạt";
                        const hasMeasure = GEOMETRY_CRITERIA.some((k) => measurements[k] != null);
                        return (
                          <tr key={i}>
                            <td>{pageIndex * ROWS_PER_PAGE + i + 1}</td>
                            <td className="weld-name">{fieldWeldCode(null, str(w.ma_hien_truong)) || "Chưa có mã hiện trường"}</td>
                            <td>{str(w.loai_ray)}</td>
                            {t.an_ly_trinh === "0" && <td>{str(w.ly_trinh)}</td>}
                            <td>{left}</td>
                            <td>{right}</td>
                            {/* Biên bản chỉ hình học: chưa nghiệm thu siêu âm → để trống cột siêu âm. */}
                            <td>{str(kt.truc_quan) || (passed ? "Đạt" : "")}</td>
                            <td>{scope.ultrasound ? str(kt.ket_qua_ndt) : ""}</td>
                            {GEOMETRY_CRITERIA.map((k) => (
                              <td key={k}>{hasMeasure ? cellOf(k) : passed ? "Đạt" : ""}</td>
                            ))}
                            <td>{inLimit}</td>
                            <td />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td colSpan={2} style={{ padding: 0 }}>
                  <table className="annex-foot">
                    <colgroup>
                      <col style={{ width: "42%" }} />
                      <col style={{ width: "38%" }} />
                      <col style={{ width: "20%" }} />
                    </colgroup>
                    <tbody>
                      <tr>
                        <td>
                          <p style={{ margin: "0 0 3px" }}>
                            1. Tên tiêu chuẩn áp dụng: TCVN 13965-2:2024 – Ứng dụng đường sắt – Hàn ray – Hàn chảy giáp mối – Phần 2
                          </p>
                          <p style={{ margin: 0 }}>
                            2. Tiêu chuẩn tham chiếu bổ sung cho ray rãnh và các nội dung chưa được quy định chi tiết trong TCVN: CECS 429 : 2016 – Tiêu chuẩn nghiệm thu chất lượng hàn chảy giáp mép ray rãnh cho đường sắt đô thị.
                          </p>
                          <p style={{ margin: "6px 0 0", fontSize: "10px" }}>
                            Ghi chú:<br />
                            (1): Đối với độ thẳng theo phương ngang, dung sai dương (+) sẽ làm tăng khổ đường<br />
                            (2): Đối với độ phẳng mặt lăn, chỉ đo giá trị lớn nhất
                          </p>
                        </td>
                        <td style={{ padding: 0 }}>
                          <table className="annex-tol">
                            <thead>
                              <tr>
                                <th>Đối chiếu độ phẳng và thẳng mối hàn</th>
                                <th>Sai số cho phép (mm)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                ["1. Theo chiều dọc trên mặt lăn.", "+0.4 / -0.10"],
                                ["2. Theo chiều ngang trên nấm ray.", "± 0.4 (1)"],
                                ["3. Theo chiều ngang trên các đầu chân ray.", "± 2.0"],
                                ["4. Độ phẳng mặt lăn, được đo trên chiều dài khu vực mài.", "0.2 (2)"],
                                ["5. Chiều dài mài hoàn thiện", "≤ 800"],
                              ].map(([a, b]) => (
                                <tr key={a}>
                                  <td style={{ textAlign: "left" }}>{a}</td>
                                  <td style={{ textAlign: "center" }}>{b}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                        <td><b>GHI CHÚ:</b></td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td colSpan={2} style={{ padding: 0 }}>
                  <table className="annex-sign">
                    <thead>
                      <tr>
                        <th>TƯ VẤN GIÁM SÁT</th>
                        <th>NHÀ THẦU CHÍNH</th>
                        <th>NHÀ THẦU PHỤ</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {PARTY_KEYS.map((party) => {
                          const signer = resolveSigner(t, loadSignerDefaults(), party, 1);
                          return (
                            <td key={party}>
                              HỌ VÀ TÊN: <Ed k={`nguoi_${party}_1_ten`} v={signer.ten} editor={editor} ph="" /><br /><br />
                              NGÀY: <Ed date k={`ngay_ky_${party}`} v={(t[`ngay_ky_${party}`] || acceptanceDate).slice(0, 10)} editor={editor} ph="" /><br /><br />
                              CHỮ KÝ:
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>
        </PrintFrame>
        {/* Số trang nằm sát đáy tờ giấy, không theo cuối bảng. */}
        <p className="page-no">Trang {pageIndex + 1}/{pages.length}</p>
</article>
      ));
    }
    if (doc.kind === "giai-doan") {
      const tvgs = t.ben_nhan || (pq ? "Công ty cổ phần Tư vấn thiết kế xây dựng công trình giao thông Miền Bắc (TEDI - NORTH)" : blank);
      const ntc = t.ben_moi || (pq ? "Tập đoàn đường sắt quốc gia Việt Nam" : blank);
      const ntp = "Công ty cổ phần công trình Thành Phát";
      // Tên mối hàn: liệt kê đủ, không thêm «……» ở cuối.
      const weldNames = weldCodes.map(({ fieldCode }) => fieldWeldCode(null, fieldCode) || "Chưa có mã hiện trường").join(", ");
      // Tháng / năm tự lấy hiện tại; ngày để trống cho người dùng tự chọn (chọn ở «Sửa thông tin in» thì in đủ ngày).
      const nowDate = new Date();
      const wp = acceptanceDate ? parts : { d: "……", m: String(nowDate.getMonth() + 1).padStart(2, "0"), y: String(nowDate.getFullYear()) };
      
      const bbTech = pointRows.some((w) => w.cong_nghe_han === "ATW") ? "ATW" : "FBW";
      // Số BBNTCV lấy theo số PYC (020-SA → 020-FBW/BBNTCV) để khỏi phải đánh số liên tiếp; số cũ dạng FBW/23/BBNTCV tự đổi sang kiểu mới, số gõ tay khác vẫn giữ.
      const pycText = saTicket ? (pycList([ultrasoundRfi]) || ticketNo) : ticketNo;
      const pycDigits = /\d+/.exec(pycText)?.[0];
      const savedNo = /^[A-Z]+\/\d+\/BBNTCV$/i.test((t.so_bb ?? "").trim()) ? "" : (t.so_bb ?? "");
      const bbNo = savedNo.trim() || (pycDigits ? `${pycDigits.padStart(3, "0")}-${bbTech}/BBNTCV` : bbntcvSo("", bbTech, bbSeq));
      // Người ký BBNTCV: bản sửa / đã nhớ, chưa có thì Nguyễn Minh Đức (nhà thầu chính) và Trần Công Tiến (nhà thầu phụ).
      const signerDefaults = loadSignerDefaults();
      const objectText = pointRows.some((w) => w.cong_nghe_han === "ATW")
        ? "Nghiệm thu mối hàn ray"
        : "Nghiệm thu mối hàn chảy giáp mép - Hàn trên tuyến";
      return (
        <article className="acceptance-page work-page" key={doc.kind}>
<PrintFrame>
          <div className="nation">
            CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM<br />
            <span className="motto">Độc lập - Tự do - Hạnh phúc</span>
            <div className="ornament">----------- ✦ -----------</div>
          </div>
          <p className="place-date">
            {pq ? "Phú Quốc" : (location.split(",")[0]?.trim() || "…………")}, <EdViDate k="ngay_nghiem_thu" iso={acceptanceDate.slice(0, 10)} fallback={wp} editor={editor} />
          </p>
          <h2>{doc.title}</h2>
          <p className="doc-no" data-bb-no={bbNo} data-bb-scope={projectName}>Số: <Ed key={bbNo} k="so_bb" v={bbNo} editor={editor} ph="" /></p>
          <p>PYC số: {saTicket ? (pycList([ultrasoundRfi]) || ticketNo) : ticketNo}</p>

          <p className="field-row"><span className="field-label">Dự án</span>: {show(projectName)}</p>
          <p className="field-row"><span className="field-label">Gói thầu</span>: <Ed k="goi_thau" v={packageName} editor={editor} /></p>
          <p className="field-row"><span className="field-label">Hạng mục</span>: Thi công hàn ray</p>
          <p className="field-row"><span className="field-label">Địa điểm</span>: <Ed k="dia_diem" v={location} editor={editor} /></p>

          <h3>1. Đối tượng nghiệm thu:</h3>
          <p>- {objectText}</p>

          <h3>2. Thời gian nghiệm thu:</h3>
          <p>Bắt đầu&nbsp;&nbsp;: <Ed k="gio_bat_dau" v={t.gio_bat_dau?.slice(0, 5) || "08:00"} editor={editor} ph="………" /> ngày {wp.d} tháng {wp.m} năm {wp.y}</p>
          <p>Kết thúc&nbsp;: <Ed k="gio_ket_thuc" v={t.gio_ket_thuc?.slice(0, 5) || "17:00"} editor={editor} ph="………" /> ngày {wp.d} tháng {wp.m} năm {wp.y}</p>

          <h3>3. Vị trí nghiệm thu:</h3>
          <p>Lý trình: Từ : Km <Ed k="kmFrom" v={kmRaw(kmFrom)} editor={editor} ph="…………" /> đến Km <Ed k="kmTo" v={kmRaw(kmTo)} editor={editor} ph="…………" />.</p>
          <p>Tên mối hàn: <Ed k="ten_moi_han" v={replacePrintedSystemWeldCodes(t.ten_moi_han?.trim(), weldCodes) || weldNames} editor={editor} /></p>

          <h3>4. Thành phần trực tiếp tham gia nghiệm thu:</h3>
          {([
            ["a) Tư vấn Giám sát", tvgs, SIGNER_PARTIES[0][0]],
            ["b) Nhà thầu chính", ntc, SIGNER_PARTIES[1][0]],
            ["c) Nhà thầu phụ", ntp, SIGNER_PARTIES[2][0]],
          ] as const).map(([role, company, party]) => (
            <div className="party" key={role}>
              <p><b>{role}:</b> {company}</p>
              {[1, 2].map((i) => {
                const signer = resolveSigner(t, signerDefaults, party, i, "bbntcv_");
                const signerEditor = party === "ntc" && i === 1 ? undefined : editor;
                return <p className="person" key={i}>Ông: <Ed k={`bbntcv_nguoi_${party}_${i}_ten`} v={signer.ten} editor={signerEditor} write="ten" /> &nbsp; Chức vụ: <Ed k={`bbntcv_nguoi_${party}_${i}_cv`} v={signer.cv} editor={signerEditor} write="cv" /></p>;
              })}
            </div>
          ))}

          <h3>5. Kết luận:</h3>
          <p className="conclude-line">{mark(true)} Chấp thuận nghiệm thu, đồng ý cho triển khai các công việc xây dựng tiếp theo.</p>
          <p className="conclude-line">{BOX} Không đồng ý nghiệm thu.</p>
          <EdLines k="ket_luan" v={t.ket_luan?.trim() ?? ""} lines={2} editor={editor} />

          <h3>6. Các thành phần trực tiếp tham gia nghiệm thu:</h3>
          <div className="work-sign">
            {labels.map((name, index) => {
              const party = PARTY_KEYS[index];
              // Không chèn ảnh chữ ký: để trống cho ký tay; chỉ ghi họ tên người đã nhập ở «Sửa thông tin in».
              const signed = [1, 2].map((i) => resolveSigner(t, signerDefaults, party, i, "bbntcv_")).filter((s) => s.ten);
              return (
                <div key={name}>
                  {name}
                  <small>(Ký và ghi rõ họ tên)</small>
                  {signed.map((s) => (
                    <span className="auto-sign" key={s.ten}>
                      <small>{s.ten}</small>
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </PrintFrame>
</article>
      );
    }

    // (3) Biên bản nghiệm thu hoàn thành công việc — theo mẫu PDF 2 trang.
    const cdt = pq ? "Ban Quản lý dự án - Công ty TNHH MTV BOT tàu điện Phú Quốc" : blank;
    const tvgsHt = t.ben_nhan || (pq ? "Tư vấn giám sát – Công ty CP TVTK XDCT GT Miền Bắc (Tedi North)" : blank);
    const ntcHt = t.ben_moi || (pq ? "Tập đoàn Đường sắt Quốc gia Việt Nam" : blank);
    const ntpHt = "Công ty cổ phần công trình Thành Phát";
    const stamp = (title: string) => (
      <div className="complete-sign" key={title}>
        {title}
        <small>(Ký đóng dấu và ghi rõ họ tên)</small>
      </div>
    );
    // Các thành phần tham gia: dùng chung cho mục 4, chữ ký và bảng chức vụ để luôn khớp nhau.
    const parties = [
      { no: "4.1", code: "cdt", label: "Chủ đầu tư", stamp: "CHỦ ĐẦU TƯ", org: cdt, role: "Trưởng ban QLDA" },
      { no: "4.2", code: "tvgs", label: "Tư vấn Giám sát", stamp: "TƯ VẤN GIÁM SÁT", org: tvgsHt, role: "Giám sát trưởng" },
      { no: "4.3", code: "tvtk", label: "Tư vấn thiết kế", stamp: "TƯ VẤN THIẾT KẾ", org: "", role: "Chủ trì thiết kế" },
      { no: "4.4", code: "ntc", label: "Nhà thầu chính", stamp: "NHÀ THẦU CHÍNH", org: ntcHt, role: "Chỉ huy trưởng" },
      { no: "4.5", code: "ntp", label: "Nhà thầu phụ", stamp: "NHÀ THẦU PHỤ", org: ntpHt, role: "Chỉ huy trưởng" },
    ];
    // Người ký: bản sửa → người đã nhớ → mặc định; dùng chung cho mục 4 và bảng chữ ký để luôn khớp nhau.
    const signerDefaultsHt = loadSignerDefaults();
    const who = (code: string, i: number, field: "ten" | "cv") => {
      const key = `nguoi_${code}_${i}_${field}`;
      if (code === "ntc" && i === 1) return field === "ten" ? ACCEPTANCE_TECHNICIAN.ten : ACCEPTANCE_TECHNICIAN.chucVu;
      return t[key]?.trim() || signerDefaultsHt[key] || DEFAULT_SIGNERS[key] || "";
    };
    // Phần tự nhập (lưu qua "Sửa thông tin in"): có nội dung thì in ra, chưa có thì để dòng chấm.
    const field = (key: string, lines: number) => <EdLines k={key} v={str((t as Record<string, unknown>)[key]).trim()} lines={lines} editor={editor} />;
    const personBlock = (code: string) => (
      <>
        {[1, 2].map((i) => (
          <p className="person" key={i}>Ông: <Ed k={`nguoi_${code}_${i}_ten`} v={who(code, i, "ten")} editor={code === "ntc" && i === 1 ? undefined : editor} write="ten" /> &nbsp; Chức vụ: <Ed k={`nguoi_${code}_${i}_cv`} v={who(code, i, "cv")} editor={code === "ntc" && i === 1 ? undefined : editor} write="cv" /></p>
        ))}
      </>
    );

    return (
      <>
        <article key={`${doc.kind}-1`} className="acceptance-page work-page">
<PrintFrame>
          <div className="nation">
            CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM<br />
            <span className="motto">Độc lập - Tự do - Hạnh phúc</span>
            <div className="ornament">----------- ✦ -----------</div>
          </div>
          <p className="place-date">
            {pq ? "Phú Quốc" : (location.split(",")[0]?.trim() || "…………")}, <EdViDate k="ngay_nghiem_thu" iso={acceptanceDate.slice(0, 10)} fallback={parts} editor={editor} />
          </p>
          <h2>{doc.title}</h2>
          <p className="doc-no">Số: {show(stripRfiPrefix(String(rfi.so_phieu ?? "")))}/BBNTHT</p>
          <p>PYC hình học: {rfiRange(geometryRfi)} · PYC siêu âm: {rfiRange(ultrasoundRfi)}</p>

          <p className="field-row"><span className="field-label">Dự án</span>: {show(projectName)}</p>
          <p className="field-row"><span className="field-label">Gói thầu</span>: <Ed k="goi_thau" v={packageName} editor={editor} /></p>
          <p className="field-row"><span className="field-label">Hạng mục</span>: Thi công hàn ray</p>
          <p className="field-row"><span className="field-label">Địa điểm</span>: <Ed k="dia_diem" v={location} editor={editor} /></p>

          <h3>1. Đối tượng nghiệm thu:</h3>
          <p>- Nghiệm thu mối hàn ray</p>

          <h3>2. Thời gian nghiệm thu:</h3>
          <p>Bắt đầu&nbsp;&nbsp;: <Ed k="gio_bat_dau" v={t.gio_bat_dau?.slice(0, 5) ?? ""} editor={editor} ph="………" /> ngày {parts.d} tháng {parts.m} năm {parts.y}</p>
          <p>Kết thúc&nbsp;: <Ed k="gio_ket_thuc" v={t.gio_ket_thuc?.slice(0, 5) ?? ""} editor={editor} ph="………" /> ngày {parts.d} tháng {parts.m} năm {parts.y}</p>

          <h3>3. Vị trí nghiệm thu:</h3>
          <p>Lý trình : Từ: Km <Ed k="kmFrom" v={kmRaw(kmFrom)} editor={editor} ph="…………" /> đến Km <Ed k="kmTo" v={kmRaw(kmTo)} editor={editor} ph="…………" /></p>

          <h3>4. Thành phần trực tiếp tham gia nghiệm thu:</h3>
          {parties.map((pt) => (
            <div className="party" key={pt.no}>
              <p><b>{pt.no}. {pt.label}:</b> {pt.org}</p>
              {personBlock(pt.code)}
            </div>
          ))}

          <h3>5. Đánh giá công việc đã thực hiện:</h3>
          <p><b>a) Các tài liệu căn cứ nghiệm thu:</b></p>
          {field("tai_lieu_can_cu", 2)}
          <p><b>b) Đánh giá về chất lượng về chất lượng công trình xây dựng so với thiết kế được phê duyệt:</b></p>
          {field("danh_gia_chat_luong", 2)}
          <p><b>c) Những điều chỉnh và thay đổi bổ sung trong quá trình thi công so với thiết kế được phê duyệt ( có phụ lục đính kèm):</b></p>
          {field("dieu_chinh", 2)}
          <p><b>d) Đánh giá chất lượng hạng mục công trình:</b></p>
          <p>- So với thiết kế, chỉ dẫn kỹ thuật: <Ed k="so_voi_thiet_ke" v={str(t.so_voi_thiet_ke)} editor={editor} ph="………………" /></p>
          <p>- So với hợp đồng: <Ed k="so_voi_hop_dong" v={str(t.so_voi_hop_dong)} editor={editor} ph="………………" /></p>
        </PrintFrame>
</article>

        <article key={`${doc.kind}-2`} className="acceptance-page work-page">
<PrintFrame>
          <p><b>e) Kết quả thí nghiệm, kiểm tra, kiểm định, thử nghiệm, chạy thử theo các yêu cầu kỹ thuật theo quy định của thiết kế xây dựng:</b></p>
          {field("ket_qua_thi_nghiem", 2)}
          <p><b>f) Tuân thủ các quy định của pháp luật về phòng cháy và chữa cháy, bảo vệ môi trường trong thi công xây dựng công trình và quy định của pháp luật chuyên ngành khác có liên quan</b></p>
          {field("tuan_thu_phccc", 1)}
          <p><b>g) Các ý kiến khác nếu có:</b></p>
          {field("y_kien_khac", 2)}

          <h3>6. Kết luận :</h3>
          <table className="conclude-table">
            <tbody>
              <tr>
                <td>
                  - Chấp thuận nghiệm thu hoàn thành hạng mục công trình hoặc công trình xây dựng để chuyển giai đoạn thi công
                </td>
                <td style={{ width: 40, textAlign: "center" }}>{mark(true)}</td>
              </tr>
              <tr>
                <td>- Không đồng ý nghiệm thu</td>
                <td style={{ width: 40, textAlign: "center" }}>{BOX}</td>
              </tr>
            </tbody>
          </table>

          <div className="sign-block">
          <h3>7. Chữ ký các thành phần trực tiếp tham gia nghiệm thu:</h3>
          <div style={{ display: "grid", justifyItems: "center" }}>{stamp(parties[0].stamp)}</div>
          <div className="complete-sign-row">
            {stamp(parties[1].stamp)}
            {stamp(parties[2].stamp)}
          </div>
          <div className="complete-sign-row">
            {stamp(parties[3].stamp)}
            {stamp(parties[4].stamp)}
          </div>

          <table className="sign-roster">
            <thead>
              <tr>
                <th style={{ width: "26%" }}>Thành phần</th>
                <th style={{ width: "22%" }}>Chức vụ</th>
                <th style={{ width: "26%" }}>Họ và tên</th>
                <th style={{ width: "26%" }}>Chữ ký</th>
              </tr>
            </thead>
            <tbody>
              {parties.map((pt) => {
                // Họ tên / chức vụ lấy theo người ký đã nhập ở «Sửa thông tin in»; chủ đầu tư và tư vấn thiết kế không có dữ liệu nên để trống.
                return (
                  <tr key={pt.no}>
                    <td>{pt.label}{pt.org ? <><br /><small>{pt.org}</small></> : null}</td>
                    <td><Ed k={`nguoi_${pt.code}_1_cv`} v={who(pt.code, 1, "cv") || pt.role} editor={pt.code === "ntc" ? undefined : editor} /></td>
                    <td><Ed k={`nguoi_${pt.code}_1_ten`} v={who(pt.code, 1, "ten")} editor={pt.code === "ntc" ? undefined : editor} ph="" /></td>
                    <td />{/* chữ ký tươi: để trống cho ký tay */}
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </PrintFrame>
</article>
      </>
    );
  })}</>;
}
