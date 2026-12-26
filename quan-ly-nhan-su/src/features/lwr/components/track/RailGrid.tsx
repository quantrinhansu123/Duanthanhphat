"use client";

import { Fragment, memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, Plus, X } from "lucide-react";
import type { StructureSymbol } from "@lwr/types/structure";
import { latestMachinePositions, type MachineOnTrack } from "@lwr/lib/machine-images";
import { RAIL_ROWS } from "@lwr/lib/track-data";
import { jointDisplayMethod, jointsForRow, weldMethodTone } from "@lwr/lib/weld-track-map";
import { coveringLongRail, DEFAULT_NEW_RAIL_TEMPERATURE, displayRailCode, formatChainage, isLongRailReleased, nextLongRailCode, type TrackPlacement, type InstalledRange, lineTrackExtent, lockTempFromSides, parseChainage, railCellLengthMetres, railCellLockTemp, railDisplayLabel, railRowKey, trackExtent, trackSpanStyle, visibleLongRailSpan, RAIL_SEGMENT_LENGTH_METRES, TRACK_PIXELS_PER_METRE, type LongRail } from "@lwr/lib/track-editor";
import type { RailRow } from "@lwr/types/track";
import type { RailJoint } from "@lwr/types/weld";

import { ChainageScale, TrackCenterline } from "./TrackCenterline";

const EMPTY_LINE = 240;
const ADD_GUTTER = 56;
const DAT_GREEN = "#059669";
const UNRATED_GRAY = "#94a3b8";
/** Giải toả có lực căng (nhiệt độ dưới ngưỡng) — vàng. Giải toả tự nhiên — xanh. */
const STRESS_LOW_ORANGE = "#f59e0b";
const STRESS_PASS_TEMP_C = 30;

function contrastText(hex: string) {
  const value = hex.replace("#", "");
  if (value.length < 6) return "#fff";
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155 ? "#0f172a" : "#fff";
}

/** Xám khi chưa giải toả; xanh nếu giải toả tự nhiên (T ≥ ngưỡng); vàng nếu có lực căng (T < ngưỡng). */
function releaseTone(released: boolean, tempC: number, threshold = STRESS_PASS_TEMP_C) {
  if (!released) return UNRATED_GRAY;
  return tempC >= threshold ? DAT_GREEN : STRESS_LOW_ORANGE;
}

function longRailTone(rail: LongRail, cellReleased?: boolean, cellTemp?: number) {
  const done = Boolean(rail.completedAt) || Boolean(cellReleased);
  // Nhiệt độ giải toả = trung bình ray trái/phải (neutralTemp là T khóa thiết kế 35, không dùng để tô màu).
  // Ưu tiên nhiệt độ và ngưỡng của chính đoạn LWR (đúng phương pháp bảng tính chọn: có lực căng / tự nhiên),
  // nhiệt độ ô chỉ dùng khi đoạn chưa nhập nhiệt độ hai đầu.
  const sides = [rail.params.leftTemp, rail.params.rightTemp];
  const sideAvg = sides.every(Number.isFinite) ? (sides[0] + sides[1]) / 2 : undefined;
  const tempC = sideAvg ?? cellTemp ?? rail.params.airTemp ?? STRESS_PASS_TEMP_C;
  const { neutralTemp, lockTempOffset } = rail.params;
  const threshold = Number.isFinite(neutralTemp) && Number.isFinite(lockTempOffset) ? neutralTemp - lockTempOffset : STRESS_PASS_TEMP_C;
  return releaseTone(done, tempC, threshold);
}

/** Mã trên thanh ngắn: TT-40-500m (500 = chiều dài đoạn; UT/UP/DT/DP → TT/TP/HT/HP). Nhiệt độ giải toả hiện ở dòng dưới. */
function shortRailLengthLabel(lengthMetres: number) {
  return `${Math.round(lengthMetres * 100) / 100} m`;
}

function shortRailChipLabel(code: string, lengthMetres: number) {
  return `${displayRailCode(code)}-${Math.round(lengthMetres * 100) / 100}m`;
}

/** Nền phân biệt 2 tuyến trên sơ đồ. */
function lineZoneClass(line: string) {
  if (/hạ|ha\b/i.test(line)) {
    return "rounded-lg border border-sky-200/80 bg-sky-50/90";
  }
  return "rounded-lg border border-amber-200/80 bg-amber-50/80";
}

function groupRowsByLine(rows: RailRow[]) {
  const groups: { line: string; rows: RailRow[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.line === row.line) last.rows.push(row);
    else groups.push({ line: row.line, rows: [row] });
  }
  return groups;
}

function chipDeleteButton(cellId: string, box: { left: number; width: number }, onRemove?: (id: string) => void) {
  if (!onRemove) return null;
  const width = Math.max(1, box.width - 4);
  return (
    <button
      type="button"
      data-testid="rail-grid-remove"
      aria-label={`Xóa ${cellId}`}
      title="Xóa thanh ngắn"
      onClick={(event) => {
        event.stopPropagation();
        onRemove(cellId);
      }}
      className="absolute z-[5] flex size-6 items-center justify-center rounded-full border border-red-300 bg-white text-red-600 shadow-md hover:border-red-500 hover:bg-red-50"
      style={{ left: box.left + Math.max(0, width - 26), top: 18 }}
    >
      <X className="size-3.5" strokeWidth={2.5} />
    </button>
  );
}

export interface StructureLayer {
  placements: TrackPlacement[];
  symbols: StructureSymbol[];
  editingPlacementId: string | null;
  onEditPlacement: (placement: TrackPlacement) => void;
  onRemovePlacement: (id: string) => void;
}

interface RailGridProps {
  structures?: StructureLayer;
  rows?: RailRow[];
  longRails?: LongRail[];
  onSelectLongRail?: (id: string | null) => void;
  /** Bấm nhãn đoạn LWR (tuyến hạ): chọn đoạn và mở panel chi tiết của đoạn. */
  onOpenLongRail?: (id: string) => void;
  selectedId: string;
  onSelect: (id: string) => void;
  alertIds?: string[];
  embedded?: boolean;
  /** Bản in: giảm khoảng cách giữa các dải để sơ đồ gọn, vừa một trang. */
  compact?: boolean;
  joints?: RailJoint[];
  selectedJointId?: string | null;
  onSelectJoint?: (joint: RailJoint) => void;
  selectedLongRailId?: string | null;
  onAppend?: (
    rowKey: string,
    from: string,
    to: string,
    temps?: { leftTemp: number; rightTemp: number; midTemp?: number },
  ) => boolean | void;
  onRemove?: (cellId: string) => void;
  appendError?: string | null;
  /** Đoạn đã lắp ray theo tuyến — vẽ nét đỏ trên dải ray. */
  installed?: Record<string, InstalledRange[]>;
  /** Ảnh máy (danh-sach-may) gắn theo lý trình nhật ký — chồng lên sơ đồ chính. */
  machineMarkers?: MachineOnTrack[];
}

type AppendDraft = {
  rowKey: string;
  from: string;
  to: string;
  leftTemp: string;
  midTemp: string;
  rightTemp: string;
};

export const RailGrid = memo(function RailGrid({
  structures,
  rows = RAIL_ROWS,
  longRails = [],
  onSelectLongRail,
  onOpenLongRail,
  selectedId,
  onSelect,
  embedded = false,
  compact = false,
  joints = [],
  selectedJointId,
  onSelectJoint,
  selectedLongRailId,
  onAppend,
  onRemove,
  appendError,
  installed,
  machineMarkers = [],
}: RailGridProps) {
  const [appendDraft, setAppendDraft] = useState<AppendDraft | null>(null);
  /** Bật/tắt lớp ảnh máy chồng trên sơ đồ chính (không ẩn thanh LWR / mối hàn). */
  const [showMachineImages, setShowMachineImages] = useState(false);
  const [filterProject, setFilterProject] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const deviceScrollDone = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTitleId = useId();
  const [submitted, setSubmitted] = useState(false);

  const projectOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of machineMarkers) {
      const name = item.project?.trim();
      if (name && name !== "—") names.add(name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, "vi"));
  }, [machineMarkers]);

  const filteredMachineMarkers = useMemo(() => {
    return latestMachinePositions(machineMarkers.filter((item) => {
      if (filterProject && item.project !== filterProject) return false;
      if (filterDateFrom) {
        if (!item.date || item.date < filterDateFrom) return false;
      }
      if (filterDateTo) {
        if (!item.date || item.date > filterDateTo) return false;
      }
      return true;
    }));
  }, [machineMarkers, filterProject, filterDateFrom, filterDateTo]);

  const filtersActive = Boolean(filterProject || filterDateFrom || filterDateTo);
  const appendOpen = appendDraft !== null;
  const appendStart = appendDraft ? parseChainage(appendDraft.from) : null;
  const appendEnd = appendDraft ? parseChainage(appendDraft.to) : null;
  const appendLength =
    appendStart !== null && appendEnd !== null && appendEnd > appendStart
      ? appendEnd - appendStart
      : null;
  const appendLeft = appendDraft ? Number(appendDraft.leftTemp.trim().replace(",", ".")) : NaN;
  const appendRight = appendDraft ? Number(appendDraft.rightTemp.trim().replace(",", ".")) : NaN;
  // Điểm giữa để trống = chưa đo (T khóa = trung bình 2 điểm); nhập sai = không hợp lệ.
  const appendMidText = appendDraft?.midTemp.trim() ?? "";
  const appendMid = appendMidText ? Number(appendMidText.replace(",", ".")) : undefined;
  const appendMidValid = appendMid === undefined || Number.isFinite(appendMid);
  const appendLockTemp =
    Number.isFinite(appendLeft) && Number.isFinite(appendRight) && appendMidValid
      ? Math.round(lockTempFromSides(appendLeft, appendRight, appendMid) * 10) / 10
      : null;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (appendOpen) dialog?.showModal();
    else dialog?.close();
  }, [appendOpen]);

  useEffect(() => {
    deviceScrollDone.current = false;
  }, [filterProject, filterDateFrom, filterDateTo]);

  /** Bật ảnh máy / đổi lọc → tự cuộn ngang tới máy đầu tiên trên sơ đồ chính. */
  useEffect(() => {
    if (!showMachineImages) {
      deviceScrollDone.current = false;
      return;
    }
    if (filteredMachineMarkers.length === 0 || deviceScrollDone.current) return;

    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cancelled) return;
        const scrollEl = document.querySelector('[data-testid="track-scroll"]') as HTMLElement | null;
        if (!scrollEl) return;

        const markers = Array.from(
          scrollEl.querySelectorAll<HTMLElement>('[data-testid="machine-on-track"]'),
        );
        const ranked = markers
          .map((el) => ({ el, metres: Number(el.dataset.machineMetres) }))
          .filter((item) => Number.isFinite(item.metres))
          .sort((a, b) => a.metres - b.metres);
        const target = ranked[0]?.el ?? markers[0];

        if (target) {
          const markerRect = target.getBoundingClientRect();
          const viewRect = scrollEl.getBoundingClientRect();
          const delta =
            markerRect.left + markerRect.width / 2 - (viewRect.left + viewRect.width / 2);
          scrollEl.scrollBy({ left: delta, behavior: "smooth" });
          deviceScrollDone.current = true;
          return;
        }

        const extentNow = trackExtent(rows);
        const focus =
          filteredMachineMarkers.find(
            (item) => item.metres >= extentNow.startMetres && item.metres <= extentNow.endMetres,
          ) ?? filteredMachineMarkers[0];
        const x =
          16 + 110 + (focus.metres - extentNow.startMetres) * TRACK_PIXELS_PER_METRE;
        scrollEl.scrollTo({
          left: Math.max(0, x - scrollEl.clientWidth / 2),
          behavior: "smooth",
        });
        deviceScrollDone.current = true;
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [showMachineImages, filteredMachineMarkers, rows]);

  const extent = trackExtent(rows);
  const planned = Math.max(0, (extent.endMetres - extent.startMetres) * TRACK_PIXELS_PER_METRE);
  const lineWidth = planned > 0 ? planned : EMPTY_LINE;
  const width = lineWidth + ADD_GUTTER;
  const visibleMachines = showMachineImages ? filteredMachineMarkers : [];

  return <div className={`bg-white ${embedded ? "" : "border-t border-slate-200"}`}>
    {!embedded && (
    <div className="space-y-1 border-b px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">
          1. Sơ đồ theo dõi giải toả ứng suất
        </h2>
        <button
          type="button"
          data-testid="rail-grid-device-images"
          aria-pressed={showMachineImages}
          onClick={() => setShowMachineImages((open) => !open)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold ${
            showMachineImages
              ? "border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-400"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
          title={showMachineImages ? "Ẩn ảnh máy trên sơ đồ" : "Hiện vị trí máy tại tuyến / mối hàn của ngày làm việc cuối cùng"}
        >
          <ImageIcon className="size-4" aria-hidden />
          {showMachineImages ? "Đang hiện máy ngày cuối" : "Hiện máy ngày cuối"}
        </button>
      </div>
      {showMachineImages && <p className="text-xs text-slate-600">Mỗi máy chỉ hiện vị trí ngày cuối trong phạm vi lọc, tại tuyến và mối hàn đã được gắn trên sơ đồ.</p>}
      {showMachineImages ? (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-amber-200 bg-amber-50/60 p-2">
          <label className="min-w-[10rem] flex-1 text-[11px] font-semibold text-slate-700">
            Dự án
            <select
              data-testid="machine-filter-project"
              className="mt-0.5 block w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-normal text-slate-800"
              value={filterProject}
              onChange={(event) => setFilterProject(event.target.value)}
            >
              <option value="">Tất cả dự án</option>
              {projectOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-slate-700">
            Từ ngày
            <input
              type="date"
              data-testid="machine-filter-date-from"
              className="mt-0.5 block rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-normal text-slate-800"
              value={filterDateFrom}
              max={filterDateTo || undefined}
              onChange={(event) => setFilterDateFrom(event.target.value)}
            />
          </label>
          <label className="text-[11px] font-semibold text-slate-700">
            Đến ngày
            <input
              type="date"
              data-testid="machine-filter-date-to"
              className="mt-0.5 block rounded border border-slate-300 bg-white px-2 py-1.5 text-xs font-normal text-slate-800"
              value={filterDateTo}
              min={filterDateFrom || undefined}
              onChange={(event) => setFilterDateTo(event.target.value)}
            />
          </label>
          {filtersActive ? (
            <button
              type="button"
              className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setFilterProject("");
                setFilterDateFrom("");
                setFilterDateTo("");
              }}
            >
              Xóa lọc
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
    )}
    <div className={embedded ? "" : "overflow-x-auto"}>
      <div className={`${compact ? "px-0" : "px-4"} ${compact ? "py-1 space-y-1.5" : "py-3 space-y-3"} ${showMachineImages ? "overflow-visible" : ""}`} style={{ width: 150 + width }}>
        {groupRowsByLine(rows).map((group) => {
          const groupExtent = lineTrackExtent(rows, group.line);
          const groupHasSpan = groupExtent.endMetres > groupExtent.startMetres;
          const groupLineBox = groupHasSpan
            ? trackSpanStyle(groupExtent.startMetres, groupExtent.endMetres, extent.startMetres)
            : null;
          return (
          <div
            key={group.line}
            className={`relative z-0 overflow-visible ${compact ? "space-y-0 p-1" : "space-y-1 p-2"} ${lineZoneClass(group.line)}`}
            data-line={group.line}
          >
            <p className="px-1 text-[10px] font-semibold text-slate-600">
              {group.line}
              {groupHasSpan
                ? ` · Km${formatChainage(groupExtent.startMetres)} – Km${formatChainage(groupExtent.endMetres)}`
                : " · chưa rải"}
            </p>
            {group.rows.map((row, indexInGroup) => {
          const lastVisible = [...row.cells].reverse().find((cell) => cell.released || cell.placed);
          const lastEnd = lastVisible ? parseChainage(lastVisible.to) : null;
          const plusLeft = lastEnd === null
            ? (groupHasSpan ? (groupExtent.startMetres - extent.startMetres) * TRACK_PIXELS_PER_METRE + 8 : 8)
            : (lastEnd - extent.startMetres) * TRACK_PIXELS_PER_METRE + 8;
          const rowLongRails = longRails.flatMap((rail) => {
            if (rail.rowKey !== railRowKey(row)) return [];
            const span = visibleLongRailSpan(rows, rail);
            return span ? [{ rail, span }] : [];
          });
          const key = railRowKey(row);
          const pairMate = indexInGroup === 0 ? group.rows[1] : undefined;
          return <Fragment key={key}><div className="grid grid-cols-[110px_1fr] gap-x-2">
          <div className="text-[11px] font-semibold leading-4 text-slate-700" style={{ paddingTop: 26 }}>{railDisplayLabel(row.line, row.rail)}</div>
          <div className="relative overflow-visible" style={{ width, height: 64 }}>
            <div className="absolute inset-x-0 bottom-0" style={{ top: 0 }}>
            {groupLineBox ? (
            <svg
              data-testid="rail-grid-line"
              className="pointer-events-none absolute z-0 overflow-visible"
              style={{ left: groupLineBox.left, top: 34 }}
              width={groupLineBox.width}
              height="2"
              aria-hidden
            >
              <line
                x1="0"
                y1="1"
                x2={groupLineBox.width}
                y2="1"
                stroke="#64748b"
                strokeWidth="1.5"
                strokeDasharray="5 4"
                strokeLinecap="butt"
              />
            </svg>
            ) : null}
            {(installed?.[row.line] ?? []).map((range, i) => {
              const box = trackSpanStyle(range.from, range.to, extent.startMetres);
              const span = Math.max(1, box.width);
              return (
                <svg
                  key={`installed-${i}`}
                  data-testid="rail-grid-installed"
                  className="pointer-events-none absolute z-[1] overflow-visible"
                  style={{ left: box.left, top: 32 }}
                  width={span}
                  height="4"
                  aria-hidden
                >
                  <title>{`Đã lắp ray: Km ${formatChainage(range.from)} – ${formatChainage(range.to)}`}</title>
                  <line
                    x1="0"
                    y1="2"
                    x2={span}
                    y2="2"
                    stroke="#dc2626"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              );
            })}
            {row.line === "TUYẾN HẠ" && rowLongRails.map(({ rail, span }) => {
              const box = trackSpanStyle(span.startMetres, span.endMetres, extent.startMetres);
              const tone = longRailTone(rail, isLongRailReleased(rows, rail));
              const code = displayRailCode(rail.code);
              const length = shortRailLengthLabel(span.endMetres - span.startMetres);
              const chainage = `Km ${formatChainage(span.startMetres)} – ${formatChainage(span.endMetres)}`;
              return (
                <button key={rail.id} title={`${code} · ${chainage} · ${length}`}
                  type="button"
                  onClick={() => (onOpenLongRail ?? onSelectLongRail)?.(rail.id)}
                  aria-pressed={selectedLongRailId === rail.id}
                  className={`absolute top-5 z-[2] h-8 overflow-hidden rounded border px-0.5 text-center text-[10px] font-semibold leading-tight ${selectedLongRailId === rail.id ? "ring-2 ring-blue-500" : ""}`}
                  style={{ ...box, width: Math.max(1, box.width - 4), backgroundColor: tone, borderColor: tone, color: contrastText(tone) }}>
                  <span className="block truncate">{code}</span>
                  <span className="block truncate text-[9px] font-medium">{length}</span>
                </button>
              );
            })}
            {row.cells.map(cell => {
              const from = parseChainage(cell.from) ?? 0, to = parseChainage(cell.to) ?? 0;
              const box = trackSpanStyle(from, to, extent.startMetres);
              const cover = coveringLongRail(rowLongRails, from, to, selectedLongRailId);
              if (!cell.released && !cell.placed) {
                return <button
                  key={cell.id}
                  type="button"
                  onClick={() => { onSelect(cell.id); onSelectLongRail?.(cover?.rail.id ?? null); }}
                  title={`${cell.id} · ${cell.from} – ${cell.to} · Chưa rải`}
                  aria-label={`${cell.id}: chưa rải thanh ngắn`}
                  className={`absolute top-5 h-8 bg-transparent ${selectedId === cell.id ? "ring-2 ring-blue-500" : ""}`}
                  style={{ ...box, width: Math.max(1, box.width - 4) }}
                />;
              }
              if (cover) {
                const tempC = railCellLockTemp(cell);
                const tone = longRailTone(cover.rail, cell.released, tempC);
                const done = Boolean(cover.rail.completedAt) || Boolean(cell.released);
                const selected = selectedId === cell.id || selectedLongRailId === cover.rail.id;
                const lengthM = railCellLengthMetres(cell) ?? Math.max(0, to - from);
                const label = shortRailChipLabel(cover.rail.code, lengthM);
                const statusNote = done ? "Giải toả" : "Chưa giải toả";
                return (
                  <span key={cell.id}>
                    <button
                      type="button"
                      data-testid="rail-grid-short"
                      onClick={() => { onSelect(cell.id); onSelectLongRail?.(cover.rail.id); }}
                      title={`${label} · ${cell.id} · ${cover.rail.params.railType} · Km ${cell.from} – ${cell.to} · ${statusNote}`}
                      aria-label={`${label}: thanh ngắn của ${cover.rail.code}`}
                      className={`absolute top-5 z-[1] h-8 overflow-hidden rounded border ${compact ? "px-0.5 text-[10px]" : "pr-7 px-1 text-[10px]"} font-semibold leading-tight ${selected ? "ring-2 ring-offset-1" : ""}`}
                      style={{ ...box, width: Math.max(1, box.width - 4), backgroundColor: selected ? `${tone}e6` : done ? tone : `${tone}c7`, borderColor: tone, color: contrastText(tone), outlineColor: tone }}
                    >
                      <span className={compact ? "block whitespace-nowrap" : "block truncate"}>{label}</span>
                      {done ? <span className={`block ${compact ? "whitespace-nowrap" : "truncate"} text-[9px] font-medium opacity-90`}>{tempC} độ</span> : null}
                    </button>
                    {chipDeleteButton(cell.id, box, onRemove)}
                  </span>
                );
              }
              const lengthM = railCellLengthMetres(cell) ?? Math.max(0, to - from);
              const tempC = railCellLockTemp(cell);
              const bareLabel = shortRailChipLabel(cell.id, lengthM);
              const done = Boolean(cell.released);
              const tone = releaseTone(done, tempC);
              const statusNote = done ? "Giải toả" : "Chưa giải toả";
              return <span key={cell.id}>
                <button
                  type="button"
                  onClick={() => { onSelect(cell.id); onSelectLongRail?.(null); }}
                  title={`${bareLabel} · Km ${cell.from} – ${cell.to} · ${statusNote}`}
                  className={`absolute top-5 z-[1] h-8 overflow-hidden rounded border ${compact ? "px-0.5 text-[10px]" : "pr-7 px-1 text-[10px]"} font-semibold leading-tight ${selectedId === cell.id ? "ring-2 ring-offset-1" : ""}`}
                  style={{
                    ...box,
                    width: Math.max(1, box.width - 4),
                    backgroundColor: selectedId === cell.id ? `${tone}e6` : done ? tone : `${tone}c7`,
                    borderColor: tone,
                    color: contrastText(tone),
                    outlineColor: tone,
                  }}
                >
                  <span className={compact ? "block whitespace-nowrap" : "block truncate"}>{bareLabel}</span>
                  {done ? <span className={`block ${compact ? "whitespace-nowrap" : "truncate"} text-[9px] font-medium opacity-90`}>{tempC} độ</span> : null}
                </button>
                {chipDeleteButton(cell.id, box, onRemove)}
              </span>;
            })}
            {jointsForRow(joints, row).map(joint => {
              const weld = joint.welds[0];
              const linked = joint.welds.length > 0;
              // Chưa liên kết nhật ký → xám (không lấy màu ATW/FBW từ thanh phủ).
              const method = linked ? jointDisplayMethod(joint, longRails, rows, selectedLongRailId, selectedId) : undefined;
              const tone = linked
                ? weldMethodTone(method)
                : "bg-slate-300 border-slate-400 text-slate-500 opacity-80";
              return (
                <button
                  key={joint.id}
                  type="button"
                  onClick={() => onSelectJoint?.(joint)}
                  title={`${joint.chainage} · ${weld?.code ?? (linked ? method : "Chưa liên kết nhật ký")}`}
                  aria-label={`Mối hàn ${row.line} ${row.rail} Km${joint.chainage}`}
                  className={`absolute z-10 flex size-8 -translate-x-1/2 appearance-none items-center justify-center border-0 bg-transparent p-0 ${selectedJointId === joint.id ? "rounded-full ring-2 ring-slate-700 ring-offset-1" : ""}`}
                  style={{ left: (joint.metres - extent.startMetres) * TRACK_PIXELS_PER_METRE, top: 20 }}
                >
                  <span className={`block size-4 rounded-full border-2 shadow-md ${tone}`} />
                  {weld && <span className="absolute bottom-full left-1/2 mb-0.5 -translate-x-1/2 whitespace-nowrap text-[9px] font-medium text-slate-800">{weld.code}</span>}
                </button>
              );
            })}
            {onAppend && (
              <div className="absolute top-5 z-20" style={{ left: plusLeft }}>
                <button
                  type="button"
                  data-testid="rail-grid-append"
                  onClick={() => {
                    const key = railRowKey(row);
                    const start = lastEnd ?? (groupHasSpan ? groupExtent.startMetres : extent.startMetres);
                    setSubmitted(false);
                    setAppendDraft({
                      rowKey: key,
                      from: formatChainage(start),
                      to: formatChainage(start + RAIL_SEGMENT_LENGTH_METRES),
                      leftTemp: String(DEFAULT_NEW_RAIL_TEMPERATURE),
                      midTemp: "",
                      rightTemp: String(DEFAULT_NEW_RAIL_TEMPERATURE),
                    });
                  }}
                  aria-label={`Thêm đoạn ray trên ${row.line} (cả trái và phải)`}
                  title={`Nhập lý trình — áp cả 2 ray của ${row.line}`}
                  className="flex size-8 items-center justify-center rounded-full border border-dashed border-slate-500 bg-white text-slate-700 hover:border-blue-600 hover:text-blue-700"
                >
                  <Plus className="size-4" />
                </button>

              </div>
            )}
            </div>
          </div>
        </div>
        {pairMate && (
          <TrackCenterline
            structures={structures}
            machines={visibleMachines}
            rows={[row, pairMate]}
            startMetres={extent.startMetres}
            width={lineWidth}
            hideChainage
          />
        )}
        {indexInGroup === group.rows.length - 1 && (
          <ChainageScale rows={group.rows} startMetres={extent.startMetres} width={lineWidth} />
        )}
        </Fragment>;
            })}
          </div>
          );
        })}
      </div>
    </div>
    <dialog
      ref={dialogRef}
      aria-labelledby={dialogTitleId}
      onCancel={() => setAppendDraft(null)}
      onClose={() => setAppendDraft(null)}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40"
    >
      {appendDraft && <form onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (!Number.isFinite(appendLeft) || !Number.isFinite(appendRight) || !appendMidValid) return;
        if (onAppend?.(appendDraft.rowKey, appendDraft.from, appendDraft.to, {
          leftTemp: Math.round(appendLeft * 10) / 10,
          rightTemp: Math.round(appendRight * 10) / 10,
          ...(appendMid !== undefined ? { midTemp: Math.round(appendMid * 10) / 10 } : {}),
        }) !== false) setAppendDraft(null);
      }}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 id={dialogTitleId} className="font-semibold">Thêm đoạn ray theo tuyến</h3>
          <button type="button" aria-label="Đóng popup" onClick={() => setAppendDraft(null)} className="rounded p-1 hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        <p className="mb-4 text-sm text-slate-600">
          Lắp theo tuyến <b>{rows.find(row => railRowKey(row) === appendDraft.rowKey)?.line}</b>: chỉ nhập lý trình — hệ thống áp <b>cả ray trái và phải</b> của tuyến (không lắp từng thanh đơn lẻ).
        </p>
        <label className="block text-sm font-medium">
          Lý trình đầu
          <input autoFocus required className="mt-1 w-full rounded-lg border px-3 py-2" value={appendDraft.from} onChange={event => { setSubmitted(false); setAppendDraft({ ...appendDraft, from: event.target.value }); }} placeholder="0+000" aria-label="Lý trình đầu thanh ngắn" />
        </label>
        <label className="mt-3 block text-sm font-medium">
          Lý trình cuối
          <input required className="mt-1 w-full rounded-lg border px-3 py-2" value={appendDraft.to} onChange={event => { setSubmitted(false); setAppendDraft({ ...appendDraft, to: event.target.value }); }} placeholder="0+250" aria-label="Lý trình cuối thanh ngắn" />
        </label>
        <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Chiều dài:{" "}
          <span className="font-semibold text-slate-900">
            {appendLength !== null ? `${appendLength} m` : "— (nhập lý trình hợp lệ)"}
          </span>
        </p>
        <p className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-slate-700" data-testid="rail-grid-append-names">
          Tên thanh sẽ tạo:{" "}
          {(() => {
            const anchor = rows.find((row) => railRowKey(row) === appendDraft.rowKey);
            const lineRows = anchor ? rows.filter((row) => row.line === anchor.line) : [];
            return lineRows.map((row, i) => (
              <Fragment key={railRowKey(row)}>
                {i > 0 ? " · " : null}
                <span className="font-semibold text-slate-900">{displayRailCode(nextLongRailCode(longRails, railRowKey(row)))}</span>
                {` (${row.rail})`}
              </Fragment>
            ));
          })()}
        </p>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <label className="block text-sm font-medium">
            Nhiệt độ bên trái (°C)
            <input
              required
              inputMode="decimal"
              className="mt-1 w-full rounded-lg border border-amber-400 bg-amber-50 px-3 py-2"
              value={appendDraft.leftTemp}
              onChange={(event) => { setSubmitted(false); setAppendDraft({ ...appendDraft, leftTemp: event.target.value }); }}
              aria-label="Nhiệt độ bên trái"
            />
          </label>
          <label className="block text-sm font-medium">
            Nhiệt độ ở giữa (°C)
            <input
              placeholder="chưa đo"
              inputMode="decimal"
              className="mt-1 w-full rounded-lg border border-amber-400 bg-amber-50 px-3 py-2"
              value={appendDraft.midTemp}
              onChange={(event) => { setSubmitted(false); setAppendDraft({ ...appendDraft, midTemp: event.target.value }); }}
              aria-label="Nhiệt độ ở giữa"
            />
          </label>
          <label className="block text-sm font-medium">
            Nhiệt độ bên phải (°C)
            <input
              required
              inputMode="decimal"
              className="mt-1 w-full rounded-lg border border-amber-400 bg-amber-50 px-3 py-2"
              value={appendDraft.rightTemp}
              onChange={(event) => { setSubmitted(false); setAppendDraft({ ...appendDraft, rightTemp: event.target.value }); }}
              aria-label="Nhiệt độ bên phải"
            />
          </label>
        </div>
        <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          T khóa đường:{" "}
          <span className="font-semibold">
            {appendLockTemp !== null ? `${appendLockTemp.toFixed(1)} °C` : "—"}
          </span>
          <span className="ml-1 text-xs font-medium">{appendMid !== undefined ? "(T trái + T giữa + T phải) / 3" : "(T trái + T phải) / 2 — nhập T giữa để tính / 3"}</span>
        </p>
        <p className="mt-2 text-xs text-slate-500">Ví dụ: 12+000 đến 12+250. Lý trình cuối phải lớn hơn lý trình đầu.</p>
        {submitted && (!Number.isFinite(appendLeft) || !Number.isFinite(appendRight) || !appendMidValid) && (
          <p role="alert" className="mt-3 text-sm text-red-700">Nhập nhiệt độ ray trái/giữa/phải là số (điểm giữa có thể để trống).</p>
        )}
        {submitted && appendError && <p role="alert" className="mt-3 text-sm text-red-700">{appendError}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={() => setAppendDraft(null)}>Hủy</button>
          <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Thêm</button>
        </div>
      </form>}
    </dialog>
  </div>;
});
