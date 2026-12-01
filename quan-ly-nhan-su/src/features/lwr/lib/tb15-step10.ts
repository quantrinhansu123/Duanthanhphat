import { checkTb15Ground, type GroundCheckInput, type IrregularInput, type IrregularWave } from "./tb15-ground";

export type GroundCheckResult = ReturnType<typeof checkTb15Ground>;

/** Một mảnh trong vế «thay số». Có source thì người dùng đưa chuột vào để xem nguồn. */
export type FormulaPiece = { text: string; source?: string };

/** Công thức viết thành hàng hoặc phân số, khi một dòng thẳng khó đọc. */
export type FormulaNode =
  | { kind: "text"; text: string; source?: string }
  | { kind: "row"; items: FormulaNode[] }
  | { kind: "frac"; num: FormulaNode[]; den: FormulaNode[] };

/** Dạng T = X + Y = 10 + 10 = 20. note là một câu nói phép đó làm gì và đơn vị. */
export type FormulaLine = {
  symbols: string;
  values: FormulaPiece[];
  result: string;
  note?: string;
  /** symbol là vế ký hiệu, data là vế thay số. Cả hai viết thành phân số. */
  visual?: { symbol: FormulaNode; data: FormulaNode };
};

export type Step10Origin = {
  climate?: string;
  rail?: string;
  steel?: string;
  track?: string;
  seat?: string;
  scheme?: string;
  factor?: string;
  ballast?: string;
  fastener?: string;
  /** Dòng hệ số vận tốc A.0.2-1 đã tra. */
  speed?: string;
  /** Tmin không khí từng tháng, tháng 1 đến tháng 12. */
  airMinMonths?: number[];
  /** Tmax không khí từng tháng, tháng 1 đến tháng 12. */
  airMaxMonths?: number[];
};

export type WorkedItem = {
  id: string;
  label: string;
  display: string;
  /** Chưa có phép tính trên nút này. Chữ kết quả hiện màu đỏ. */
  unavailable?: boolean;
  formula?: string;
  steps?: FormulaLine[];
  lines?: string[];
  conclusion?: string;
};

export type Step10Sheet = {
  id: string;
  title: string;
  scope: string;
  items: WorkedItem[];
  table?: {
    caption: string;
    headers: string[];
    rows: string[][];
    details?: FormulaLine[][];
    /** Pn = Y·η và Pμ = Y·μ của từng trục lấy lực, song song với từng dòng mặt cắt. */
    forces?: { axle: string; pn: string; pmu: string; sumPn: string; sumPmu: string }[][];
  };
  /** Sơ đồ tải đã chọn, vẽ ở bước nội lực. */
  diagram?: { title: string; wheels: { position: number; load: number }[] };
};

function num(value: number, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && abs < 5 * 10 ** -(digits + 1)) {
    return value.toLocaleString("vi-VN", { maximumSignificantDigits: 4 });
  }
  return value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
}

/** Nhiệt độ làm tròn 1 chữ số. Số khác dùng num, mặc định 2 chữ số. */
function temp(value: number) {
  return num(value, 1);
}

function item(partial: WorkedItem): WorkedItem {
  return partial;
}

function piece(text: string, source?: string): FormulaPiece {
  return source ? { text, source } : { text };
}

function equation(symbols: string, values: FormulaPiece[], result: string, note?: string): FormulaLine {
  return note ? { symbols, values, result, note } : { symbols, values, result };
}

function stacked(
  symbols: string,
  values: FormulaPiece[],
  result: string,
  symbol: FormulaNode,
  data: FormulaNode,
  note?: string,
): FormulaLine {
  return { ...equation(symbols, values, result, note), visual: { symbol, data } };
}

function term(text: string, source?: string): FormulaNode {
  return source ? { kind: "text", text, source } : { kind: "text", text };
}

function row(...items: FormulaNode[]): FormulaNode {
  return { kind: "row", items };
}

function frac(num: FormulaNode[], den: FormulaNode[]): FormulaNode {
  return { kind: "frac", num, den };
}

function plus(nodes: FormulaNode[]): FormulaNode[] {
  return nodes.flatMap((node, index) => (index === 0 ? [node] : [term(" + "), node]));
}

/** exp(−z) = e^(−z). Tách riêng để rê chuột vào đúng ký hiệu này. */
function expPiece(z: number): FormulaPiece {
  const shown = num(z, 6);
  const decay = Math.exp(-z);
  return piece(
    `exp(−${shown})`,
    `exp(−z) = e^(−z). e là cơ số logarit tự nhiên. z = k · khoảng cách dọc ray (mm) = ${shown}. e^(−${shown}) = ${num(decay, 6)}. z = 0 thì e^0 = 1.`,
  );
}

function yearMonths(values: number[] | undefined) {
  if (!values || values.length !== 12 || values.some((value) => !Number.isFinite(value))) return null;
  return values;
}

function origins(origin?: Step10Origin) {
  return {
    rail: origin?.rail ? `Mặt cắt ray «${origin.rail}»` : "Mặt cắt ray đã chọn",
    steel: origin?.steel ? `Danh mục mác thép «${origin.steel}», cột [σ]` : "Danh mục mác thép, cột [σ]",
    track: origin?.track ? `Kết cấu đường «${origin.track}»` : "Kết cấu đường đã chọn",
    seat: origin?.seat ? `Độ cứng gối «${origin.seat}»` : "Độ cứng gối đã chọn",
    climate: origin?.climate ? `Trạm khí hậu «${origin.climate}»` : "Trạm khí hậu đã chọn",
    scheme: origin?.scheme ? `Sơ đồ tải «${origin.scheme}»` : "Sơ đồ tải một ray đã chọn",
    factor: origin?.factor ? `Hệ số lực ngang «${origin.factor}»` : "Hệ số lực ngang đã chọn",
    ballast: origin?.ballast ? `Bảng B.0.4-1, ${origin.ballast}` : "Bảng B.0.4-1 theo loại tà vẹt",
    fastener: origin?.fastener ? `Phụ kiện «${origin.fastener}»` : "Mô men cản phụ kiện B.0.4-2",
    speed: origin?.speed ? `Hệ số vận tốc «${origin.speed}»` : "Bảng hệ số vận tốc A.0.2-1",
  };
}

function sectionLines(
  section: GroundCheckResult["sections"][number],
  k: number,
  foundation: number,
  spacingMm: number,
  scheme: string,
): FormulaLine[] {
  const lines = section.terms.flatMap((term) => {
    const same = term.position === section.position;
    return [
      equation(`khoảng cách, trục lấy lực x = ${num(term.position)} m`, [
        piece(`|${num(term.position)} − ${num(section.position)}|`, same ? "Chính trục đang đặt mặt cắt" : `${scheme}: x trục lấy lực và x mặt cắt`),
      ], `${num(term.distanceMm / 1000)} m = ${num(term.distanceMm, 1)} mm`, "Khoảng cách dọc ray giữa trục lấy lực và trục đặt mặt cắt."),
      equation("z = k · khoảng cách", [
        piece(num(k, 8), "k của nền, 1/mm"),
        piece(" · "),
        piece(num(term.distanceMm, 1), "khoảng cách vừa tính, mm"),
      ], num(term.z, 6), "Đổi khoảng cách ra số không thứ nguyên z."),
      equation("η = exp(−z) · (cos z + sin z)", [
        expPiece(term.z),
        piece(" · "),
        piece(`(cos ${num(term.z, 6)} + sin ${num(term.z, 6)})`, "cos và sin của z, đơn vị radian"),
      ], num(term.eta, 6), "Hệ số lún η của trục lấy lực này."),
      equation("μ = exp(−z) · (cos z − sin z)", [
        expPiece(term.z),
        piece(" · "),
        piece(`(cos ${num(term.z, 6)} − sin ${num(term.z, 6)})`, "cos và sin của z, đơn vị radian"),
      ], num(term.mu, 6), "Hệ số mô men μ của trục lấy lực này."),
      equation("Pn = Y · η", [
        piece(num(term.load * 1000, 1), `${scheme}: Y = ${num(term.load)} kN, đổi sang N`),
        piece(" · "),
        piece(num(term.eta, 6), "η vừa tính"),
      ], `${num(term.settlementTerm)} N`, "Pn của trục lấy lực này, N. Cột Pn trong bảng mở ra."),
      equation("Pμ = Y · μ", [
        piece(num(term.load * 1000, 1), `${scheme}: Y đổi sang N`),
        piece(" · "),
        piece(num(term.mu, 6), "μ vừa tính"),
      ], `${num(term.momentTerm)} N`, "Pμ của trục lấy lực này, N. Cột Pμ trong bảng mở ra."),
    ];
  });
  const seatNewton = k * spacingMm * section.settlementSum / 2;
  lines.push(
    equation("Σ Pn", [
      piece(section.terms.map((term) => num(term.settlementTerm)).join(" + "), "Cộng Pn của mọi trục lấy lực, kể cả chính mặt cắt"),
    ], `${num(section.settlementSum)} N`, "Tổng cột Pn. Độ lún và phản lực gối lấy tổng này."),
    equation("Σ Pμ", [
      piece(section.terms.map((term) => num(term.momentTerm)).join(" + "), "Cộng Pμ của mọi trục lấy lực, kể cả chính mặt cắt"),
    ], `${num(section.momentSum)} N`, "Tổng cột Pμ. Mô men tĩnh lấy tổng này."),
    equation("độ lún = k · tổng lún / (2u)", [
      piece(num(k, 8), "k, 1/mm"),
      piece(" · "),
      piece(num(section.settlementSum, 1), "tổng lún, N"),
      piece(" / (2 · "),
      piece(num(foundation), "u = D / a, N/mm²"),
      piece(")"),
    ], `${num(section.settlement)} mm`, "Độ lún tại mặt cắt này, mm. Khớp cột Độ lún."),
    equation("mô men = tổng mô men / (4k)", [
      piece(num(section.momentSum, 1), "tổng mô men, N"),
      piece(" / (4 · "),
      piece(num(k, 8), "k, 1/mm"),
      piece(")"),
    ], `${num(section.moment, 1)} N·mm = ${num(section.moment / 1e6)} kN·m`, "Mô men tĩnh tại mặt cắt này. Cột M tĩnh dùng kN·m."),
    equation("lực gối = k · a · tổng lún / 2", [
      piece(num(k, 8), "k, 1/mm"),
      piece(" · "),
      piece(num(spacingMm, 1), "cự ly nút a, mm"),
      piece(" · "),
      piece(num(section.settlementSum, 1), "tổng lún, N"),
      piece(" / 2"),
    ], `${num(seatNewton, 1)} N = ${num(section.seatLoad)} kN`, "Phản lực gối, đổi N sang kN. Khớp cột Phản lực gối."),
  );
  return lines;
}

function phiLine(wave: IrregularWave, rail: string, scan: string): FormulaLine {
  const shorter = wave.l < wave.l0;
  if (wave.l === wave.l0) return equation("φ = 1", [piece("1", `l = l₀ = ${num(wave.l, 1)} cm`)], "1", scan);
  const l0Tip = `${rail}: l₀, cm`;
  const lTip = "bước sóng thắng, cm";
  const symbols = shorter
    ? "φ = 2 · l₀ · l / (π · (l₀² − l²)) · sin(π · l / l₀)"
    : "φ = 2 · l₀² / (π · (l² − l₀²)) · sin(π · l₀ / l)";
  const head = shorter
    ? frac(
      [term("2 · l₀ · l")],
      [term("π · (l₀² − l²)")],
    )
    : frac(
      [term("2 · l₀²")],
      [term("π · (l² − l₀²)")],
    );
  const angle = shorter
    ? frac([term("π · l")], [term("l₀")])
    : frac([term("π · l₀")], [term("l")]);
  const headData = shorter
    ? frac(
      [term("2 · "), term(num(wave.l0, 1), l0Tip), term(" · "), term(num(wave.l, 1), lTip)],
      [term("π · ("), term(`${num(wave.l0, 1)}²`, "l₀²"), term(" − "), term(`${num(wave.l, 1)}²`, "l²"), term(")")],
    )
    : frac(
      [term("2 · "), term(`${num(wave.l0, 1)}²`, l0Tip)],
      [term("π · ("), term(`${num(wave.l, 1)}²`, "l²"), term(" − "), term(`${num(wave.l0, 1)}²`, "l₀²"), term(")")],
    );
  const angleData = shorter
    ? frac([term("π · "), term(num(wave.l, 1), lTip)], [term(num(wave.l0, 1), l0Tip)])
    : frac([term("π · "), term(num(wave.l0, 1), l0Tip)], [term(num(wave.l, 1), lTip)]);
  return stacked(
    symbols,
    [
      piece(num(wave.l0, 1), l0Tip),
      piece(" , l = "),
      piece(num(wave.l, 1), lTip),
    ],
    num(wave.phi, 6),
    row(term("φ = "), head, term(" · sin "), angle),
    row(headData, term(" · sin "), angleData),
    scan,
  );
}

function pressureLine(wave: IrregularWave, radius: number): FormulaLine {
  const curved = radius > 0;
  const denSymbol = curved
    ? [term("f + l · i₀ · η + "), frac([term("l²")], [term("100 · π² · R")])]
    : [term("f + l · i₀ · η")];
  const denData = [
    term(num(wave.f, 2), "f, cm"),
    term(" + "),
    term(num(wave.l, 1), "l, cm"),
    term(" · "),
    term(num(wave.i0, 6), "i₀"),
    term(" · "),
    term(num(wave.eta, 6), "η"),
    ...(curved
      ? [term(" + "), frac(
        [term(`${num(wave.l, 1)}²`, "l thắng, cm")],
        [term("100 · π² · "), term(num(radius, 1), "bán kính cong R, m")],
      )]
      : []),
  ];
  return stacked(
    "P = (τI + τQM) / (f + l · i₀ · η + l² / (100 · π² · R))",
    [
      piece(num(wave.tauI, 1), "τI, N"),
      piece(" + "),
      piece(num(wave.tauQm, 1), "τQM, N"),
      piece(") / "),
      piece(num(wave.denominator, 6), "mẫu số vừa tính"),
    ],
    `${num(wave.pressure, 1)} N`,
    row(term("P = "), frac([term("τI + τQM")], denSymbol)),
    frac([
      term(num(wave.tauI, 1), "τI, N"),
      term(" + "),
      term(num(wave.tauQm, 1), "τQM, N"),
    ], denData),
    "P tại bước sóng thắng. Đây là Pmin của phép quét.",
  );
}

function waveLines(wave: IrregularWave, irregular: IrregularInput, rail: string, ballast: string, fastener: string, radius: number): FormulaLine[] {
  const scan = "Pmin là P nhỏ nhất khi l chạy từ 100 đến 1.500 cm, bước 5 cm. Chỉ viết bước sóng thắng.";
  const shorter = wave.l < wave.l0;
  const equal = wave.l === wave.l0;
  const phi = phiLine(wave, rail, scan);
  const eta = equal
    ? equation("η = 1", [piece("1", "l = l₀")], "1", "Hệ số η khi bước sóng bằng l₀.")
    : equation(
      shorter ? "η = φ · l₀ / l" : "η = φ · l / l₀",
      [
        piece(num(wave.phi, 6), "φ vừa tính"),
        piece(" · "),
        piece(num(shorter ? wave.l0 : wave.l, 1), shorter ? "l₀, cm" : "l thắng, cm"),
        piece(" / "),
        piece(num(shorter ? wave.l : wave.l0, 1), shorter ? "l thắng, cm" : "l₀, cm"),
      ],
      num(wave.eta, 6),
      "Hệ số η tại bước sóng thắng.",
    );
  return [
    phi,
    eta,
    equation("f / l² + d · i₀ / l₀ · φ", [
      piece(num(wave.f, 2), "f = 0,02 cm, hằng số B.0.4"),
      piece(" / "),
      piece(`${num(wave.l, 1)}²`, "l thắng, cm"),
      piece(" + "),
      piece(num(wave.d, 4), "d = 0,5833, hằng số B.0.4"),
      piece(" · "),
      piece(num(wave.i0, 6), `${rail}: i₀ đổi từ ‰`),
      piece(" / "),
      piece(num(wave.l0, 1), "l₀, cm"),
      piece(" · "),
      piece(num(wave.phi, 6), "φ"),
    ], num(wave.bend, 8), "Số hạng uốn trong τI, cm⁻¹."),
    equation("τI = 8 · E · Iy · π² · (f / l² + d · i₀ / l₀ · φ)", [
      piece("8 · "),
      piece(num(wave.modulusCm, 1), "E đổi sang N/cm²"),
      piece(" · "),
      piece(num(wave.inertiaCm), "Iy đổi sang cm⁴"),
      piece(" · π² · "),
      piece(num(wave.bend, 8), "số hạng uốn vừa tính"),
    ], `${num(wave.tauI, 1)} N`, "Thành phần độ cứng chống uốn τI, N."),
    equation("q₀ − 2 · B · G · f^Z + 2 · C · K · f^(1/N)", [
      piece(num(irregular.q0), `${ballast}: q₀, N/cm`),
      piece(" − 2 · "),
      piece(num(irregular.B), `${ballast}: B`),
      piece(" · "),
      piece(num(wave.G, 6), "G tính từ Z"),
      piece(" · "),
      piece(`${num(wave.f, 2)}^${num(irregular.Z)}`, `${ballast}: Z`),
      piece(" + 2 · "),
      piece(num(irregular.C), `${ballast}: C`),
      piece(" · "),
      piece(num(wave.K, 6), "K tính từ N"),
      piece(" · "),
      piece(`${num(wave.f, 2)}^(1/${num(irregular.N)})`, `${ballast}: N`),
    ], num(wave.ballastPiece, 6), "Thành phần nền trong τQM, N/cm."),
    equation("(2 · ψ · H) / π² · f^(1/μ) · l^((μ − 1) / μ)", [
      piece("2 · "),
      piece(num(wave.psi, 6), "ψ tính từ μ"),
      piece(" · "),
      piece(num(irregular.H), `${fastener}: H, N·cm/cm`),
      piece(" / π² · "),
      piece(`${num(wave.f, 2)}^(1/${num(irregular.mu)})`, `${fastener}: μ`),
      piece(" · "),
      piece(`${num(wave.l, 1)}^((μ − 1) / μ)`, "l thắng, cm"),
    ], num(wave.fastenerPiece, 6), "Thành phần phụ kiện trong τQM, N."),
    equation("τQM = (l² / π²) · thành phần nền + thành phần phụ kiện", [
      piece(`${num(wave.l, 1)}² / π² · `),
      piece(num(wave.ballastPiece, 6), "thành phần nền vừa tính"),
      piece(" + "),
      piece(num(wave.fastenerPiece, 6), "thành phần phụ kiện vừa tính"),
    ], `${num(wave.tauQm, 1)} N`, "Lực cản nền và phụ kiện τQM, N."),
    equation("mẫu số = f + l · i₀ · η + độ cong", [
      piece(num(wave.f, 2), "f, cm"),
      piece(" + "),
      piece(num(wave.l, 1), "l, cm"),
      piece(" · "),
      piece(num(wave.i0, 6), "i₀"),
      piece(" · "),
      piece(num(wave.eta, 6), "η"),
      piece(" + "),
      piece(num(wave.curve, 6), "độ cong tuyến tại l này, cm. Đường thẳng thì bằng 0"),
    ], num(wave.denominator, 6), "Mẫu số của lực nén P, cm."),
    pressureLine(wave, radius),
  ];
}

export function uniformChain(input: GroundCheckInput) {
  const f = 0.2;
  const plastic = 0.83;
  const elastic = 0.17;
  const initialCurvature = 2.103e-6;
  const t = elastic * initialCurvature;
  const lineCurvature = input.radius === 0 ? 0 : 1 / (100 * input.radius);
  const curvature = lineCurvature + 8 * plastic * initialCurvature;
  const modulusCm = input.steelModulus * 100;
  const inertiaCm = input.iy / 1e4;
  const rigidity = 2 * modulusCm * inertiaCm * Math.PI ** 2;
  const curvatureTerm = 4 * curvature / Math.PI ** 3;
  const omega = rigidity * (t + curvatureTerm);
  const ballast = input.lateralResistance * 10;
  const ballastTerm = 4 * ballast / Math.PI ** 3;
  const denominator = ballastTerm - omega * t / f;
  const halfWaveSquared = (omega + Math.sqrt(omega ** 2 + denominator * f * rigidity)) / denominator;
  const foe = t * halfWaveSquared;
  const critical = (rigidity * (f + foe) / halfWaveSquared + ballastTerm * halfWaveSquared)
    / (f + foe + curvatureTerm * halfWaveSquared);
  const allowed = critical / input.safety;
  const areaCm = input.area / 100;
  const radical = omega ** 2 + denominator * f * rigidity;
  return {
    f, plastic, elastic, initialCurvature, t, lineCurvature, curvature,
    modulusCm, inertiaCm, rigidity, curvatureTerm, omega, ballast, ballastTerm,
    denominator, radical, halfWaveSquared, foe, critical, allowed, areaCm,
  };
}

function riseAtTrial(input: GroundCheckInput, result: GroundCheckResult) {
  if (result.rise !== null) return result.rise;
  return Math.max(0, input.maxRailTemperature - result.candidate + input.lockTolerance);
}

/** ΔTd,max = Te + biên độ − Tmin. Te ngoài khoảng vẫn lấy tâm khóa tính thử, giống ΔTu. */
function dropAtTrial(input: GroundCheckInput, result: GroundCheckResult) {
  if (result.drop !== null) return result.drop;
  return result.candidate + input.lockTolerance - input.minRailTemperature;
}

export function buildTb15Step10(input: GroundCheckInput, result: GroundCheckResult, origin?: Step10Origin): Step10Sheet[] {
  const te = result.lockTemperature ?? result.candidate;
  const inside = result.lockTemperature !== null;
  const riseActual = riseAtTrial(input, result);
  const dropActual = dropAtTrial(input, result);
  const thermalStress = input.steelModulus * input.expansion * dropActual;
  const totalStress = result.baseStress + thermalStress + input.additionalStress + input.brakingStress;
  const gapActual = result.gap ?? input.steelModulus * input.area * (input.expansion * dropActual) ** 2 / input.resistance;
  const chain = uniformChain(input);
  const from = origins(origin);
  const governing = result.sections.reduce((best, section) => section.moment > best.moment ? section : best);
  const bendingSum = governing.momentSum;
  const seatD = input.seatStiffness * 1000;
  const spacingMm = input.spacing * 1000;
  const passedStrength = totalStress <= result.stressLimit;
  const passedGap = gapActual <= input.gapLimit;
  const lockRise = result.riseLimit;
  const lockRiseNote = result.riseMethod === "uniform"
    ? "[ΔTu] của B.0.3, bằng [P] / (2·E·α·F)"
    : result.riseMethod === "irregular"
      ? "[ΔTu] của B.0.4"
      : "[ΔTu] nhỏ hơn giữa B.0.3 và B.0.4";

  const moment: WorkedItem = item({
    id: "m0",
    label: "Mô men tĩnh lớn nhất M₀",
    display: `${num(result.staticMoment / 1e6)} kN·m tại x = ${num(governing.position)} m`,
    steps: [
      equation("u = D / a", [
        piece(num(seatD, 1), `${from.seat}: D, đổi từ kN/mm sang N/mm`),
        piece(" / "),
        piece(num(spacingMm, 1), `${from.track}: cự ly nút a, đổi từ m sang mm`),
      ], `${num(result.foundation)} N/mm²`, "Đổi D sang N/mm, a sang mm, rồi chia để ra độ cứng nền u."),
      equation("4 · E · Ix", [
        piece("4 · "),
        piece(num(input.steelModulus, 1), `${from.rail}: mô đun đàn hồi E, N/mm²`),
        piece(" · "),
        piece(num(input.ix, 1), `${from.rail}: mô men quán tính Ix, mm⁴`),
      ], `${num(4 * input.steelModulus * input.ix, 1)} N·mm²`, "Nhân 4, E và Ix. Đơn vị N·mm²."),
      equation("u / (4 · E · Ix)", [
        piece(num(result.foundation), "u vừa tính, N/mm²"),
        piece(" / "),
        piece(num(4 * input.steelModulus * input.ix, 1), "tích 4·E·Ix vừa tính"),
      ], `${num(result.foundation / (4 * input.steelModulus * input.ix), 8)} 1/mm⁴`, "Chia u cho tích vừa có. Đơn vị 1/mm⁴."),
      equation("k = [u / (4 · E · Ix)]^(1/4)", [
        piece(num(result.foundation / (4 * input.steelModulus * input.ix), 8), "thương vừa tính"),
      ], `${num(result.k, 8)} 1/mm = ${num(result.k * 1000)} 1/m`, "Lấy căn bậc bốn. Các bước mô men dùng k theo 1/mm."),
      equation("M₀ = Σ(Y · μ) / (4k)", [
        piece(num(bendingSum, 1), `Tổng Y·μ tại mặt cắt x = ${num(governing.position)} m. Bấm dòng đó trong bảng nội lực để xem từng trục`),
        piece(" / (4 · "),
        piece(num(result.k, 8), "k vừa tính, 1/mm"),
        piece(")"),
      ], `${num(result.staticMoment / 1e6)} kN·m`, "M₀ là mô men lớn nhất trong các mặt cắt. Đơn vị đổi từ N·mm sang kN·m."),
    ],
  });

  const dynamicMoment: WorkedItem = item({
    id: "md",
    label: "Mô men uốn động Md",
    display: `${num(result.dynamicMoment / 1e6)} kN·m`,
    steps: [
      input.speed > (input.speedCapKmh ?? 160)
        ? equation("α = hệ số vận tốc", [
          piece(num(input.highSpeedFactor ?? 1, 4), `${from.speed}. v = ${num(input.speed, 1)} km/h vượt ngưỡng ${num(input.speedCapKmh ?? 160, 2)} km/h`),
        ], num(input.highSpeedFactor ?? 1, 4), "Tốc độ vượt ngưỡng nên α lấy bằng hệ số vận tốc của dòng v lớn hơn ngưỡng.")
        : equation("α = hệ số sức kéo · v / 100", [
          piece(num(input.speedCoefficient, 4), `${from.speed}: hệ số theo loại sức kéo`),
          piece(" · "),
          piece(num(input.speed, 1), "Ô Tốc độ thiết kế (km/h)"),
          piece(" / 100"),
        ], num(result.alphaSpeed), "Nhân hệ số sức kéo với tốc độ thiết kế rồi chia 100."),
      result.betaStandard
        ? equation("β = 0,002 · |Δh|", [
          piece("0,002", "Cặp chuẩn H = 2.300 mm và S = 1.500 mm, dùng hệ số 0,002 của bảng tính"),
          piece(" · "),
          piece(num(Math.abs(input.cantDeficiency)), "Ô Siêu cao thiếu hoặc thừa Δh (mm)"),
        ], num(result.betaLoad), "Khổ tiêu chuẩn dùng hệ số 0,002 nhân với siêu cao không cân bằng.")
        : equation("β = 2 · |Δh| · H / S²", [
          piece(num(Math.abs(input.cantDeficiency)), "Ô Siêu cao thiếu hoặc thừa Δh (mm)"),
          piece(" · "),
          piece(num(input.cgHeightMm ?? 0, 1), "Chiều cao trọng tâm H trên bảng khổ ray"),
          piece(" / "),
          piece(`${num(input.railCenterMm ?? 0, 1)}²`, "Khoảng cách tim hai ray S trên bảng khổ ray"),
        ], num(result.betaLoad), "Khổ khác khổ tiêu chuẩn dùng β = 2·|Δh|·H / S²."),
      equation("Md = M₀ · (1 + α + β)", [
        piece(num(result.staticMoment / 1e6), "M₀, mô men tĩnh lớn nhất vừa tính"),
        piece(" · (1 + "),
        piece(num(result.alphaSpeed), "α vừa tính từ tốc độ và loại sức kéo"),
        piece(" + "),
        piece(num(result.betaLoad), "β vừa tính từ siêu cao"),
        piece(")"),
      ], `${num(result.dynamicMoment / 1e6)} kN·m`, "Nhân M₀ của bước 5 với 1 cộng α cộng β."),
    ],
  });

  const baseStress: WorkedItem = item({
    id: "base",
    label: "Ứng suất động đáy ray",
    display: `${num(result.baseStress)} MPa`,
    steps: [
      equation("σđế = f · Md / Wđế", [
        piece(num(input.lateralFactor), `${from.factor}: hệ số lực ngang f`),
        piece(" · "),
        piece(`${num(result.dynamicMoment / 1e6)} kN·m`, "Md của dòng Mô men uốn động ở trên"),
        piece(" / "),
        piece(num(input.baseModulus, 1), `${from.rail}: mô đun chống uốn đáy Wđế, mm³`),
      ], `${num(result.baseStress)} MPa`, "Lấy Md của dòng trên, nhân với hệ số lực ngang rồi chia cho mô đun chống uốn đáy."),
    ],
  });

  const allowable: WorkedItem = item({
    id: "allowable",
    label: "Ứng suất cho phép [σ]",
    display: `${num(result.stressLimit, 2)} MPa`,
    steps: [
      equation("[σ] của mác thép", [
        piece(num(result.stressLimit, 2), from.steel),
      ], `${num(result.stressLimit, 2)} MPa`, "Lấy ứng suất cho phép đã lưu của mác thép, không chia lại σs cho K."),
    ],
  });

  const dropStrength: WorkedItem = item({
    id: "drop-strength",
    label: "Biên độ giảm nhiệt cho phép theo cường độ [ΔTd]",
    display: `${temp(result.dropStrength)} °C`,
    steps: [
      stacked("[ΔTd] = ([σ] − σđế − σf − σz) / (E · α)", [
        piece("("),
        piece(num(result.stressLimit, 2), "[σ] lấy từ mác thép đã chọn"),
        piece(" − "),
        piece(num(result.baseStress), "σđế vừa tính từ f·Md / Wđế"),
        piece(" − "),
        piece(num(input.additionalStress), "Ô Ứng suất kéo phụ σf trên form"),
        piece(" − "),
        piece(num(input.brakingStress), "Ô Ứng suất kéo/hãm σz trên form"),
        piece(") / ("),
        piece(num(input.steelModulus, 1), `${from.rail}: mô đun đàn hồi E`),
        piece(" · "),
        piece(num(input.expansion, 8), `${from.rail}: hệ số giãn nở α`),
        piece(")"),
      ], `${temp(result.dropStrength)} °C`,
      row(term("[ΔTd] = "), frac([term("[σ] − σđế − σf − σz")], [term("E · α")])),
      frac(
        [
          term(num(result.stressLimit, 2), "[σ] lấy từ mác thép đã chọn"),
          term(" − "),
          term(num(result.baseStress), "σđế vừa tính từ f·Md / Wđế"),
          term(" − "),
          term(num(input.additionalStress), "Ô Ứng suất kéo phụ σf trên form"),
          term(" − "),
          term(num(input.brakingStress), "Ô Ứng suất kéo/hãm σz trên form"),
        ],
        [
          term(num(input.steelModulus, 1), `${from.rail}: mô đun đàn hồi E`),
          term(" · "),
          term(num(input.expansion, 8), `${from.rail}: hệ số giãn nở α`),
        ],
      ),
      "Ra biên độ giảm nhiệt cho phép theo cường độ, °C. Bài khóa đường lấy số này làm [ΔTd]."),
    ],
  });

  const strengthCheck: WorkedItem = item({
    id: "strength-check",
    label: "Kiểm cường độ ray",
    display: `${passedStrength ? "ĐẠT" : "KHÔNG ĐẠT"} — ${num(totalStress)} MPa so với ${num(result.stressLimit)} MPa`,
    steps: [
      equation("Tu = Te + biên độ", [
        piece(temp(te), inside ? "Nhiệt độ khóa Te của bài khóa đường, nằm trong khoảng" : "Tâm khóa tính thử của bài khóa đường, đang nằm ngoài khoảng khóa"),
        piece(" + "),
        piece(temp(input.lockTolerance), "Ô Biên độ khóa"),
      ], `${temp(te + input.lockTolerance)} °C`, "Cộng Te với biên độ khóa ra nhiệt độ ray cao nhất dùng để kiểm cường độ."),
      equation("ΔTd,max = Tu − Tmin ≤ [ΔTd]", [
        piece(temp(te + input.lockTolerance), "Tu = Te + biên độ, điều 4.4.3-1"),
        piece(" − "),
        piece(temp(input.minRailTemperature), `${from.climate}: Tmin ray, bằng nhiệt độ không khí thấp nhất`),
        piece(" ≤ "),
        piece(temp(result.dropStrength), "[ΔTd] của bài cường độ"),
      ], `${dropActual <= result.dropStrength ? "ĐẠT" : "KHÔNG ĐẠT"} — ${temp(dropActual)} °C ≤ ${temp(result.dropStrength)} °C`, "Biên độ giảm nhiệt lớn nhất theo 4.4.3-4."),
      equation("σt = E · α · ΔTd,max", [
        piece(num(input.steelModulus, 1), `${from.rail}: mô đun đàn hồi E`),
        piece(" · "),
        piece(num(input.expansion, 8), `${from.rail}: hệ số giãn nở α`),
        piece(" · "),
        piece(temp(dropActual), "ΔTd,max vừa tính"),
      ], `${num(thermalStress)} MPa`),
      equation("Tổng = σđế + σt + σf + σz", [
        piece(num(result.baseStress), "σđế vừa tính"),
        piece(" + "),
        piece(num(thermalStress), "σt vừa tính"),
        piece(" + "),
        piece(num(input.additionalStress), "Ô Ứng suất kéo phụ σf"),
        piece(" + "),
        piece(num(input.brakingStress), "Ô Ứng suất kéo/hãm σz"),
      ], `${passedStrength ? "ĐẠT" : "KHÔNG ĐẠT"} — ${num(totalStress)} MPa so với [σ] = ${num(result.stressLimit)} MPa`),
    ],
    lines: inside ? undefined : ["Tâm khóa tính thử nằm ngoài khoảng khóa. Ứng suất nhiệt vẫn tính theo tâm khóa đó."],
  });

  const uniformRise: WorkedItem = item({
    id: "rise-b03",
      label: "B.0.3 — Ổn định đường ray mối nối thống nhất",
    display: `${temp(result.riseUniform)} °C`,
    steps: [
      equation("E (N/cm²) = E (MPa) · 100", [
        piece(num(input.steelModulus, 1), `${from.rail}: E, N/mm²`),
        piece(" · 100"),
      ], `${num(chain.modulusCm, 1)} N/cm²`, "Đổi E sang N/cm² để vào công thức B.0.3."),
      equation("Iy (cm⁴) = Iy (mm⁴) / 10⁴", [
        piece(num(input.iy, 1), `${from.rail}: Iy, mm⁴`),
        piece(" / 10.000"),
      ], `${num(chain.inertiaCm)} cm⁴`, "Đổi mô men quán tính ngang sang cm⁴."),
      equation("Q (N/cm) = q · 10", [
        piece(num(input.lateralResistance), `${from.track}: sức cản ngang q`),
        piece(" · 10"),
      ], `${num(chain.ballast)} N/cm`, "Đổi sức cản ngang sang N/cm."),
      equation("f = 0,2", [
        piece("0,2", "Hằng số B.0.3, không lấy từ form"),
      ], "0,2 cm", "Độ võng ban đầu f, cm."),
      equation("t = 0,17 × 2,103×10⁻⁶", [
        piece("0,17", "Tỷ lệ biến dạng đàn hồi, hằng số B.0.3"),
        piece(" × "),
        piece("2,103×10⁻⁶", "Độ cong ban đầu, hằng số B.0.3"),
      ], num(chain.t, 12), "Độ lệch đàn hồi ban đầu t, cm⁻¹."),
      equation(input.radius === 0 ? "1/R = 0" : "1/R = 1 / (100 · R)", [
        piece(input.radius === 0 ? "0" : num(input.radius, 1), input.radius === 0 ? "Đường thẳng, R = 0" : "Ô bán kính cong R, m"),
      ], num(chain.lineCurvature, 12), "Độ cong của tuyến, cm⁻¹. Đường thẳng thì bằng 0."),
      equation("1/R′ = 1/R + 8 × 0,83 × 2,103×10⁻⁶", [
        piece(num(chain.lineCurvature, 12), "1/R vừa tính"),
        piece(" + 8 × 0,83 × 2,103×10⁻⁶"),
      ], num(chain.curvature, 12), "Cộng độ cong dẻo ban đầu. Đơn vị cm⁻¹."),
      equation("A = 2 · E · Iy · π²", [
        piece("2 · "),
        piece(num(chain.modulusCm, 1), "E vừa đổi, N/cm²"),
        piece(" · "),
        piece(num(chain.inertiaCm), "Iy vừa đổi, cm⁴"),
        piece(" · π²"),
      ], `${num(chain.rigidity, 1)} N·cm²`, "Độ cứng chống uốn của hai ray."),
      equation("4/(π³·R′) = 4 · (1/R′) / π³", [
        piece("4 · "),
        piece(num(chain.curvature, 12), "1/R′ vừa tính"),
        piece(" / π³"),
      ], num(chain.curvatureTerm, 12), "Đưa 1/R′ vào số hạng của lực tới hạn."),
      equation("ω = A · (t + 4/(π³·R′))", [
        piece(num(chain.rigidity, 1), "A vừa tính"),
        piece(" · ("),
        piece(num(chain.t, 12), "t vừa tính"),
        piece(" + "),
        piece(num(chain.curvatureTerm, 12), "4/(π³·R′) vừa tính"),
        piece(")"),
      ], num(chain.omega, 6), "Hệ số ω của B.0.3."),
      equation("4·Q/π³ = 4 · Q / π³", [
        piece("4 · "),
        piece(num(chain.ballast), "Q vừa đổi, N/cm"),
        piece(" / π³"),
      ], num(chain.ballastTerm, 6), "Phần sức cản ngang của nền, N/cm."),
      equation("b = 4·Q/π³ − ω · t / f", [
        piece(num(chain.ballastTerm, 6), "4·Q/π³ vừa tính"),
        piece(" − "),
        piece(num(chain.omega, 6), "ω"),
        piece(" · "),
        piece(num(chain.t, 12), "t"),
        piece(" / "),
        piece(num(chain.f, 1), "f, cm"),
      ], num(chain.denominator, 6), "Mẫu số của nửa bước sóng. Phải dương."),
      equation("ω² + b·f·A", [
        piece(`${num(chain.omega, 6)}²`, "ω vừa tính"),
        piece(" + "),
        piece(num(chain.denominator, 6), "b vừa tính"),
        piece(" · "),
        piece(num(chain.f, 1), "f"),
        piece(" · "),
        piece(num(chain.rigidity, 1), "A vừa tính"),
      ], num(chain.radical, 1), "Biểu thức trong căn của l²."),
      stacked("l² = (ω + √(ω² + b·f·A)) / b", [
        piece(num(chain.omega, 6), "ω"),
        piece(" + √"),
        piece(num(chain.radical, 1), "ω² + b·f·A vừa tính"),
        piece(") / "),
        piece(num(chain.denominator, 6), "b vừa tính"),
      ], `${num(chain.halfWaveSquared, 1)} cm²`,
      row(term("l² = "), frac([term("ω + √(ω² + b·f·A)")], [term("b")])),
      frac(
        [
          term(num(chain.omega, 6), "ω"),
          term(" + √"),
          term(num(chain.radical, 1), "ω² + b·f·A vừa tính"),
        ],
        [term(num(chain.denominator, 6), "b vừa tính")],
      ),
      "Bình phương nửa bước sóng, cm²."),
      equation("f₀ = t · l²", [
        piece(num(chain.t, 12), "t"),
        piece(" · "),
        piece(num(chain.halfWaveSquared, 1), "l² vừa tính"),
      ], `${num(chain.foe, 6)} cm`, "Độ võng tương đương f₀, cm."),
      {
        ...equation("Pw = (2·β·E·Iy·π²·(f + f₀) / l² + 4·Q·l² / π³) / (f + f₀ + 4·l² / (π³·R′))", [
          piece(num(result.criticalForce, 1), "Pw, N"),
        ], `${num(result.criticalForce, 1)} N`, "Lực nén tới hạn hai ray Pw theo B.0.3-4, N."),
        visual: {
          symbol: row(
            term("Pw = "),
            frac(
              [
                term("2βEIyπ² · "),
                frac([term("f + f₀")], [term("l²")]),
                term(" + "),
                frac([term("4")], [term("π³")]),
                term("Ql²"),
              ],
              [
                term("f + f₀ + "),
                frac([term("4l²")], [term("π³R′")]),
              ],
            ),
          ),
          data: frac(
            [
              term("2 · "),
              term("1", "β hệ số độ cứng khung của B.0.3, lấy bằng 1"),
              term(" · "),
              term(num(chain.modulusCm, 1), "E vừa đổi, N/cm²"),
              term(" · "),
              term(num(chain.inertiaCm), "Iy vừa đổi, cm⁴"),
              term(" · π² · "),
              frac(
                [
                  term(num(chain.f, 1), "f, cm"),
                  term(" + "),
                  term(num(chain.foe, 6), "f₀ vừa tính, cm"),
                ],
                [term(num(chain.halfWaveSquared, 1), "l² vừa tính, cm²")],
              ),
              term(" + "),
              frac(
                [term("4")],
                [term("π³")],
              ),
              term(" · "),
              term(num(chain.ballast), "Q vừa đổi, N/cm"),
              term(" · "),
              term(num(chain.halfWaveSquared, 1), "l², cm²"),
            ],
            [
              term(num(chain.f, 1), "f, cm"),
              term(" + "),
              term(num(chain.foe, 6), "f₀, cm"),
              term(" + "),
              frac(
                [
                  term("4 · "),
                  term(num(chain.halfWaveSquared, 1), "l², cm²"),
                ],
                [
                  term("π³ · "),
                  term(num(1 / chain.curvature, 1), "R′ = 1 / (1/R′), cm"),
                ],
              ),
            ],
          ),
        },
      },
      equation("[P] = Pw / K", [
        piece(num(result.criticalForce / 1000), "Pw vừa tính, đổi ra kN"),
        piece(" / "),
        piece(num(input.safety), `${from.rail}: hệ số an toàn K`),
      ], `${num(result.allowedForce / 1000)} kN`, "Chia Pw cho K ra lực nén cho phép, kN."),
      stacked("[ΔTu] = [P] / (2 · E · α · F)", [
        piece(num(result.allowedForce, 1), "[P] vừa tính, N"),
        piece(" / (2 · "),
        piece(num(input.steelModulus, 1), `${from.rail}: E, N/mm²`),
        piece(" · "),
        piece(num(input.expansion, 8), `${from.rail}: hệ số giãn nở α`),
        piece(" · "),
        piece(num(input.area, 1), `${from.rail}: diện tích một ray F`),
        piece(")"),
      ], `${temp(result.riseUniform)} °C`,
      row(term("[ΔTu] = "), frac([term("[P]")], [term("2 · E · α · F")])),
      frac(
        [term(num(result.allowedForce, 1), "[P] vừa tính, N")],
        [
          term("2 · "),
          term(num(input.steelModulus, 1), `${from.rail}: E, N/mm²`),
          term(" · "),
          term(num(input.expansion, 8), `${from.rail}: hệ số giãn nở α`),
          term(" · "),
          term(num(input.area, 1), `${from.rail}: diện tích một ray F`),
        ],
      ),
      "Đây là [ΔTu] của B.0.3. Nhiệt độ khóa lấy [ΔTu] của phương pháp đã chọn; chọn cả hai thì lấy số nhỏ hơn."),
    ],
  });

  const irregularRiseItem: WorkedItem = result.riseIrregular === null || result.irregularMinP === null || !input.irregular
    ? item({
      id: "rise-b04",
      label: "B.0.4 — Ổn định bước sóng không đều",
      display: "Không dùng. Phương pháp đang chọn là B.0.3 — Ổn định đường ray mối nối thống nhất.",
      formula: "Chỉ tính khi phương pháp đang chọn có B.0.4.",
      lines: ["Ô phương pháp đang là B.0.3 — Ổn định đường ray mối nối thống nhất."],
      conclusion: "Không có số B.0.4 trong lần tính này.",
    })
    : item({
      id: "rise-b04",
      label: "B.0.4 — Ổn định bước sóng không đều",
      display: `${temp(result.riseIrregular)} °C`,
      steps: [
        ...(result.irregularWave ? waveLines(result.irregularWave, input.irregular, from.rail, from.ballast, from.fastener, input.radius) : []),
        stacked("ΔT = (Pmin / 2 − ΔP) / (E · α · F)", [
          piece(`(${num(result.irregularMinP, 1)}`, `Pmin của phép quét B.0.4, N, tại l = ${num(result.irregularHalfWave ?? 0, 1)} cm. q₀, B, Z, C, N lấy từ ${from.ballast}. H và μ lấy từ ${from.fastener}`),
          piece(" / 2 − "),
          piece(num(input.irregular.dpKn * 1000, 1), `${from.rail}: ΔP của B.0.4-3, đổi kN sang N`),
          piece(") / ("),
          piece(num(input.steelModulus, 1), `${from.rail}: E`),
          piece(" · "),
          piece(num(input.expansion, 8), `${from.rail}: α`),
          piece(" · "),
          piece(num(input.area, 1), `${from.rail}: diện tích F`),
          piece(")"),
        ], `${temp((result.irregularMinP / 2 - input.irregular.dpKn * 1000) / (input.steelModulus * input.expansion * input.area))} °C`,
        row(
          term("ΔT = "),
          frac(
            [frac([term("Pmin")], [term("2")]), term(" − ΔP")],
            [term("E · α · F")],
          ),
        ),
        frac(
          [
            frac(
              [term(num(result.irregularMinP, 1), `Pmin của phép quét B.0.4, N, tại l = ${num(result.irregularHalfWave ?? 0, 1)} cm`)],
              [term("2")],
            ),
            term(" − "),
            term(num(input.irregular.dpKn * 1000, 1), `${from.rail}: ΔP của B.0.4-3, đổi kN sang N`),
          ],
          [
            term(num(input.steelModulus, 1), `${from.rail}: E`),
            term(" · "),
            term(num(input.expansion, 8), `${from.rail}: α`),
            term(" · "),
            term(num(input.area, 1), `${from.rail}: diện tích F`),
          ],
        ),
        "Ra ΔT của B.0.4, °C. Số này không đưa vào bài khóa đường."),
        input.radius === 0 || input.radius >= 2000
          ? equation("[ΔTu] = ΔT − 8", [
            piece(temp((result.irregularMinP / 2 - input.irregular.dpKn * 1000) / (input.steelModulus * input.expansion * input.area)), "ΔT vừa tính"),
            piece(" − "),
            piece("8", "Đường thẳng hoặc R ≥ 2.000 m thì trừ 8 °C theo quy ước bảng tính"),
          ], `${temp(result.riseIrregular ?? 0)} °C`, "Trừ 8 °C. Đây là kết quả B.0.4, không thay [ΔTu] của bài khóa đường.")
          : equation("[ΔTu] = ΔT", [
            piece(temp(result.riseIrregular ?? 0), `Không trừ 8 °C vì R = ${num(input.radius, 1)} m, lấy từ ô bán kính cong`),
          ], `${temp(result.riseIrregular ?? 0)} °C`, "Giữ ΔT vì bán kính cong nhỏ hơn 2.000 m. Không đưa số này vào bài khóa đường."),
      ],
    });

  const gapItem: WorkedItem = item({
    id: "gap",
    label: "Khe đứt ray tính toán",
    display: `${passedGap ? "ĐẠT" : "KHÔNG ĐẠT"} — ${num(gapActual)} mm so với ${num(input.gapLimit, 1)} mm`,
    steps: [
      equation("α · ΔTd,max", [
        piece(num(input.expansion, 8), `${from.rail}: α, 1/°C`),
        piece(" · "),
        piece(temp(dropActual), "ΔTd,max tại tâm khóa của bài cường độ, °C"),
      ], num(input.expansion * dropActual, 8), "Nhân α với biên độ giảm nhiệt. Kết quả không thứ nguyên."),
      equation("(α · ΔTd,max)²", [
        piece(num(input.expansion * dropActual, 8), "tích vừa tính"),
      ], num((input.expansion * dropActual) ** 2, 8), "Bình phương tích vừa có."),
      stacked("λ = E · F · (α · ΔTd,max)² / r", [
        piece(num(input.steelModulus, 1), `${from.rail}: E`),
        piece(" · "),
        piece(num(input.area, 1), `${from.rail}: diện tích F`),
        piece(" · "),
        piece(num((input.expansion * dropActual) ** 2, 8), "bình phương vừa tính"),
        piece(" / "),
        piece(num(input.resistance), `${from.track}: sức cản dọc r, dùng bằng N/mm`),
      ], `${passedGap ? "ĐẠT" : "KHÔNG ĐẠT"} — ${num(gapActual)} mm so với giới hạn ${num(input.gapLimit, 1)} mm`,
      row(term("λ = "), frac([term("E · F · (α · ΔTd,max)²")], [term("r")])),
      frac(
        [
          term(num(input.steelModulus, 1), `${from.rail}: E`),
          term(" · "),
          term(num(input.area, 1), `${from.rail}: diện tích F`),
          term(" · "),
          term(num((input.expansion * dropActual) ** 2, 8), "bình phương vừa tính"),
        ],
        [term(num(input.resistance), `${from.track}: sức cản dọc r, dùng bằng N/mm`)],
      ),
      "Ra khe đứt tính toán, mm, rồi so với giới hạn đã nhập."),
    ],
    lines: inside ? undefined : ["Tâm khóa tính thử nằm ngoài khoảng khóa. Khe đứt vẫn tính theo ΔTd,max của tâm khóa đó."],
  });

  const upperLock = te + input.lockTolerance;
  const lowerLock = te - input.lockTolerance;
  const passedRiseLock = riseActual <= lockRise;
  const passedDropLock = dropActual <= result.dropStrength;
  const lockItem: WorkedItem = item({
    id: "lock",
    label: "Nhiệt độ khóa Te",
    display: passedRiseLock && passedDropLock
      ? `ĐẠT — ΔTu,max ${temp(riseActual)} °C ≤ [ΔTu] ${temp(lockRise)} °C; ΔTd,max ${temp(dropActual)} °C ≤ [ΔTd] ${temp(result.dropStrength)} °C`
      : `KHÔNG ĐẠT — ΔTu,max ${temp(riseActual)} °C so với [ΔTu] ${temp(lockRise)} °C; ΔTd,max ${temp(dropActual)} °C so với [ΔTd] ${temp(result.dropStrength)} °C`,
    steps: [
      stacked("[ΔTd] = ([σ] − σđế − σf − σz) / (E · α)", [
        piece("("),
        piece(num(result.stressLimit), "[σ] của mác thép. Bài cường độ có bài giải σđế"),
        piece(" − "),
        piece(num(result.baseStress), "σđế của bài cường độ"),
        piece(" − "),
        piece(num(input.additionalStress), "Ô Ứng suất kéo phụ σf"),
        piece(" − "),
        piece(num(input.brakingStress), "Ô Ứng suất kéo/hãm σz"),
        piece(") / ("),
        piece(num(input.steelModulus, 1), `${from.rail}: E`),
        piece(" · "),
        piece(num(input.expansion, 8), `${from.rail}: α`),
        piece(")"),
      ], `${temp(result.dropStrength)} °C`,
      row(term("[ΔTd] = "), frac([term("[σ] − σđế − σf − σz")], [term("E · α")])),
      frac(
        [
          term(num(result.stressLimit), "[σ] của mác thép. Bài cường độ có bài giải σđế"),
          term(" − "),
          term(num(result.baseStress), "σđế của bài cường độ"),
          term(" − "),
          term(num(input.additionalStress), "Ô Ứng suất kéo phụ σf"),
          term(" − "),
          term(num(input.brakingStress), "Ô Ứng suất kéo/hãm σz"),
        ],
        [
          term(num(input.steelModulus, 1), `${from.rail}: E`),
          term(" · "),
          term(num(input.expansion, 8), `${from.rail}: α`),
        ],
      ),
      "Lấy biên độ giảm nhiệt cho phép từ bài cường độ trước khi tính Te."),
      stacked("[ΔTu] = [P] / (2 · E · α · F)", [
        piece(num(result.allowedForce, 1), "[P] của bài ổn định, N. Bài đó có bài giải từ Pw đến [P]"),
        piece(" / (2 · "),
        piece(num(input.steelModulus, 1), `${from.rail}: E`),
        piece(" · "),
        piece(num(input.expansion, 8), `${from.rail}: α`),
        piece(" · "),
        piece(num(input.area, 1), `${from.rail}: diện tích F`),
        piece(")"),
      ], `${temp(lockRise)} °C`,
      row(term("[ΔTu] = "), frac([term("[P]")], [term("2 · E · α · F")])),
      frac(
        [term(num(result.allowedForce, 1), "[P] của bài ổn định, N. Bài đó có bài giải từ Pw đến [P]")],
        [
          term("2 · "),
          term(num(input.steelModulus, 1), `${from.rail}: E`),
          term(" · "),
          term(num(input.expansion, 8), `${from.rail}: α`),
          term(" · "),
          term(num(input.area, 1), `${from.rail}: diện tích F`),
        ],
      ),
      "Lấy biên độ tăng nhiệt cho phép theo [P]/(2·E·α·F). Không lấy [ΔTu] của B.0.4."),
      stacked("Te = (Tmax + Tmin + [ΔTd] − [ΔTu]) / 2 + ΔTk", [
        piece("("),
        piece(temp(input.maxRailTemperature), `${from.climate}: Tmax ray`),
        piece(" + "),
        piece(temp(input.minRailTemperature), `${from.climate}: Tmin ray`),
        piece(" + "),
        piece(temp(result.dropStrength), "[ΔTd] vừa tính"),
        piece(" − "),
        piece(temp(lockRise), "[ΔTu] vừa tính"),
        piece(") / 2 + "),
        piece(temp(input.lockAdjustment), "Ô ΔTk, từ 0 đến 5 °C"),
      ], `${temp(result.candidate)} °C`,
      row(
        term("Te = "),
        frac([term("Tmax + Tmin + [ΔTd] − [ΔTu]")], [term("2")]),
        term(" + ΔTk"),
      ),
      row(
        frac(
          [
            term(temp(input.maxRailTemperature), `${from.climate}: Tmax ray`),
            term(" + "),
            term(temp(input.minRailTemperature), `${from.climate}: Tmin ray`),
            term(" + "),
            term(temp(result.dropStrength), "[ΔTd] vừa tính"),
            term(" − "),
            term(temp(lockRise), "[ΔTu] vừa tính"),
          ],
          [term("2")],
        ),
        term(" + "),
        term(temp(input.lockAdjustment), "Ô ΔTk, từ 0 đến 5 °C"),
      ),
      "Ra tâm khóa thiết kế theo 4.4.2-1, °C."),
      equation("Tu = Te + biên độ", [
        piece(temp(te), "Te vừa tính theo 4.4.2-1"),
        piece(" + "),
        piece(temp(input.lockTolerance), "Ô Biên độ khóa, 3 hoặc 5 °C"),
      ], `${temp(upperLock)} °C`, "Giới hạn trên của nhiệt độ khóa theo 4.4.3-1."),
      equation("Td = Te − biên độ", [
        piece(temp(te), "Te vừa tính theo 4.4.2-1"),
        piece(" − "),
        piece(temp(input.lockTolerance), "Ô Biên độ khóa, 3 hoặc 5 °C"),
      ], `${temp(lowerLock)} °C`, "Giới hạn dưới của nhiệt độ khóa theo 4.4.3-2."),
      equation("ΔTu,max = Tmax − Td ≤ [ΔTu]", [
        piece(temp(input.maxRailTemperature), `${from.climate}: Tmax ray`),
        piece(" − "),
        piece(temp(lowerLock), "Td vừa tính theo 4.4.3-2"),
        piece(" ≤ "),
        piece(temp(lockRise), lockRiseNote),
      ], `${passedRiseLock ? "ĐẠT" : "KHÔNG ĐẠT"} — ${temp(riseActual)} °C ≤ ${temp(lockRise)} °C`, "Biên độ tăng nhiệt lớn nhất theo 4.4.3-3."),
      equation("ΔTd,max = Tu − Tmin ≤ [ΔTd]", [
        piece(temp(upperLock), "Tu vừa tính theo 4.4.3-1"),
        piece(" − "),
        piece(temp(input.minRailTemperature), `${from.climate}: Tmin ray`),
        piece(" ≤ "),
        piece(temp(result.dropStrength), "[ΔTd] của bài cường độ"),
      ], `${passedDropLock ? "ĐẠT" : "KHÔNG ĐẠT"} — ${temp(dropActual)} °C ≤ ${temp(result.dropStrength)} °C`, "Biên độ giảm nhiệt lớn nhất theo 4.4.3-4."),
    ],
    lines: [passedRiseLock && passedDropLock
      ? `Tu = ${temp(upperLock)} °C, Td = ${temp(lowerLock)} °C. ΔTu,max = ${temp(riseActual)} °C ≤ [ΔTu]. ΔTd,max = ${temp(dropActual)} °C ≤ [ΔTd].`
      : `Tu = ${temp(upperLock)} °C, Td = ${temp(lowerLock)} °C chưa đồng thời thỏa 4.4.3-3 và 4.4.3-4.`],
  });

  const airMin = input.minRailTemperature;
  const airMax = input.maxRailTemperature - 20;
  const minMonths = yearMonths(origin?.airMinMonths);
  const maxMonths = yearMonths(origin?.airMaxMonths);
  const lowestMonth = minMonths ? minMonths.indexOf(Math.min(...minMonths)) + 1 : 0;
  const highestMonth = maxMonths ? maxMonths.indexOf(Math.max(...maxMonths)) + 1 : 0;
  const climate: WorkedItem = item({
    id: "climate",
    label: "Nhiệt độ ray theo nhiệt độ không khí thấp nhất và cao nhất",
    display: `Tmin = ${temp(airMin)} °C, Tmax = ${temp(input.maxRailTemperature)} °C`,
    steps: [
      ...(minMonths
        ? [stacked("Tmin kk = min(T1 … T12)", [
          piece(minMonths.map((value) => temp(value)).join("; "), `${from.climate}: Tmin không khí từng tháng`),
        ], `${temp(Math.min(...minMonths))} °C`,
        row(term("Tmin kk = min(T1 … T12)")),
        row(...minMonths.map((value, index) => term(temp(value), `tháng ${index + 1}`)), term(" → "), term(temp(Math.min(...minMonths)), `tháng ${lowestMonth}`)),
        `Lấy nhiệt độ không khí thấp nhất trong 12 tháng, tháng ${lowestMonth}.`)]
        : []),
      equation("Tmin ray = Tmin kk", [
        piece(temp(airMin), minMonths ? "Nhiệt độ không khí thấp nhất vừa lấy" : `${from.climate}: Tmin không khí đã lưu`),
      ], `${temp(airMin)} °C`, "Nhiệt độ ray thấp nhất bằng nhiệt độ không khí thấp nhất."),
      ...(maxMonths
        ? [stacked("Tmax kk = max(T1 … T12)", [
          piece(maxMonths.map((value) => temp(value)).join("; "), `${from.climate}: Tmax không khí từng tháng`),
        ], `${temp(Math.max(...maxMonths))} °C`,
        row(term("Tmax kk = max(T1 … T12)")),
        row(...maxMonths.map((value, index) => term(temp(value), `tháng ${index + 1}`)), term(" → "), term(temp(Math.max(...maxMonths)), `tháng ${highestMonth}`)),
        `Lấy nhiệt độ không khí cao nhất trong 12 tháng, tháng ${highestMonth}.`)]
        : []),
      equation("Tmax ray = Tmax kk + 20", [
        piece(temp(airMax), maxMonths ? "Nhiệt độ không khí cao nhất vừa lấy" : `${from.climate}: Tmax không khí đã lưu`),
        piece(" + 20"),
      ], `${temp(input.maxRailTemperature)} °C`, "Nhiệt độ ray cao nhất bằng nhiệt độ không khí cao nhất cộng 20 °C."),
    ],
  });
  const sectionProps: WorkedItem = item({
    id: "section",
    label: "Mặt cắt ray và mác thép",
    display: `F = ${num(input.area, 1)} mm², [σ] = ${num(result.stressLimit)} MPa`,
    steps: [
      equation("F = diện tích mặt cắt đã chọn", [
        piece(num(input.area, 1), `${from.rail}: diện tích F, mm²`),
      ], `${num(input.area, 1)} mm²`, "Lấy diện tích ray đã lưu theo loại ray và độ mòn."),
      equation("Wđế = mô đun chống uốn đáy đã chọn", [
        piece(num(input.baseModulus, 1), `${from.rail}: Wđế, mm³`),
      ], `${num(input.baseModulus, 1)} mm³`, "Lấy mô đun chống uốn đáy đã lưu. Bước 6 dùng số này."),
      equation("Ix = mô men quán tính đứng đã chọn", [
        piece(num(input.ix, 1), `${from.rail}: Ix, mm⁴`),
      ], `${num(input.ix, 1)} mm⁴`, "Lấy Ix đã lưu. Bước 3 dùng số này để tính k."),
      equation("Iy = mô men quán tính ngang đã chọn", [
        piece(num(input.iy, 1), `${from.rail}: Iy, mm⁴`),
      ], `${num(input.iy, 1)} mm⁴`, "Lấy Iy đã lưu. Bước 8 dùng số này để tính [P]."),
      equation("E = mô đun đàn hồi đã chọn", [
        piece(num(input.steelModulus, 1), `${from.rail}: E, MPa`),
      ], `${num(input.steelModulus, 1)} MPa`, "Lấy E đã lưu. Các bước nhiệt dùng cùng số này."),
      equation("α = hệ số giãn nở đã chọn", [
        piece(num(input.expansion, 8), `${from.rail}: α, 1/°C`),
      ], `${num(input.expansion, 8)} 1/°C`, "Lấy α đã lưu, giữ đủ số có nghĩa."),
      ...allowable.steps!,
    ],
  });
  const foundation: WorkedItem = item({
    id: "foundation",
    label: "Độ cứng nền u và hệ số k",
    display: `u = ${num(result.foundation)} N/mm², k = ${num(result.k * 1000)} 1/m`,
    steps: moment.steps!.slice(0, 4),
  });
  const factors: WorkedItem = item({
    id: "factors",
    label: "Hệ số vận tốc α và hệ số siêu cao β",
    display: `α = ${num(result.alphaSpeed)}, β = ${num(result.betaLoad)}`,
    steps: dynamicMoment.steps!.slice(0, 2),
  });
  const staticMoment: WorkedItem = { ...moment, steps: moment.steps!.slice(4) };
  const bending: WorkedItem = { ...dynamicMoment, steps: dynamicMoment.steps!.slice(2) };

  return [
    {
      id: "step-1",
      title: "Bước 1 · Nhiệt độ ray",
      scope: "Tmin không khí là nhiệt độ thấp nhất, Tmax không khí là nhiệt độ cao nhất trong 12 tháng. Tmin ray bằng Tmin không khí. Tmax ray bằng Tmax không khí cộng 20 °C.",
      items: [climate],
    },
    {
      id: "step-2",
      title: "Bước 2 · Mặt cắt và mác thép",
      scope: "F, Wđế, Ix, Iy, E, α và [σ] đã lưu.",
      items: [sectionProps],
    },
    {
      id: "step-3",
      title: "Bước 3 · Nền đường",
      scope: "u = D/a, rồi k từ u, E và Ix.",
      items: [foundation],
    },
    {
      id: "step-4",
      title: "Bước 4 · Hệ số động",
      scope: "α theo tốc độ và sức kéo. β theo siêu cao.",
      items: [factors],
    },
    {
      id: "step-5",
      title: "Bước 5 · Nội lực",
      scope: "Pn, Pμ tại từng mặt cắt, rồi M₀ ở mô men lớn nhất.",
      diagram: { title: origin?.scheme || "Sơ đồ tải", wheels: input.wheels },
      items: [staticMoment],
      table: {
        caption: "Nội lực tại từng mặt cắt bánh. M₀ lấy ở dòng mô men lớn nhất.",
        headers: ["Vị trí (m)", "P động (kN)", "M tĩnh (kN·m)", "Độ lún (mm)", "Phản lực gối (kN)"],
        rows: result.sections.map((section) => [
          num(section.position),
          num(section.dynamicLoad),
          num(section.moment / 1e6),
          num(section.settlement),
          num(section.seatLoad),
        ]),
        forces: result.sections.map((section) => section.terms.map((term) => ({
          axle: num(term.position),
          pn: num(term.settlementTerm),
          pmu: num(term.momentTerm),
          sumPn: num(section.settlementSum),
          sumPmu: num(section.momentSum),
        }))),
        details: result.sections.map((section) => sectionLines(section, result.k, result.foundation, spacingMm, from.scheme)),
      },
    },
    {
      id: "step-6",
      title: "Bước 6 · Cường độ",
      scope: "Md từ M₀, α và β. σđế từ f, Md và Wđế.",
      items: [bending, baseStress],
    },
    {
      id: "step-7",
      title: "Bước 7 · Biên độ giảm nhiệt",
      scope: "[ΔTd] đưa sang bước 9.",
      items: [dropStrength],
    },
    {
      id: "step-8",
      title: "Bước 8 · Ổn định",
      scope: result.riseMethod === "min"
        ? "Hai cách tính [ΔTu]: B.0.3 = [P] / (2·E·α·F) và B.0.4. Nhiệt độ khóa dùng số nhỏ hơn."
        : result.riseMethod === "irregular"
          ? "[ΔTu] của B.0.4 đưa vào nhiệt độ khóa."
          : "[P] rồi [ΔTu] = [P] / (2·E·α·F) của B.0.3 đưa vào nhiệt độ khóa.",
      items: [
        ...(result.riseMethod !== "irregular" ? [uniformRise] : []),
        ...(result.riseMethod !== "uniform" ? [irregularRiseItem] : []),
      ],
    },
    {
      id: "step-9",
      title: "Bước 9 · Nhiệt độ khóa",
      scope: "Te theo 4.4.2-1. Tu = Te + biên độ, Td = Te − biên độ. ΔTu,max và ΔTd,max so với [ΔTu] và [ΔTd]. Khe đứt tính bằng mm so với giới hạn đã nhập.",
      items: [lockItem, strengthCheck, gapItem],
    },
  ];
}
