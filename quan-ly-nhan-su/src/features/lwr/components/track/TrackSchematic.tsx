"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Plus, RefreshCw, Shapes } from "lucide-react";
import { safeImageUrl } from "@lwr/lib/safe-url";
import {
  formatChainage,
  getPlacementSpan,
  lineTrackExtent,
  parseChainage,
  railRowKey,
  trackLineNames,
  type TrackLayout,
  type TrackPlacement,
} from "@lwr/lib/track-editor";
import type { StructureSymbol } from "@lwr/types/structure";
import type { RailJoint } from "@lwr/types/weld";
import { TrackMapCanvas } from "./TrackMapCanvas";
import { StructureLegend } from "./StructureLegend";
import type { StructureLayer } from "./RailGrid";

interface TrackSchematicProps {
  joints: RailJoint[];
  onSelectJoint: (joint: RailJoint) => void;
  layout: TrackLayout;
  symbols: StructureSymbol[];
  ready: boolean;
  symbolError: string | null;
  selectedCellId?: string | null;
  onReloadSymbols: () => void;
  onPlacement: (placement: TrackPlacement | TrackPlacement[]) => boolean;
  onRemove: (id: string) => void;
  readOnly?: boolean;
  onExtend: (count: number, line: string) => boolean;
  onPlan: (line: string, start: string, end: string) => boolean;
  onClearPlan: (line: string) => boolean;
  onInstall: (lines: string[], from: string, to: string) => boolean;
  onReplaceInstalled: (line: string, index: number, from: string, to: string) => boolean;
  onRemoveInstalled: (line: string, index: number) => void;
  children: (structures: StructureLayer) => ReactNode;
}

const inputClass = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600";

function SymbolImage({ symbol }: { symbol: StructureSymbol | undefined }) {
  const src = safeImageUrl(symbol?.image_url);
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" className="h-10 w-14 shrink-0 object-contain" decoding="async" />
    : <Shapes className="size-6 shrink-0 text-blue-600" aria-hidden="true" />;
}

/** Forms + memoized map canvas — form edits must not redraw the whole track. */
export function TrackSchematic({
  joints,
  onSelectJoint,
  layout,
  symbols,
  ready,
  symbolError,
  selectedCellId,
  onReloadSymbols,
  onPlacement,
  onRemove,
  readOnly = false,
  onExtend,
  onPlan,
  onClearPlan,
  onInstall,
  onReplaceInstalled,
  onRemoveInstalled,
  children,
}: TrackSchematicProps) {
  const lineNames = trackLineNames(layout.rows);
  const [planLine, setPlanLine] = useState(lineNames[0] ?? "TUYẾN THƯỢNG");
  const [rowKey, setRowKey] = useState("UT");
  const [structureFrom, setStructureFrom] = useState("");
  const [structureTo, setStructureTo] = useState("");
  const [planFrom, setPlanFrom] = useState("0+000");
  const [planTo, setPlanTo] = useState("");
  const [symbolId, setSymbolId] = useState("");
  const [label, setLabel] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [structureBoth, setStructureBoth] = useState(true);
  const [appendCount, setAppendCount] = useState("1");
  const [installLine, setInstallLine] = useState(lineNames[0] ?? "TUYẾN THƯỢNG");
  const [installBoth, setInstallBoth] = useState(true);
  const [installFrom, setInstallFrom] = useState("0+000");
  const [installTo, setInstallTo] = useState("");
  const [installEdit, setInstallEdit] = useState<{ line: string; index: number } | null>(null);
  const [installViewOnly, setInstallViewOnly] = useState(false);
  const schematicRef = useRef<HTMLElement>(null);
  const installFromRef = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const clearInstallEditor = useCallback(() => {
    setInstallEdit(null);
    setInstallViewOnly(false);
    setInstallBoth(true);
    setInstallFrom("0+000");
    setInstallTo("");
  }, []);

  const loadInstalledRange = useCallback((line: string, index: number, viewOnly: boolean) => {
    const range = layout.installed?.[line]?.[index];
    if (!range) return;
    setInstallLine(line);
    setInstallBoth(false);
    setInstallFrom(formatChainage(range.from));
    setInstallTo(formatChainage(range.to));
    setInstallEdit(viewOnly ? null : { line, index });
    setInstallViewOnly(viewOnly);
    setInstallNotice(
      viewOnly
        ? `Đang xem đoạn lắp ${line.replace(/^TUYẾN\s+/i, "")}: Km ${formatChainage(range.from)} – ${formatChainage(range.to)}.`
        : `Đang sửa đoạn lắp ${line.replace(/^TUYẾN\s+/i, "")}. Đổi lý trình rồi bấm Lưu thay đổi.`,
    );
    if (!viewOnly) {
      requestAnimationFrame(() => {
        installFromRef.current?.focus({ preventScroll: true });
        installFromRef.current?.scrollIntoView({ block: "center", inline: "nearest" });
      });
    } else {
      requestAnimationFrame(() => {
        const markers = schematicRef.current?.querySelectorAll<SVGSVGElement>('[data-testid="rail-grid-installed"]');
        const matches = Array.from(markers ?? []).filter((element) =>
          element.dataset.installedLine === line && element.dataset.installedIndex === String(index),
        );
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        matches[0]?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "center", inline: "start" });
        schematicRef.current?.querySelectorAll("[data-installed-highlight]").forEach((outline) => {
          outline.getAnimations().forEach((animation) => animation.cancel());
        });
        for (const marker of matches) {
          marker.querySelector("[data-installed-highlight]")?.animate(
            reducedMotion ? [{ opacity: 1 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }],
            { duration: reducedMotion ? 2400 : 600, iterations: reducedMotion ? 1 : 4 },
          );
        }
      });
    }
  }, [layout.installed]);

  const row = layout.rows.find((item) => railRowKey(item) === rowKey) ?? layout.rows[0];
  const currentSymbol = symbols.find((symbol) => symbol.id === symbolId) ?? (symbolId ? undefined : symbols[0]);
  const planLineRows = layout.rows.filter((item) => item.line === planLine);
  const hasCellsOnPlanLine = planLineRows.some((item) => item.cells.length > 0);
  const hasCells = layout.rows.some((item) => item.cells.length > 0);
  const lineExtent = lineTrackExtent(layout.rows, planLine);

  useEffect(() => {
    if (!lineNames.includes(planLine) && lineNames[0]) setPlanLine(lineNames[0]);
  }, [lineNames, planLine]);

  useEffect(() => {
    if (!ready) return;
    if (lineExtent.endMetres > lineExtent.startMetres) {
      setPlanFrom(formatChainage(lineExtent.startMetres));
      setPlanTo(formatChainage(lineExtent.endMetres));
    } else {
      setPlanFrom("0+000");
      setPlanTo("");
    }
  }, [ready, planLine, lineExtent.startMetres, lineExtent.endMetres]);

  const clearEditor = useCallback(() => {
    setEditingId(null); setLabel(""); setFormError(null);
  }, []);

  const edit = useCallback((placement: TrackPlacement) => {
    const owner = layout.rows.find((item) => railRowKey(item) === placement.rowKey);
    const lineAnchor =
      layout.rows.find((item) => item.line === owner?.line && item.rail === "Ray trái")
      ?? owner
      ?? layout.rows[0];
    setEditingId(placement.id);
    setRowKey(railRowKey(lineAnchor));
    setStructureFrom(formatChainage(getPlacementSpan(layout.rows, placement)?.startMetres ?? 0));
    setStructureTo(formatChainage(getPlacementSpan(layout.rows, placement)?.endMetres ?? 0));
    setSymbolId(placement.symbolId);
    setLabel(placement.label);
    setFormError(null);
    setNotice(null);
  }, [layout.rows]);

  const removePlacement = useCallback((id: string) => {
    onRemove(id);
    setEditingId((current) => (current === id ? null : current));
  }, [onRemove]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsedStart = parseChainage(structureFrom);
    const parsedEnd = parseChainage(structureTo);
    if (parsedStart === null || parsedEnd === null || parsedEnd <= parsedStart) {
      setFormError("Nhập lý trình đầu/cuối hợp lệ trong phạm vi tuyến đã rải.");
      return;
    }
    const startMetres = parsedStart;
    const endMetres = parsedEnd;
    if (!currentSymbol) { setFormError("Hãy chọn ký hiệu đang có trong danh mục công trình."); return; }

    function buildForLine(line: string, id: string): TrackPlacement | null {
      const lineAnchor =
        layout.rows.find((item) => item.line === line && item.rail === "Ray trái")
        ?? layout.rows.find((item) => item.line === line);
      if (!lineAnchor) return null;
      const key = railRowKey(lineAnchor);
      const span = getPlacementSpan(layout.rows, {
        rowKey: key,
        startCellId: "",
        endCellId: "",
        startMetres,
        endMetres,
      });
      if (!span) return null;
      return {
        id,
        rowKey: key,
        startCellId: span.startCell.id,
        endCellId: span.endCell.id,
        startMetres: span.startMetres,
        endMetres: span.endMetres,
        symbolId: currentSymbol!.id,
        label: label.trim() || currentSymbol!.name,
      };
    }

    const primary = buildForLine(row.line, editingId ?? crypto.randomUUID());
    if (!primary) {
      setFormError(`Lý trình không nằm trong phạm vi đã rải của ${row.line}.`);
      return;
    }

    // Thêm mới + tick “cả 2 tuyến”: nhân bản sang tuyến kia (cùng Km; lệch thì sửa tay sau).
    if (!editingId && structureBoth) {
      const otherLine = lineNames.find((line) => line !== row.line);
      const mirror = otherLine ? buildForLine(otherLine, crypto.randomUUID()) : null;
      if (mirror) {
        if (onPlacement([primary, mirror])) {
          clearEditor();
          setNotice(`Đã thêm công trình trên ${row.line.replace(/^TUYẾN\s+/i, "")} và ${otherLine!.replace(/^TUYẾN\s+/i, "")}. Lệch lý trình thì sửa từng tuyến.`);
        }
        return;
      }
      if (onPlacement(primary)) {
        clearEditor();
        setNotice(
          `Đã thêm trên ${row.line.replace(/^TUYẾN\s+/i, "")}. Tuyến kia chưa rải / không phủ lý trình này — thêm tay hoặc sửa Km sau.`,
        );
      }
      return;
    }

    if (onPlacement(primary)) {
      clearEditor();
      setNotice(editingId ? "Đã cập nhật công trình trên sơ đồ." : "Đã lưu công trình trên sơ đồ.");
    }
  }

  return (
    <section ref={schematicRef} className="space-y-3" aria-label="Bố trí công trình trên tuyến">
      <fieldset disabled={readOnly} className="contents">
      <form className="flex min-w-0 flex-wrap items-end gap-3 rounded-lg border bg-white p-4" onSubmit={(e) => {
        e.preventDefault();
        if (onPlan(planLine, planFrom, planTo)) {
          setNotice(`Đã rải ${planLine}: Km ${planFrom} – ${planTo}. Tuyến kia giữ nguyên chiều dài riêng.`);
        }
      }}>
        <div className="w-full">
          <h2 className="font-bold">Bước 1 · Khai tuyến (riêng Thượng / Hạ)</h2>
          <p className="text-xs text-slate-500">
            Mỗi tuyến rải độc lập vì chiều dài và công trình khác nhau. Chọn Thượng hoặc Hạ → nhập đầu–cuối → Rải.
            Chỉ cập nhật 2 ray trái/phải của tuyến đang chọn; tuyến còn lại không đổi.
          </p>
        </div>
        <label className="w-full text-xs text-slate-600 sm:w-auto sm:flex-1">Tuyến cần rải
          <select className={inputClass} value={planLine} onChange={(e) => setPlanLine(e.target.value)} disabled={!ready}>
            {lineNames.map((line) => <option key={line} value={line}>{line}</option>)}
          </select>
        </label>
        <label className="w-full text-xs sm:w-auto sm:flex-1">Lý trình đầu tuyến<input className={inputClass} value={planFrom} onChange={(e) => setPlanFrom(e.target.value)} placeholder="Km0+000" /></label>
        <label className="w-full text-xs sm:w-auto sm:flex-1">Chốt lý trình cuối tuyến<input className={inputClass} value={planTo} onChange={(e) => setPlanTo(e.target.value)} placeholder="Km17+584" required /></label>
        <button disabled={!ready} className="h-10 rounded border bg-blue-700 px-3 text-sm text-white">Rải / cập nhật {planLine.replace(/^TUYẾN\s+/i, "")}</button>
        <button
          type="button"
          disabled={!ready || !hasCellsOnPlanLine}
          onClick={() => {
            if (onClearPlan(planLine)) {
              setNotice(`Đã xoá rải ray ${planLine} (kèm công trình / LWR / liên kết hàn trên tuyến).`);
            }
          }}
          className="h-10 rounded border px-3 text-sm text-red-700"
          title="Xoá rải ray tuyến đang chọn; công trình và đoạn LWR trên tuyến sẽ xoá kèm (có hỏi xác nhận)."
        >
          Xoá rải {planLine.replace(/^TUYẾN\s+/i, "")}
        </button>
        {hasCellsOnPlanLine && lineExtent.endMetres > lineExtent.startMetres ? (
          <p className="w-full text-xs text-emerald-700">
            Đang chọn {planLine}: Km {formatChainage(lineExtent.startMetres)} – {formatChainage(lineExtent.endMetres)}
            {" · "}
            {((lineExtent.endMetres - lineExtent.startMetres) / 1000).toFixed(2)} km
          </p>
        ) : (
          <p className="w-full text-xs text-slate-500">{planLine}: chưa rải.</p>
        )}
        <ul className="w-full space-y-0.5 text-[11px] text-slate-600">
          {lineNames.map((line) => {
            const span = lineTrackExtent(layout.rows, line);
            const independent = span.endMetres > span.startMetres;
            return (
              <li key={line}>
                {line}:{" "}
                {independent
                  ? `Km ${formatChainage(span.startMetres)} – ${formatChainage(span.endMetres)} · ${((span.endMetres - span.startMetres) / 1000).toFixed(2)} km`
                  : "chưa rải"}
              </li>
            );
          })}
        </ul>
        <p className="w-full text-[11px] font-medium text-slate-500">
          Thượng và Hạ độc lập — không bắt buộc cùng chiều dài.
        </p>
      </form>

      <form
        className="flex min-w-0 flex-wrap items-end gap-3 rounded-lg border bg-white p-4"
        aria-label="Cập nhật lắp đặt ray"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (installViewOnly) return;
          const start = parseChainage(installFrom);
          const end = parseChainage(installTo);
          if (!installTo.trim()) {
            setInstallNotice("Vui lòng nhập lý trình cuối, ví dụ Km3+500.");
            return;
          }
          if (!installFrom.trim() || start === null || end === null || end <= start) {
            setInstallNotice("Nhập lý trình dạng 0+000. Lý trình cuối phải lớn hơn lý trình đầu.");
            return;
          }
          setInstallNotice(null);
          if (installEdit) {
            if (onReplaceInstalled(installEdit.line, installEdit.index, installFrom, installTo)) {
              setInstallNotice(`Đã sửa đoạn lắp ${installEdit.line.replace(/^TUYẾN\s+/i, "")}: ${installFrom} – ${installTo}.`);
              clearInstallEditor();
            }
            return;
          }
          const lines = installBoth ? lineNames : [installLine];
          if (onInstall(lines, installFrom, installTo)) {
            setInstallNotice(
              `Đã lắp ray ${installFrom} – ${installTo} trên ${lines.map((l) => l.replace(/^TUYẾN\s+/i, "")).join(" + ")} (cả 2 ray trái/phải của tuyến). Lệch Km giữa Thượng/Hạ thì bỏ tick và nhập từng tuyến.`,
            );
          }
        }}
      >
        <h2 className="w-full font-bold">Cập nhật lắp đặt ray</h2>
        {readOnly && <p className="w-full text-xs text-slate-600">Tài khoản này chỉ có quyền xem sơ đồ ray.</p>}
        <label className="w-full text-xs text-slate-600 sm:w-auto sm:flex-1">Tuyến lắp
          <select className={inputClass} value={installLine} onChange={(e) => setInstallLine(e.target.value)} disabled={!ready || installBoth || installViewOnly || Boolean(installEdit)}>
            {lineNames.map((line) => <option key={line} value={line}>{line}</option>)}
          </select>
        </label>
        {!installEdit && !installViewOnly ? (
          <label className="flex h-10 items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={installBoth} onChange={(e) => setInstallBoth(e.target.checked)} />
            Cùng lúc cả Thượng + Hạ
          </label>
        ) : null}
        <label className="w-full text-xs sm:w-auto sm:flex-1">Lý trình đầu<input ref={installFromRef} className={inputClass} value={installFrom} onChange={(e) => setInstallFrom(e.target.value)} placeholder="Km0+000" disabled={installViewOnly} /></label>
        <label className="w-full text-xs sm:w-auto sm:flex-1">Lý trình cuối<input className={inputClass} value={installTo} onChange={(e) => setInstallTo(e.target.value)} placeholder="Km3+500" required disabled={installViewOnly} /></label>
        {!installViewOnly ? (
          <button type="submit" disabled={!ready} className="h-10 rounded border bg-red-600 px-3 text-sm text-white disabled:opacity-40">
            {installEdit ? "Lưu thay đổi" : "Cập nhật lắp ray"}
          </button>
        ) : null}
        {(installEdit || installViewOnly) ? (
          <button type="button" onClick={() => { clearInstallEditor(); setInstallNotice(null); }} className="h-10 rounded border px-3 text-sm">Hủy</button>
        ) : null}
        {installNotice ? (
          <p role="status" className="w-full text-sm text-slate-700">{installNotice}</p>
        ) : null}
        <div className="grid w-full grid-cols-2 gap-3">
          {[...lineNames].sort((a, b) => Number(b === "TUYẾN HẠ") - Number(a === "TUYẾN HẠ")).map((line) => (
            <div key={line} className="min-w-0">
              <h3 className="mb-1 text-xs font-semibold text-red-600">{line}</h3>
              <ul className="space-y-1 text-[11px] text-slate-600">
                {(layout.installed?.[line] ?? []).map((range, index) => (
                  <li key={index} className="flex flex-wrap items-center gap-x-2">
                    <span>Km {formatChainage(range.from)} – {formatChainage(range.to)}</span>
                    <button type="button" className="text-blue-700 underline" onClick={() => loadInstalledRange(line, index, true)}>Xem</button>
                    <button type="button" className="text-amber-700 underline" onClick={() => loadInstalledRange(line, index, false)}>Sửa</button>
                    <button type="button" className="text-red-700 underline" onClick={() => { onRemoveInstalled(line, index); if (installEdit?.line === line && installEdit.index === index) clearInstallEditor(); }}>Xóa</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </form>
      </fieldset>

      <TrackMapCanvas layout={layout}>
        {children({ placements: layout.placements, symbols, editingPlacementId: editingId, onEditPlacement: readOnly ? () => {} : edit, onRemovePlacement: readOnly ? () => {} : removePlacement })}
      </TrackMapCanvas>

      <fieldset disabled={readOnly} className="contents">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Bước 2 · Nhập công trình trên tuyến</h2>
            <p className="mt-1 text-xs text-slate-500">
              Chọn Thượng hoặc Hạ (không phân trái/phải). Tick “cả 2 tuyến” khi thêm mới → nhân bản cùng lý trình sang tuyến kia; lệch chút thì sửa tay sau.
            </p>
          </div>
          <Link href="/lwr-cong-trinh" className="text-sm font-medium text-blue-700 underline">Danh mục ký hiệu</Link>
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
            <label className="text-xs text-slate-600">Tuyến (Thượng / Hạ)<select className={inputClass} value={row?.line ?? ""} onChange={(event) => { const first = layout.rows.find((item) => item.line === event.target.value && item.rail === "Ray trái") ?? layout.rows.find((item) => item.line === event.target.value); if (first) { setRowKey(railRowKey(first)); setStructureFrom(""); setStructureTo(""); } }} disabled={!ready}>{Array.from(new Map(layout.rows.map((item) => [item.line, item.line])).keys()).map((line) => <option key={line} value={line}>{line}</option>)}</select></label>
            <label className="text-xs text-slate-600">Lý trình đầu công trình<input className={inputClass} value={structureFrom} onChange={e => setStructureFrom(e.target.value)} placeholder="Km0+123" /></label>
            <label className="text-xs text-slate-600">Lý trình cuối công trình<input className={inputClass} value={structureTo} onChange={e => setStructureTo(e.target.value)} placeholder="Km0+789" /></label>
            <label className="text-xs text-slate-600">Ký hiệu công trình<select className={inputClass} value={currentSymbol?.id ?? ""} onChange={(event) => setSymbolId(event.target.value)} disabled={!ready || !symbols.length}><option value="" disabled>Chọn từ danh mục ký hiệu</option>{symbols.map((symbol) => <option key={symbol.id} value={symbol.id}>{symbol.name} ({symbol.code})</option>)}</select></label>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {!editingId ? (
              <label className="flex h-10 items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={structureBoth} onChange={(e) => setStructureBoth(e.target.checked)} />
                Thêm cả 2 tuyến (cùng Km)
              </label>
            ) : null}
            <label className="min-w-48 flex-1 text-xs text-slate-600">Tên hiển thị (tùy chọn)<input className={inputClass} value={label} onChange={(event) => setLabel(event.target.value)} placeholder={currentSymbol?.name ?? "Ví dụ: Cầu C1"} maxLength={120} /></label>
            <div className="flex h-10 items-center gap-2 rounded-md bg-slate-50 px-2 text-xs text-slate-600"><SymbolImage symbol={currentSymbol} /><span>{`${structureFrom} – ${structureTo}`}</span></div>
            <button type="submit" disabled={!ready || !currentSymbol || !hasCells} className="flex h-10 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-sm font-medium text-white disabled:opacity-40">{editingId ? <Check className="size-4" /> : <Plus className="size-4" />}{editingId ? "Lưu thay đổi" : "Thêm lên sơ đồ"}</button>
            {editingId && <button type="button" onClick={clearEditor} className="h-10 rounded-md border px-3 text-sm">Hủy sửa</button>}
            <button type="button" onClick={onReloadSymbols} className="flex h-10 items-center gap-1.5 rounded-md border px-3 text-sm"><RefreshCw className="size-4" />Cập nhật ký hiệu</button>
          </div>
          {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
          {symbolError && <p role="alert" className="text-sm text-red-700">{symbolError}</p>}
          {!symbols.length && ready && !symbolError && <p className="text-sm text-slate-500">Danh mục chưa có ký hiệu. Thêm ký hiệu tại trang Công trình rồi bấm Cập nhật ký hiệu.</p>}
          {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
        </form>
        <form className="mt-4 flex flex-wrap items-end gap-3 border-t pt-3" onSubmit={(event) => {
          event.preventDefault();
          const count = Number(appendCount);
          if (!Number.isInteger(count) || count < 1 || count > 100) { setFormError("Mỗi lần ghép từ 1 đến 100 thanh trên mỗi dải của tuyến đang chọn."); return; }
          if (onExtend(count, planLine)) {
            setFormError(null);
            setNotice(`Đã ghép thêm ${count} thanh × 500 m trên 2 ray của ${planLine}.`);
          }
        }}>
          <label className="text-xs text-slate-600">Số thanh ghép thêm / dải (theo tuyến Bước 1)
            <input type="number" min={1} max={100} step={1} value={appendCount} onChange={(event) => setAppendCount(event.target.value)} className={`${inputClass} max-w-40`} />
          </label>
          <button disabled={!ready} className="flex h-10 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-800 disabled:opacity-40">
            <Plus className="size-4" />Ghép thêm · {planLine.replace(/^TUYẾN\s+/i, "")}
          </button>
          <p className="pb-2 text-xs text-slate-500">
            {hasCellsOnPlanLine && lineExtent.endMetres > lineExtent.startMetres
              ? `Ghép trên ${planLine}: Km ${formatChainage(lineExtent.startMetres)} – ${formatChainage(lineExtent.endMetres)}. Thanh mới 500 m, T khóa 35°C.`
              : `Chưa rải ${planLine}. Dùng Bước 1 hoặc ghép sẽ tạo từ Km 0+000.`}
          </p>
        </form>
      </div>

      </fieldset>

      <StructureLegend layout={layout} symbols={symbols} />
    </section>
  );
}
