"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  BUFFER_RAIL_LENGTH,
  calculateStressRelease,
  DEFAULT_STRESS_INPUT,
  FBW_OVERLAP_MM,
  formatStressNumber,
  getRailProfile,
  isUserDefineRail,
  RAIL_TYPE_OPTIONS,
  releaseMethodLabel,
  validateStressInput,
  type StressInput,
} from "@lwr/lib/stress-release";
import { parseChainage } from "@lwr/lib/track-editor";
import { StressReleasePrint, type StressPrintRow } from "./StressReleasePrint";
import { BufferGapTable } from "./BufferGapTable";
import { calculateBufferGaps } from "@lwr/lib/buffer-gap";

type NumericKey = { [K in keyof StressInput]-?: StressInput[K] extends number ? K : never }[keyof StressInput];
const groups: { title: string; fields: [NumericKey, string, string][] }[] = [
  { title: "Chiều dài và nhiệt độ", fields: [
    ["leftLength", "Chiều dài phía Km giảm L₁", "m"], ["rightLength", "Chiều dài phía Km tăng L₂", "m"],
    ["radius", "Bán kính đường cong R", "m"], ["neutralTemp", "Nhiệt độ khóa đường T", "°C"], ["airTemp", "Nhiệt độ không khí", "°C"],
    ["lockTempOffset", "Cộng/trừ nhiệt độ khóa đường ±", "°C"],
    ["leftTemp", "Nhiệt độ neo phía Km giảm T₁", "°C"], ["rightTemp", "Nhiệt độ neo phía Km tăng T₂", "°C"],
    ["maxTemp", "Nhiệt độ ray lớn nhất", "°C"], ["minTemp", "Nhiệt độ ray nhỏ nhất", "°C"],
  ] },
  { title: "Thông số ray", fields: [
    ["area", "Tiết diện ray A", "m²"], ["modulus", "Mô đun đàn hồi E", "kN/m²"],
    ["alpha", "Hệ số giãn nở α", "/°C"], ["resistance", "Lực cản dọc r (theo dự án)", "kN/m"],
    ["jointResistance", "Lực cản mối nối Pj", "kN"],
    ["jackCylinderArea", "Diện tích xi lanh Rail Tensor", "mm²"],
  ] },
  { title: "Hàn và đo chuyển vị", fields: [
    ["structuralGap", "Khe hở cấu tạo ag", "mm"],
    ["weldGap", "Khe hở hàn Ga", "mm"], ["fbwAllowance", "Overlap / độ rút ngắn mối hàn", "mm"],
    ["currentGap", "Khe hở hiện tại Gr", "mm"], ["leftMovement", "Chuyển vị mốc trong Mt (phía Km giảm)", "mm"],
    ["rightMovement", "Chuyển vị mốc trong Mp (phía Km tăng)", "mm"],
  ] },
  { title: "Kiểm tra mốc ngoài F khi kéo thử", fields: [
    ["leftOuterMovement", "Chuyển vị mốc cố định F phía Km giảm", "mm"],
    ["rightOuterMovement", "Chuyển vị mốc cố định F phía Km tăng", "mm"],
  ] },
];
const RAIL_LOCKED_KEYS: NumericKey[] = ["area", "modulus", "alpha"];
const fieldClass = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600";
// Fields filled in on site (chainage, rail/air temperatures): tinted so they stand out from design parameters.
const siteClass = "mt-1 w-full rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm focus:border-amber-600 focus:outline-none focus:ring-1 focus:ring-amber-600";
const SITE_KEYS: NumericKey[] = ["leftTemp", "rightTemp", "airTemp"];
/** Giờ hiện trường: 09:37:47 26/10/2026 (Asia/Ho_Chi_Minh). */
function formatTime(iso: string) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")}:${get("second")} ${get("day")}/${get("month")}/${get("year")}`;
}

function formatDuration(startIso: string, endIso: string) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return "";
  const totalSec = Math.round((end - start) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}g ${m}p ${s}s`;
  if (m > 0) return `${m}p ${s}s`;
  return `${s}s`;
}

const lockedClass = "mt-1 w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600";

function initialFields(initialInput: StressInput): Record<NumericKey, string> {
  return Object.fromEntries(groups.flatMap((g) => g.fields.map(([key]) => [key, String(initialInput[key] ?? DEFAULT_STRESS_INPUT[key])]))) as Record<NumericKey, string>;
}

type Mode = StressInput["method"] | "BUFFER";
type Row = StressPrintRow;
const modes: Record<Mode, string> = {
  ATW: "Hàn nhiệt nhôm (ATW)", FBW: "Hàn chảy giáp mép (FBW)",
  SINGLE: "Giải toả ray đơn", BUFFER: "Khe hở ray vùng đệm",
};

function ResultTable({ title, rows }: { title: string; rows: Row[] }) {
  return <section className="rounded-xl border bg-white p-4">
    <h3 className="mb-2 font-semibold text-blue-900">{title}</h3>
    <table className="w-full text-left text-sm"><tbody>{rows.map(([label, value, unit]) =>
      <tr key={label} className="border-t"><th className="py-2 pr-3 font-normal">{label}</th>
        <td className="py-2 text-right font-semibold">{value === null ? "Không áp dụng" : typeof value === "string" ? `${value}${unit ? ` ${unit}` : ""}` : `${formatStressNumber(value)} ${unit}`}</td></tr>)}</tbody></table>
  </section>;
}

export type StressSaveResult = { ok: boolean; message: string };

export function StressReleaseCalculator({
  initialInput = DEFAULT_STRESS_INPUT,
  segmentId,
  compact = false,
  onSave,
  onModeChange,
  chainageLocked = false,
  onChainageCommit,
  statusSlot,
  headSlot,
  tailSlot,
  onInputChange,
}: {
  initialInput?: StressInput;
  onInputChange?: (input: StressInput) => void;
  segmentId?: string;
  compact?: boolean;
  onSave?: (input: StressInput) => StressSaveResult | boolean | void;
  onModeChange?: (mode: Mode) => void;
  /** Khóa lý trình đầu/cuối khi thanh LWR đã giải toả xong. */
  chainageLocked?: boolean;
  /** Trong ô ray: sửa lý trình đầu/cuối ở đây thì cập nhật luôn sơ đồ (trả false nếu không hợp lệ → trả về giá trị cũ). */
  onChainageCommit?: (patch: { from?: string; to?: string }) => boolean | void;
  /** Nút Đạt / Không đạt — đặt ngay dưới Lưu thông số / In A4. */
  statusSlot?: ReactNode;
  /** Khối nhập nhiệt độ ray trái/phải… của ô ray; có thì thứ tự nhập: nhiệt độ không khí + mục tính toán → khối này → Bắt đầu/Kết thúc → Đạt/Không đạt. */
  headSlot?: ReactNode;
  /** Khối lý trình / chiều dài ray: nằm trong khối vàng, ngay dưới nhiệt độ ray và trước Bắt đầu/Kết thúc. */
  tailSlot?: ReactNode;
}) {
  const { lang, t } = useLanguage();
  const [fields, setFields] = useState(() => initialFields(initialInput));
  const [railType, setRailType] = useState(initialInput.railType || "60R2");
  const [startChainage, setStartChainage] = useState(initialInput.startChainage ?? "");
  const [endChainage, setEndChainage] = useState(initialInput.endChainage ?? "");
  const [jointChainage, setJointChainage] = useState(initialInput.jointChainage ?? "");
  const [trackSide, setTrackSide] = useState<"LEFT" | "RIGHT">(initialInput.trackSide ?? "LEFT");
  const [mode, setMode] = useState<Mode>(initialInput.method);
  const [startTime, setStartTime] = useState(initialInput.startTime ?? "");
  const [endTime, setEndTime] = useState(initialInput.endTime ?? "");
  const [rollers, setRollers] = useState(initialInput.sideRollers);
  const commitChainage = (key: "from" | "to") => {
    if (!onChainageCommit) return;
    const value = key === "from" ? startChainage : endChainage;
    const original = (key === "from" ? initialInput.startChainage : initialInput.endChainage) ?? "";
    if (value.trim() === original.trim()) return;
    if (onChainageCommit({ [key]: value }) === false) {
      setStartChainage(initialInput.startChainage ?? "");
      setEndChainage(initialInput.endChainage ?? "");
    }
  };
  const commitOnEnter = (key: "from" | "to") => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); commitChainage(key); }
  };
  useEffect(() => {
    setStartChainage(initialInput.startChainage ?? "");
    setEndChainage(initialInput.endChainage ?? "");
    setTrackSide(initialInput.trackSide ?? "LEFT");
  }, [initialInput.startChainage, initialInput.endChainage, initialInput.trackSide]);
  useEffect(() => {
    setFields((current) => {
      const leftLength = String(initialInput.leftLength);
      const rightLength = String(initialInput.rightLength);
      const neutralTemp = String(initialInput.neutralTemp);
      if (
        current.leftLength === leftLength
        && current.rightLength === rightLength
        && current.neutralTemp === neutralTemp
      ) {
        return current;
      }
      return { ...current, leftLength, rightLength, neutralTemp };
    });
  }, [initialInput.leftLength, initialInput.rightLength, initialInput.neutralTemp]);
  useEffect(() => {
    if (!compact) return;
    setFields((current) => {
      const left = String(initialInput.leftTemp);
      const right = String(initialInput.rightTemp);
      if (current.leftTemp === left && current.rightTemp === right) return current;
      return { ...current, leftTemp: left, rightTemp: right };
    });
  }, [compact, initialInput.leftTemp, initialInput.rightTemp]);
  const [printOpen, setPrintOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState(false);
  const buffer = mode === "BUFFER";
  const customRail = isUserDefineRail(railType);
  const railLabel = RAIL_TYPE_OPTIONS.find((item) => item.id === railType)?.label ?? railType;
  const relevant = (key: NumericKey) => {
    if (buffer) {
      return ([
        "area", "modulus", "alpha", "resistance", "jointResistance", "neutralTemp",
        "lockTempOffset", "airTemp", "maxTemp", "minTemp", "structuralGap", "leftLength", "rightLength",
      ] as NumericKey[]).includes(key);
    }
    if (key === "structuralGap") return false;
    if (key === "jointResistance") return false;
    if (key === "weldGap") return mode === "ATW";
    if (key === "fbwAllowance") return mode === "FBW";
    if (key === "currentGap") return mode !== "SINGLE";
    if (key === "jackCylinderArea") return !buffer;
    return true;
  };
  const visibleGroups = groups.map(g => ({ ...g, fields: g.fields.filter(([key]) => relevant(key)).map(([key, label, unit]): [NumericKey, string, string] => [key, buffer && key === "area" ? "Diện tích tiết diện ray F" : label, unit]) })).filter(g => g.fields.length);
  const input: StressInput = { ...DEFAULT_STRESS_INPUT, ...initialInput, trackSide, startChainage, endChainage, jointChainage, startTime, endTime, railType, method: buffer ? "SINGLE" : mode, sideRollers: buffer ? false : rollers };
  for (const group of visibleGroups) for (const [key] of group.fields) input[key] = fields[key].trim() === "" ? NaN : Number(fields[key].replace(",", "."));
  const chainErrors: string[] = [];
  const from = parseChainage(startChainage);
  const to = parseChainage(endChainage);
  const joint = jointChainage.trim() ? parseChainage(jointChainage) : to;
  // Chiều dài giải toả = lý trình cuối − lý trình đầu + lượng điều chỉnh (nhập ở form lý trình của thanh trên track map).
  const adjust = Number.isFinite(Number(initialInput.lengthAdjust)) ? Number(initialInput.lengthAdjust) : 0;
  if (!buffer && (startChainage.trim() || endChainage.trim() || jointChainage.trim())) {
    if (from === null || to === null || to <= from) chainErrors.push("Nhập lý trình đầu/cuối hợp lệ, cuối lớn hơn đầu.");
    else if (joint === null || joint < from || joint > to) chainErrors.push("Vị trí kéo phải nằm trong đoạn giải toả.");
    else {
      input.leftLength = joint - from;
      input.rightLength = to - joint;
      // Phần điều chỉnh cộng vào phía chứa lý trình cuối (kéo ở cuối đoạn → L₁; kéo giữa đoạn → L₂).
      if (joint < to) input.rightLength += adjust; else input.leftLength += adjust;
      input.lengthAdjust = adjust;
    }
  }
  // Legacy manually entered deformations must never override the thermal calculation.
  delete input.bufferDeformations;
  useEffect(() => { onInputChange?.(input); });
  const errors = [...chainErrors, ...validateStressInput(input), ...(buffer && input.structuralGap <= 0 ? ["Khe hở cấu tạo ag phải lớn hơn 0."] : [])];
  const result = errors.length ? null : calculateStressRelease(input);
  const deltas = result?.bufferDeformations;
  const deltasReady = !!deltas && Object.values(deltas).every(value => Number.isFinite(value) && value >= 0)
    && result.compressionForceRaw >= input.jointResistance && result.tensionForceRaw >= input.jointResistance;
  const gapRows = result && buffer ? calculateBufferGaps(input.structuralGap, deltasReady ? deltas : undefined) : [];
  const canExport = Boolean(result) && (!buffer || deltasReady);
  const tension: Row[] = result ? [
    ["Độ giảm nhiệt độ lớn nhất", result.tensionDelta, "°C"],
    [buffer ? "Pmax kéo — biên độ giảm nhiệt lớn nhất" : "Lực nhiệt kéo lớn nhất", buffer ? result.tensionForceRaw : result.tensionForce, "kN"],
    ...(buffer ? [["Co đầu ray dài Δdài,co (B)", deltasReady ? deltas.longContraction : "Chờ số liệu", "mm"], ["Co đầu ray đệm Δđệm,co (D)", deltasReady ? deltas.bufferContraction : "Chờ số liệu", "mm"]] as Row[] : [["Chiều dài co", result.tensionContraction, "mm"]] as Row[]),
  ] : [];
  const compression: Row[] = result ? [
    ["Độ tăng nhiệt độ lớn nhất", result.compressionDelta, "°C"],
    [buffer ? "Pmax nén — biên độ tăng nhiệt lớn nhất" : "Lực nhiệt nén lớn nhất", buffer ? result.compressionForceRaw : result.compressionForce, "kN"],
    ...(buffer ? [["Giãn đầu ray dài Δdài,giãn (A)", deltasReady ? deltas.longExpansion : "Chờ số liệu", "mm"], ["Giãn đầu ray đệm Δđệm,giãn (C)", deltasReady ? deltas.bufferExpansion : "Chờ số liệu", "mm"]] as Row[] : [["Chiều dài giãn", result.compressionExtension, "mm"]] as Row[]),
  ] : [];
  const rows: Row[] = !result || buffer ? [] : [
    ["Phương pháp giải toả", releaseMethodLabel(result.releaseMethod), ""],
    ["Tổng chiều dài giải toả", result.length, "m"],
    ["Nhiệt độ ray trung bình", result.averageTemp, "°C"],
    ["Chênh nhiệt giải toả", result.deltaTemp, "°C"],
    ["Lực kéo giải toả", result.appliedPullForce, "kN"],
    ["Áp lực dầu", result.jackPressure, "MPa"],
    ["Chiều dài neo thiết kế", result.anchorLength, "m"],
    ["Chiều dài neo áp dụng", result.actualAnchorLength, "m"],
    ["Giãn dài khi giải toả", result.freeExtension, "mm"],
    ["Chiều dài kéo tính toán (chưa bù chuyển vị)", result.calculatedPullLength, "mm"],
    ["Chuyển vị mốc trong Mt", input.leftMovement, "mm"],
    ["Chuyển vị mốc trong Mp", input.rightMovement, "mm"],
    ["Tổng bù chuyển vị Mt + Mp", result.movementCompensation, "mm"],
    ["Chiều dài kéo sau bù chuyển vị", result.pullLength, "mm"],
    ...(mode !== "SINGLE" ? [["Khe hở cắt mục tiêu (khe hở giữa hai đầu ray)", result.cutGap, "mm"]] as Row[] : []),
  ];
  const notices: string[] = buffer ? ["Giới hạn dưới dùng lượng giãn ở nhiệt độ cao nhất; giới hạn trên dùng lượng co ở nhiệt độ thấp nhất. Cộng các giá trị Δ chưa làm tròn, sau đó làm tròn giới hạn dưới lên và giới hạn trên xuống đến mm nguyên.", "Tự động tính riêng cho nén và kéo: Pmax = EFαΔT; Δdài = (Pmax − Pj)²/(2EFr); Δđệm = [(Pmax − Pj)L − rL²/4]/(2EF), với L = 25 m. Nhân 1.000 để đổi chuyển vị từ m sang mm."] : ["Chỉ cộng chuyển vị mốc trong Mt + Mp vào khoảng cách kéo để bù mất mát. Mt = Mp = 0: giữ chiều dài kéo tính toán; tổng Mt + Mp = 3 mm: cộng thêm 3 mm. Giải toả tự nhiên không ra lệnh kéo."];
  if (result && !buffer) {
    if (!result.fixedAnchorsStable) notices.push("Mốc ngoài F dịch chuyển khi kéo thử: neo chưa đạt. Phải tăng chiều dài neo hoặc áp dụng biện pháp tăng cường khác và kiểm tra lại; không cộng chuyển vị F vào khoảng cách kéo.");
    notices.push(`Nhiệt độ < ${formatStressNumber(result.skipThreshold)}°C: có lực kéo; ≥ ${formatStressNumber(result.skipThreshold)}°C: giải toả tự nhiên.`);
    if (result.deltaTemp < 0) notices.push("Nhiệt độ ray cao hơn nhiệt độ khóa đường; không dùng kết quả âm làm lệnh căng kéo.");
    notices.push(`Kiểm tra chiều dài: ${result.lengthPass === null ? "Chưa xác định giới hạn" : result.lengthPass ? "Đạt" : "Vượt giới hạn"}${result.lengthLimit === null ? "." : ` (giới hạn ${result.lengthLimit} m).`}`);
    if (result.actualAnchorLength > result.anchorLength) {
      notices.push(`Chiều dài neo áp dụng lấy ${formatStressNumber(input.minAnchorLength)} m vì neo thiết kế nhỏ hơn mức tối thiểu.`);
    }
    if (result.skipPull) {
      notices.push(`Nhiệt độ môi trường ≥ ${formatStressNumber(result.skipThreshold)}°C: giải toả tự nhiên, chiều dài kéo = 0.`);
    }
    if (mode === "FBW") {
      notices.push("Giá trị dương là khe hở giữa hai đầu ray; giá trị âm là ray đặt chồng (overlap). Gap = chiều dài kéo − 35,5 mm để chủ động cắt và bù phần ray tụt khi hàn.");
    }
    if (result.cutGap !== null && result.cutGap >= 0 && result.cutGap < input.currentGap) {
      notices.push("Khe hở mục tiêu nhỏ hơn khe hở hiện tại; cần kiểm tra phương án cắt ray.");
    }
  }
  const inputRows: StressPrintRow[] = [
    ["Loại ray", railLabel, ""],
    ...(buffer ? [["Chiều dài ray đệm L", BUFFER_RAIL_LENGTH, "m"]] as StressPrintRow[] : []),
    ...(!buffer ? [
      ["Ray của tuyến", trackSide === "LEFT" ? "Ray trái" : "Ray phải", ""],
      ["Lý trình đầu", startChainage || "Chưa nhập", ""],
      ["Lý trình cuối", endChainage || "Chưa nhập", ""],
      ...(adjust !== 0 ? [["Lượng điều chỉnh chiều dài", `${adjust > 0 ? "+" : "−"}${formatStressNumber(Math.abs(adjust))}`, "m"]] as StressPrintRow[] : []),
      ["Lý trình vị trí kéo", jointChainage || endChainage || "Chưa nhập", ""],
      ["Con lăn cạnh", rollers ? "Có" : "Không", ""],
    ] as StressPrintRow[] : []),
    ["Thời gian bắt đầu", formatTime(startTime) || "Chưa ghi", ""],
    ["Thời gian kết thúc", formatTime(endTime) || "Chưa ghi", ""],
    ...visibleGroups.flatMap(g => g.fields.filter(([key]) => !["leftMovement", "rightMovement", "leftOuterMovement", "rightOuterMovement"].includes(key)).map(([key, label, unit]) => [label, input[key], unit] as StressPrintRow)),
  ];
  function applyRailType(nextType: string) {
    setRailType(nextType);
    const profile = getRailProfile(nextType);
    if (!profile) return;
    setFields((current) => ({
      ...current,
      area: String(profile.area),
      modulus: String(profile.modulus),
      alpha: String(profile.alpha),
    }));
  }
  const results = result && <>
    <div className="thermal-results grid gap-3 sm:grid-cols-2">
      <ResultTable title="KÉO (nhiệt độ giảm) · biên độ giảm lớn nhất" rows={tension} />
      <ResultTable title="NÉN (nhiệt độ tăng) · biên độ tăng lớn nhất" rows={compression} />
    </div>
    {!buffer && <p className="text-xs text-slate-500">Ray trái/phải của tuyến xác định khi nhìn theo chiều lý trình tăng. L₁/L₂ là hai phía Km giảm/Km tăng của vị trí kéo trên cùng một ray. Biến dạng tự do trên toàn chiều dài giải toả; phần KÉO hiển thị chiều dài co, phần NÉN hiển thị chiều dài giãn. Lực nhiệt xét theo dải khóa đường T ± {formatStressNumber(input.lockTempOffset)}°C.</p>}
    {buffer ? (
      <section className="rounded-xl border bg-white p-4">
        <h3 className="mb-2 font-semibold text-purple-900">Khe hở tính toán (dự phòng)</h3>
        <div className="overflow-x-auto"><BufferGapTable rows={gapRows} /></div>
        <p className="mt-2 text-xs text-purple-900">Khe hở cấu tạo ag = {formatStressNumber(input.structuralGap)} mm. Δgiãn xét tại {formatStressNumber(input.maxTemp)}°C; Δco xét tại {formatStressNumber(input.minTemp)}°C.</p>
      </section>
    ) : <ResultTable title="Kết quả giải toả" rows={rows} />}
    {notices.length > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">{notices.map(note => <p key={note}>{note}</p>)}</div>}
  </>;
  const reorder = compact && Boolean(statusSlot) && Boolean(headSlot);
  const timeButtons = (
        <div className="grid grid-cols-2 gap-3">
          {([["Bắt đầu", startTime, setStartTime], ["Kết thúc", endTime, setEndTime]] as const).map(([label, value, set]) => {
            const stamped = formatTime(value);
            const duration = label === "Kết thúc" && startTime && value ? formatDuration(startTime, value) : "";
            return (
              <div key={label} className="rounded-md border border-amber-400 bg-amber-50 p-2 text-xs text-amber-900">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date().toISOString();
                    set(now);
                    // Ghi giờ xong là lưu luôn vào đoạn LWR để bảng tính in có đủ giờ bắt đầu / kết thúc.
                    if (onSave) {
                      const saved = onSave({ ...input, ...(label === "Bắt đầu" ? { startTime: now } : { endTime: now }) });
                      const ok = saved === undefined || saved === true || (typeof saved === "object" && saved.ok);
                      setSaveOk(ok);
                      setSaveNotice(typeof saved === "object" ? saved.message : ok ? `Đã ghi giờ ${label.toLowerCase()} và lưu vào đoạn LWR.` : "Đã ghi giờ nhưng chưa lưu được vào đoạn LWR — bấm Lưu thông số để xem lý do.");
                    }
                  }}
                  disabled={Boolean(value)}
                  className="w-full rounded bg-amber-500 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-600"
                >
                  {label}
                </button>
                <div className="mt-1.5 min-h-[2.5rem]">
                  {stamped ? (
                    <>
                      <p className="font-mono text-[12px] font-bold leading-tight text-amber-950">{stamped}</p>
                      {duration ? <p className="mt-0.5 text-[10px] font-semibold text-amber-800">Thời lượng: {duration}</p> : null}
                      <button type="button" onClick={() => {
                        set("");
                        if (label === "Bắt đầu") setEndTime("");
                        // Xóa giờ cũng lưu luôn vào đoạn LWR, để bảng tính in không còn giờ đã gỡ.
                        if (onSave) {
                          const saved = onSave({ ...input, ...(label === "Bắt đầu" ? { startTime: "", endTime: "" } : { endTime: "" }) });
                          const ok = saved === undefined || saved === true || (typeof saved === "object" && saved.ok);
                          setSaveOk(ok);
                          setSaveNotice(typeof saved === "object" ? saved.message : ok ? `Đã xóa giờ ${label.toLowerCase()} và lưu vào đoạn LWR.` : "Đã xóa giờ nhưng chưa lưu được — bấm Lưu thông số để xem lý do.");
                        }
                      }} className="mt-0.5 text-[11px] underline">
                        Hủy
                      </button>
                    </>
                  ) : (
                    <p className="text-[11px] text-amber-700/80">Nhấn để ghi giờ hiện trường</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
  );
  const modeSelect = (
    <label className="block text-sm font-semibold">Mục tính toán<select className={fieldClass} value={mode} onChange={e => { const next = e.target.value as Mode; setMode(next); onModeChange?.(next); }}>{Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
  );
  const title = (
    <div>
        <h2 className={compact ? "text-base font-bold" : "text-2xl font-bold"}>Bảng tính toán giải tỏa ứng suất</h2>
        <p className="mt-1 text-sm font-medium text-emerald-700">Bảng tính {railLabel}{buffer ? " · Khe hở ray vùng đệm" : ""}</p>
      {segmentId && <p className="text-sm">Đoạn ray: {segmentId}</p>}
    </div>
  );
  const actions = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          if (errors.length > 0) {
            setSaveOk(false);
            setSaveNotice(`Chưa lưu được: ${errors.join(" ")}`);
            return;
          }
          if (buffer && !deltasReady) {
            setSaveOk(false);
            setSaveNotice("Chưa lưu được: chưa tính được khe hở vùng đệm. Kiểm tra thông số đầu vào — Pmax phải ≥ Pj và chuyển vị tính toán không âm.");
            return;
          }
          if (!onSave) {
            setSaveOk(false);
            setSaveNotice("Chưa lưu được: bảng tính độc lập không gắn đoạn LWR. Mở Tổng quan (Track Map), bấm đoạn trên sơ đồ, rồi Lưu thông số.");
            return;
          }
          const saved = onSave(input);
          if (saved && typeof saved === "object") {
            setSaveOk(saved.ok);
            setSaveNotice(saved.message);
            return;
          }
          if (saved === false) {
            setSaveOk(false);
            setSaveNotice("Chưa lưu được thông số. Đọc thông báo lỗi trên trang — thường do lý trình chồng lấn, dải ray không khớp, hoặc sơ đồ chưa ghi được.");
            return;
          }
          setSaveOk(true);
          setSaveNotice("Đã lưu thông số đoạn LWR.");
        }}
        className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900"
      >
        Lưu thông số
      </button>
      <button type="button" disabled={!canExport} onClick={() => setPrintOpen(true)} className="rounded-lg border border-purple-300 bg-purple-50 px-3 py-2 text-sm font-medium text-purple-900 disabled:opacity-40">Xem</button>
      <button type="button" disabled={!canExport} onClick={() => setPrintOpen(true)} className="rounded-lg bg-purple-700 px-3 py-2 text-sm text-white disabled:opacity-40">In A4</button>
    </div>
  );
  return <div className="mx-auto max-w-7xl space-y-4 text-slate-800">
    {reorder ? (
      <div className="space-y-3">
        <div className="grid grid-cols-2 items-end gap-3">
          <label className="text-xs font-medium text-amber-800">Nhiệt độ không khí (°C)<input inputMode="decimal" value={fields.airTemp} onChange={e => setFields({ ...fields, airTemp: e.target.value })} className={siteClass} /></label>
          {modeSelect}
        </div>
        {headSlot}
        {tailSlot}
        {timeButtons}
        {statusSlot}
        {title}
        {actions}
      </div>
    ) : compact && statusSlot ? (
      <div className="space-y-3">
        {title}
        {actions}
        {statusSlot}
      </div>
    ) : (
      <header className={`flex gap-3 ${compact ? "flex-col" : "flex-wrap items-start justify-between"}`}>
        {compact ? actions : title}
        {compact ? title : actions}
      </header>
    )}
    {saveNotice && (
      <p
        role="status"
        className={`rounded-lg border p-3 text-sm ${saveOk ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}
      >
        {saveNotice}
      </p>
    )}
    {!reorder && modeSelect}
    <div className={compact ? "grid gap-4" : "grid items-start gap-5 xl:grid-cols-[400px_1fr]"}>
      <section className="space-y-4 rounded-xl border bg-white p-4">
        <h3 className="font-semibold">Thông số đầu vào</h3>
        {buffer && <p className="rounded border border-purple-200 bg-purple-50 p-3 text-xs text-purple-900">L = {BUFFER_RAIL_LENGTH} m (ray đệm). E: mô đun đàn hồi; F: diện tích tiết diện ray; r: sức cản dọc; Pj: lực cản mối nối. Pmax nén và Pmax kéo tính riêng theo biên độ tăng và giảm nhiệt lớn nhất.</p>}
        {buffer && !deltasReady && <p role="alert" className="text-sm text-red-700">Chưa thể tính khe hở: kiểm tra thông số đầu vào, Pmax phải ≥ Pj và chuyển vị tính toán phải không âm.</p>}
        {!buffer && <>
          <label className="block text-xs text-slate-600">Ray của tuyến (nhìn theo chiều lý trình tăng)
            <select className={fieldClass} value={trackSide} onChange={e => setTrackSide(e.target.value as "LEFT" | "RIGHT")}>
              <option value="LEFT">Ray trái</option><option value="RIGHT">Ray phải</option>
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-amber-800">Lý trình đầu<input className={siteClass} value={startChainage} onChange={e => setStartChainage(e.target.value)} onBlur={() => commitChainage("from")} onKeyDown={commitOnEnter("from")} placeholder="Km0+000" disabled={chainageLocked} readOnly={chainageLocked} /></label>
            <label className="text-xs text-amber-800">Lý trình cuối<input className={siteClass} value={endChainage} onChange={e => setEndChainage(e.target.value)} onBlur={() => commitChainage("to")} onKeyDown={commitOnEnter("to")} placeholder="Km0+800" disabled={chainageLocked} readOnly={chainageLocked} /></label>
            <label className="text-xs text-amber-800 sm:col-span-2">Lý trình vị trí kéo / mối hàn<input className={siteClass} value={jointChainage} onChange={e => setJointChainage(e.target.value)} placeholder="Để trống: kéo ở cuối đoạn" /></label>
          </div>
          {chainageLocked
            ? <p className="text-xs text-emerald-800">Lý trình đã khóa vì đoạn đã giải toả xong. Cập nhật lý trình chỉ khi đang thi công (form lý trình phía trên).</p>
            : <p className="text-xs text-slate-500">Chiều dài giải toả = lý trình cuối − lý trình đầu + lượng điều chỉnh. L₁ = vị trí kéo − đầu; L₂ = cuối − vị trí kéo. Theo dõi tiến độ hàn bằng cách cập nhật lý trình cuối trên form lý trình.</p>}
          {from !== null && to !== null && to > from && <p className="text-xs text-emerald-700">Chiều dài: {formatStressNumber(to - from + adjust)} m{adjust !== 0 ? ` (= ${formatStressNumber(to - from)} m ${adjust > 0 ? "+" : "−"} điều chỉnh ${formatStressNumber(Math.abs(adjust))} m)` : ""}</p>}
        </>}
        {!reorder && timeButtons}
        <label className="block text-xs text-slate-600">Loại ray
          <select className={fieldClass} value={railType} onChange={e => applyRailType(e.target.value)}>
            {RAIL_TYPE_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        {!customRail && <p className="text-xs text-slate-500">Thông số kỹ thuật của loại ray đã chọn được gán cố định và không được sửa.</p>}
        {customRail && <p className="text-xs text-slate-500">User Define: nhập tiết diện, mô đun đàn hồi và hệ số giãn nở cho loại ray tự định nghĩa.</p>}
        {!buffer && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rollers} onChange={e => setRollers(e.target.checked)} />Sử dụng con lăn cạnh</label>}
        {visibleGroups.map(group => <fieldset key={group.title} className="border-t pt-3">
          <legend className="pr-2 text-sm font-semibold text-blue-800">{group.title}</legend>
          {group.title === "Kiểm tra mốc ngoài F khi kéo thử" && <p className="mb-2 text-xs text-slate-500">F (Fix) phải cố định, chuyển vị bằng 0. Nếu F dịch chuyển, phải tăng chiều dài neo hoặc áp dụng biện pháp tăng cường khác và kéo thử lại. Số đo F chỉ dùng kiểm tra neo, không cộng bù và không đưa vào bảng số liệu báo cáo cuối.</p>}
          {group.title === "Chiều dài và nhiệt độ" && <p className="mb-2 text-xs text-slate-500">Ray trái/phải của tuyến xác định khi nhìn theo chiều lý trình tăng. L₁/L₂ là hai phía Km giảm/Km tăng của vị trí kéo trên cùng một ray. Giới hạn khóa ray thiết kế = T ± biên độ (cộng/trừ).</p>}
          {group.title === "Thông số ray" && <p className="mb-2 text-xs text-slate-500">Lực cản dọc nhập theo từng dự án; dùng để tính lực kéo và lượng co/giãn theo biên độ nhiệt độ.</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{group.fields.filter(([key]) => !(reorder && key === "airTemp")).map(([key, label, unit]) => {
            const chainLength = !buffer && Boolean(startChainage || endChainage) && (key === "leftLength" || key === "rightLength");
            // compact = nằm trong ô ray: nhiệt độ hai đầu nhập ở "Nhiệt độ ray trái/phải" bên dưới, không nhập lại ở đây.
            const mirrored = compact && (key === "leftTemp" || key === "rightTemp");
            const locked = chainLength || mirrored || (!customRail && RAIL_LOCKED_KEYS.includes(key));
            return <label key={key} className={`text-xs ${SITE_KEYS.includes(key) ? "font-medium text-amber-800" : "text-slate-600"}`}>{label} ({unit}){mirrored ? <span className="ml-1 font-normal text-slate-500">· nhập ở “Nhiệt độ ray trái/phải” bên dưới</span> : null}<input inputMode="decimal" readOnly={locked} value={chainLength ? String(input[key]) : fields[key]} onChange={e => { if (!locked) setFields({ ...fields, [key]: e.target.value }); }} className={locked ? lockedClass : SITE_KEYS.includes(key) ? siteClass : fieldClass} /></label>;
          })}</div>
          {group.title === "Chiều dài và nhiệt độ" && result && (
            <p className="mt-2 text-xs text-slate-600">Giới hạn trên khóa ray thiết kế: <b>{formatStressNumber(result.lockTempUpper)} °C</b> · Giới hạn dưới: <b>{formatStressNumber(result.lockTempLower)} °C</b> · Ngưỡng Rail Tensor: nhiệt độ môi trường &lt; <b>{formatStressNumber(result.skipThreshold)} °C</b>.</p>
          )}
        </fieldset>)}
        {mode === "FBW" && <p className="text-xs text-slate-500">Gap = khoảng cách kéo cần thiết − 35,5 mm (mặc định overlap {FBW_OVERLAP_MM} mm). Đặt ray chồng để chủ động cắt và bù phần ray tụt khi hàn.</p>}
        {mode === "ATW" || mode === "FBW" ? <p className="text-xs text-slate-500">Áp lực dầu = 1000 F / (2 A), làm tròn lên số nguyên MPa. A là diện tích một xi lanh Rail Tensor (mm²).</p> : null}
      </section>
      <div className="space-y-3">{errors.length > 0 && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{errors.map(error => <p key={error}>{error}</p>)}</div>}{results}</div>
    </div>
    {result ? (
      <StressReleasePrint
        open={printOpen}
        modeLabel={modes[mode]}
        buffer={buffer}
        rollers={rollers}
        segmentId={segmentId}
        railLabel={railLabel}
        input={input}
        inputRows={inputRows}
        tension={tension}
        compression={compression}
        rows={rows}
        gapRows={gapRows}
        notices={notices}
        result={result}
        onClose={() => setPrintOpen(false)}
        onPrint={() => window.print()}
      />
    ) : null}
  </div>;
}
