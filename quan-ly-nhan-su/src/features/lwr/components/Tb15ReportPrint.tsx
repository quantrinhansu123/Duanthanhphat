"use client";

import { useEffect, useState } from "react";
import { exportPagesPdf } from "@/lib/pdfExport";
import { createPortal } from "react-dom";
import PrintFrame from "@/components/PrintFrame";
import { Printer, X } from "@/components/icons";
import { Tb15AxleDiagram, diagramWheels } from "./Tb15AxleDiagram";
import type { GroundCheckInput } from "../lib/tb15-ground";
import { uniformChain, type GroundCheckResult } from "../lib/tb15-step10";
import type { Tb15ReportProfile, Tb15TrialParameter } from "../lib/tb15-trial";

type Profile = Tb15ReportProfile;
type Line = { name: string; symbol: string; unit: string; value: string };
type Verdict = "Đạt" | "Không đạt" | "Cần xác minh" | "—";
type Check = { name: string; unit: string; value: string; requirement: string; verdict: Verdict };

const EMPTY_PROFILE: Profile = { project: "", place: "", item: "", code: "", standard: "TB 10015-2012", author: "", checker: "", approver: "" };

function stampNow() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())} ${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
}

function amount(value: number, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && abs < 5 * 10 ** -(digits + 1)) {
    return value.toLocaleString("vi-VN", { maximumSignificantDigits: 4 });
  }
  return value.toLocaleString("vi-VN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

function temp(value: number) {
  return amount(value, 1);
}

function considered(value: number) {
  return value === 0 ? "Không xem xét" : amount(value);
}

function named(parameters: Tb15TrialParameter[], label: string) {
  return parameters.find((row) => row.label === label)?.value ?? "—";
}

function padStiffness(label: string) {
  const match = label.match(/đệm\s+([\d.,]+)/i);
  return match?.[1] ?? "—";
}

function sleeperDensity(label: string) {
  const match = label.match(/(\d[\d.\s]*)\s*thanh/i);
  return match?.[1]?.trim() ?? "—";
}

function methodLabel(method: GroundCheckResult["riseMethod"]) {
  if (method === "uniform") return "B.0.3 — Ổn định đường ray mối nối thống nhất";
  if (method === "min") return "B.0.3 và B.0.4 — η lấy [ΔTu] nhỏ hơn";
  return "B.0.4 — Ổn định bước sóng không đều";
}

function ReportPrint({
  input,
  result,
  parameters,
  initialProfile,
  canSave,
  onSave,
  onClose,
}: {
  input: GroundCheckInput;
  result: GroundCheckResult;
  parameters: Tb15TrialParameter[];
  initialProfile?: Profile | null;
  canSave?: boolean;
  onSave?: (profile: Profile) => Promise<string>;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<Profile>({ ...EMPTY_PROFILE, ...initialProfile });
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfNote, setPdfNote] = useState("");
  const [saving, setSaving] = useState(false);
  const stamp = stampNow();
  const te = result.lockTemperature ?? result.candidate;
  const dropActual = te + input.lockTolerance - input.minRailTemperature;
  const riseActual = input.maxRailTemperature - te + input.lockTolerance;
  const thermal = input.steelModulus * input.expansion * dropActual;
  const total = result.baseStress + thermal + input.additionalStress + input.brakingStress;
  const gap = input.steelModulus * input.area * (input.expansion * dropActual) ** 2 / input.resistance;
  const bandLow = te - input.lockTolerance;
  const bandHigh = te + input.lockTolerance;
  const passedRiseLock = riseActual <= result.riseLimit;
  const showUniform = result.riseMethod !== "irregular";
  const showIrregular = result.riseMethod !== "uniform";
  const lockRiseLabel = result.riseMethod === "min"
    ? "Biên độ tăng nhiệt dùng xác định khóa (số nhỏ hơn)"
    : result.riseMethod === "uniform"
      ? "Biên độ tăng nhiệt dùng xác định khóa (B.0.3)"
      : "Biên độ tăng nhiệt dùng xác định khóa (B.0.4)";
  const passedDropLock = dropActual <= result.dropStrength;
  const airMax = input.maxRailTemperature - 20;
  const deltaT = result.irregularMinP !== null && input.irregular
    ? (result.irregularMinP / 2 - input.irregular.dpKn * 1000) / (input.steelModulus * input.expansion * input.area)
    : null;
  const wave = result.irregularWave;
  const uniform = uniformChain(input);
  const trackName = named(parameters, "Kết cấu đường");
  const seatName = named(parameters, "Độ cứng gối");
  const pass = (ok: boolean): Check["verdict"] => ok ? "Đạt" : "Không đạt";

  const meanRail = (input.maxRailTemperature + input.minRailTemperature) / 2;
  const radiusOk = input.radius === 0 || input.radius >= 300;
  const schemeName = named(parameters, "Sơ đồ tải");
  const summary: Check[] = [
    { name: "Bán kính đường cong", unit: "m", value: amount(input.radius, 1), requirement: "Đường thẳng hoặc R ≥ 300", verdict: pass(radiusOk) },
    { name: "Nhiệt độ khóa thiết kế", unit: "°C", value: amount(te, 0), requirement: "4.4.2-1", verdict: pass(passedRiseLock && passedDropLock) },
    { name: "Giới hạn trên nhiệt độ khoá ray", unit: "°C", value: temp(bandHigh), requirement: "Tu = Te + biên độ", verdict: "—" },
    { name: "Giới hạn dưới nhiệt độ khoá ray", unit: "°C", value: temp(bandLow), requirement: "Td = Te − biên độ", verdict: "—" },
    { name: "Biên tăng nhiệt độ lớn nhất ΔTu,max", unit: "°C", value: temp(riseActual), requirement: `≤ [ΔTu] ${temp(result.riseLimit)}`, verdict: pass(riseActual <= result.riseLimit) },
    { name: "Biên giảm nhiệt độ lớn nhất ΔTd,max", unit: "°C", value: temp(dropActual), requirement: `≤ [ΔTd] ${temp(result.dropStrength)}`, verdict: pass(dropActual <= result.dropStrength) },
    { name: "Cường độ ray", unit: "MPa", value: amount(total), requirement: `≤ ${amount(result.stressLimit)}`, verdict: pass(total <= result.stressLimit) },
    { name: "Khe đứt ray", unit: "mm", value: amount(gap), requirement: `≤ ${amount(input.gapLimit, 1)}`, verdict: pass(gap <= input.gapLimit) },
    { name: "Khe hở ray vùng đệm", unit: "mm", value: "—", requirement: "Sẽ tính sau", verdict: "—" },
  ];

  const pages: { title: string; lines?: Line[]; checks?: Check[]; note?: string; wheels?: boolean; heading?: string }[] = [
    {
      title: "DỮ LIỆU ĐẦU VÀO (1/6)",
      lines: [
        ["Kết cấu đường", "—", "—", named(parameters, "Kết cấu")],
        ["Vị trí", "—", "—", named(parameters, "Vị trí")],
        ["Tuyến", "—", "—", named(parameters, "Tuyến")],
        ["Bán kính", "R", "m", amount(input.radius, 1)],
        ["Khổ ray", "—", "mm", named(parameters, "Khổ ray (mm)")],
        ["Phương tiện", "—", "—", named(parameters, "Phương tiện")],
        ["Chiều cao trọng tâm", "H", "mm", named(parameters, "Chiều cao trọng tâm H (mm)")],
        ["Khoảng cách tim ray", "S", "mm", named(parameters, "Khoảng cách tim ray S (mm)")],
        ["Trạm khí hậu / tỉnh", "—", "—", `${named(parameters, "Trạm khí hậu")} / ${named(parameters, "Tỉnh")}`],
        ["Nhiệt độ không khí thấp nhất", "Tmin", "°C", temp(input.minRailTemperature)],
        ["Nhiệt độ không khí cao nhất", "Tmax", "°C", temp(airMax)],
        ["Mặt cắt ray / độ mòn", "—", "kg/m; mm", named(parameters, "Mặt cắt ray")],
        ["Mác thép", "—", "—", named(parameters, "Mác thép")],
        ["Loại tà vẹt", "—", "—", named(parameters, "Loại tà vẹt")],
        ["Mật độ tà vẹt", "—", "thanh/km", sleeperDensity(trackName)],
        ["Cự ly nút", "a", "m", amount(input.spacing, 3)],
        ["Sức cản dọc", "r", "kN/m/ray", amount(input.resistance, 2)],
        ["Sức cản ngang", "q", "kN/m", amount(input.lateralResistance, 2)],
        ["Độ cứng gối", "D", "kN/mm", amount(input.seatStiffness, 2)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    },
    {
      title: "DỮ LIỆU ĐẦU VÀO (2/6)",
      lines: [
        ["Độ cứng gối ray", "—", "kN/mm", padStiffness(seatName)],
        ["Hệ số lực ngang", "f", "—", amount(input.lateralFactor, 2)],
        ["Loại sức kéo", "—", "—", named(parameters, "Loại sức kéo")],
        ["Hệ số vận tốc", "—", "—", amount(input.speedCoefficient, 2)],
        ["Tốc độ thiết kế", "v", "km/h", amount(input.speed, 1)],
        ["Siêu cao không cân bằng", "Δh", "mm", amount(input.cantDeficiency, 1)],
        ["Phương pháp ổn định đã chọn", "—", "—", methodLabel(result.riseMethod)],
        ["Biên độ khóa", "—", "°C", `±${temp(input.lockTolerance)}`],
        ["Hiệu chỉnh tâm khóa", "ΔTk", "°C", temp(input.lockAdjustment)],
        ["Giới hạn khe đứt", "[λ]", "mm", amount(input.gapLimit, 1)],
        ["Ứng suất bổ sung", "σf", "MPa", considered(input.additionalStress)],
        ["Ứng suất sức kéo / hãm", "σz", "MPa", considered(input.brakingStress)],
        ["Hệ số an toàn", "K", "—", amount(input.safety, 2)],
        ...(showUniform ? [
          ["Sức cản ngang tương đương của nền đá", "Q", "N/cm", amount(uniform.ballast, 2)],
          ["Độ cứng gối ray và cự ly nút", "D; a", "N/mm; mm", `${amount(input.seatStiffness * 1000, 0)}; ${amount(input.spacing * 1000, 0)}`],
          ["Độ cứng tương đối của đường ray", "k", "1/mm", amount(result.k, 8)],
        ] : []),
        ...(showIrregular ? [
          ["Thông số sức cản ngang của nền đá", "q₀; B; Z; C; N", "N/cm; —", input.irregular ? [input.irregular.q0, input.irregular.B, input.irregular.Z, input.irregular.C, input.irregular.N].map((value) => amount(value, 2)).join("; ") : "—"],
          ["Thông số mô men cản của phụ kiện", "H; μ", "N·cm/cm; —", input.irregular ? `${amount(input.irregular.H, 0)}; ${amount(input.irregular.mu, 2)}` : "—"],
          ["Thông số độ cong ban đầu của đường ray", "l₀; i₀; ΔP", "cm; ‰; kN", input.irregular ? `${amount(input.irregular.l0, 0)}; ${amount(input.irregular.i0Permil, 2)}; ${amount(input.irregular.dpKn, 2)}` : "—"],
        ] : []),
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    },
    {
      title: "DỮ LIỆU ĐẦU VÀO (3/6)",
      lines: [
        ["Nhiệt độ không khí thấp nhất", "Tmin kk", "°C", temp(input.minRailTemperature)],
        ["Nhiệt độ không khí cao nhất", "Tmax kk", "°C", temp(airMax)],
        ["Nhiệt độ ray thấp nhất", "Tmin", "°C", temp(input.minRailTemperature)],
        ["Nhiệt độ ray cao nhất", "Tmax", "°C", temp(input.maxRailTemperature)],
        ["Nhiệt độ ray trung bình", "Ttb", "°C", temp(meanRail)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
      note: "Tmin không khí là nhiệt độ thấp nhất, Tmax không khí là nhiệt độ cao nhất của trạm. Tmax ray bằng Tmax không khí cộng 20 °C. Ttb = (Tmax + Tmin) / 2.",
    },
    {
      title: "DỮ LIỆU ĐẦU VÀO (4/6)",
      lines: [
        ["Loại ray", "—", "—", named(parameters, "Mặt cắt ray")],
        ["Diện tích mặt cắt", "F", "mm²", amount(input.area, 0)],
        ["Mô đun chống uốn đầu ray", "W đầu", "mm³", amount(input.headModulus, 0)],
        ["Mô đun chống uốn đáy ray", "W đế", "mm³", amount(input.baseModulus, 0)],
        ["Mô men quán tính đứng", "Ix", "mm⁴", amount(input.ix, 0)],
        ["Mô men quán tính ngang", "Iy", "mm⁴", amount(input.iy, 0)],
        ["Mô đun đàn hồi", "E", "MPa", amount(input.steelModulus, 0)],
        ["Hệ số giãn nở nhiệt", "α", "1/°C", amount(input.expansion, 8)],
        ["Giới hạn chảy", "σs", "MPa", amount(input.yieldStress, 0)],
        ["Hệ số an toàn", "K", "—", amount(input.safety, 2)],
        ["Ứng suất cho phép", "[σ]", "MPa", amount(result.stressLimit)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    },
    {
      title: "DỮ LIỆU ĐẦU VÀO (5/6)",
      lines: [
        ["Độ cứng gối", "D", "N/mm", amount(input.seatStiffness * 1000, 0)],
        ["Cự ly nút", "a", "mm", amount(input.spacing * 1000, 0)],
        ["Mô đun nền ray", "u", "N/mm²", amount(result.foundation)],
        ["Hệ số độ cứng tương đối", "k", "1/mm", amount(result.k, 8)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    },
    {
      title: "DỮ LIỆU ĐẦU VÀO (6/6)",
      lines: [
        ["Tốc độ thiết kế", "v", "km/h", amount(input.speed, 1)],
        ["Hệ số vận tốc theo sức kéo", "—", "—", amount(input.speedCoefficient, 2)],
        ["Siêu cao không cân bằng", "Δh", "mm", amount(input.cantDeficiency, 1)],
        ["Hệ số vận tốc", "α động", "—", amount(result.alphaSpeed)],
        ["Hệ số siêu cao", "β", "—", amount(result.betaLoad)],
        ["Hệ số lực ngang", "f", "—", amount(input.lateralFactor, 2)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    },
    {
      title: "TỔNG HỢP KẾT QUẢ KIỂM TOÁN",
      checks: summary,
      note: `Te = ${temp(te)} °C. Tu = Te + biên độ = ${temp(bandHigh)} °C. Td = Te − biên độ = ${temp(bandLow)} °C.`,
    },
    { title: "NỘI LỰC", wheels: true, heading: schemeName === "—" ? "Sơ đồ tải" : `Sơ đồ tải: ${schemeName}` },
    {
      title: "ỨNG SUẤT",
      lines: [
        ["Mô men uốn tĩnh lớn nhất", "M₀", "kN·m", amount(result.staticMoment / 1e6)],
        ["Mô men uốn động", "Md", "kN·m", amount(result.dynamicMoment / 1e6)],
        ["Hệ số lực ngang", "f", "—", amount(input.lateralFactor, 2)],
        ["Mô đun chống uốn đầu ray", "Wđầu", "mm³", amount(input.headModulus, 0)],
        ["Ứng suất động đầu ray, σđầu = f · Md / Wđầu", "σđầu", "MPa", amount(result.headStress)],
        ["Mô đun chống uốn đáy ray", "Wđế", "mm³", amount(input.baseModulus, 0)],
        ["Ứng suất động đáy ray, σđế = f · Md / Wđế", "σđế", "MPa", amount(result.baseStress)],
        ["Mô đun đàn hồi", "E", "MPa", amount(input.steelModulus, 0)],
        ["Hệ số giãn nở nhiệt", "α", "1/°C", amount(input.expansion, 8)],
        ["Biên độ giảm nhiệt thực tế", "ΔTd,max", "°C", temp(dropActual)],
        ["Ứng suất nhiệt, σt = E · α · ΔTd,max", "σt", "MPa", amount(thermal)],
        ["Ứng suất cho phép", "[σ]", "MPa", amount(result.stressLimit)],
        ["Ứng suất bổ sung", "σf", "MPa", considered(input.additionalStress)],
        ["Ứng suất sức kéo / hãm", "σz", "MPa", considered(input.brakingStress)],
        ["Tổng ứng suất tác dụng", "σđế + σt + σf + σz", "MPa", amount(total)],
        ["Biên độ giảm nhiệt cho phép, [ΔTd] = ([σ] − σđế − σf − σz) / (E · α)", "[ΔTd]", "°C", temp(result.dropStrength)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    },
    ...(showUniform ? [{
      title: showIrregular ? "ỔN ĐỊNH (1/2)" : "ỔN ĐỊNH",
      heading: "B.0.3 — Ổn định đường ray mối nối thống nhất",
      lines: [
        ["Sức cản ngang tương đương của nền đá", "Q", "N/cm", amount(uniform.ballast, 2)],
        ["Độ cong biến dạng của đường ray", "f", "cm", amount(uniform.f, 1)],
        ["Độ cong tương đối của độ cong đàn hồi ban đầu", "t", "1/cm", amount(uniform.t, 12)],
        ["Độ cong tương đương", "1/R′", "1/cm", amount(uniform.curvature, 12)],
        ["Hệ số trung gian", "ω", "N·cm", amount(uniform.omega, 6)],
        ["Bình phương nửa bước sóng", "l²", "cm²", amount(uniform.halfWaveSquared, 1)],
        ["Độ võng tương đương", "f₀", "cm", amount(uniform.foe, 6)],
        ["Lực nén tới hạn hai ray", "Pw", "kN", amount(result.criticalForce / 1000)],
        ["Lực nén cho phép hai ray", "[P]", "kN", amount(result.allowedForce / 1000)],
        ["Biên độ tăng nhiệt cho phép", "[ΔTu]", "°C", temp(result.riseUniform)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
    }] : []),
    ...(showIrregular ? [{
      title: showUniform ? "ỔN ĐỊNH (2/2)" : "ỔN ĐỊNH",
      heading: "B.0.4 — Ổn định bước sóng không đều",
      lines: wave && deltaT !== null && result.riseIrregular !== null ? [
        ["Nửa bước sóng bất lợi", "l", "cm", amount(wave.l, 0)],
        ["Hệ số trung gian", "φ", "—", amount(wave.phi, 6)],
        ["Hệ số trung gian", "η", "—", amount(wave.eta, 6)],
        ["Thành phần chống uốn", "τI", "N", amount(wave.tauI, 1)],
        ["Lực cản nền và phụ kiện", "τQM", "N", amount(wave.tauQm, 1)],
        ["Lực nén nhỏ nhất", "Pmin", "N", amount(result.irregularMinP ?? 0, 1)],
        ["Biên độ tăng nhiệt trước hiệu chỉnh", "ΔT", "°C", temp(deltaT)],
        ["Biên độ tăng nhiệt cho phép", "[ΔTu]", "°C", temp(result.riseIrregular)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })) : [
        { name: "Biên độ tăng nhiệt cho phép", symbol: "[ΔTu]", unit: "°C", value: "Chưa có đủ thông số B.0.4." },
      ],
    }] : []),
    {
      title: "NHIỆT ĐỘ KHÓA",
      lines: [
        ["Nhiệt độ ray cao nhất", "Tmax", "°C", temp(input.maxRailTemperature)],
        ["Nhiệt độ ray thấp nhất", "Tmin", "°C", temp(input.minRailTemperature)],
        ["Nhiệt độ ray trung bình", "Ttb", "°C", temp(meanRail)],
        ["Biên độ giảm nhiệt cho phép", "[ΔTd]", "°C", temp(result.dropStrength)],
        [lockRiseLabel, "[ΔTu]", "°C", temp(result.riseLimit)],
        ["Nhiệt độ khóa thiết kế", "Te", "°C", amount(te, 0)],
        ["Giới hạn trên nhiệt độ khoá ray", "Tu", "°C", temp(bandHigh)],
        ["Giới hạn dưới nhiệt độ khoá ray", "Td", "°C", temp(bandLow)],
        ["Biên độ khóa", "—", "°C", `±${temp(input.lockTolerance)}`],
        ["Dải nhiệt độ khóa đường thiết kế", "Te ± Δ", "°C", `${temp(bandLow)} – ${temp(bandHigh)}`],
        ["Biên độ tăng nhiệt thực tế", "ΔTu,max", "°C", temp(riseActual)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
      note: "Tu = Te + biên độ (4.4.3-1). Td = Te − biên độ (4.4.3-2). ΔTu,max = Tmax − Td. ΔTd,max = Tu − Tmin.",
    },
    {
      title: "KIỂM TOÁN KHE ĐỨT",
      lines: [
        ["Khe đứt tính toán", "λ", "mm", amount(gap)],
        ["Giới hạn khe đứt", "[λ]", "mm", amount(input.gapLimit, 1)],
      ].map(([name, symbol, unit, value]) => ({ name, symbol, unit, value })),
      note: "Khe đứt λ = E·F·(α·ΔTd,max)² / r, so với giới hạn đã nhập.",
    },
  ];

  async function saveReport() {
    if (!onSave) return;
    setPdfNote("");
    setSaving(true);
    try {
      const title = await onSave(profile);
      setPdfNote(`Đã lưu «${title}». Mở lại trong Bản lưu để xem lại.`);
    } catch (error) {
      setPdfNote(error instanceof Error ? error.message : "Không lưu được báo cáo.");
    } finally {
      setSaving(false);
    }
  }

  async function downloadPdf() {
    setPdfNote("");
    setPdfBusy(true);
    try {
      const sheets = [...document.querySelectorAll<HTMLElement>("#tb15-report-print .print-sheet")];
      const filename = [profile.project.trim(), profile.code.trim()].filter(Boolean).join(" - ") || "Bao-cao-kiem-toan-CWR";
      await exportPagesPdf(sheets, filename, "margin:0;box-shadow:none;width:210mm", "tb15-report-print");
    } catch (error) {
      setPdfNote(error instanceof Error ? error.message : "Không tải được PDF.");
    } finally {
      setPdfBusy(false);
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div id="tb15-report-print" role="dialog" aria-modal="true" aria-labelledby="tb15-report-print-title">
      <style>{PRINT_CSS}</style>
      <div className="print-toolbar">
        <div>
          <div id="tb15-report-print-title" className="toolbar-title">Báo cáo kiểm toán CWR — {pages.length} trang</div>
          <div className="toolbar-sub">Điền thông tin hồ sơ rồi lưu, in hoặc tải PDF.{pdfNote ? ` ${pdfNote}` : ""}</div>
        </div>
        <div className="profile-fields">
          <label>Tên dự án<input value={profile.project} onChange={(event) => setProfile({ ...profile, project: event.target.value })} /></label>
          <label>Địa điểm<input value={profile.place} onChange={(event) => setProfile({ ...profile, place: event.target.value })} /></label>
          <label>Hạng mục / lý trình<input value={profile.item} onChange={(event) => setProfile({ ...profile, item: event.target.value })} /></label>
          <label>Mã hồ sơ / phiên bản<input value={profile.code} onChange={(event) => setProfile({ ...profile, code: event.target.value })} /></label>
          <label>Tiêu chuẩn áp dụng<input value={profile.standard} onChange={(event) => setProfile({ ...profile, standard: event.target.value })} /></label>
          <label>Người lập<input value={profile.author} onChange={(event) => setProfile({ ...profile, author: event.target.value })} /></label>
          <label>Người kiểm tra<input value={profile.checker} onChange={(event) => setProfile({ ...profile, checker: event.target.value })} /></label>
          <label>Phê duyệt<input value={profile.approver} onChange={(event) => setProfile({ ...profile, approver: event.target.value })} /></label>
        </div>
        <div className="toolbar-actions">
          {canSave && onSave ? (
            <button type="button" onClick={() => void saveReport()} disabled={saving} className="btn-save">{saving ? "Đang lưu…" : "Lưu báo cáo"}</button>
          ) : null}
          <button type="button" onClick={() => window.print()} className="btn-print"><Printer size={16} weight="bold" aria-hidden />In</button>
          <button type="button" onClick={() => void downloadPdf()} disabled={pdfBusy} className="btn-print">{pdfBusy ? "Đang tạo PDF…" : "Tải PDF"}</button>
          <button type="button" onClick={onClose} className="btn-close" aria-label="Đóng"><X size={16} weight="bold" aria-hidden />Đóng</button>
        </div>
      </div>
      <div className="print-stage">
        {pages.map((page) => (
          <article key={page.title} className={page.wheels ? "print-sheet print-sheet-wheels" : "print-sheet"}>
            <PrintFrame top={page.wheels ? "10mm" : undefined} bottom={page.wheels ? "4mm" : undefined}>
              <header className="doc-head">
                <div className="brand">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.png" alt="" className="logo-img" />
                  <div>
                    <div className="brand-kicker">CÔNG TY CỔ PHẦN CÔNG TRÌNH</div>
                    <div className="brand-name">THÀNH PHÁT</div>
                    <div className="brand-kicker">CONSTRUCTION WORK JOINT STOCK COMPANY</div>
                  </div>
                </div>
                <div className="head-meta">
                  <div>{profile.standard || "TB 10015-2012"}</div>
                  <div>Kiểm toán đường ray không mối nối</div>
                  <div>{stamp}</div>
                </div>
              </header>
              <h1 className="form-title">{page.title}</h1>
              <ProfileTable profile={profile} />
              {page.heading ? <h2>{page.heading}</h2> : null}
              {page.wheels ? <WheelTable input={input} result={result} /> : null}
              {page.lines ? <LineTable lines={page.lines} /> : null}
              {page.checks ? <CheckTable rows={page.checks} /> : null}
              {page.note ? <p className="note">{page.note}</p> : null}
              <footer className="sheet-footer">
                <Signatures author={profile.author} checker={profile.checker} approver={profile.approver} />
                <p className="foot">Mẫu báo cáo kiểm toán CWR · {profile.standard || "TB 10015-2012"}</p>
              </footer>
            </PrintFrame>
          </article>
        ))}
      </div>
    </div>,
    document.body,
  );
}

function ProfileTable({ profile }: { profile: Profile }) {
  const rows: [string, string][] = [
    ["Tên dự án", profile.project],
    ["Địa điểm", profile.place],
    ["Hạng mục / lý trình", profile.item ? `Ray hàn liền / ${profile.item}` : ""],
    ["Mã hồ sơ / phiên bản", profile.code],
    ["Tiêu chuẩn áp dụng", profile.standard],
  ];
  return (
    <table className="profile">
      <caption>Thông tin hồ sơ</caption>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <th>{label}</th>
            <td>{value || "................................................................"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LineTable({ lines }: { lines: Line[] }) {
  return (
    <div className="sheet">
      <div className="sheet-row head">
        <div className="c">STT</div>
        <div className="l">Tên thông số / đại lượng</div>
        <div className="c">Ký hiệu</div>
        <div className="c">Đơn vị</div>
        <div className="r">Kết quả</div>
      </div>
      {lines.map((line, index) => (
        <div className="sheet-row" key={`${line.name}-${index}`}>
          <div className="c">{index + 1}</div>
          <div className="l">{line.name}</div>
          <div className="c">{line.symbol}</div>
          <div className="c">{line.unit}</div>
          <div className="r result">{line.value}</div>
        </div>
      ))}
    </div>
  );
}

function CheckTable({ rows }: { rows: Check[] }) {
  return (
    <div className="sheet checks">
      <div className="sheet-row head">
        <div className="l">Nội dung kiểm tra</div>
        <div className="c">Đơn vị</div>
        <div className="r">Kết quả</div>
        <div className="c">Yêu cầu</div>
        <div className="c">Đánh giá</div>
      </div>
      {rows.map((row) => (
        <div className="sheet-row" key={row.name}>
          <div className="l">{row.name}</div>
          <div className="c">{row.unit}</div>
          <div className="r result">{row.value}</div>
          <div className="c">{row.requirement}</div>
          <div className={`c ${row.verdict === "Đạt" ? "pass" : row.verdict === "Không đạt" ? "fail" : row.verdict === "Cần xác minh" ? "review" : ""}`}>{row.verdict}</div>
        </div>
      ))}
    </div>
  );
}

function WheelTable({ input, result }: { input: GroundCheckInput; result: GroundCheckResult }) {
  const peak = Math.max(...result.sections.map((section) => section.moment));
  const peaks = result.sections.flatMap((section, index) => section.moment === peak ? [`trục ${index + 1} (x = ${amount(section.position, 2)} m)`] : []);
  const maxSettlement = Math.max(...result.sections.map((section) => section.settlement));
  const maxSeat = Math.max(...result.sections.map((section) => section.seatLoad));
  return (
    <>
      <div className="wheel-diagram">
        <Tb15AxleDiagram fit title="" wheels={diagramWheels(input.wheels)} />
      </div>
      <p className="note">Sơ đồ tải: {input.wheels.length} bánh. Tải tĩnh là Y của từng bánh. Trục 1 ở x = 0.</p>
      <h2>Tổng hợp kết quả tính nội lực tại từng mặt cắt bánh xe</h2>
      <div className="sheet wheels">
        <div className="sheet-row head">
          <div className="c">Trục</div>
          <div className="r">x (m)</div>
          <div className="r">P tĩnh (kN)</div>
          <div className="r">M₀ (kN·m)</div>
          <div className="r">y₀ (mm)</div>
          <div className="r">Q₀ (kN)</div>
        </div>
        {result.sections.map((section, index) => (
          <div className="sheet-row" key={`${section.position}-${index}`}>
            <div className="c">{index + 1}</div>
            <div className="r result">{amount(section.position, 2)}</div>
            <div className="r result">{amount(section.load, 2)}</div>
            <div className="r result">{amount(section.moment / 1e6, 2)}</div>
            <div className="r result">{amount(section.settlement, 2)}</div>
            <div className="r result">{amount(section.seatLoad, 2)}</div>
          </div>
        ))}
      </div>
      <h2>Tổng hợp kết quả nội lực lớn nhất để tính toán</h2>
      <LineTable lines={[
        { name: "Trục bất lợi", symbol: "—", unit: "—", value: peaks.join("; ") || "—" },
        { name: "Mô men uốn tĩnh lớn nhất", symbol: "M₀", unit: "kN·m", value: amount(result.staticMoment / 1e6) },
        { name: "Hệ số vận tốc", symbol: "α", unit: "—", value: amount(result.alphaSpeed) },
        { name: "Hệ số siêu cao", symbol: "β", unit: "—", value: amount(result.betaLoad) },
        { name: "Mô men uốn động", symbol: "Md", unit: "kN·m", value: amount(result.dynamicMoment / 1e6) },
        { name: "Độ lún ray lớn nhất", symbol: "y₀", unit: "mm", value: amount(maxSettlement) },
        { name: "Phản lực gối lớn nhất", symbol: "Q₀", unit: "kN", value: amount(maxSeat) },
      ]} />
      <p className="note">M₀ là mô men lớn nhất trong bảng trên. Md = M₀·(1 + α + β) được đưa sang tính ứng suất. y₀ và Q₀ là giá trị lớn nhất trên các mặt cắt.</p>
    </>
  );
}

function Signatures({ author, checker, approver }: { author: string; checker: string; approver: string }) {
  const roles = [
    ["Người lập", author],
    ["Người kiểm tra", checker],
    ["Phê duyệt", approver],
  ] as const;
  return (
    <div className="sign-row">
      {roles.map(([role, name]) => (
        <div key={role} className="sign">
          <div className="role">{role}</div>
          <div className="who">{name}</div>
          <div className="line">(Ký, họ tên)</div>
        </div>
      ))}
    </div>
  );
}

export function Tb15ReportPrint(props: {
  input: GroundCheckInput;
  result: GroundCheckResult;
  parameters: Tb15TrialParameter[];
  initialProfile?: Profile | null;
  canSave?: boolean;
  onSave?: (profile: Profile) => Promise<string>;
  onClose: () => void;
}) {
  return <ReportPrint {...props} />;
}

const PRINT_CSS = `
#tb15-report-print { position: fixed; inset: 0; z-index: 2000; display: flex; flex-direction: column; background: #e2e8f0; color: #111; }
#tb15-report-print .print-toolbar { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px; padding: 10px 16px; background: #fff; border-bottom: 1px solid #cbd5e1; }
#tb15-report-print .toolbar-title { font-size: 14px; font-weight: 800; }
#tb15-report-print .toolbar-sub { margin-top: 2px; font-size: 12px; color: #64748b; }
#tb15-report-print .profile-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; flex: 1 1 100%; }
#tb15-report-print .profile-fields label { display: flex; flex-direction: column; gap: 2px; font-size: 11px; font-weight: 700; color: #334155; }
#tb15-report-print .profile-fields input { height: 32px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; font-size: 13px; font-weight: 500; }
#tb15-report-print .toolbar-actions { display: flex; gap: 8px; }
#tb15-report-print .btn-print, #tb15-report-print .btn-save, #tb15-report-print .btn-close { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer; }
#tb15-report-print .btn-save { border: 0; background: #0047AB; color: #fff; }
#tb15-report-print .btn-print { border: 0; background: #0047AB; color: #fff; }
#tb15-report-print .btn-print:disabled, #tb15-report-print .btn-save:disabled { opacity: 0.6; cursor: wait; }
#tb15-report-print .btn-close { border: 1px solid #cbd5e1; background: #fff; }
#tb15-report-print .print-stage { flex: 1; overflow: auto; padding: 16px; }
#tb15-report-print .print-sheet { width: 210mm; min-height: 297mm; margin: 0 auto 24px; padding: 9mm 11mm 11mm; background: #fff; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.18); font: 9.2pt "Times New Roman", Times, serif; line-height: 1.25; color: #111; box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
#tb15-report-print .print-sheet * { font-family: "Times New Roman", Times, serif; }
#tb15-report-print .doc-head { display: flex; align-items: center; justify-content: space-between; gap: 8mm; padding-bottom: 2.5mm; border-bottom: 0.5mm solid #0047AB; }
#tb15-report-print .brand { display: flex; align-items: center; gap: 2.5mm; }
#tb15-report-print .logo-img { width: 12mm; height: 12mm; object-fit: contain; }
#tb15-report-print .brand-kicker { font-size: 6.5pt; font-weight: 700; letter-spacing: 0.04em; color: #0047AB; }
#tb15-report-print .brand-name { font-size: 13.5pt; font-weight: 900; line-height: 1; color: #003580; letter-spacing: 0.06em; }
#tb15-report-print .head-meta { text-align: right; font-size: 8pt; font-weight: 700; color: #334155; line-height: 1.45; }
#tb15-report-print .form-title { margin: 4mm 0 2mm; text-align: center; font-size: 13pt; font-weight: 800; letter-spacing: 0.04em; color: #0047AB; }
#tb15-report-print h2 { margin: 3mm 0 1.2mm; padding: 1.2mm 2mm; background: #e8f1fb; border-left: 1.1mm solid #0047AB; font-size: 11pt; font-weight: 800; color: #0047AB; }
#tb15-report-print .profile { width: 100%; border-collapse: collapse; margin-top: 2mm; }
#tb15-report-print caption { caption-side: top; margin-bottom: 1mm; font-weight: 800; text-align: left; color: #0047AB; }
#tb15-report-print .profile th, #tb15-report-print .profile td { border: 0.28mm solid #8eafd6; padding: 0.7mm 1.4mm; vertical-align: middle; font-size: 9pt; line-height: 1.35; }
#tb15-report-print .profile th { width: 42%; background: #f4f8fd; text-align: left; font-weight: 700; color: #334155; }
#tb15-report-print .profile td { text-align: left; }
#tb15-report-print .sheet { width: 100%; margin-top: 2mm; border-top: 0.28mm solid #8eafd6; border-left: 0.28mm solid #8eafd6; }
#tb15-report-print .sheet-row { display: grid; grid-template-columns: 14mm minmax(0, 1fr) 24mm 22mm 46mm; break-inside: avoid; }
#tb15-report-print .sheet.checks .sheet-row { grid-template-columns: minmax(0, 1.4fr) 18mm 28mm 46mm 24mm; }
#tb15-report-print .sheet.wheels .sheet-row { grid-template-columns: 16mm repeat(5, minmax(0, 1fr)); }
#tb15-report-print .sheet-row > div { box-sizing: border-box; min-width: 0; border-right: 0.28mm solid #8eafd6; border-bottom: 0.28mm solid #8eafd6; padding: 0.7mm 1.4mm; font-size: 9pt; line-height: 1.35; }
#tb15-report-print .sheet-row.head > div { background: #e8f1fb; font-weight: 800; color: #003580; }
#tb15-report-print .c { text-align: center; }
#tb15-report-print .l { text-align: left; }
#tb15-report-print .r { text-align: right; font-variant-numeric: tabular-nums; }
#tb15-report-print .result { font-weight: 800; }
#tb15-report-print .pass { color: #166534; font-weight: 800; }
#tb15-report-print .fail { color: #991b1b; font-weight: 800; }
#tb15-report-print .review { color: #92400e; font-weight: 800; }
#tb15-report-print .note { margin: 2mm 0 0; font-size: 9pt; }
#tb15-report-print .sign-row { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8mm; margin-top: 6mm; break-inside: avoid; }
#tb15-report-print .sign { text-align: center; font-size: 9pt; }
#tb15-report-print .role { font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; }
#tb15-report-print .who { min-height: 14mm; margin-top: 8mm; font-weight: 700; }
#tb15-report-print .line { margin: 1mm 4mm 0; border-top: 0.25mm solid #0047AB; padding-top: 1.4mm; font-size: 8pt; color: #64748b; }
#tb15-report-print .foot { margin-top: 5mm; padding-top: 2mm; border-top: 0.2mm solid #c5d4ea; font-size: 7.5pt; color: #64748b; text-align: center; }
#tb15-report-print .sheet-footer { display: flow-root; break-inside: avoid; }
#tb15-report-print .print-sheet-wheels .wheel-diagram svg { max-height: 27mm; }
#tb15-report-print .print-sheet-wheels h2 { margin-top: 2mm; padding-block: 0.8mm; }
#tb15-report-print .print-sheet-wheels .sheet-row > div { padding-block: 0.35mm; line-height: 1.2; }
#tb15-report-print .print-sheet-wheels .sign-row { margin-top: 3mm; }
#tb15-report-print .print-sheet-wheels .who { margin-top: 2mm; }
#tb15-report-print .print-sheet-wheels .foot { margin-top: 2mm; }
#tb15-report-print .profile tr { break-inside: avoid; }
@media print {
  @page { size: A4 portrait; margin: 0; }
  body:has(#tb15-report-print) > :not(#tb15-report-print) { display: none !important; }
  #tb15-report-print { position: static; display: block; background: #fff; }
  #tb15-report-print .print-toolbar { display: none !important; }
  #tb15-report-print .print-stage { display: contents; }
  #tb15-report-print .print-sheet { width: auto; min-height: 0; margin: 0; box-shadow: none; break-after: page; }
  #tb15-report-print .print-sheet-wheels { padding-block: 5mm 2mm; }
  #tb15-report-print .print-sheet:last-child { break-after: auto; }
}
`;
