import { pointMean, validPoints } from "./temperature-points";
import { RAIL_ROWS } from "./track-data";
import {
  DEFAULT_STRESS_INPUT,
  getRailProfile,
  nextUnusedRailType,
  type StressInput,
} from "./stress-release";
import type { RailCell, RailReport, RailRow } from "../types/track";

export const TRACK_LAYOUT_STORAGE_KEY = "tp-track-layout-v2";
export const RAIL_SEGMENT_LENGTH_METRES = 500;
export const DEFAULT_NEW_RAIL_TEMPERATURE = 35;
export const MAX_EXTENSION_SEGMENTS = 100;

export interface TrackPlacement {
  startMetres?: number;
  endMetres?: number;
  id: string;
  symbolId: string;
  rowKey: string;
  startCellId: string;
  endCellId: string;
  label: string;
}

export interface LongRail {
  projectId?: string;
  startMetres?: number;
  endMetres?: number;
  releaseDate?: string;
  completedAt?: string;
  id: string;
  code: string;
  label: string;
  rowKey: string;
  startCellId: string;
  endCellId: string;
  params: StressInput;
  updatedAt: string;
}

/** Đoạn ray đã lắp xuống đường (mét) — vẽ nét đỏ thay cho nét đứt. */
export interface InstalledRange {
  from: number;
  to: number;
}

export interface TrackLayout {
  jointWeldLinks?: Record<string, string[]>;
  /** Đoạn đã lắp ray theo tuyến (khóa = tên tuyến, VD "TUYẾN THƯỢNG"). */
  installed?: Record<string, InstalledRange[]>;
  version: 1;
  rows: RailRow[];
  placements: TrackPlacement[];
  longRails: LongRail[];
}

export interface PlacementSpan {
  row: RailRow;
  startIndex: number;
  endIndex: number;
  startCell: RailCell;
  endCell: RailCell;
  startMetres: number;
  endMetres: number;
}

const LINE_RAIL_PREFIX: Array<[line: string, rail: string, prefix: string]> = [
  ["TUYẾN THƯỢNG", "Ray trái", "UT"],
  ["TUYẾN THƯỢNG", "Ray phải", "UP"],
  ["TUYẾN HẠ", "Ray trái", "DT"],
  ["TUYẾN HẠ", "Ray phải", "DP"],
];

export function railPrefixFromLabels(line: string, rail: string): string {
  return LINE_RAIL_PREFIX.find((item) => item[0] === line && item[1] === rail)?.[2] ?? "";
}

/** A rail's cell prefix stays stable as its extent grows. Empty rows use line/rail labels. */
export function railRowKey(row: RailRow): string {
  return row.cells[0]?.id.replace(/-\d+$/, "") || railPrefixFromLabels(row.line, row.rail);
}

/** Parse kilometre + metre chainage without accepting ambiguous invalid values. */
export function parseChainage(value: string): number | null {
  const match = /^(?:Km\s*)?(\d+)\+(\d{1,3}(?:[.,]\d+)?)$/i.exec(value.trim());
  if (!match) return null;
  const kilometres = Number(match[1]);
  const metres = Number(match[2].replace(",", "."));
  // Làm tròn mm để lý trình lẻ (4+012.307) so sánh/cộng không dính sai số số thực.
  const total = Math.round((kilometres * 1000 + metres) * 1000) / 1000;
  return metres < 1000 && Number.isFinite(total) && total <= Number.MAX_SAFE_INTEGER
    ? total
    : null;
}

export function formatChainage(metres: number): string {
  if (!Number.isFinite(metres) || metres < 0 || metres > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("Lý trình phải là số mét không âm.");
  }
  const [whole, fraction] = String(Number((metres % 1000).toFixed(3))).split(".");
  return `${Math.floor(metres / 1000)}+${whole.padStart(3, "0")}${fraction ? `.${fraction}` : ""}`;
}

export function createInitialTrackLayout(): TrackLayout {
  return {
    version: 1,
    rows: RAIL_ROWS.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell })) })),
    placements: [],
    longRails: [],
  };
}

/** Default 60R2 params for a new long rail spanning the selected cells. */
export function defaultLongRailParams(
  rows: RailRow[],
  span: Pick<LongRail, "rowKey" | "startCellId" | "endCellId" | "startMetres" | "endMetres">,
  railType?: string,
): StressInput {
  const placement = getPlacementSpan(rows, span);
  const type = railType || DEFAULT_STRESS_INPUT.railType;
  const base = paramsForRailType(type);
  if (!placement) return base;
  return {
    ...base,
    leftLength: placement.endMetres - placement.startMetres,
    rightLength: 0,
  };
}

/** True when two inclusive cell ranges on the same row share any cell. */
export function longRailsOverlap(
  rows: RailRow[],
  a: Pick<LongRail, "rowKey" | "startCellId" | "endCellId" | "startMetres" | "endMetres">,
  b: Pick<LongRail, "rowKey" | "startCellId" | "endCellId" | "startMetres" | "endMetres">,
): boolean {
  if (a.rowKey !== b.rowKey) return false;
  const spanA = getPlacementSpan(rows, a);
  const spanB = getPlacementSpan(rows, b);
  if (!spanA || !spanB) return false;
  return spanA.startMetres < spanB.endMetres && spanB.startMetres < spanA.endMetres;
}

/** Khóa dải ray của sơ đồ → mã Autolisp: Thượng trái TT · Thượng phải TP · Hạ trái HT · Hạ phải HP. */
const LONG_RAIL_CODE_PREFIX: Record<string, string> = { UT: "TT", UP: "TP", DT: "HT", DP: "HP" };

/**
 * Hiển thị mã thanh/LWR theo quy ước Autolisp (nội bộ vẫn UT/UP/DT/DP để khớp dữ liệu cũ).
 * VD UT-40 → TT-40, UP0001 → TP0001, DT-01 → HT-01, DP-01 → HP-01.
 */
export function displayRailCode(code: string): string {
  return code
    .replace(/^(UT|UP|DT|DP)(?=[-_]|\d|$)/i, (prefix) => LONG_RAIL_CODE_PREFIX[prefix.toUpperCase()] ?? prefix)
    // Mã lưu 4 chữ số (HT0001) nhưng hiển thị 3 chữ số (HT001) cho gọn — tuyến 100 km ≈ 800 thanh. ponytail: ≥1000 thanh/dải thì hiện 4 chữ số.
    .replace(/^([A-Z]{2})0(\d{3})$/, "$1$2")
    // Thanh chưa gán LWR có id kiểu HT-43 → HT043 (3 chữ số như các thanh khác).
    .replace(/^([A-Z]{2})-(\d{1,3})$/, (_, p, n) => p + n.padStart(3, "0"));
}

/** Nhãn dải ray cho báo cáo/sơ đồ: mã Autolisp + tên, VD "TT · Thượng trái". */
export function railDisplayLabel(line: string, rail: string): string {
  const code = LONG_RAIL_CODE_PREFIX[railPrefixFromLabels(line, rail)];
  if (!code) return rail;
  return `${code} · ${/hạ/i.test(line) ? "Hạ" : "Thượng"} ${/phải/i.test(rail) ? "phải" : "trái"}`;
}

/**
 * Mã thanh ray dài: TT/TP/HT/HP + số 4 chữ số, chạy liên tục từ 1 theo từng dải ray (VD TT0001, TT0002…).
 * Không rõ dải ray thì giữ dạng cũ LWRnn.
 */
export function nextLongRailCode(longRails: LongRail[], rowKey?: string): string {
  const prefix = rowKey ? LONG_RAIL_CODE_PREFIX[rowKey] : undefined;
  if (prefix) {
    const pattern = new RegExp(`^${prefix}(\\d+)$`, "i");
    const used = longRails
      .map((item) => Number(pattern.exec(item.code.trim())?.[1]))
      .filter((n) => Number.isSafeInteger(n) && n > 0);
    return `${prefix}${String((used.length ? Math.max(...used) : 0) + 1).padStart(4, "0")}`;
  }
  const numbers = longRails
    .map((item) => Number(/^LWR(\d+)$/i.exec(item.code.trim())?.[1]))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
  return `LWR${String(next).padStart(2, "0")}`;
}

/**
 * Đánh số lại mọi đoạn LWR theo TT/TP/HT/HP + 4 chữ số, chạy 1→n riêng từng dải ray
 * theo trình tự thi công (lý trình đầu tăng dần). Nhãn chỉ đổi khi đang trùng mã cũ.
 */
export function renumberLongRails(rows: RailRow[], longRails: LongRail[], now = new Date().toISOString()): LongRail[] {
  const next = new Map<string, LongRail>();
  const byRow = new Map<string, LongRail[]>();
  for (const rail of longRails) byRow.set(rail.rowKey, [...(byRow.get(rail.rowKey) ?? []), rail]);
  for (const [rowKey, group] of byRow) {
    const prefix = LONG_RAIL_CODE_PREFIX[rowKey];
    if (!prefix) continue;
    const startOf = (rail: LongRail) =>
      (getPlacementSpan(rows, rail) ?? visibleLongRailSpan(rows, rail))?.startMetres ?? rail.startMetres ?? 0;
    group
      .sort((a, b) => startOf(a) - startOf(b) || a.id.localeCompare(b.id))
      .forEach((rail, index) => {
        const code = `${prefix}${String(index + 1).padStart(4, "0")}`;
        if (code === rail.code) return;
        next.set(rail.id, { ...rail, code, label: !rail.label || rail.label === rail.code ? code : rail.label, updatedAt: now });
      });
  }
  return longRails.map((rail) => next.get(rail.id) ?? rail);
}

function cellRange(cell: RailCell): { from: number; to: number } | null {
  const from = parseChainage(cell.from);
  const to = parseChainage(cell.to);
  return from !== null && to !== null && to > from ? { from, to } : null;
}

function nextCellNumber(row: RailRow): number {
  const numbers = row.cells.map((cell) => Number(/-(\d+)$/.exec(cell.id)?.[1]));
  return (numbers.filter((n) => Number.isSafeInteger(n)).length ? Math.max(...numbers.filter((n) => Number.isSafeInteger(n))) : 0) + 1;
}

/** Bảo đảm dải ray phủ lý trình đầu–cuối; trả về ô bắt đầu/kết thúc để đánh dấu sơ đồ. */
export function ensureRowSpan(
  rows: RailRow[],
  rowKey: string,
  startMetres: number,
  endMetres: number,
): { rows: RailRow[]; startCellId: string; endCellId: string } {
  if (!Number.isFinite(startMetres) || !Number.isFinite(endMetres) || endMetres <= startMetres) {
    throw new RangeError("Lý trình cuối phải lớn hơn lý trình đầu.");
  }
  const next = rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell })) }));
  const row = next.find((item) => railRowKey(item) === rowKey);
  if (!row) throw new RangeError("Không tìm thấy dải ray.");
  const prefix = railRowKey(row);

  if (row.cells.length === 0) {
    const cell: RailCell = {
      id: `${prefix}-01`,
      from: formatChainage(startMetres),
      to: formatChainage(endMetres),
      temp: DEFAULT_NEW_RAIL_TEMPERATURE,
    };
    row.cells.push(cell);
    return { rows: next, startCellId: cell.id, endCellId: cell.id };
  }

  const first = cellRange(row.cells[0]);
  if (first && startMetres < first.from) {
    row.cells[0].from = formatChainage(startMetres);
  }
  const last = row.cells[row.cells.length - 1];
  const lastRange = cellRange(last);
  if (lastRange && endMetres > lastRange.to) {
    row.cells.push({
      id: `${prefix}-${String(nextCellNumber(row)).padStart(2, "0")}`,
      from: formatChainage(lastRange.to),
      to: formatChainage(endMetres),
      temp: DEFAULT_NEW_RAIL_TEMPERATURE,
    });
  }

  const startIndex = row.cells.findIndex((cell) => {
    const range = cellRange(cell);
    return range !== null && range.from <= startMetres && startMetres < range.to;
  });
  const endIndex = row.cells.findIndex((cell) => {
    const range = cellRange(cell);
    return range !== null && range.from < endMetres && endMetres <= range.to;
  });
  if (startIndex < 0 || endIndex < startIndex) {
    throw new RangeError("Không phủ được đoạn lý trình đã nhập trên dải ray này.");
  }
  return { rows: next, startCellId: row.cells[startIndex].id, endCellId: row.cells[endIndex].id };
}

export function paramsForRailType(railType: string, base: StressInput = DEFAULT_STRESS_INPUT): StressInput {
  const profile = getRailProfile(railType);
  if (!profile) return { ...base, railType };
  return { ...base, railType: profile.id, area: profile.area, modulus: profile.modulus, alpha: profile.alpha };
}

export function defaultRailTypeForNewLongRail(longRails: LongRail[]): string {
  return nextUnusedRailType(longRails.map((item) => item.params.railType));
}

/** Inclusive cell selection: the span ends at the end of the last selected cell. */
export function getPlacementSpan(
  rows: RailRow[],
  placement: Pick<TrackPlacement, "rowKey" | "startCellId" | "endCellId" | "startMetres" | "endMetres">,
): PlacementSpan | null {
  const row = rows.find((item) => railRowKey(item) === placement.rowKey);
  if (!row) return null;
  const exact = placement.startMetres !== undefined || placement.endMetres !== undefined;
  if (exact && (!Number.isFinite(placement.startMetres) || !Number.isFinite(placement.endMetres)
    || placement.startMetres! < 0 || placement.endMetres! <= placement.startMetres!)) return null;
  const startIndex = row.cells.findIndex((cell) => exact
    ? (parseChainage(cell.from) ?? Infinity) <= placement.startMetres! && placement.startMetres! < (parseChainage(cell.to) ?? -Infinity)
    : cell.id === placement.startCellId);
  const endIndex = row.cells.findIndex((cell) => exact
    ? (parseChainage(cell.from) ?? Infinity) < placement.endMetres! && placement.endMetres! <= (parseChainage(cell.to) ?? -Infinity)
    : cell.id === placement.endCellId);
  if (startIndex < 0 || endIndex < startIndex) return null;
  const startCell = row.cells[startIndex];
  const endCell = row.cells[endIndex];
  const startMetres = placement.startMetres ?? parseChainage(startCell.from);
  const endMetres = placement.endMetres ?? parseChainage(endCell.to);
  if (startMetres === null || endMetres === null || endMetres <= startMetres) return null;
  return { row, startIndex, endIndex, startCell, endCell, startMetres, endMetres };
}

export function compareLongRailDisplay(a: LongRail, b: LongRail, selectedId?: string | null, spanA = 0, spanB = 0) {
  if (selectedId) {
    if (a.id === selectedId) return -1;
    if (b.id === selectedId) return 1;
  }
  if (spanA !== spanB) return spanB - spanA;
  return (b.updatedAt ? Date.parse(b.updatedAt) : 0) - (a.updatedAt ? Date.parse(a.updatedAt) : 0);
}

export function coveringLongRail<T extends { rail: LongRail; span: PlacementSpan }>(
  items: T[],
  from: number,
  to: number,
  selectedId?: string | null,
): T | undefined {
  // Bỏ qua chồng lấn sát mép (sai lệch lý trình vài dm giữa LWR 500 m và thanh thực tế) để thanh kế tiếp không bị gán nhầm mã LWR.
  const tolerance = Math.min(1, Math.max(0, to - from) * 0.1);
  const hits = items.filter(({ span }) => Math.min(to, span.endMetres) - Math.max(from, span.startMetres) > tolerance);
  if (!hits.length) return undefined;
  return [...hits].sort((a, b) => compareLongRailDisplay(
    a.rail,
    b.rail,
    selectedId,
    a.span.endMetres - a.span.startMetres,
    b.span.endMetres - b.span.startMetres,
  ))[0];
}

export function visibleLongRailSpan(rows: RailRow[], rail: Pick<LongRail, "rowKey" | "startCellId" | "endCellId" | "startMetres" | "endMetres">): PlacementSpan | null {
  const exact = getPlacementSpan(rows, rail);
  if (exact) return exact;
  const row = rows.find((item) => railRowKey(item) === rail.rowKey);
  if (!row?.cells.length) return null;
  const rowStart = parseChainage(row.cells[0].from) ?? 0;
  const rowEnd = parseChainage(row.cells[row.cells.length - 1].to);
  if (rowEnd === null) return null;
  const start = Number.isFinite(rail.startMetres) ? Math.max(rowStart, rail.startMetres as number) : rowStart;
  const end = Number.isFinite(rail.endMetres) ? Math.min(rowEnd, rail.endMetres as number) : rowEnd;
  if (!(end > start)) return null;
  return getPlacementSpan(rows, { ...rail, startMetres: start, endMetres: end });
}

/** Khớp màu/nhãn “Giải toả” trên sơ đồ: completedAt hoặc mọi thanh ngắn trong đoạn đã released. */
export function isLongRailReleased(rows: RailRow[], rail: LongRail): boolean {
  if (rail.completedAt) return true;
  const span = getPlacementSpan(rows, rail) ?? visibleLongRailSpan(rows, rail);
  if (!span) return false;
  const covered = span.row.cells.filter((cell) => {
    const from = parseChainage(cell.from);
    const to = parseChainage(cell.to);
    if (from === null || to === null) return false;
    if (!(from < span.endMetres && to > span.startMetres)) return false;
    return Boolean(cell.placed || cell.released);
  });
  return covered.length > 0 && covered.every((cell) => Boolean(cell.released));
}

/** Đồng bộ completedAt của đoạn LWR theo trạng thái Đạt của thanh ngắn trên sơ đồ. */
export function syncLongRailCompletedAt(layout: TrackLayout, now = new Date().toISOString()): TrackLayout {
  let changed = false;
  const longRails = layout.longRails.map((rail) => {
    const done = isLongRailReleased(layout.rows, { ...rail, completedAt: undefined });
    if (done && !rail.completedAt) {
      changed = true;
      return { ...rail, completedAt: now, updatedAt: now };
    }
    if (!done && rail.completedAt) {
      changed = true;
      return { ...rail, completedAt: undefined, updatedAt: now };
    }
    return rail;
  });
  return changed ? { ...layout, longRails } : layout;
}

/**
 * Đếm khớp sơ đồ / nút Đạt bên dưới:
 * - Mỗi đoạn LWR đã giải toả (completedAt hoặc mọi thanh trong đoạn đã Đạt)
 * - Cộng thêm thanh ngắn đã Đạt nhưng chưa gắn đoạn LWR (chip Giải toả trần)
 */
export function countReleasedLwrSegments(rows: RailRow[], longRails: LongRail[]): number {
  const releasedRails = longRails.filter((rail) => isLongRailReleased(rows, rail)).length;
  const coveredCellIds = new Set<string>();
  for (const rail of longRails) {
    const span = getPlacementSpan(rows, rail) ?? visibleLongRailSpan(rows, rail);
    if (!span) continue;
    for (const cell of span.row.cells) {
      const from = parseChainage(cell.from);
      const to = parseChainage(cell.to);
      if (from === null || to === null) continue;
      if (from < span.endMetres && to > span.startMetres) coveredCellIds.add(cell.id);
    }
  }
  let bareReleased = 0;
  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.released && !coveredCellIds.has(cell.id)) bareReleased += 1;
    }
  }
  return releasedRails + bareReleased;
}

/** Số thanh ngắn nằm trong đoạn LWR, theo từng dải ray. */
export function placedShortRailsPerRow(rows: RailRow[], longRails: LongRail[]): number[] {
  return rows.map((row) => {
    const items = longRails
      .filter((rail) => rail.rowKey === railRowKey(row))
      .flatMap((rail) => { const span = getPlacementSpan(rows, rail) ?? visibleLongRailSpan(rows, rail); return span ? [{ rail, span }] : []; });
    return row.cells.filter((cell) => {
      const from = parseChainage(cell.from);
      const to = parseChainage(cell.to);
      return from !== null && to !== null && coveringLongRail(items, from, to) !== undefined;
    }).length;
  });
}

/** Trên sơ đồ, thanh đã đặt có màu xám cho đến khi được giải toả. */
export function countUnreleasedPlacedRails(rows: RailRow[], longRails: LongRail[], selectedId?: string | null): number {
  let count = 0;
  for (const row of rows) {
    const items = longRails.flatMap((rail) => {
      if (rail.rowKey !== railRowKey(row)) return [];
      const span = visibleLongRailSpan(rows, rail);
      return span ? [{ rail, span }] : [];
    });
    for (const cell of row.cells) {
      if (!cell.placed || cell.released) continue;
      const from = parseChainage(cell.from) ?? 0;
      const to = parseChainage(cell.to) ?? 0;
      if (!coveringLongRail(items, from, to, selectedId)?.rail.completedAt) count += 1;
    }
  }
  return count;
}

export function trackExtent(rows: RailRow[]): { startMetres: number; endMetres: number } {
  const starts = rows.flatMap((row) => {
    const value = row.cells[0] ? parseChainage(row.cells[0].from) : null;
    return value === null ? [] : [value];
  });
  const ends = rows.flatMap((row) => {
    const last = row.cells[row.cells.length - 1];
    const value = last ? parseChainage(last.to) : null;
    return value === null ? [] : [value];
  });
  return {
    startMetres: starts.length ? Math.min(...starts) : 0,
    endMetres: ends.length ? Math.max(...ends) : 0,
  };
}

export function trackDiagramExtent(rows: RailRow[], installed: TrackLayout["installed"]) {
  const extent = trackExtent(rows);
  const hasPlannedSpan = extent.endMetres > extent.startMetres;
  let startMetres = hasPlannedSpan ? extent.startMetres : Infinity;
  let endMetres = extent.endMetres;
  for (const line of trackLineNames(rows)) {
    for (const range of installed?.[line] ?? []) {
      startMetres = Math.min(startMetres, range.from);
      endMetres = Math.max(endMetres, range.to);
    }
  }
  return { startMetres: Number.isFinite(startMetres) ? startMetres : 0, endMetres };
}

/** Phạm vi lý trình của một tuyến (Thượng hoặc Hạ) — hai ray trái/phải cùng tuyến. */
export function lineTrackExtent(rows: RailRow[], line: string): { startMetres: number; endMetres: number } {
  return trackExtent(rows.filter((row) => row.line === line));
}

export function trackLineNames(rows: RailRow[]): string[] {
  return Array.from(new Map(rows.map((row) => [row.line, row.line])).keys());
}

export function rowKeysForLine(rows: RailRow[], line: string): Set<string> {
  return new Set(rows.filter((row) => row.line === line).map((row) => railRowKey(row)));
}

/** Cắt đoạn ray đã lắp còn giao với cửa sổ in — nét đỏ trên bản in. */
function clipInstalledRanges(
  installed: Record<string, InstalledRange[]> | undefined,
  startMetres: number,
  endMetres: number,
): Record<string, InstalledRange[]> | undefined {
  if (!installed) return undefined;
  const next: Record<string, InstalledRange[]> = {};
  for (const [line, ranges] of Object.entries(installed)) {
    const clipped: InstalledRange[] = [];
    for (const range of ranges) {
      const from = Math.max(range.from, startMetres);
      const to = Math.min(range.to, endMetres);
      if (to > from) clipped.push({ from, to });
    }
    if (clipped.length) next[line] = clipped;
  }
  return Object.keys(next).length ? next : undefined;
}

/** Cắt sơ đồ theo đoạn Km để in — giữ thanh/công trình/LWR và nét đỏ lắp ray giao với [start, end]. */
export function sliceLayoutForPrint(layout: TrackLayout, startMetres: number, endMetres: number): TrackLayout {
  if (!(endMetres > startMetres)) {
    throw new RangeError("Lý trình in: cuối phải lớn hơn đầu.");
  }
  const rows = layout.rows.map((row) => ({
    ...row,
    cells: row.cells.filter((cell) => {
      const from = parseChainage(cell.from);
      const to = parseChainage(cell.to);
      return from !== null && to !== null && from < endMetres && to > startMetres;
    }),
  }));
  const longRails = layout.longRails.filter((rail) => {
    const span = getPlacementSpan(layout.rows, rail) ?? visibleLongRailSpan(layout.rows, rail);
    return Boolean(span && span.startMetres < endMetres && span.endMetres > startMetres);
  });
  const placements = layout.placements.filter((placement) => {
    const span = getPlacementSpan(layout.rows, placement);
    return Boolean(span && span.startMetres < endMetres && span.endMetres > startMetres);
  });
  return {
    ...layout,
    rows,
    longRails,
    placements,
    installed: clipInstalledRanges(layout.installed, startMetres, endMetres),
  };
}

/** Extend rails; pass `line` to only extend Thượng or Hạ (cả hai ray của tuyến đó).
 *  Empty rows start at Km 0+000. */
export function extendRailRows(rows: RailRow[], count: number, line?: string): RailRow[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_EXTENSION_SEGMENTS) {
    throw new RangeError(`Số thanh ghép thêm phải từ 1 đến ${MAX_EXTENSION_SEGMENTS}.`);
  }
  return rows.map((row) => {
    if (line && row.line !== line) return row;
    const last = row.cells[row.cells.length - 1];
    const lastMetres = last ? parseChainage(last.to) : 0;
    const prefix = railRowKey(row);
    const numbers = row.cells.map((cell) => Number(/-(\d+)$/.exec(cell.id)?.[1]));
    if (lastMetres === null || !prefix || numbers.some((number) => !Number.isSafeInteger(number))) {
      throw new RangeError("Dữ liệu thanh ray không hợp lệ để ghép thêm.");
    }
    const lastNumber = numbers.length ? Math.max(...numbers) : 0;
    if (!Number.isSafeInteger(lastNumber + count)
      || !Number.isFinite(lastMetres + count * RAIL_SEGMENT_LENGTH_METRES)) {
      throw new RangeError("Lý trình hoặc mã thanh ray vượt giới hạn số.");
    }
    const additions = Array.from({ length: count }, (_, index): RailCell => {
      const from = lastMetres + index * RAIL_SEGMENT_LENGTH_METRES;
      return {
        id: `${prefix}-${String(lastNumber + index + 1).padStart(2, "0")}`,
        from: formatChainage(from),
        to: formatChainage(from + RAIL_SEGMENT_LENGTH_METRES),
        temp: DEFAULT_NEW_RAIL_TEMPERATURE,
      };
    });
    return { ...row, cells: [...row.cells, ...additions] };
  });
}

export type PlaceShortRailTemps = {
  temperaturePoints?: RailCell["temperaturePoints"];
  leftTemp?: number;
  midTemp?: number;
  rightTemp?: number;
};

function shortRailTemps(temps?: PlaceShortRailTemps): Pick<RailCell, "temp" | "leftTemp" | "rightTemp" | "midTemp" | "temperaturePoints"> {
  const left = Number.isFinite(temps?.leftTemp) ? (temps!.leftTemp as number) : DEFAULT_NEW_RAIL_TEMPERATURE;
  const right = Number.isFinite(temps?.rightTemp) ? (temps!.rightTemp as number) : DEFAULT_NEW_RAIL_TEMPERATURE;
  const mid = Number.isFinite(temps?.midTemp) ? (temps!.midTemp as number) : undefined;
  return { temperaturePoints: temps?.temperaturePoints, leftTemp: left, rightTemp: right, ...(mid !== undefined ? { midTemp: mid } : {}), temp: pointMean(temps?.temperaturePoints) ?? lockTempFromSides(left, right, mid) };
}

/** Place a short rail at an exact chainage span. Width on the map follows metres. */
export function placeShortRailSpan(
  rows: RailRow[],
  rowKey: string,
  startMetres: number,
  endMetres: number,
  temps?: PlaceShortRailTemps,
): { rows: RailRow[]; cellId: string } {
  if (!Number.isFinite(startMetres) || !Number.isFinite(endMetres) || startMetres < 0 || endMetres <= startMetres) {
    throw new RangeError("Nhập lý trình đầu/cuối hợp lệ, cuối lớn hơn đầu.");
  }
  const next = rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell })) }));
  const row = next.find((item) => railRowKey(item) === rowKey);
  if (!row) throw new RangeError("Không tìm thấy dải ray.");
  const prefix = railRowKey(row);
  let nextNum = nextCellNumber(row);
  const allocId = () => {
    const id = `${prefix}-${String(nextNum).padStart(2, "0")}`;
    nextNum += 1;
    return id;
  };
  const tempsPayload = shortRailTemps(temps);

  for (const cell of row.cells) {
    if (!cell.placed && !cell.released) continue;
    const range = cellRange(cell);
    if (range && startMetres < range.to && endMetres > range.from) {
      throw new RangeError(`Đoạn Km ${formatChainage(startMetres)} – ${formatChainage(endMetres)} chồng lên thanh ${cell.id} đã rải.`);
    }
  }

  if (row.cells.length === 0) {
    const cell: RailCell = {
      id: `${prefix}-01`,
      from: formatChainage(startMetres),
      to: formatChainage(endMetres),
      ...tempsPayload,
      placed: true,
    };
    row.cells.push(cell);
    return { rows: next, cellId: cell.id };
  }

  const first = cellRange(row.cells[0]);
  if (first && startMetres < first.from) {
    if (row.cells[0].placed || row.cells[0].released) {
      throw new RangeError("Không đặt trước thanh đã rải trên dải này.");
    }
    row.cells[0].from = formatChainage(startMetres);
  }
  const last = row.cells[row.cells.length - 1];
  const lastRange = cellRange(last);
  if (lastRange && endMetres > lastRange.to) {
    if (!last.placed && !last.released) {
      last.to = formatChainage(endMetres);
    } else {
      row.cells.push({
        id: allocId(),
        from: formatChainage(lastRange.to),
        to: formatChainage(endMetres),
        temp: DEFAULT_NEW_RAIL_TEMPERATURE,
      });
    }
  }

  const rebuilt: RailCell[] = [];
  for (const cell of row.cells) {
    const range = cellRange(cell);
    if (!range) continue;
    const work = Boolean(cell.placed || cell.released);
    if (work || range.to <= startMetres || range.from >= endMetres) {
      rebuilt.push(cell);
      continue;
    }
    if (range.from < startMetres) {
      rebuilt.push({ ...cell, to: formatChainage(startMetres) });
    }
    if (range.to > endMetres) {
      rebuilt.push({
        ...cell,
        id: range.from < startMetres ? allocId() : cell.id,
        from: formatChainage(endMetres),
      });
    }
  }
  const placed: RailCell = {
    id: allocId(),
    from: formatChainage(startMetres),
    to: formatChainage(endMetres),
    ...tempsPayload,
    placed: true,
  };
  const insertAt = rebuilt.findIndex((cell) => (cellRange(cell)?.from ?? Infinity) >= endMetres);
  if (insertAt < 0) rebuilt.push(placed);
  else rebuilt.splice(insertAt, 0, placed);
  row.cells = rebuilt;
  return { rows: next, cellId: placed.id };
}

/**
 * Lắp / đánh dấu thanh ngắn theo nguyên lý tuyến: cùng lúc cả 2 ray trái+phải của tuyến.
 * Chỉ cần tuyến + lý trình — không lắp từng ray đơn lẻ.
 */
export function placeShortRailSpanOnLine(
  rows: RailRow[],
  line: string,
  startMetres: number,
  endMetres: number,
  temps?: PlaceShortRailTemps,
): { rows: RailRow[]; cellIds: string[] } {
  const keys = [...rowKeysForLine(rows, line)];
  if (!keys.length) throw new RangeError(`Không tìm thấy tuyến ${line}.`);
  let next = rows;
  const cellIds: string[] = [];
  for (const key of keys) {
    const placed = placeShortRailSpan(next, key, startMetres, endMetres, temps);
    next = placed.rows;
    cellIds.push(placed.cellId);
  }
  return { rows: next, cellIds };
}

/** Place the next hidden short rail on one row. Does not lengthen the planned line. */
export function placeNextShortRail(rows: RailRow[], rowKey: string): RailRow[] {
  const target = rows.find((row) => railRowKey(row) === rowKey);
  if (!target) {
    throw new RangeError("Không tìm thấy dải ray.");
  }
  const nextIndex = target.cells.findIndex((cell) => !cell.released && !cell.placed);
  if (nextIndex >= 0) {
    return rows.map((row) => {
      if (railRowKey(row) !== rowKey) return row;
      return {
        ...row,
        cells: row.cells.map((cell, index) => (index === nextIndex ? { ...cell, placed: true } : cell)),
      };
    });
  }
  const extent = trackExtent(rows);
  const last = target.cells[target.cells.length - 1];
  const lastEnd = last ? parseChainage(last.to) : extent.startMetres;
  if (lastEnd === null || lastEnd >= extent.endMetres) {
    throw new RangeError("Hết thanh trên dải này. Dùng Rải tuyến hoặc Ghép thêm thanh nếu cần kéo dài tuyến.");
  }
  const numbers = target.cells.map((cell) => Number(/-(\d+)$/.exec(cell.id)?.[1]));
  const lastNumber = numbers.length ? Math.max(...numbers.filter((n) => Number.isSafeInteger(n))) : 0;
  const addition: RailCell = {
    id: `${rowKey}-${String(lastNumber + 1).padStart(2, "0")}`,
    from: formatChainage(lastEnd),
    to: formatChainage(Math.min(extent.endMetres, lastEnd + RAIL_SEGMENT_LENGTH_METRES)),
    temp: DEFAULT_NEW_RAIL_TEMPERATURE,
    placed: true,
  };
  return rows.map((row) => {
    if (railRowKey(row) !== rowKey) return row;
    return { ...row, cells: [...row.cells, addition] };
  });
}

/** Gỡ thanh ngắn khỏi sơ đồ (kể cả đã giải toả / Đạt). */
export function removeShortRail(rows: RailRow[], cellId: string): RailRow[] {
  const row = rows.find((item) => item.cells.some((cell) => cell.id === cellId));
  if (!row) throw new RangeError("Không tìm thấy thanh ray.");
  const cell = row.cells.find((item) => item.id === cellId);
  if (!cell) throw new RangeError("Không tìm thấy thanh ray.");
  if (!cell.placed && !cell.released) {
    throw new RangeError("Thanh này chưa rải trên sơ đồ.");
  }
  return rows.map((item) => {
    if (!item.cells.some((entry) => entry.id === cellId)) return item;
    return {
      ...item,
      cells: item.cells.map((entry) => {
        if (entry.id !== cellId) return entry;
        const { placed: _placed, released: _released, ...rest } = entry;
        return rest;
      }),
    };
  });
}

export type RailCellPatch = {
  from?: string;
  to?: string;
  lengthMetres?: number;
  /** Lượng điều chỉnh chiều dài (m, +/−); 0 để xoá. */
  lengthAdjust?: number;
  /** Ghi đè T khóa trực tiếp (hiếm); ưu tiên leftTemp/rightTemp → temp = trung bình. */
  temp?: number;
  leftTemp?: number;
  /** Nhiệt độ ray ở giữa; null để bỏ điểm đo giữa (quay về trung bình 2 điểm). */
  temperaturePoints?: import("../lib/temperature-points").TemperaturePoint[];
  midTemp?: number | null;
  rightTemp?: number;
  released?: boolean;
  /** Bảng báo cáo chuyển vị M/E; null để xóa. */
  report?: RailReport | null;
  /** Bảng tính giải toả ứng suất của thanh; null để xóa. */
  stress?: StressInput | null;
};

/** Bảng tính giải toả của thanh: chỉ giữ số hữu hạn / chuỗi / boolean (đọc từ JSON hoặc từ form). */
export function sanitizeStress(value: unknown): StressInput | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === "number" ? Number.isFinite(v) : typeof v === "boolean" || (typeof v === "string" && v.length <= 200)) out[key] = v;
  }
  return Object.keys(out).length ? (out as unknown as StressInput) : undefined;
}

/** Làm sạch dữ liệu báo cáo đọc từ JSON: bỏ dòng trống, giới hạn độ dài chuỗi. */
export function sanitizeRailReport(value: unknown): RailReport | undefined {
  if (!isRecord(value) || !Array.isArray(value.rows)) return undefined;
  const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
  const rows = value.rows.flatMap((raw) => {
    if (!isRecord(raw)) return [];
    const row = { temp: text(raw.temp), mActual: text(raw.mActual), eActual: text(raw.eActual), note: text(raw.note), measuredAt: text(raw.measuredAt), airTemp: text(raw.airTemp) };
    return row.temp || row.mActual || row.eActual || row.note || row.measuredAt || row.airTemp ? [row] : [];
  }).slice(0, 200);
  return rows.length ? { rows } : undefined;
}

/** Chênh lý trình đầu–cuối của thanh (hình học trên tuyến), chưa tính lượng điều chỉnh. */
export function railCellSpanMetres(cell: RailCell): number | null {
  const from = parseChainage(cell.from);
  const to = parseChainage(cell.to);
  if (from === null || to === null) return null;
  return Math.round((to - from) * 1000) / 1000;
}

/** Chiều dài ray = lý trình cuối − lý trình đầu + lượng điều chỉnh (+/−). */
export function railCellLengthMetres(cell: RailCell): number | null {
  const span = railCellSpanMetres(cell);
  if (span === null) return null;
  return Math.round((span + (Number.isFinite(cell.lengthAdjust) ? (cell.lengthAdjust as number) : 0)) * 1000) / 1000;
}

/** T khóa = (T trái + T giữa + T phải) / 3; chưa đo điểm giữa thì (T trái + T phải) / 2. */
export function lockTempFromSides(leftTemp: number, rightTemp: number, midTemp?: number): number {
  if (!Number.isFinite(leftTemp) || !Number.isFinite(rightTemp) || (midTemp !== undefined && !Number.isFinite(midTemp))) {
    throw new RangeError("Nhiệt độ ray trái/giữa/phải phải là số hữu hạn.");
  }
  const sum = midTemp === undefined ? (leftTemp + rightTemp) / 2 : (leftTemp + midTemp + rightTemp) / 3;
  return Math.round(sum * 1000) / 1000;
}

/** T khóa dùng tô màu / nhãn: ưu tiên trung bình hai bên nếu đã nhập. */
export function railCellLockTemp(cell: Pick<RailCell, "temp" | "leftTemp" | "rightTemp" | "midTemp" | "temperaturePoints">): number {
  const mean = pointMean(cell.temperaturePoints);
  if (mean !== undefined) return mean;
  if (Number.isFinite(cell.leftTemp) && Number.isFinite(cell.rightTemp)) {
    return lockTempFromSides(cell.leftTemp as number, cell.rightTemp as number, Number.isFinite(cell.midTemp) ? cell.midTemp : undefined);
  }
  return cell.temp;
}

function applySideTemps(cell: RailCell, leftTemp: number, rightTemp: number, midTemp?: number) {
  cell.leftTemp = leftTemp;
  cell.rightTemp = rightTemp;
  if (midTemp === undefined) delete cell.midTemp; else cell.midTemp = midTemp;
  cell.temp = lockTempFromSides(leftTemp, rightTemp, midTemp);
}

/** Update one cell's chainage/length/temp. Later cells keep their length and slide. */
export function updateRailCell(rows: RailRow[], cellId: string, patch: RailCellPatch): RailRow[] {
  const next = rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell })) }));
  const row = next.find((item) => item.cells.some((cell) => cell.id === cellId));
  if (!row) throw new RangeError("Không tìm thấy thanh ray.");
  const index = row.cells.findIndex((cell) => cell.id === cellId);
  const cell = row.cells[index];

  const hasSideTemps = patch.leftTemp !== undefined || patch.rightTemp !== undefined || patch.midTemp !== undefined;
  if (hasSideTemps) {
    const left = patch.leftTemp !== undefined ? patch.leftTemp : (cell.leftTemp ?? cell.temp);
    const right = patch.rightTemp !== undefined ? patch.rightTemp : (cell.rightTemp ?? cell.temp);
    const mid = patch.midTemp === undefined ? cell.midTemp : (patch.midTemp ?? undefined);
    if (!Number.isFinite(left) || !Number.isFinite(right) || (mid !== undefined && !Number.isFinite(mid))) {
      throw new RangeError("Nhiệt độ ray trái/giữa/phải phải là số hữu hạn.");
    }
    applySideTemps(cell, left, right, mid);
  } else if (patch.temp !== undefined) {
    if (!Number.isFinite(patch.temp)) throw new RangeError("Nhiệt độ khóa phải là số hữu hạn.");
    cell.temp = patch.temp;
    // Đồng bộ hai bên nếu chưa đo riêng — giữ T khóa = T nhập.
    if (cell.leftTemp === undefined && cell.rightTemp === undefined) {
      cell.leftTemp = patch.temp;
      cell.rightTemp = patch.temp;
    }
  }
  if (patch.temperaturePoints) cell.temperaturePoints = patch.temperaturePoints;
  const measuredMean = pointMean(cell.temperaturePoints);
  if (measuredMean !== undefined) cell.temp = measuredMean;
  if (patch.released !== undefined) {
    if (patch.released) cell.released = true;
    else delete cell.released;
  }
  if (patch.lengthAdjust !== undefined) {
    if (!Number.isFinite(patch.lengthAdjust) || Math.abs(patch.lengthAdjust) > 1000) {
      throw new RangeError("Lượng điều chỉnh phải là số mét trong khoảng ±1000.");
    }
    const adjust = Math.round(patch.lengthAdjust * 1000) / 1000;
    if (adjust === 0) delete cell.lengthAdjust;
    else cell.lengthAdjust = adjust;
  }
  if (patch.report !== undefined) {
    const report = sanitizeRailReport(patch.report);
    if (report) cell.report = report;
    else delete cell.report;
  }
  if (patch.stress !== undefined) {
    const stress = sanitizeStress(patch.stress);
    if (stress) cell.stress = stress;
    else delete cell.stress;
  }

  const hasGeometry = patch.from !== undefined || patch.to !== undefined || patch.lengthMetres !== undefined;
  if (!hasGeometry) {
    if (patch.temperaturePoints === undefined && patch.temp === undefined && !hasSideTemps && patch.released === undefined && patch.report === undefined && patch.stress === undefined && patch.lengthAdjust === undefined) {
      throw new RangeError("Không có thông số để cập nhật.");
    }
    return next;
  }

  const currentFrom = parseChainage(cell.from);
  const currentTo = parseChainage(cell.to);
  if (currentFrom === null || currentTo === null) {
    throw new RangeError("Lý trình hiện tại không hợp lệ.");
  }

  let newFrom = currentFrom;
  if (patch.from !== undefined) {
    const parsed = parseChainage(patch.from);
    if (parsed === null || !Number.isFinite(parsed)) {
      throw new RangeError("Lý trình đầu không hợp lệ. Dùng dạng 0+000 hoặc 0+012.307.");
    }
    newFrom = parsed;
  }

  let newTo: number;
  if (patch.lengthMetres !== undefined) {
    if (!Number.isFinite(patch.lengthMetres) || patch.lengthMetres < 1) {
      throw new RangeError("Chiều dài đoạn phải là số mét dương.");
    }
    newTo = Math.round((newFrom + patch.lengthMetres) * 1000) / 1000;
  } else if (patch.to !== undefined) {
    const parsed = parseChainage(patch.to);
    if (parsed === null || !Number.isFinite(parsed)) {
      throw new RangeError("Lý trình cuối không hợp lệ. Dùng dạng 0+000 hoặc 0+012.307.");
    }
    newTo = parsed;
  } else {
    newTo = newFrom + (currentTo - currentFrom);
  }

  if (newTo <= newFrom) throw new RangeError("Lý trình cuối phải lớn hơn lý trình đầu.");
  if (!Number.isFinite(newTo) || newFrom < 0) throw new RangeError("Lý trình vượt giới hạn số.");

  if (index > 0) {
    const previous = row.cells[index - 1];
    const prevFrom = parseChainage(previous.from);
    if (prevFrom === null || newFrom <= prevFrom) {
      throw new RangeError("Lý trình đầu phải lớn hơn lý trình đầu của đoạn trước.");
    }
    previous.to = formatChainage(newFrom);
  }

  cell.from = formatChainage(newFrom);
  cell.to = formatChainage(newTo);

  for (let i = index + 1; i < row.cells.length; i += 1) {
    const length = railCellSpanMetres(row.cells[i]);
    const start = parseChainage(row.cells[i - 1].to);
    // Thanh phía sau chỉ cần dài > 0 (có thể là thanh cụt < 1 m) — không chặn việc sửa lý trình thanh trước.
    if (length === null || length <= 0 || start === null) {
      throw new RangeError("Không dồn được các thanh phía sau.");
    }
    const end = Math.round((start + length) * 1000) / 1000;
    if (!Number.isFinite(end)) throw new RangeError("Lý trình vượt giới hạn số.");
    row.cells[i].from = formatChainage(start);
    row.cells[i].to = formatChainage(end);
  }

  return next;
}

/** Apply a cell edit and keep long-rail lengths in sync with the new span. */
export function patchTrackCell(layout: TrackLayout, cellId: string, patch: RailCellPatch): TrackLayout {
  const rows = updateRailCell(layout.rows, cellId, patch);
  const hasGeometry = patch.from !== undefined || patch.to !== undefined || patch.lengthMetres !== undefined;
  if (hasGeometry) {
    const lostSpan = [...layout.placements, ...layout.longRails].some((item) => (
      item.startMetres !== undefined
      && Boolean(getPlacementSpan(layout.rows, item))
      && !getPlacementSpan(rows, item)
    ));
    if (lostSpan) {
      throw new RangeError("Thay đổi này làm công trình hoặc đoạn thi công nằm ngoài phạm vi tuyến.");
    }
  }
  const longRails = layout.longRails.map((item) => {
    const span = getPlacementSpan(rows, item);
    if (!span) return item;
    // Chiều dài LWR = chênh lý trình + tổng lượng điều chỉnh của các thanh ngắn trong đoạn.
    const adjust = span.row.cells.slice(span.startIndex, span.endIndex + 1).reduce((sum, c) => sum + (Number.isFinite(c.lengthAdjust) ? (c.lengthAdjust as number) : 0), 0);
    const length = span.endMetres - span.startMetres + adjust;
    const rightLength = Math.min(item.params.rightLength, length);
    const nextParams = { ...item.params, leftLength: length - rightLength, rightLength };
    const tempChanged =
      patch.temperaturePoints !== undefined || patch.temp !== undefined
      || patch.leftTemp !== undefined
      || patch.midTemp !== undefined
      || patch.rightTemp !== undefined;
    if (tempChanged && span.startCell.id === cellId) {
      nextParams.temperaturePoints = span.startCell.temperaturePoints;
      if (Number.isFinite(span.startCell.leftTemp)) nextParams.leftTemp = span.startCell.leftTemp as number;
      if (Number.isFinite(span.startCell.rightTemp)) nextParams.rightTemp = span.startCell.rightTemp as number;
      if (Number.isFinite(span.startCell.midTemp)) nextParams.midTemp = span.startCell.midTemp as number; else delete nextParams.midTemp;
    }
    if (
      nextParams.temperaturePoints === item.params.temperaturePoints && nextParams.leftLength === item.params.leftLength
      && nextParams.neutralTemp === item.params.neutralTemp
      && nextParams.leftTemp === item.params.leftTemp
      && nextParams.rightTemp === item.params.rightTemp
      && nextParams.midTemp === item.params.midTemp
    ) {
      return item;
    }
    return { ...item, params: nextParams, updatedAt: new Date().toISOString() };
  });
  return { ...layout, rows, longRails };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type StressNumberKey = {
  [K in keyof StressInput]-?: StressInput[K] extends number ? K : never;
}[keyof StressInput];

const STRESS_NUMBER_KEYS: StressNumberKey[] = [
  "area", "modulus", "alpha", "resistance", "jointResistance",
  "leftLength", "rightLength", "radius", "neutralTemp", "leftTemp", "rightTemp",
  "maxTemp", "minTemp", "weldGap", "fbwAllowance", "currentGap", "structuralGap",
  "leftMovement", "rightMovement",
];

/** Added after the first 60R2 save format; missing keys keep sample defaults. */
const OPTIONAL_STRESS_NUMBER_KEYS: StressNumberKey[] = [
  "leftOuterMovement", "rightOuterMovement",
  "jackCylinderArea", "minAnchorLength", "allowedGap", "lockTempOffset", "airTemp",
];

export function validateStressParams(value: unknown): StressInput | null {
  if (!isRecord(value)) return null;
  const params = { ...DEFAULT_STRESS_INPUT };
  if (value.bufferDeformations !== undefined) {
    const deltas = value.bufferDeformations;
    if (!isRecord(deltas)) return null;
    const keys = ["longExpansion", "longContraction", "bufferExpansion", "bufferContraction"] as const;
    if (keys.some(key => typeof deltas[key] !== "number" || !Number.isFinite(deltas[key]) || (deltas[key] as number) < 0)) return null;
    params.bufferDeformations = { longExpansion: deltas.longExpansion as number, longContraction: deltas.longContraction as number, bufferExpansion: deltas.bufferExpansion as number, bufferContraction: deltas.bufferContraction as number };
  }
  if (value.trackSide !== undefined) {
    if (value.trackSide !== "LEFT" && value.trackSide !== "RIGHT") return null;
    params.trackSide = value.trackSide;
  }
  for (const key of ["startChainage", "endChainage", "jointChainage", "startTime", "endTime"] as const) {
    if (value[key] === undefined) continue;
    if (typeof value[key] !== "string") return null;
    params[key] = value[key];
  }
  for (const key of STRESS_NUMBER_KEYS) {
    const raw = value[key];
    if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
    params[key] = raw;
  }
  for (const key of OPTIONAL_STRESS_NUMBER_KEYS) {
    const raw = value[key];
    if (raw === undefined) continue;
    if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
    params[key] = raw;
  }
  if (validPoints(value.temperaturePoints)) params.temperaturePoints = value.temperaturePoints;
  if (value.midTemp !== undefined) {
    if (typeof value.midTemp !== "number" || !Number.isFinite(value.midTemp)) return null;
    params.midTemp = value.midTemp;
  }
  if (typeof value.sideRollers !== "boolean") return null;
  if (value.method !== "ATW" && value.method !== "FBW" && value.method !== "SINGLE") return null;
  params.sideRollers = value.sideRollers;
  params.method = value.method;
  if (value.railType !== undefined) {
    if (typeof value.railType !== "string" || !value.railType.trim()) return null;
    params.railType = value.railType.trim();
  }
  return params;
}

/** Parse a long-rail record without requiring it to match current track cells. */
export function parseLongRail(value: unknown): LongRail | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id.trim()
    || typeof value.code !== "string" || !value.code.trim()
    || typeof value.label !== "string"
    || typeof value.rowKey !== "string" || typeof value.startCellId !== "string"
    || typeof value.endCellId !== "string" || typeof value.updatedAt !== "string") return null;
  const params = validateStressParams(value.params);
  if (!params) return null;
  if ((value.startMetres !== undefined || value.endMetres !== undefined)
    && (typeof value.startMetres !== "number" || typeof value.endMetres !== "number"
      || !Number.isFinite(value.startMetres) || !Number.isFinite(value.endMetres)
      || value.startMetres < 0 || value.endMetres <= value.startMetres)) return null;
  if (value.releaseDate !== undefined && (typeof value.releaseDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.releaseDate))) return null;
  if (value.completedAt !== undefined && (typeof value.completedAt !== "string" || !Number.isFinite(Date.parse(value.completedAt)))) return null;
  return {
    projectId: typeof value.projectId === "string" ? value.projectId : undefined,
    startMetres: value.startMetres as number | undefined,
    endMetres: value.endMetres as number | undefined,
    releaseDate: value.releaseDate as string | undefined,
    completedAt: value.completedAt as string | undefined,
    id: value.id, code: value.code, label: value.label, rowKey: value.rowKey,
    startCellId: value.startCellId, endCellId: value.endCellId, params, updatedAt: value.updatedAt,
  };
}

/** Validate browser storage before using any stored selection or geometry. */
export function validateTrackLayout(value: unknown): TrackLayout | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.rows)
    || !value.rows.length || !Array.isArray(value.placements)) return null;

  const rows: RailRow[] = [];
  const rowKeys = new Set<string>();
  const cellIds = new Set<string>();
  for (const rawRow of value.rows) {
    if (!isRecord(rawRow) || typeof rawRow.line !== "string" || !rawRow.line.trim()
      || typeof rawRow.rail !== "string" || !rawRow.rail.trim()
      || !Array.isArray(rawRow.cells)) return null;
    const cells: RailCell[] = [];
    let previousEnd: number | null = null;
    for (const rawCell of rawRow.cells) {
      if (!isRecord(rawCell) || typeof rawCell.id !== "string" || !/^.+-\d+$/.test(rawCell.id)
        || typeof rawCell.from !== "string" || typeof rawCell.to !== "string"
        || typeof rawCell.temp !== "number" || !Number.isFinite(rawCell.temp)
        || (rawCell.leftTemp !== undefined && (typeof rawCell.leftTemp !== "number" || !Number.isFinite(rawCell.leftTemp)))
        || (rawCell.rightTemp !== undefined && (typeof rawCell.rightTemp !== "number" || !Number.isFinite(rawCell.rightTemp)))
        || (rawCell.midTemp !== undefined && (typeof rawCell.midTemp !== "number" || !Number.isFinite(rawCell.midTemp)))
        || (rawCell.placed !== undefined && typeof rawCell.placed !== "boolean")
        || (rawCell.released !== undefined && typeof rawCell.released !== "boolean")
        || (rawCell.lengthAdjust !== undefined && (typeof rawCell.lengthAdjust !== "number" || !Number.isFinite(rawCell.lengthAdjust)))
        || cellIds.has(rawCell.id)) return null;
      const start = parseChainage(rawCell.from);
      const end = parseChainage(rawCell.to);
      if (start === null || end === null || !Number.isFinite(start) || !Number.isFinite(end)
        || end <= start || (previousEnd !== null && previousEnd !== start)) return null;
      const leftTemp = typeof rawCell.leftTemp === "number" ? rawCell.leftTemp : undefined;
      const rightTemp = typeof rawCell.rightTemp === "number" ? rawCell.rightTemp : undefined;
      const midTemp = typeof rawCell.midTemp === "number" ? rawCell.midTemp : undefined;
      const lockTemp =
        leftTemp !== undefined && rightTemp !== undefined
          ? lockTempFromSides(leftTemp, rightTemp, midTemp)
          : rawCell.temp;
      cells.push({
        id: rawCell.id,
        from: rawCell.from,
        to: rawCell.to,
        ...(validPoints(rawCell.temperaturePoints) ? { temperaturePoints: rawCell.temperaturePoints } : {}),
        temp: validPoints(rawCell.temperaturePoints) ? pointMean(rawCell.temperaturePoints) ?? lockTemp : lockTemp,
        ...(leftTemp !== undefined ? { leftTemp } : {}),
        ...(rightTemp !== undefined ? { rightTemp } : {}),
        ...(midTemp !== undefined ? { midTemp } : {}),
        ...(rawCell.placed ? { placed: true } : {}),
        ...(rawCell.released ? { released: true } : {}),
        ...(typeof rawCell.lengthAdjust === "number" && rawCell.lengthAdjust !== 0 ? { lengthAdjust: rawCell.lengthAdjust } : {}),
        ...(sanitizeRailReport(rawCell.report) ? { report: sanitizeRailReport(rawCell.report) } : {}),
        ...(sanitizeStress(rawCell.stress) ? { stress: sanitizeStress(rawCell.stress) } : {}),
      });
      cellIds.add(rawCell.id);
      previousEnd = end;
    }
    const row = { line: rawRow.line, rail: rawRow.rail, cells };
    const key = railRowKey(row);
    if (!key || rowKeys.has(key) || (cells.length > 0 && cells.some((cell) => cell.id.replace(/-\d+$/, "") !== key))) return null;
    rowKeys.add(key);
    rows.push(row);
  }

  const placements: TrackPlacement[] = [];
  const placementIds = new Set<string>();
  for (const raw of value.placements) {
    if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id.trim() || placementIds.has(raw.id)
      || typeof raw.symbolId !== "string" || !raw.symbolId.trim()
      || typeof raw.rowKey !== "string" || typeof raw.startCellId !== "string"
      || typeof raw.endCellId !== "string" || typeof raw.label !== "string") return null;
    const placement: TrackPlacement = {
      startMetres: raw.startMetres as number | undefined, endMetres: raw.endMetres as number | undefined,
      id: raw.id, symbolId: raw.symbolId, rowKey: raw.rowKey,
      startCellId: raw.startCellId, endCellId: raw.endCellId, label: raw.label,
    };
    if (!getPlacementSpan(rows, placement)) return null;
    placementIds.add(placement.id);
    placements.push(placement);
  }

  // Missing longRails = legacy layouts saved before this field existed.
  // Span may be missing after sync from Supabase onto a shorter local schematic — keep the row.
  const rawLongRails = value.longRails === undefined ? [] : value.longRails;
  if (!Array.isArray(rawLongRails)) return null;
  const longRails: LongRail[] = [];
  const longRailIds = new Set<string>();
  for (const raw of rawLongRails) {
    const longRail = parseLongRail(raw);
    if (!longRail || longRailIds.has(longRail.id)) return null;
    if (
      getPlacementSpan(rows, longRail)
      && longRails.some((other) => longRailsOverlap(rows, longRail, other))
    ) return null;
    longRailIds.add(longRail.id);
    longRails.push(longRail);
  }
  const links = value.jointWeldLinks;
  if (links !== undefined && (!isRecord(links) || Object.values(links).some(ids => !Array.isArray(ids) || ids.some(id => typeof id !== "string")))) return null;
  const installed = parseInstalled(value.installed);
  if (installed === null) return null;
  return {
    version: 1, rows, placements, longRails,
    jointWeldLinks: links as Record<string, string[]> | undefined,
    ...(installed ? { installed } : {}),
  };
}

function parseInstalled(raw: unknown): Record<string, InstalledRange[]> | undefined | null {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) return null;
  const out: Record<string, InstalledRange[]> = {};
  for (const [line, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) return null;
    const ranges: InstalledRange[] = [];
    for (const item of list) {
      if (!isRecord(item) || typeof item.from !== "number" || typeof item.to !== "number"
        || !Number.isFinite(item.from) || !Number.isFinite(item.to) || item.to <= item.from) return null;
      ranges.push({ from: item.from, to: item.to });
    }
    out[line] = ranges;
  }
  return out;
}

/** Thêm đoạn đã lắp [from,to] vào các tuyến; đoạn giao/chạm nhau được gộp (lắp thêm hằng ngày thì dài ra). */
export function addInstalledRange(
  installed: Record<string, InstalledRange[]> | undefined,
  lines: string[],
  from: number,
  to: number,
): Record<string, InstalledRange[]> {
  if (!(to > from)) throw new RangeError("Lý trình cuối phải lớn hơn lý trình đầu.");
  const next = { ...(installed ?? {}) };
  for (const line of lines) {
    const merged: InstalledRange[] = [];
    let cur = { from, to };
    for (const r of [...(next[line] ?? [])].sort((a, b) => a.from - b.from)) {
      if (r.to < cur.from || r.from > cur.to) merged.push(r);
      else cur = { from: Math.min(cur.from, r.from), to: Math.max(cur.to, r.to) };
    }
    merged.push(cur);
    next[line] = merged.sort((a, b) => a.from - b.from);
  }
  return next;
}

export function removeInstalledRange(
  installed: Record<string, InstalledRange[]> | undefined,
  line: string,
  index: number,
): Record<string, InstalledRange[]> {
  const list = [...(installed?.[line] ?? [])];
  list.splice(index, 1);
  return { ...(installed ?? {}), [line]: list };
}

/** Planned 500 m intervals stop exactly at the project endpoint. */
/**
 * Rải thanh ~500 m từ start→end.
 * Truyền `line` (TUYẾN THƯỢNG / TUYẾN HẠ) để chỉ rải tuyến đó — chiều dài Thượng/Hạ độc lập.
 */
export function generateRailRows(rows: RailRow[], start: number, end: number, line?: string): RailRow[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end - start > 500_000) {
    throw new RangeError("Nhập lý trình đầu/cuối hợp lệ (cuối lớn hơn đầu), chiều dài tuyến tối đa 500 km.");
  }
  if (line && !rows.some((row) => row.line === line)) {
    throw new RangeError(`Không tìm thấy tuyến ${line}.`);
  }
  return rows.map((row) => {
    if (line && row.line !== line) return row;
    const cells: RailCell[] = [];
    for (let from = start; from < end;) {
      const to = Math.min(end, (Math.floor(from / 500) + 1) * 500);
      const old = row.cells.find((c) => parseChainage(c.from) === from && parseChainage(c.to) === to);
      cells.push({
        ...(old ?? { from: formatChainage(from), to: formatChainage(to), temp: DEFAULT_NEW_RAIL_TEMPERATURE }),
        id: `${railRowKey(row)}-${String(cells.length + 1).padStart(2, "0")}`,
      });
      from = to;
    }
    return { ...row, cells };
  });
}

export const TRACK_PIXELS_PER_METRE = 118 / 500;
export function trackSpanStyle(start: number, end: number, origin: number) {
  return { left: (start - origin) * TRACK_PIXELS_PER_METRE, width: (end - start) * TRACK_PIXELS_PER_METRE };
}
