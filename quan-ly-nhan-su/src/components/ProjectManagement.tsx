"use client";
import { useDisplayFormat } from "@/i18n/useDisplayFormat";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaretLeft, CaretRight, DotsThree, MagnifyingGlass, X } from "@/components/icons";
import ComboBoxInput from "@/components/ComboBoxInput";
import {
  type MachineRunSchedule,
} from "@/data/machineAssignments";
import { type ProjectPersonnel } from "@/data/projectPersonnel";
import { type ProjectWeld, type ProjectWeldStatus } from "@/data/projectWelds";
import { type Project, type TheoreticalProgressRow } from "@/data/projects";
import { WELD_TYPE_OPTIONS } from "@/data/weldTypes";
import { useProjectsData } from "@/hooks/useProjectsData";
import { compareNewestDate } from "@/lib/dateOrder";
import {
  loadMachineRunScheduleBundle,
} from "@/lib/machineRunSchedulesDb";
import {
  buildDailyWeldPlan,
  clampOffDaysToRange,
  deleteDuAn,
  insertDuAn,
  loadProjectTheoreticalProgress,
  loadTheoreticalProgressViewRows,
  projectDurationDays,
  projectWorkingDays,
  saveTheoreticalProgress,
  updateDuAn,
  type TheoreticalProgressViewRow,
} from "@/lib/projectsDb";
import {
  downloadTheoreticalProgressExcelTemplate,
  exportTheoreticalProgressToExcel,
  groupTheoreticalProgressByProject,
  parseTheoreticalProgressExcel,
} from "@/lib/parseTheoreticalProgressExcel";
import {
  loadPersonnelPickerRows,
  type PersonnelCertificateRow,
} from "@/lib/personnelCertificatesDb";
import { useCatalogOptions } from "@/hooks/useSystemCatalogs";
import { loadMachinePickerOptions } from "@/lib/machineCatalogDb";
import { REPORT_MACHINES } from "@/lib/weldReportData";
import { loadTongMoiHanNam } from "@/lib/tongMoiHanNamDb";
import ProjectEquipmentTable from "@/components/ProjectEquipmentTable";

const MACHINE_TYPES = [...REPORT_MACHINES];
/** Mỗi trang giữ trọn các ngày, tối đa khoảng này dòng dự án. */
const PROGRESS_PAGE_ROW_CAP = 24;
type ProjectMachineOption = { code: string; name: string; model?: string; weldingTechnology?: string; group?: "welding" | "other" | "materials"; quantity?: number };
type ProjectPersonnelOption = Pick<
  PersonnelCertificateRow,
  "employee_id" | "ho_ten" | "chuc_vu" | "ma_nhan_su" | "to_han"
>;

function personnelRowsFromIds(
  projectId: string,
  ids: string[],
  options: ProjectPersonnelOption[],
): ProjectPersonnel[] {
  return ids
    .map((id): ProjectPersonnel | null => {
      const person = options.find((row) => row.employee_id === id);
      if (!person && !id.trim()) return null;
      return {
        id: person?.employee_id || id,
        projectId,
        name: person?.ho_ten?.trim() || id,
        position: person?.chuc_vu?.trim() || person?.to_han?.trim() || "",
        role: "Nhân viên",
        onDuty: true,
        weldsToday: 0,
      };
    })
    .filter((row): row is ProjectPersonnel => row !== null);
}

const statusStyle: Record<Project["status"], string> = {
  "Đang triển khai": "bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs",
  "Hoàn thành": "bg-blue-50 text-[#0047AB] border border-blue-200 shadow-2xs",
  "Tạm dừng": "bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs",
};

const weldStatusStyle: Record<ProjectWeldStatus, string> = {
  Đạt: "bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs",
  Lỗi: "bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs",
  "Chờ kiểm tra": "bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs",
};

const statusOptions: Project["status"][] = ["Đang triển khai", "Hoàn thành", "Tạm dừng"];

type DetailTab = "info" | "personnel" | "progress" | "machines";

function viDate(iso: string) {
  return new Date(iso + "T00:00:00").toLocaleDateString("vi-VN");
}

function viWeekday(iso: string) {
  return new Date(iso + "T00:00:00").toLocaleDateString("vi-VN", { weekday: "long" });
}

type TheoreticalDayGroup = {
  ngay: string;
  rows: TheoreticalProgressViewRow[];
  totalWelds: number;
};

function groupProgressByDay(rows: TheoreticalProgressViewRow[]): TheoreticalDayGroup[] {
  const groups: TheoreticalDayGroup[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last?.ngay === row.ngay) {
      last.rows.push(row);
      last.totalWelds += row.so_moi_han;
    } else {
      groups.push({ ngay: row.ngay, rows: [row], totalWelds: row.so_moi_han });
    }
  }
  return groups;
}

function paginateDayGroups(groups: TheoreticalDayGroup[], rowCap: number): TheoreticalDayGroup[][] {
  const pages: TheoreticalDayGroup[][] = [];
  let page: TheoreticalDayGroup[] = [];
  let count = 0;
  for (const group of groups) {
    if (page.length > 0 && count + group.rows.length > rowCap) {
      pages.push(page);
      page = [];
      count = 0;
    }
    page.push(group);
    count += group.rows.length;
  }
  if (page.length > 0) pages.push(page);
  return pages;
}

function emptyProject(): Project {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const firstDayOfCurrentMonth = `${today.slice(0, 8)}01`;
  return {
    id: "",
    name: "",
    maDuAn: "",
    manager: "",
    managerId: undefined,
    plant: "",
    staffCount: 0,
    machineCount: 0,
    status: "Đang triển khai",
    startDate: firstDayOfCurrentMonth,
    endDate: today,
    location: "",
    contractPartner: "",
    plannedWeldCount: 0,
    personnelIds: [],
    machineTypes: [],
    weldTypes: [],
    railTypes: [],
    offDays: [],
  };
}

function toggleItem(list: string[], item: string) {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

const WEEKDAYS_VI = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MONTHS_VI = [
  "Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6",
  "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12",
];

function OffDaysCalendar({
  startDate,
  endDate,
  offDays,
  onChange,
  readOnly,
}: {
  startDate: string;
  endDate: string;
  offDays: string[];
  onChange: (next: string[]) => void;
  readOnly: boolean;
}) {
  const initialView = startDate ? new Date(`${startDate}T00:00:00`) : new Date();
  const [viewDate, setViewDate] = useState(initialView);
  const offSet = useMemo(() => new Set(offDays), [offDays]);

  useEffect(() => {
    if (startDate) setViewDate(new Date(`${startDate}T00:00:00`));
  }, [startDate]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const startPad = (firstDay.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: startPad + daysInMonth }, (_, index) => {
    if (index < startPad) return null;
    return index - startPad + 1;
  });

  function isoForDay(day: number) {
    const m = String(month + 1).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    return `${year}-${m}-${d}`;
  }

  function inProjectRange(iso: string) {
    if (!startDate || !endDate) return false;
    return iso >= startDate && iso <= endDate;
  }

  function toggleDay(iso: string) {
    if (readOnly || !inProjectRange(iso)) return;
    onChange(toggleItem(offDays, iso).sort());
  }

  const sortedOff = [...offDays].sort();

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs sm:text-[13px] font-semibold text-slate-700">Ngày nghỉ dự án</div>
          <p className="mt-0.5 text-[11px] font-normal text-slate-500">
            Bấm ngày trong khoảng dự án để đánh dấu nghỉ. Ngày nghỉ không được chia mối hàn lý thuyết.
          </p>
        </div>
        <div className="shrink-0 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold font-mono text-amber-800">
          {offDays.length} ngày nghỉ
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={readOnly}
          onClick={() => setViewDate(new Date(year, month - 1, 1))}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          aria-label="Tháng trước"
        >
          <CaretLeft size={14} weight="bold" />
        </button>
        <div className="text-sm font-bold text-slate-900">
          {MONTHS_VI[month]} {year}
        </div>
        <button
          type="button"
          disabled={readOnly}
          onClick={() => setViewDate(new Date(year, month + 1, 1))}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          aria-label="Tháng sau"
        >
          <CaretRight size={14} weight="bold" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS_VI.map((label) => (
          <div key={label} className="py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
            {label}
          </div>
        ))}
        {cells.map((day, index) => {
          if (!day) return <div key={`pad-${index}`} />;
          const iso = isoForDay(day);
          const inRange = inProjectRange(iso);
          const isOff = offSet.has(iso);
          return (
            <button
              key={iso}
              type="button"
              disabled={readOnly || !inRange}
              onClick={() => toggleDay(iso)}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                isOff
                  ? "bg-amber-500 text-white shadow-xs"
                  : inRange
                    ? "bg-slate-50 text-slate-800 hover:bg-blue-50 hover:text-[#0047AB] cursor-pointer"
                    : "text-slate-300 cursor-not-allowed"
              } disabled:cursor-default`}
              title={isOff ? "Bỏ ngày nghỉ" : inRange ? "Chọn ngày nghỉ" : "Ngoài khoảng dự án"}
            >
              {day}
            </button>
          );
        })}
      </div>

      {sortedOff.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {sortedOff.map((day) => (
            <button
              key={day}
              type="button"
              disabled={readOnly}
              onClick={() => toggleDay(day)}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:hover:bg-amber-50 cursor-pointer disabled:cursor-default"
              title={readOnly ? undefined : "Bỏ ngày nghỉ"}
            >
              {viDate(day)}
              {!readOnly && <span aria-hidden>×</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CheckboxGroup({
  label,
  hint,
  options,
  selected,
  onChange,
  readOnly,
  renderLabel,
  searchable = false,
}: {
  label: string;
  hint?: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  readOnly: boolean;
  renderLabel?: (option: string) => string;
  searchable?: boolean;
}) {
  const display = renderLabel ?? ((option: string) => option);
  const [search, setSearch] = useState("");
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  const visibleOptions = options.filter((option) => normalize(display(option)).includes(normalize(search.trim())))
    .sort((a, b) => Number(selected.includes(b)) - Number(selected.includes(a)));

  if (readOnly) {
    return (
      <div className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        {label}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {selected.length > 0 ? (
            selected.map((item) => (
              <span
                key={item}
                className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700"
              >
                {display(item)}
              </span>
            ))
          ) : (
            <span className="text-xs sm:text-sm font-normal text-slate-400">Chưa chọn</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <fieldset className="block min-w-0 text-xs sm:text-[13px] font-semibold text-slate-700">
      <legend className="flex flex-wrap items-center gap-2">
        <span>{label}</span>
        {selected.length > 0 && (
          <span className="inline-flex items-center rounded-full bg-[#0047AB] px-2 py-0.5 text-[11px] font-bold text-white font-mono">
            {selected.length}
          </span>
        )}
      </legend>
      {hint ? <p className="mt-1 text-xs font-normal text-slate-500">{hint}</p> : null}
      {searchable && <input type="search" aria-label={`Tìm ${label.toLowerCase()}`} placeholder="Gõ tên để tìm…" value={search} onChange={(e) => setSearch(e.target.value)} className="mt-2 h-9 w-full rounded-lg border border-slate-300 px-3 font-normal" />}
      <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 p-2 space-y-0.5">
        <label className="flex items-center gap-2 px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-white rounded-lg cursor-pointer transition-colors border-b border-slate-200/80 pb-2 mb-0.5">
          <input
            type="checkbox"
            checked={visibleOptions.length > 0 && visibleOptions.every((opt) => selected.includes(opt))}
            disabled={visibleOptions.length === 0}
            onChange={() => {
              const all = visibleOptions.every((opt) => selected.includes(opt));
              onChange(all ? selected.filter((opt) => !visibleOptions.includes(opt)) : Array.from(new Set([...selected, ...visibleOptions])));
            }}
            className="h-4 w-4 rounded border-slate-300 accent-[#0047AB] cursor-pointer shrink-0"
          />
          <span>Tất cả</span>
        </label>
        {visibleOptions.map((option) => (
          <label
            key={option}
            className="flex items-center gap-2 px-2.5 py-1.5 text-xs sm:text-sm text-slate-700 hover:bg-white rounded-lg cursor-pointer transition-colors"
          >
            <input
              type="checkbox"
              checked={selected.includes(option)}
              onChange={() => onChange(toggleItem(selected, option))}
              className="h-4 w-4 rounded border-slate-300 accent-[#0047AB] cursor-pointer shrink-0"
            />
            <span className="truncate">{display(option)}</span>
          </label>
        ))}
        {visibleOptions.length === 0 && <p className="p-2 font-normal text-slate-500">Không tìm thấy kết quả</p>}
      </div>
    </fieldset>
  );
}

function TabAddButton({
  label,
  readOnly,
  onAdd,
  onStartEdit,
}: {
  label: string;
  readOnly: boolean;
  onAdd: () => void;
  onStartEdit?: (addAction?: () => void) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => (readOnly ? onStartEdit?.(onAdd) : onAdd())}
      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#0047AB]/30 bg-[#0047AB]/5 px-3 text-xs font-semibold text-[#0047AB] hover:bg-[#0047AB]/10 cursor-pointer transition-colors"
    >
      <span className="text-base leading-none">+</span>
      {label}
    </button>
  );
}

function ProjectTheoreticalProgressTab({
  projectName,
  rows,
  offDays = [],
}: {
  projectName: string;
  rows: TheoreticalProgressRow[];
  offDays?: string[];
}) {
  const { locale } = useDisplayFormat();
  const total = rows.reduce((sum, row) => sum + row.so_moi_han, 0);
  const offDaySet = new Set(offDays);
  const displayRows = [...rows].sort((a, b) => compareNewestDate(a.ngay, b.ngay));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs sm:text-sm text-slate-500">
          <strong className="font-semibold text-slate-900 font-mono tabular-nums">{rows.length}</strong> ngày ·{" "}
          <strong className="font-semibold text-[#0047AB] font-mono tabular-nums">{total.toLocaleString(locale)}</strong>{" "}
          mối hàn lý thuyết
        </div>
        <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-[#0047AB]">
          Tự động tạo từ thông tin dự án
        </span>
      </div>
      <div className="table-scroll overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-2xs">
        <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <th className="px-3.5 py-2.5">Ngày</th>
              <th className="px-3.5 py-2.5">Dự án</th>
              <th className="px-3.5 py-2.5 text-right">Số mối hàn</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {displayRows.map((row, index) => (
              <tr key={`${row.ngay}-${index}`} className="hover:bg-slate-50/80 transition-colors">
                <td className="px-3.5 py-2.5">
                  <span className="font-mono text-slate-900">{viDate(row.ngay)}</span>
                </td>
                <td className="px-3.5 py-2.5 font-medium text-slate-900">{projectName}</td>
                <td className="px-3.5 py-2.5 text-right">
                  {offDaySet.has(row.ngay) ? (
                    <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      Ngày nghỉ · 0
                    </span>
                  ) : (
                    <span className="font-mono font-semibold tabular-nums text-[#0047AB]">
                      {row.so_moi_han.toLocaleString(locale)}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-8 text-center text-slate-500">
                  Nhập tổng mối hàn và khoảng ngày tại tab Thông tin để hệ thống tự tạo kế hoạch.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AllTheoreticalProgressTable({
  rows,
  loading,
  importing,
  onDownloadTemplate,
  onUploadExcel,
  onExportExcel,
  onChangeRow,
}: {
  rows: TheoreticalProgressViewRow[];
  loading: boolean;
  importing: boolean;
  onDownloadTemplate: () => void;
  onUploadExcel: (file: File | null) => void;
  onExportExcel: () => void;
  onChangeRow: (row: TheoreticalProgressViewRow, next: TheoreticalProgressRow | null) => Promise<boolean>;
}) {
  const { locale } = useDisplayFormat();
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<{ key: string; date: string; count: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [page, setPage] = useState(1);
  const dayGroups = useMemo(
    () => groupProgressByDay(rows.filter((row) => row.so_moi_han > 0)),
    [rows],
  );
  const pages = useMemo(() => paginateDayGroups(dayGroups, PROGRESS_PAGE_ROW_CAP), [dayGroups]);
  const totalPages = Math.max(1, pages.length);
  const currentPage = Math.min(page, totalPages);
  const pageGroups = pages[currentPage - 1] ?? [];

  useEffect(() => {
    setPage(1);
  }, [rows]);

  async function changeRow(row: TheoreticalProgressViewRow, remove = false) {
    if (savingRef.current || importing) return;
    if (remove && !window.confirm(`Xóa kế hoạch ngày ${viDate(row.ngay)} của dự án ${row.du_an}?`)) return;
    if (!remove && (!editing?.date || !editing.count.trim() || !Number.isSafeInteger(Number(editing.count)) || Number(editing.count) < 0)) {
      window.alert("Nhập ngày hợp lệ và số mối hàn là số nguyên không âm.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await onChangeRow(row, remove ? null : { ngay: editing!.date, so_moi_han: Number(editing!.count) });
      if (saved) setEditing(null);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
      <div className="border-b border-slate-200 px-4 sm:px-5 py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900">
              Tiến độ lý thuyết
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Nhóm theo ngày — trong mỗi ngày liệt kê các dự án có mối hàn dự kiến. Tải mẫu Excel hoặc nhập file để cập nhật.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadTemplate}
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Tải mẫu Excel
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
              onChange={(e) => {
                onUploadExcel(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={importing || saving}
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-9 items-center rounded-lg border border-[#0047AB] bg-white px-3 text-xs font-semibold text-[#0047AB] hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
            >
              {importing ? "Đang nhập…" : "Tải Excel lên"}
            </button>
            <button
              type="button"
              disabled={!rows.length}
              onClick={onExportExcel}
              className="inline-flex h-9 items-center rounded-lg border border-emerald-600 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
            >
              Xuất Excel ({rows.length})
            </button>
          </div>
        </div>
      </div>
      <div className="table-scroll overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <th className="px-4 py-3">Dự án trong ngày</th>
              <th className="px-3.5 py-3 text-right">Số mối hàn</th>
              <th className="px-3.5 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          {loading ? (
            <tbody>
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-slate-500">
                  Đang tải tiến độ lý thuyết…
                </td>
              </tr>
            </tbody>
          ) : pageGroups.length > 0 ? (
            pageGroups.map((group) => (
              <tbody key={group.ngay} className="border-t border-slate-200">
                <tr className="bg-slate-50/90">
                  <td colSpan={3} className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">{viDate(group.ngay)}</span>
                        <span className="text-xs font-medium capitalize text-slate-500">{viWeekday(group.ngay)}</span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {group.rows.length.toLocaleString(locale)} dự án
                        </span>
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#0047AB]">
                        {group.totalWelds.toLocaleString(locale)} mối hàn
                      </span>
                    </div>
                  </td>
                </tr>
                {group.rows.map((row) => {
                  const rowKey = `${row.du_an_id}-${row.ngay}`;
                  const draft = editing?.key === rowKey ? editing : null;
                  return (
                    <tr key={rowKey} className="border-t border-slate-100 hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-2.5 pl-8 font-medium text-slate-900">
                        {draft ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <input aria-label="Ngày kế hoạch" type="date" disabled={saving} value={draft.date} onChange={(e) => setEditing({ ...draft, date: e.target.value })} className="rounded border border-slate-300 p-1" />
                            <span>{row.du_an}</span>
                          </div>
                        ) : row.du_an}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0047AB]">
                        {draft ? <input aria-label="Số mối hàn kế hoạch" type="number" min="0" step="1" disabled={saving} value={draft.count} onChange={(e) => setEditing({ ...draft, count: e.target.value })} className="w-24 rounded border border-slate-300 p-1 text-right" /> : row.so_moi_han.toLocaleString(locale)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        {draft ? <>
                          <button disabled={saving || importing} onClick={() => void changeRow(row)} className="px-2 text-blue-700 disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu"}</button>
                          <button disabled={saving} onClick={() => setEditing(null)} className="px-2 text-slate-600">Hủy</button>
                        </> : <>
                          <button disabled={saving || importing} onClick={() => setEditing({ key: rowKey, date: row.ngay, count: String(row.so_moi_han) })} className="px-2 text-blue-700 disabled:opacity-50">Sửa</button>
                          <button disabled={saving || importing} onClick={() => void changeRow(row, true)} className="px-2 text-rose-700 disabled:opacity-50">Xóa</button>
                        </>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))
          ) : (
            <tbody>
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-slate-500">
                  Chưa có kế hoạch. Tải mẫu Excel hoặc mở dự án để tạo tiến độ theo ngày.
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <div>
            Trang <strong className="font-mono text-slate-800">{currentPage}</strong> /{" "}
            <strong className="font-mono text-slate-800">{totalPages}</strong>
            {" · "}
            {dayGroups.length.toLocaleString(locale)} ngày
            {" · "}
            {dayGroups.reduce((sum, group) => sum + group.rows.length, 0).toLocaleString(locale)} dòng có mối hàn
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
              className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ProjectInfoFields({
  form,
  setForm,
  readOnly,
  personnelOptions,
  machineOptions,
  railOptions,
  weldOptions,
}: {
  form: Project;
  setForm: (p: Project) => void;
  readOnly: boolean;
  personnelOptions: ProjectPersonnelOption[];
  machineOptions: ProjectMachineOption[];
  railOptions: string[];
  weldOptions: string[];
}) {
  const { locale } = useDisplayFormat();
  const [managerSuggestionsOpen, setManagerSuggestionsOpen] = useState(false);
  function updateForm(patch: Partial<Project>) {
    const next = { ...form, ...patch };
    next.staffCount = next.personnelIds.length;
    next.machineCount = next.machineTypes.reduce((sum, code) => sum + (next.machineQuantities?.[code] ?? 1), 0);
    next.offDays = clampOffDaysToRange(
      next.offDays ?? [],
      next.startDate,
      next.endDate,
    );
    if (patch.startDate !== undefined || patch.endDate !== undefined || patch.plannedWeldCount !== undefined || patch.offDays !== undefined) {
    next.theoreticalProgress = buildDailyWeldPlan(
      next.plannedWeldCount,
      next.startDate,
      next.endDate,
      next.offDays,
    );
    }
    setForm(next);
  }

  const durationDays = projectDurationDays(form.startDate, form.endDate);
  const workingDays = projectWorkingDays(form.startDate, form.endDate, form.offDays ?? []);
  const averagePerDay = workingDays > 0 ? form.plannedWeldCount / workingDays : 0;
  const managerSuggestions = useMemo(() => {
    const query = form.manager.trim().toLocaleLowerCase("vi");
    return personnelOptions
      .filter((person) => {
        const position = person.chuc_vu?.trim().toLocaleLowerCase("vi") ?? "";
        if (position && !position.includes("thợ hàn") && !position.includes("tổ trưởng")) return false;
        if (!query) return true;
        return [person.ho_ten, person.ma_nhan_su || "", person.chuc_vu || ""]
          .some((value) => value.toLocaleLowerCase("vi").includes(query));
      })
      .slice(0, 12);
  }, [form.manager, personnelOptions]);

  return (
    <div className="space-y-3.5">
      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Tên dự án
        <input
          readOnly={readOnly}
          value={form.name}
          onChange={(e) => updateForm({ name: e.target.value })}
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 transition-all duration-150"
        />
      </label>
      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Mã dự án
        <input
          readOnly={readOnly}
          value={form.maDuAn ?? ""}
          onChange={(e) => updateForm({ maDuAn: e.target.value })}
          placeholder="VD: HN01"
          autoComplete="off"
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm font-mono text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 transition-all duration-150"
        />
      </label>
      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Người phụ trách
        {readOnly ? (
          <div className="mt-1.5 h-10 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs sm:text-sm text-slate-900">
            {form.manager || <span className="text-slate-400">Chưa chọn</span>}
          </div>
        ) : (
          <div className="relative mt-1.5">
            <input
              value={form.manager}
              onChange={(e) => {
                updateForm({ manager: e.target.value, managerId: undefined });
                setManagerSuggestionsOpen(true);
              }}
              onFocus={() => setManagerSuggestionsOpen(true)}
              onBlur={() => window.setTimeout(() => setManagerSuggestionsOpen(false), 150)}
              placeholder="Gõ tên hoặc mã nhân sự để chọn"
              autoComplete="off"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:text-sm font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 hover:text-slate-900 transition-all duration-150"
            />
            {managerSuggestionsOpen && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                {managerSuggestions.length > 0 ? managerSuggestions.map((person) => (
                  <button
                    key={person.employee_id}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      updateForm({ manager: person.ho_ten, managerId: person.employee_id });
                      setManagerSuggestionsOpen(false);
                    }}
                    className="block w-full px-3 py-2 text-left hover:bg-blue-50"
                  >
                    <span className="block text-sm font-semibold text-slate-900">{person.ho_ten}</span>
                    <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                      {[person.ma_nhan_su, person.chuc_vu, person.to_han].filter(Boolean).join(" · ") || "Nhân sự"}
                    </span>
                  </button>
                )) : (
                  <div className="px-3 py-2 text-xs font-normal text-slate-500">Không tìm thấy nhân sự phù hợp</div>
                )}
              </div>
            )}
            {form.managerId && (
              <div className="mt-1 text-[11px] font-medium text-emerald-700">Đã liên kết hồ sơ nhân sự</div>
            )}
          </div>
        )}
      </label>
      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Vị trí
        <input
          readOnly={readOnly}
          value={form.location}
          onChange={(e) => updateForm({ location: e.target.value })}
          placeholder="VD: Hà Nội · Km 12+450"
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 transition-all duration-150"
        />
      </label>
      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Đối tác hợp đồng
        <input
          readOnly={readOnly}
          value={form.contractPartner ?? ""}
          onChange={(e) => updateForm({ contractPartner: e.target.value })}
          placeholder="VD: Tổng công ty Đường sắt Việt Nam"
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 transition-all duration-150"
        />
      </label>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
          Từ ngày
          <input
            readOnly={readOnly}
            type="date"
            value={form.startDate}
            onChange={(e) => updateForm({ startDate: e.target.value })}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 font-mono"
          />
        </label>
        <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
          Tới ngày
          <input
            readOnly={readOnly}
            type="date"
            min={form.startDate}
            value={form.endDate}
            onChange={(e) => updateForm({ endDate: e.target.value })}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 font-mono"
          />
        </label>
      </div>

      <OffDaysCalendar
        startDate={form.startDate}
        endDate={form.endDate}
        offDays={form.offDays ?? []}
        onChange={(offDays) => updateForm({ offDays })}
        readOnly={readOnly}
      />

      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Tổng mối hàn dự tính
        <input
          readOnly={readOnly}
          type="number"
          min={0}
          step={1}
          value={form.plannedWeldCount}
          onChange={(e) => updateForm({ plannedWeldCount: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 shadow-2xs outline-hidden read-only:bg-slate-50 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 font-mono"
        />
      </label>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tổng ngày</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900">{durationDays}</div>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Ngày làm việc</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900">{workingDays}</div>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bình quân/ngày LV</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#0047AB]">
            {averagePerDay.toLocaleString(locale, { maximumFractionDigits: 2 })}
          </div>
        </div>
        <p className="col-span-2 sm:col-span-3 text-xs text-slate-600">
          Khi lưu, hệ thống chia {form.plannedWeldCount.toLocaleString(locale)} mối cho {workingDays} ngày làm việc
          {(form.offDays?.length ?? 0) > 0
            ? ` (bỏ ${(form.offDays ?? []).length} ngày nghỉ)`
            : ""}
          ; phần dư được cộng từ ngày làm việc đầu.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <CheckboxGroup
        label="Nhân sự tham gia"
        searchable
        hint="Chọn nhiều thợ hàn từ danh sách hồ sơ thợ hàn"
        options={personnelOptions.map((p) => p.employee_id)}
        selected={form.personnelIds}
        onChange={(personnelIds) => updateForm({ personnelIds })}
        readOnly={readOnly}
        renderLabel={(id) => {
          const person = personnelOptions.find((p) => p.employee_id === id);
          return person ? `${person.ho_ten} · ${person.chuc_vu || "Nhân sự"}` : id;
        }}
      />

      <div className="space-y-3">
        {form.machineTypes.filter((code) => !machineOptions.some((m) => m.code === code)).map((code) => <label key={code} className="flex items-center gap-2 text-xs text-amber-800">
          <input type="checkbox" checked disabled={readOnly} onChange={() => updateForm({ machineTypes: form.machineTypes.filter((c) => c !== code) })} />
          {code} — chưa liên kết danh mục; bỏ chọn và gán lại đúng mã máy / thiết bị.
        </label>)}
        {([["welding", "1. Máy hàn"], ["other", "2. Máy và thiết bị khác"], ["materials", "3. Vật tư"]] as const).map(([group, label]) => <div key={group}>
          <CheckboxGroup label={label} hint="Gán máy / thiết bị từ danh mục vào dự án" searchable
            options={machineOptions.filter((m) => (m.group ?? "welding") === group).map((m) => m.code)}
            selected={form.machineTypes.filter((code) => machineOptions.some((m) => m.code === code && (m.group ?? "welding") === group))} onChange={(selected) => {
              const otherCodes = form.machineTypes.filter((code) => (machineOptions.find((m) => m.code === code)?.group ?? "welding") !== group);
              updateForm({ machineTypes: [...new Set([...otherCodes, ...selected])] });
            }} readOnly={readOnly} renderLabel={(code) => { const m = machineOptions.find((item) => item.code === code); return `${code} · ${m?.name ?? ""}`; }} />
          {machineOptions.some((m) => form.machineTypes.includes(m.code) && (m.group ?? "welding") === group) && (
            <div className="mt-2 max-h-72 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 divide-y divide-slate-100">
              {machineOptions.filter((m) => form.machineTypes.includes(m.code) && (m.group ?? "welding") === group).map((m) => <label key={m.code} className="flex items-center justify-between gap-3 px-2 py-1.5 text-xs">
                <span className="min-w-0 flex-1 break-words">
                  <span className="font-semibold">{m.code}</span> · Gán (bộ) / tổng: {m.quantity ?? 1}
                  {!readOnly && <a href={`/danh-sach-may?may=${encodeURIComponent(m.code)}`} target="_blank" rel="noopener noreferrer" className="ml-2 text-[#0047AB] underline">Sửa DM</a>}
                </span>
                <input aria-label={`Số lượng bộ ${m.code}`} type="number" inputMode="numeric" min={1} max={m.quantity ?? 1} step={1} disabled={readOnly}
                  className="w-16 shrink-0 rounded border border-slate-300 px-2 py-1.5 text-sm" value={form.machineQuantities?.[m.code] ?? 1}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => updateForm({ machineQuantities: { ...form.machineQuantities, [m.code]: Number(e.target.value) } })} />
              </label>)}
            </div>
          )}
        </div>)}
      </div>

      <CheckboxGroup
        label="Loại ray"
        hint="Chọn các loại ray áp dụng cho dự án"
        options={railOptions}
        selected={form.railTypes}
        onChange={(railTypes) => updateForm({ railTypes })}
        readOnly={readOnly}
      />

      <CheckboxGroup
        label="Loại mối hàn"
        hint="Chọn loại mối hàn áp dụng cho dự án"
        options={weldOptions}
        selected={form.weldTypes}
        onChange={(weldTypes) => updateForm({ weldTypes })}
        readOnly={readOnly}
      />
      </div>

      <label className="block text-xs sm:text-[13px] font-semibold text-slate-700">
        Trạng thái
        {readOnly ? (
          <div className="mt-2">
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle[form.status]}`}>
              {form.status}
            </span>
          </div>
        ) : (
          <select
            value={form.status}
            onChange={(e) => updateForm({ status: e.target.value as Project["status"] })}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:text-sm font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 hover:text-slate-900 transition-all duration-150 cursor-pointer"
          >
            {statusOptions.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </label>
    </div>
  );
}

function ProjectPersonnelTab({
  projectId,
  rows,
  personnelOptions,
  readOnly,
  onChange,
  onStartEdit,
}: {
  projectId: string;
  rows: ProjectPersonnel[];
  personnelOptions: ProjectPersonnelOption[];
  readOnly: boolean;
  onChange: (rows: ProjectPersonnel[]) => void;
  onStartEdit?: (addAction?: () => void) => void;
}) {
  const onDuty = rows.filter((p) => p.onDuty).length;

  // Danh sách sổ xuống = toàn bộ Hồ sơ thợ hàn (bảng nhan_su).
  const nameOptions = useMemo(() => {
    return personnelOptions.map((person) => {
      const name = person.ho_ten.trim();
      const code = person.ma_nhan_su?.trim();
      return code ? `${name} (${code})` : name;
    });
  }, [personnelOptions]);

  function labelForName(name: string) {
    const person = personnelOptions.find((option) => option.ho_ten.trim() === name.trim());
    if (!person) return name;
    const code = person.ma_nhan_su?.trim();
    return code ? `${person.ho_ten.trim()} (${code})` : person.ho_ten.trim();
  }

  function personFromLabel(label: string) {
    const trimmed = label.trim();
    const byLabel = personnelOptions.find((person) => {
      const name = person.ho_ten.trim();
      const code = person.ma_nhan_su?.trim();
      return (code ? `${name} (${code})` : name) === trimmed;
    });
    if (byLabel) return byLabel;
    return personnelOptions.find((person) => person.ho_ten.trim() === trimmed);
  }

  function addRow() {
    if (personnelOptions.length === 0) {
      window.alert("Chưa có dữ liệu trong Hồ sơ thợ hàn. Vào mục Quản lý thợ hàn → Hồ sơ thợ hàn để thêm.");
      return;
    }
    const usedIds = new Set(rows.map((row) => row.id));
    const available = personnelOptions.filter((option) => !usedIds.has(option.employee_id));
    if (available.length === 0) {
      window.alert("Tất cả thợ hàn trong hồ sơ đã được gán cho dự án này.");
      return;
    }
    onChange([
      ...rows,
      {
        id: `new-${Date.now()}`,
        projectId,
        name: "",
        position: "",
        role: "Nhân viên",
        onDuty: true,
        weldsToday: 0,
      },
    ]);
  }

  function updateRow(index: number, patch: Partial<ProjectPersonnel>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function removeRow(index: number) {
    onChange(rows.filter((_, i) => i !== index));
  }

  return (
    <div>
      {personnelOptions.length === 0 && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Chưa tải được danh sách từ Hồ sơ thợ hàn. Kiểm tra kết nối Supabase hoặc thêm thợ hàn tại mục{" "}
          <strong>Quản lý thợ hàn → Hồ sơ thợ hàn</strong>.
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-500">
          <span>
            <strong className="font-semibold text-slate-900 font-mono tabular-nums">{rows.length}</strong> nhân sự
          </span>
          <span className="text-slate-300">|</span>
          <span>
            <strong className="font-semibold text-emerald-700 font-mono tabular-nums">{onDuty}</strong> đang trực
          </span>
        </div>
        <TabAddButton label="Thêm nhân sự" readOnly={readOnly} onAdd={addRow} onStartEdit={onStartEdit} />
      </div>
      <div className="overflow-visible rounded-xl border border-slate-200/80 bg-white shadow-2xs">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <th className="px-3.5 py-2.5">Họ tên</th>
              <th className="px-3.5 py-2.5">Vị trí</th>
              <th className="px-3.5 py-2.5">Vai trò</th>
              <th className="px-3.5 py-2.5">Trạng thái</th>
              <th className="px-3.5 py-2.5 text-right">Mối hôm nay</th>
              {!readOnly && <th className="w-12 px-2 py-2.5" aria-label="Xóa" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((p, index) =>
              readOnly ? (
                <PersonnelRow key={p.id} row={p} />
              ) : (
                <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-3.5 py-2.5">
                    <ComboBoxInput
                      strict
                      mono={false}
                      value={labelForName(p.name)}
                      options={
                        p.name && !nameOptions.includes(labelForName(p.name))
                          ? [labelForName(p.name), ...nameOptions]
                          : nameOptions
                      }
                      placeholder={
                        personnelOptions.length === 0
                          ? "Chưa có dữ liệu Hồ sơ thợ hàn"
                          : "Gõ tên hoặc mã nhân sự…"
                      }
                      emptyLabel="Không tìm thấy trong Hồ sơ thợ hàn"
                      onChange={(next) => {
                        const person = personFromLabel(next);
                        if (!person) return;
                        const already = rows.some(
                          (row, i) => i !== index && row.id === person.employee_id,
                        );
                        if (already) {
                          window.alert("Thợ hàn này đã được gán trong danh sách.");
                          return;
                        }
                        updateRow(index, {
                          id: person.employee_id,
                          name: person.ho_ten.trim(),
                          position: person.chuc_vu?.trim() || person.to_han?.trim() || "Thợ hàn",
                        });
                      }}
                      className="min-w-[180px]"
                      inputClassName="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    />
                  </td>
                  <td className="px-3.5 py-2.5 text-slate-700">{p.position}</td>
                  <td className="px-3.5 py-2.5">
                    <select
                      value={p.role}
                      onChange={(e) => updateRow(index, { role: e.target.value })}
                      className="h-9 w-full min-w-[110px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    >
                      {["Nhân viên", "Tổ trưởng", "Kiểm tra", "Giám sát"].map((role) => (
                        <option key={role}>{role}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.onDuty}
                        onChange={(e) => updateRow(index, { onDuty: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 accent-[#0047AB]"
                      />
                      <span className="text-xs font-medium text-slate-700">{p.onDuty ? "Đang trực" : "Nghỉ"}</span>
                    </label>
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    <input
                      type="number"
                      min={0}
                      value={p.weldsToday}
                      onChange={(e) =>
                        updateRow(index, { weldsToday: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-9 w-20 rounded-lg border border-slate-300 bg-white px-2 text-right text-xs font-mono text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden ml-auto block"
                    />
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(index)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      aria-label="Xóa"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ),
            )}
            {rows.length === 0 && (
              <tr>
                <td colSpan={readOnly ? 5 : 6} className="px-3 py-8 text-center text-xs sm:text-sm text-slate-500">
                  Chưa có nhân sự được gán cho dự án này.
                  {!readOnly && " Bấm «Thêm nhân sự» rồi chọn từ Hồ sơ thợ hàn."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PersonnelRow({ row }: { row: ProjectPersonnel }) {
  return (
    <tr className="hover:bg-slate-50/80 transition-colors duration-150">
      <td className="px-3.5 py-2.5 font-semibold text-slate-900">{row.name}</td>
      <td className="px-3.5 py-2.5 text-slate-700">{row.position}</td>
      <td className="px-3.5 py-2.5 text-slate-700">{row.role}</td>
      <td className="px-3.5 py-2.5">
        {row.onDuty ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
            Đang trực
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-500">
            Nghỉ
          </span>
        )}
      </td>
      <td className="px-3.5 py-2.5 text-right font-semibold font-mono tabular-nums text-slate-900">{row.weldsToday}</td>
    </tr>
  );
}

const WELD_STATUS_OPTIONS: ProjectWeldStatus[] = ["Đạt", "Lỗi", "Chờ kiểm tra"];

function ProjectWorkTab({
  projectId,
  rows,
  personnelOptions,
  readOnly,
  onChange,
  onStartEdit,
}: {
  projectId: string;
  rows: ProjectWeld[];
  personnelOptions: ProjectPersonnelOption[];
  readOnly: boolean;
  onChange: (rows: ProjectWeld[]) => void;
  onStartEdit?: (addAction?: () => void) => void;
}) {
  const passed = rows.filter((w) => w.status === "Đạt").length;
  const failed = rows.filter((w) => w.status === "Lỗi").length;
  const welderNames = personnelOptions.map((person) => person.ho_ten.trim()).filter(Boolean);
  const visibleRows = [...rows].sort(
    (a, b) => b.performedAt.localeCompare(a.performedAt) || b.id.localeCompare(a.id),
  );

  function addRow() {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    onChange([
      {
        id: `w-${Date.now()}`,
        projectId,
        weldId: `FBW-${stamp}-${rows.length + 1}`,
        performedAt: now.toISOString(),
        method: "FBW",
        machine: MACHINE_TYPES[0],
        welderName: welderNames[0] ?? "",
        status: "Chờ kiểm tra",
        errorReason: "",
      },
      ...rows,
    ]);
  }

  function updateRow(id: string, patch: Partial<ProjectWeld>) {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function removeRow(id: string) {
    onChange(rows.filter((row) => row.id !== id));
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-500">
          <span>
            <strong className="font-semibold text-slate-900 font-mono tabular-nums">{rows.length}</strong> mối hàn
          </span>
          <span className="text-slate-300">|</span>
          <span>
            <strong className="font-semibold text-emerald-700 font-mono tabular-nums">{passed}</strong> đạt ·{" "}
            <strong className="font-semibold text-rose-700 font-mono tabular-nums">{failed}</strong> lỗi
          </span>
        </div>
        <TabAddButton label="Thêm mối hàn" readOnly={readOnly} onAdd={addRow} onStartEdit={onStartEdit} />
      </div>
      <div className="table-scroll overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-2xs">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <th className="px-3.5 py-2.5">ID mối hàn</th>
              <th className="px-3.5 py-2.5">Thời gian</th>
              <th className="px-3.5 py-2.5">PP hàn</th>
              <th className="px-3.5 py-2.5">Máy</th>
              <th className="px-3.5 py-2.5">Thợ hàn</th>
              <th className="px-3.5 py-2.5">Trạng thái</th>
              <th className="px-3.5 py-2.5">Lỗi gặp phải</th>
              {!readOnly && <th className="w-12 px-2 py-2.5" aria-label="Xóa" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleRows.map((w) =>
              readOnly ? (
                <WeldRow key={w.id} row={w} />
              ) : (
                <tr key={w.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-3.5 py-2.5">
                    <input
                      value={w.weldId}
                      onChange={(e) => updateRow(w.id, { weldId: e.target.value })}
                      className="h-9 w-full min-w-[100px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-[#0047AB] focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    />
                  </td>
                  <td className="px-3.5 py-2.5">
                    <input
                      type="datetime-local"
                      value={w.performedAt.slice(0, 16)}
                      onChange={(e) =>
                        updateRow(w.id, {
                          performedAt: e.target.value ? new Date(e.target.value).toISOString() : w.performedAt,
                        })
                      }
                      className="h-9 w-full min-w-[160px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    />
                  </td>
                  <td className="px-3.5 py-2.5">
                    <select
                      value={w.method}
                      onChange={(e) => updateRow(w.id, { method: e.target.value as ProjectWeld["method"] })}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-[#0047AB] focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    >
                      <option value="FBW">FBW</option>
                      <option value="ATW">ATW</option>
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <select
                      value={w.machine}
                      onChange={(e) => updateRow(w.id, { machine: e.target.value })}
                      className="h-9 w-full min-w-[88px] rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    >
                      {MACHINE_TYPES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <select
                      value={w.welderName}
                      onChange={(e) => updateRow(w.id, { welderName: e.target.value })}
                      className="h-9 w-full min-w-[120px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    >
                      {welderNames.length === 0 ? (
                        <option value={w.welderName}>{w.welderName || "Chưa có dữ liệu nhân sự"}</option>
                      ) : (
                        <>
                          {w.welderName && !welderNames.includes(w.welderName) ? (
                            <option value={w.welderName}>{w.welderName}</option>
                          ) : null}
                          {personnelOptions.map((person) => (
                            <option key={person.employee_id} value={person.ho_ten.trim()}>
                              {person.ho_ten.trim()}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <select
                      value={w.status}
                      onChange={(e) => updateRow(w.id, { status: e.target.value as ProjectWeldStatus })}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    >
                      {WELD_STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <input
                      value={w.errorReason}
                      onChange={(e) => updateRow(w.id, { errorReason: e.target.value })}
                      placeholder="—"
                      className="h-9 w-full min-w-[120px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 outline-hidden"
                    />
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(w.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      aria-label="Xóa"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ),
            )}
            {rows.length === 0 && (
              <tr>
                <td colSpan={readOnly ? 7 : 8} className="px-3 py-8 text-center text-xs sm:text-sm text-slate-500">
                  Chưa có mối hàn nào trong dự án này.
                  {!readOnly && " Bấm «Thêm mối hàn» để ghi nhận công việc."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WeldRow({ row }: { row: ProjectWeld }) {
  return (
    <tr className="hover:bg-slate-50/80 transition-colors duration-150">
      <td className="px-3.5 py-2.5 font-mono font-bold text-[#0047AB]">{row.weldId}</td>
      <td className="px-3.5 py-2.5 text-slate-700 font-mono whitespace-nowrap">{formatDateTime(row.performedAt)}</td>
      <td className="px-3.5 py-2.5">
        <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#0047AB] border border-blue-200 shadow-2xs">
          {row.method}
        </span>
      </td>
      <td className="px-3.5 py-2.5 text-slate-700 font-mono">{row.machine}</td>
      <td className="px-3.5 py-2.5 text-slate-900 font-medium">{row.welderName}</td>
      <td className="px-3.5 py-2.5">
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${weldStatusStyle[row.status]}`}>
          {row.status}
        </span>
      </td>
      <td className="px-3.5 py-2.5 text-slate-700">
        {row.errorReason || <span className="text-slate-400">—</span>}
      </td>
    </tr>
  );
}

function useProjectMachineRuns(projectId: string, projectName: string, enabled: boolean) {
  const [runs, setRuns] = useState<MachineRunSchedule[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) {
      setRuns([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    loadMachineRunScheduleBundle()
      .then((bundle) => {
        if (!active) return;
        const rows = bundle.schedules
          .filter(
            (s) =>
              (projectId && s.projectId === projectId) ||
              (projectName && s.projectName === projectName),
          );
        setRuns([...rows].sort((a, b) => compareNewestDate(a.date, b.date) || a.machineCode.localeCompare(b.machineCode, "vi")));
        if (bundle.error) setError(bundle.error);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Không tải được lịch chạy máy");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, projectName, enabled]);

  return { runs, loading, error };
}

function ProjectMachineRunsTab({
  projectId,
  runs,
  loading,
  error,
}: {
  projectId: string;
  runs: MachineRunSchedule[];
  loading: boolean;
  error: string;
}) {
  const { locale } = useDisplayFormat();
  const totalHours = runs.reduce((sum, row) => sum + row.operatingHours, 0);

  if (loading) {
    return <p className="py-8 text-center text-sm text-slate-400">Đang tải lịch chạy máy…</p>;
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {error}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Tổng hợp từ <span className="font-semibold text-slate-700">Nhật ký hàn</span>
          {" "}(trang Quản lý máy móc › Lịch chạy máy).
          {runs.length > 0 && (
            <>
              {" "}Tổng{" "}
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {totalHours.toLocaleString(locale, { maximumFractionDigits: 1 })}
              </span>{" "}
              giờ ước tính trên {runs.length} lượt.
            </>
          )}
        </p>
        {projectId && (
          <Link
            href={`/phan-cong-may?projectId=${encodeURIComponent(projectId)}`}
            className="inline-flex h-8 items-center rounded-lg border border-[#0047AB]/25 bg-blue-50 px-3 text-xs font-semibold text-[#0047AB] hover:bg-blue-100"
          >
            Mở nhật ký chạy máy
          </Link>
        )}
      </div>

      {runs.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
          Chưa có hoạt động máy từ nhật ký hàn gắn với dự án này.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-3.5 py-2.5">Ngày</th>
                  <th className="px-3.5 py-2.5">Tên máy</th>
                  <th className="px-3.5 py-2.5">Ca</th>
                  <th className="px-3.5 py-2.5 text-right">Mối</th>
                  <th className="px-3.5 py-2.5 text-right">Giờ ước tính</th>
                  <th className="px-3.5 py-2.5">Thợ hàn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runs.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors duration-150">
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-slate-700">{viDate(row.date)}</td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-mono font-bold text-[#0047AB]">{row.machineCode}</div>
                      <div className="text-xs text-slate-500">{row.machineName}</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {(row.shifts ?? []).join(", ") || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#0047AB]">
                      {(row.weldCount ?? 0).toLocaleString(locale)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {row.operatingHours.toLocaleString(locale, { maximumFractionDigits: 1 })}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-900 font-medium">{row.personInChargeName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function ProjectModal({
  project,
  mode,
  onClose: closeModal,
  onSave,
  onSavePersonnel,
  onStartEdit,
  personnelOptions,
  machineOptions,
  railOptions,
  weldOptions,
}: {
  project: Project;
  mode: "view" | "edit" | "create";
  onClose: () => void;
  onSave?: (updated: Project) => Promise<void>;
  onSavePersonnel?: (projectId: string, rows: ProjectPersonnel[]) => void;
  onStartEdit?: () => void;
  personnelOptions: ProjectPersonnelOption[];
  machineOptions: ProjectMachineOption[];
  railOptions: string[];
  weldOptions: string[];
}) {
  const [form, setForm] = useState(project);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const onClose = useCallback(() => {
    if (!savingRef.current) closeModal();
  }, [closeModal]);
  const [personnelRows, setPersonnelRows] = useState<ProjectPersonnel[]>([]);
  const [tab, setTab] = useState<DetailTab>("info");
  const pendingAddRef = useRef<(() => void) | null>(null);

  function requestEdit(addAction?: () => void) {
    if (addAction) pendingAddRef.current = addAction;
    onStartEdit?.();
  }

  useEffect(() => {
    if (mode === "edit" && pendingAddRef.current) {
      pendingAddRef.current();
      pendingAddRef.current = null;
    }
  }, [mode]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    setTab("info");
    setForm({
      ...project,
      maDuAn: project.maDuAn ?? "",
      location: project.location?.trim() || "",
      contractPartner: project.contractPartner ?? "",
      personnelIds: project.personnelIds ?? [],
      machineTypes: project.machineTypes ?? [],
      weldTypes: project.weldTypes ?? [],
      railTypes: project.railTypes ?? [],
      offDays: clampOffDaysToRange(project.offDays ?? [], project.startDate, project.endDate),
    });
    setPersonnelRows(
      project.projectPersonnel?.length
        ? project.projectPersonnel
        : personnelRowsFromIds(project.id, project.personnelIds ?? [], personnelOptions),
    );
  }, [project, personnelOptions]);

  const readOnly = mode === "view";
  const isCreate = mode === "create";
  const personnelCount = personnelRows.length;
  const progressCount = form.theoreticalProgress?.length ?? 0;
  const machineRuns = useProjectMachineRuns(project.id, project.name, !isCreate);

  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: "info", label: "Thông tin" },
    ...(isCreate
      ? [{ id: "progress" as const, label: "Xem kế hoạch theo ngày", count: progressCount }]
      : [
          { id: "personnel" as const, label: "Nhân sự", count: personnelCount },
          { id: "machines" as const, label: "Máy và thiết bị", count: form.machineTypes.length },
          { id: "progress" as const, label: "Tiến độ lý thuyết", count: progressCount },
        ]),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <button
        type="button"
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity duration-200"
        aria-label="Đóng"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex max-h-[90dvh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl animate-in fade-in-50 zoom-in-95 duration-150"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 sm:px-6 py-4 bg-white">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">
              {mode === "view" ? "Chi tiết dự án" : mode === "create" ? "Thêm dự án" : "Sửa dự án"}
            </div>
            <h2 className="mt-0.5 text-base sm:text-lg font-bold text-slate-900">
              {isCreate ? "Dự án mới" : project.name}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {readOnly && onStartEdit && (
              <button
                type="button"
                onClick={onStartEdit}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#0047AB] bg-[#0047AB]/5 px-3 text-xs font-semibold text-[#0047AB] hover:bg-[#0047AB]/10 transition-colors cursor-pointer"
              >
                Sửa dự án
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors duration-150 cursor-pointer"
              aria-label="Đóng"
            >
              <X size={18} weight="bold" aria-hidden />
            </button>
          </div>
        </div>

        <div className="border-b border-slate-200 px-5 sm:px-6 bg-white">
          <div className="flex gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 border-b-2 px-4 py-3 text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                  tab === t.id
                    ? "border-[#0047AB] text-[#0047AB]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {t.label}
                {t.count != null && (
                  <span className="ml-1.5 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-semibold font-mono tabular-nums text-slate-600">
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
          {tab === "info" && (
            <ProjectInfoFields
              form={form}
              setForm={setForm}
              readOnly={readOnly}
              personnelOptions={personnelOptions}
              machineOptions={machineOptions}
              railOptions={railOptions}
              weldOptions={weldOptions}
            />
          )}
          {tab === "personnel" && (
            <ProjectPersonnelTab
              projectId={project.id}
              rows={personnelRows}
              personnelOptions={personnelOptions}
              readOnly={readOnly}
              onChange={setPersonnelRows}
              onStartEdit={requestEdit}
            />
          )}
          {tab === "machines" && (
            <div className="space-y-5">
            <ProjectEquipmentTable rows={form.machineTypes.map((code) => {
              const m = machineOptions.find((m) => m.code === code);
              return { id: code, code, name: m?.name ?? `${code} — chưa liên kết danh mục`, model: m?.model ?? "", group: m?.group ?? "welding", quantity: form.machineQuantities?.[code] ?? 1, missing: !m };
            })} />
            <ProjectMachineRunsTab
              projectId={project.id}
              runs={machineRuns.runs}
              loading={machineRuns.loading}
              error={machineRuns.error}
            />
            </div>
          )}
          {tab === "progress" && (
            <ProjectTheoreticalProgressTab
              projectName={form.name || project.name}
              rows={form.theoreticalProgress ?? []}
              offDays={form.offDays ?? []}
            />
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-200 px-5 sm:px-6 py-3.5 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-400 active:bg-slate-100 transition-all duration-150 cursor-pointer shadow-2xs"
          >
            {readOnly ? "Đóng" : "Hủy"}
          </button>
          {readOnly && onStartEdit && (
            <button
              type="button"
              onClick={onStartEdit}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0047AB] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#00388A] sm:text-sm cursor-pointer"
            >
              Sửa dự án
            </button>
          )}
          {!readOnly && onSave && (tab === "info" || isCreate) && (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                if (savingRef.current) return;
                if (!form.name.trim()) {
                  window.alert("Vui lòng nhập tên dự án.");
                  return;
                }
                for (const code of form.machineTypes) {
                  const quantity = form.machineQuantities?.[code] ?? 1;
                  const available = machineOptions.find((m) => m.code === code)?.quantity ?? quantity;
                  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > available) {
                    window.alert(`${code}: dự án đang nhập ${quantity} bộ, tổng số lượng trong danh mục là ${available} bộ. Nhập số nguyên từ 1 đến ${available}. Nếu thực tế có nhiều hơn, mở “Sửa số lượng danh mục”, cập nhật tổng số bộ rồi quay lại form này.`);
                    return;
                  }
                }
                if (!form.location.trim()) {
                  window.alert("Vui lòng nhập vị trí.");
                  return;
                }
                if (projectDurationDays(form.startDate, form.endDate) <= 0) {
                  window.alert("Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.");
                  return;
                }
                if (form.plannedWeldCount <= 0) {
                  window.alert("Tổng mối hàn dự tính phải lớn hơn 0.");
                  return;
                }
                if (projectWorkingDays(form.startDate, form.endDate, form.offDays ?? []) <= 0) {
                  window.alert("Dự án phải có ít nhất một ngày làm việc sau khi trừ ngày nghỉ.");
                  return;
                }
                savingRef.current = true;
                setSaving(true);
                try {
                await onSave({
                  ...form,
                  maDuAn: (form.maDuAn ?? "").trim(),
                  location: form.location.trim(),
                  contractPartner: (form.contractPartner ?? "").trim(),
                  plant: "",
                  staffCount: form.personnelIds.length,
                  machineCount: form.machineTypes.reduce((sum, code) => sum + (form.machineQuantities?.[code] ?? 1), 0),
                  offDays: clampOffDaysToRange(form.offDays ?? [], form.startDate, form.endDate),
                  theoreticalProgress: form.theoreticalProgress ?? buildDailyWeldPlan(
                    form.plannedWeldCount,
                    form.startDate,
                    form.endDate,
                    form.offDays ?? [],
                  ),
                });
                } catch (error) {
                  window.alert(error instanceof Error ? error.message : "Không lưu được dự án.");
                } finally {
                  savingRef.current = false;
                  setSaving(false);
                }
              }}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0047AB] hover:bg-[#00388A] active:bg-[#002D6E] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 transition-all duration-150 cursor-pointer"
            >
              {saving ? "Đang lưu…" : isCreate ? "Thêm dự án" : "Lưu thay đổi"}
            </button>
          )}
          {!readOnly && onSavePersonnel && tab === "personnel" && project.id && (
            <button
              type="button"
              onClick={() => onSavePersonnel(project.id, personnelRows)}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0047AB] hover:bg-[#00388A] active:bg-[#002D6E] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 transition-all duration-150 cursor-pointer"
            >
              Lưu nhân sự
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ProjectManagement() {
  const { locale } = useDisplayFormat();
  const { projects: list, setProjects, loading, error, source, reload } = useProjectsData({
    includeProgress: false,
  });
  const [status, setStatus] = useState("Tất cả trạng thái");
  const [projectFilter, setProjectFilter] = useState<string[]>([]);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [weldTypeFilter, setWeldTypeFilter] = useState("Tất cả");
  const [weldMethodFilter, setWeldMethodFilter] = useState("Tất cả");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const projectMenuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const [modal, setModal] = useState<{ project: Project; mode: "view" | "edit" | "create" } | null>(null);
  const [personnelOptions, setPersonnelOptions] = useState<ProjectPersonnelOption[]>([]);
  const [machineOptions, setMachineOptions] = useState<ProjectMachineOption[]>([]);
  useEffect(() => {
    if (!modal) return;
    let active = true;
    const refresh = () => {
      void loadMachinePickerOptions().then((machines) => {
        if (active) setMachineOptions(machines);
      }).catch(() => { /* Keep the loaded catalog; the server validates stock again on save. */ });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [modal]);
  const [importingExcel, setImportingExcel] = useState(false);
  const [progressRows, setProgressRows] = useState<TheoreticalProgressViewRow[]>([]);
  const [progressLoading, setProgressLoading] = useState(true);
  const [progressReloadToken, setProgressReloadToken] = useState(0);
  const [actualWelds, setActualWelds] = useState<{ byId: Map<string, number>; byName: Map<string, number> } | null>(null);
  const railOptions = useCatalogOptions("Loại ray");
  const weldOptions = useCatalogOptions("Loại mối hàn", "name");

  // Tải sẵn danh sách Hồ sơ thợ hàn (nhan_su) — dùng cho tab Nhân sự / người phụ trách.
  useEffect(() => {
    let active = true;
    Promise.all([loadPersonnelPickerRows(), loadMachinePickerOptions()])
      .then(([personnel, machines]) => {
        if (!active) return;
        setPersonnelOptions(personnel);
        setMachineOptions(machines);
      })
      .catch(() => {
        if (!active) return;
        setPersonnelOptions([]);
        setMachineOptions([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setProgressLoading(true);
    loadTheoreticalProgressViewRows()
      .then((rows) => {
        if (active) setProgressRows(rows);
      })
      .catch(() => {
        if (active) setProgressRows([]);
      })
      .finally(() => {
        if (active) setProgressLoading(false);
      });
    return () => {
      active = false;
    };
  }, [progressReloadToken]);

  useEffect(() => {
    let active = true;
    loadTongMoiHanNam()
      .then((bundle) => {
        if (!active) return;
        const byId = new Map<string, number>();
        const byName = new Map<string, number>();
        for (const row of bundle.byProject) {
          const amount = Number(row.san_xuat ?? 0);
          if (row.du_an_id) byId.set(row.du_an_id, (byId.get(row.du_an_id) ?? 0) + amount);
          const name = row.du_an?.trim();
          if (name) byName.set(name, (byName.get(name) ?? 0) + amount);
        }
        setActualWelds({ byId, byName });
      })
      .catch(() => {
        if (active) setActualWelds({ byId: new Map(), byName: new Map() });
      });
    return () => {
      active = false;
    };
  }, []);

  function actualWeldCount(project: Project) {
    if (!actualWelds) return null;
    return actualWelds.byId.get(project.id) ?? actualWelds.byName.get(project.name.trim()) ?? 0;
  }

  function refreshProgress() {
    setProgressReloadToken((token) => token + 1);
  }

  async function openProjectModal(project: Project, mode: "view" | "edit" | "create") {
    if (mode === "create") {
      setModal({ project, mode });
      return;
    }
    setModal({ project, mode });
    if ((project.theoreticalProgress?.length ?? 0) > 0) return;
    try {
      const progress = await loadProjectTheoreticalProgress(project.id);
      const nextProgress =
        progress.length > 0
          ? progress
          : buildDailyWeldPlan(
              project.plannedWeldCount,
              project.startDate,
              project.endDate,
              project.offDays ?? [],
            );
      setProjects((prev) =>
        prev.map((item) =>
          item.id === project.id ? { ...item, theoreticalProgress: nextProgress } : item,
        ),
      );
      setModal((current) =>
        current && current.project.id === project.id
          ? { ...current, project: { ...current.project, theoreticalProgress: nextProgress } }
          : current,
      );
    } catch {
      // Giữ modal với dữ liệu hiện có nếu không tải được tiến độ.
    }
  }

  useEffect(() => {
    if (!projectMenuOpen) return;
    function onDocClick(event: MouseEvent) {
      if (projectMenuRef.current && !projectMenuRef.current.contains(event.target as Node)) {
        setProjectMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [projectMenuOpen]);

  const projectMenuOptions = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return [...list]
      .sort((a, b) => a.name.localeCompare(b.name, "vi"))
      .filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [list, projectSearch]);

  const machineMethodByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const machine of machineOptions) {
      const blob = `${machine.code} ${machine.name} ${machine.weldingTechnology ?? ""}`.toLocaleUpperCase("vi");
      if (/\bFBW\b/.test(blob) || blob.includes("FLASH BUTT")) map.set(machine.code, "FBW");
      else if (/\bATW\b/.test(blob) || blob.includes("ALUMINOTHERMIC") || blob.includes("NHIỆT ALUMIN")) map.set(machine.code, "ATW");
    }
    return map;
  }, [machineOptions]);

  const filtered = useMemo(() => {
    return list.filter((p) => {
      const matchStatus = status === "Tất cả trạng thái" || p.status === status;
      const matchProject = projectFilter.length === 0 || projectFilter.includes(p.id);
      const matchDate =
        (!dateFrom || (p.endDate ?? "") >= dateFrom) &&
        (!dateTo || (p.startDate ?? "") <= dateTo);
      const matchWeldType =
        weldTypeFilter === "Tất cả" ||
        (p.weldTypes ?? []).some((item) => item.trim().toLocaleLowerCase("vi") === weldTypeFilter.toLocaleLowerCase("vi"));
      const matchWeldMethod =
        weldMethodFilter === "Tất cả" ||
        (p.machineTypes ?? []).some((code) => machineMethodByCode.get(code) === weldMethodFilter);
      return matchStatus && matchProject && matchDate && matchWeldType && matchWeldMethod;
    }).sort(
      (a, b) =>
        compareNewestDate(a.startDate, b.startDate) ||
        compareNewestDate(a.endDate, b.endDate) ||
        a.name.localeCompare(b.name, "vi"),
    );
  }, [list, status, projectFilter, dateFrom, dateTo, weldTypeFilter, weldMethodFilter, machineMethodByCode]);

  const filteredProgressRows = useMemo(() => {
    const projectIds = new Set(filtered.map((p) => p.id));
    return progressRows.filter(
      (row) =>
        projectIds.has(row.du_an_id) &&
        (!dateFrom || row.ngay >= dateFrom) &&
        (!dateTo || row.ngay <= dateTo),
    );
  }, [filtered, progressRows, dateFrom, dateTo]);

  const activeCount = list.filter((p) => p.status === "Đang triển khai").length;

  function handleDelete(project: Project) {
    if (!window.confirm(`Xóa dự án "${project.name}"?`)) return;
    void (async () => {
      if (source === "supabase") {
        const { error: deleteError } = await deleteDuAn(project.id);
        if (deleteError) {
          window.alert(`Không xóa được: ${deleteError}`);
          return;
        }
        await reload();
      } else {
        setProjects((prev) => prev.filter((p) => p.id !== project.id));
      }
      setMenuOpen(null);
    })();
  }

  async function handleSave(updated: Project) {
      if (source === "supabase") {
        const { project: saved, error: saveError } = await updateDuAn(updated.id, {
          name: updated.name,
          maDuAn: updated.maDuAn,
          manager: updated.manager,
          managerId: updated.managerId,
          location: updated.location,
          contractPartner: updated.contractPartner ?? "",
          startDate: updated.startDate,
          endDate: updated.endDate,
          plannedWeldCount: updated.plannedWeldCount,
          theoreticalProgress: updated.theoreticalProgress,
          status: updated.status,
          personnelIds: updated.personnelIds,
          machineTypes: updated.machineTypes,
          machineQuantities: updated.machineQuantities ?? {},
          weldTypes: updated.weldTypes,
          railTypes: updated.railTypes,
          offDays: updated.offDays ?? [],
        });
        if (saveError) {
          window.alert(`Không lưu được: ${saveError}`);
          return;
        }
        if (saved) {
          setProjects((prev) =>
            prev.map((p) =>
              p.id === updated.id
                ? {
                    ...updated,
                    ...saved,
                    maDuAn: saved.maDuAn ?? updated.maDuAn,
                    contractPartner: saved.contractPartner ?? updated.contractPartner ?? "",
                    plant: "",
                    status: updated.status,
                    personnelIds: updated.personnelIds,
                    machineTypes: updated.machineTypes,
          machineQuantities: updated.machineQuantities ?? {},
                    weldTypes: updated.weldTypes,
                    railTypes: updated.railTypes ?? [],
                    offDays: updated.offDays ?? [],
                    staffCount: updated.staffCount,
                    machineCount: updated.machineCount,
                  }
                : p,
            ),
          );
        }
      } else {
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      }
      setModal(null);
      refreshProgress();
  }

  async function handleCreate(project: Project) {
      if (source === "supabase") {
        const { project: created, error: createError } = await insertDuAn({
          name: project.name,
          maDuAn: project.maDuAn,
          manager: project.manager,
          managerId: project.managerId,
          location: project.location,
          contractPartner: project.contractPartner ?? "",
          startDate: project.startDate,
          endDate: project.endDate,
          plannedWeldCount: project.plannedWeldCount,
          status: project.status,
          personnelIds: project.personnelIds,
          machineTypes: project.machineTypes,
          machineQuantities: project.machineQuantities ?? {},
          weldTypes: project.weldTypes,
          railTypes: project.railTypes,
          offDays: project.offDays ?? [],
        });
        if (createError) {
          window.alert(`Không thêm được: ${createError}`);
          return;
        }
        if (created) {
          setProjects((prev) => [
            {
              ...created,
              ...project,
              id: created.id,
              offDays: project.offDays ?? [],
              theoreticalProgress: buildDailyWeldPlan(
                project.plannedWeldCount,
                project.startDate,
                project.endDate,
                project.offDays ?? [],
              ),
            },
            ...prev,
          ]);
        }
      } else {
        const id = String(Date.now());
        setProjects((prev) => [{
          ...project,
          id,
          offDays: project.offDays ?? [],
          theoreticalProgress: buildDailyWeldPlan(
            project.plannedWeldCount,
            project.startDate,
            project.endDate,
            project.offDays ?? [],
          ),
        }, ...prev]);
      }
      setModal(null);
      refreshProgress();
  }

  function handleSavePersonnel(projectId: string, rows: ProjectPersonnel[]) {
    const cleaned = rows.filter((row) => row.name.trim() && !row.id.startsWith("new-"));
    if (cleaned.length === 0 && rows.some((row) => !row.name.trim())) {
      window.alert("Vui lòng chọn thợ hàn từ Hồ sơ thợ hàn trước khi lưu.");
      return;
    }
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, projectPersonnel: cleaned, staffCount: cleaned.length } : p,
      ),
    );
    setModal(null);
  }

  function resolveProjectForExcelKey(key: string): Project | undefined {
    const normalized = key.trim().toLocaleLowerCase("vi");
    return list.find(
      (p) =>
        (p.maDuAn || "").trim().toLocaleLowerCase("vi") === normalized ||
        p.name.trim().toLocaleLowerCase("vi") === normalized,
    );
  }

  async function handleChangeProgressRow(
    row: TheoreticalProgressViewRow,
    next: TheoreticalProgressRow | null,
  ): Promise<boolean> {
    const project = list.find((item) => item.id === row.du_an_id);
    if (!project) return false;
    const stored = project.theoreticalProgress ?? [];
    const fromView = progressRows
      .filter((item) => item.du_an_id === row.du_an_id)
      .map((item) => ({ ngay: item.ngay, so_moi_han: item.so_moi_han }));
    const current = stored.length > 0 ? stored : fromView;
    if (next && next.ngay !== row.ngay && current.some((item) => item.ngay === next.ngay)) {
      window.alert("Dự án đã có kế hoạch ngày này. Hãy sửa dòng hiện có.");
      return false;
    }
    const progress = current.flatMap((item) => item.ngay === row.ngay ? (next ? [next] : []) : [item])
      .sort((a, b) => a.ngay.localeCompare(b.ngay));
    try {
      if (source === "supabase") {
        const result = await saveTheoreticalProgress(project.id, progress);
        if (result.error) throw new Error(result.error);
      }
      setProjects((prev) => prev.map((item) => item.id === project.id ? {
        ...item,
        theoreticalProgress: progress,
        plannedWeldCount: progress.reduce((sum, item) => sum + item.so_moi_han, 0),
        startDate: progress[0]?.ngay || item.startDate,
        endDate: progress.at(-1)?.ngay || item.endDate,
      } : item));
      refreshProgress();
      return true;
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Không lưu được tiến độ lý thuyết.");
      return false;
    }
  }

  async function handleUploadTheoreticalExcel(file: File | null) {
    if (!file) return;
    setImportingExcel(true);
    try {
      const parsed = await parseTheoreticalProgressExcel(file);
      if (!parsed.rows.length) {
        window.alert(
          parsed.errors.length
            ? parsed.errors.slice(0, 8).join("\n")
            : "File không có dòng dữ liệu hợp lệ.",
        );
        return;
      }

      const grouped = groupTheoreticalProgressByProject(parsed.rows);
      let updated = 0;
      const missing: string[] = [];
      const saveErrors: string[] = [];

      for (const [key, progress] of grouped) {
        const project = resolveProjectForExcelKey(key);
        if (!project) {
          missing.push(key);
          continue;
        }

        const tong = progress.reduce((sum, row) => sum + row.so_moi_han, 0);
        const startDate = progress[0]?.ngay || project.startDate;
        const endDate = progress.at(-1)?.ngay || project.endDate;

        if (source === "supabase") {
          const { error: saveError } = await saveTheoreticalProgress(project.id, progress);
          if (saveError) {
            saveErrors.push(`${project.name}: ${saveError}`);
            continue;
          }
        }

        setProjects((prev) =>
          prev.map((p) =>
            p.id === project.id
              ? {
                  ...p,
                  theoreticalProgress: progress,
                  plannedWeldCount: tong,
                  startDate,
                  endDate,
                }
              : p,
          ),
        );
        updated += 1;
      }

      if (source === "supabase" && updated > 0) {
        await reload();
      }

      const parts = [`Đã cập nhật ${updated} dự án từ Excel (${file.name}).`];
      if (parsed.errors.length) {
        parts.push(`Cảnh báo dòng: ${parsed.errors.slice(0, 5).join("; ")}`);
      }
      if (missing.length) {
        parts.push(`Không khớp dự án: ${missing.slice(0, 8).join(", ")}`);
      }
      if (saveErrors.length) {
        parts.push(saveErrors.slice(0, 5).join("; "));
      }
      window.alert(parts.join("\n"));
      if (updated > 0) refreshProgress();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Không đọc được file Excel");
    } finally {
      setImportingExcel(false);
    }
  }

  function handleExportTheoreticalExcel() {
    exportTheoreticalProgressToExcel(
      filteredProgressRows.map((row) => {
        const project = list.find((p) => p.id === row.du_an_id);
        return {
          ngay: row.ngay,
          du_an: row.du_an,
          so_moi_han: row.so_moi_han,
          ma_du_an: project?.maDuAn || "",
        };
      }),
    );
  }

  return (
    <main className="w-full px-4 sm:px-6 pb-8">
      {(error || source === "seed") && (
        <div
          className={`mb-4 rounded-lg border px-3 py-2 text-xs font-medium ${
            error
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          {error
            ? `Supabase: ${error} · đang dùng dữ liệu mẫu cục bộ`
            : "Chưa kết nối Supabase · tiến độ lý thuyết chỉ lưu trên trình duyệt"}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-600">
        <span>
          <strong className="font-semibold text-slate-900 font-mono tabular-nums">{list.length}</strong> dự án
        </span>
        <span className="text-slate-300">|</span>
        <span>
          <strong className="font-semibold text-emerald-700 font-mono tabular-nums">{activeCount}</strong> đang triển khai
        </span>
      </div>

      <div className="mb-4 grid grid-cols-2 items-stretch gap-2.5 sm:flex sm:flex-row sm:flex-wrap sm:items-center">
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:w-auto">
          Trạng thái
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:w-auto sm:text-sm font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 hover:text-slate-900 transition-all duration-150 cursor-pointer"
          >
            <option value="Tất cả trạng thái">Tất cả trạng thái</option>
            <option value="Đang triển khai">Đang triển khai</option>
            <option value="Hoàn thành">Hoàn thành</option>
            <option value="Tạm dừng">Tạm dừng</option>
          </select>
        </label>

        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:w-auto">
          Loại mối hàn
          <select
            value={weldTypeFilter}
            onChange={(e) => setWeldTypeFilter(e.target.value)}
            aria-label="Loại mối hàn"
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:w-auto sm:text-sm font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 hover:text-slate-900 transition-all duration-150 cursor-pointer"
          >
            <option value="Tất cả">Tất cả loại mối</option>
            {WELD_TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </label>

        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:w-auto">
          Công nghệ hàn
          <select
            value={weldMethodFilter}
            onChange={(e) => setWeldMethodFilter(e.target.value)}
            aria-label="Công nghệ hàn"
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:w-auto sm:text-sm font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 hover:text-slate-900 transition-all duration-150 cursor-pointer"
          >
            <option value="Tất cả">Tất cả công nghệ</option>
            <option value="FBW">FBW</option>
            <option value="ATW">ATW</option>
          </select>
        </label>

        {/* Lọc theo dự án */}
        <div ref={projectMenuRef} className="relative w-full min-w-0 sm:w-[220px]">
          <span className="mb-1 block text-[11px] font-semibold text-slate-500">Dự án</span>
          <button
            type="button"
            onClick={() => setProjectMenuOpen((v) => !v)}
            className="flex h-10 w-full items-center justify-between gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs sm:text-sm font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 hover:text-slate-900 transition-all duration-150 cursor-pointer"
          >
            <span className="truncate">
              {projectFilter.length === 0 ? "Tất cả dự án" : `Đã chọn ${projectFilter.length} dự án`}
            </span>
            <svg
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${projectMenuOpen ? "rotate-180 text-[#0047AB]" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          {projectMenuOpen && (
            <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 flex max-h-72 flex-col rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              <div className="relative mb-1.5">
                <MagnifyingGlass
                  aria-hidden
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  size={14}
                />
                <input
                  autoFocus
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  placeholder="Tìm dự án..."
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20"
                />
              </div>
              <div className="flex flex-col gap-0.5 overflow-y-auto overscroll-contain">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border-b border-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100">
                  <input
                    type="checkbox"
                    checked={projectFilter.length === 0}
                    onChange={() => setProjectFilter([])}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 accent-[#0047AB] cursor-pointer"
                  />
                  <span className="truncate">Tất cả</span>
                </label>
                {projectMenuOptions.length === 0 ? (
                  <p className="px-2.5 py-3 text-center text-xs text-slate-400">Không tìm thấy dự án</p>
                ) : (
                  projectMenuOptions.map((p) => (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                    >
                      <input
                        type="checkbox"
                        checked={projectFilter.includes(p.id)}
                        onChange={() =>
                          setProjectFilter((prev) =>
                            prev.includes(p.id)
                              ? prev.filter((x) => x !== p.id)
                              : [...prev, p.id],
                          )
                        }
                        className="h-4 w-4 shrink-0 rounded border-slate-300 accent-[#0047AB] cursor-pointer"
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Lọc theo thời gian dự án */}
        <div className="col-span-2 grid min-w-0 grid-cols-2 gap-2 sm:col-span-1 sm:flex sm:items-end sm:gap-1.5">
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:w-auto">
            Từ ngày
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Từ ngày"
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:w-auto sm:text-sm text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 transition-all duration-150 cursor-pointer"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 sm:w-auto">
            Đến ngày
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Đến ngày"
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:w-auto sm:text-sm text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 hover:border-slate-400 transition-all duration-150 cursor-pointer"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => void openProjectModal(emptyProject(), "create")}
          className="col-span-2 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0047AB] hover:bg-[#00388A] active:bg-[#002D6E] px-4 text-xs sm:col-span-1 sm:w-auto sm:text-sm font-semibold text-white shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 transition-all duration-150 cursor-pointer"
        >
          <span className="text-base leading-none">+</span> Thêm dự án
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <div className="table-scroll overflow-x-auto">
          <table className="w-full min-w-[1480px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <th className="min-w-[220px] px-4 py-3">Tên dự án</th>
                <th className="min-w-[120px] px-3.5 py-3">Vị trí</th>
                <th className="min-w-[160px] px-3.5 py-3">Đối tác hợp đồng</th>
                <th className="whitespace-nowrap px-3.5 py-3">Người phụ trách</th>
                <th className="px-3.5 py-3">Nhân sự</th>
                <th className="px-3.5 py-3">Máy</th>
                <th className="px-3.5 py-3 text-right">Tổng mối hàn dự kiến</th>
                <th className="px-3.5 py-3 text-right">Tổng mối hàn thực tế</th>
                <th className="px-3.5 py-3 text-right">Số ngày</th>
                <th className="whitespace-nowrap px-3.5 py-3">Thời gian dự án</th>
                <th className="px-3.5 py-3">Trạng thái</th>
                <th className="w-12 px-2 py-3" aria-label="Thao tác" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/80 transition-colors duration-150">
                  <td className="max-w-[280px] px-4 py-3 font-semibold text-slate-900">{p.name}</td>
                  <td className="max-w-[160px] px-3.5 py-3 text-xs text-slate-700">
                    {p.location}
                  </td>
                  <td className="max-w-[200px] px-3.5 py-3 text-xs text-slate-700">
                    {p.contractPartner?.trim() || "—"}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3 text-slate-700">{p.manager}</td>
                  <td className="px-3.5 py-3 font-medium font-mono tabular-nums text-slate-900">{p.staffCount}</td>
                  <td className="px-3.5 py-3 font-medium font-mono tabular-nums text-slate-900">{p.machineCount}</td>
                  <td className="px-3.5 py-3 text-right font-semibold font-mono tabular-nums text-[#0047AB]">
                    {p.plannedWeldCount.toLocaleString(locale)}
                  </td>
                  <td className="px-3.5 py-3 text-right font-semibold font-mono tabular-nums text-emerald-700">
                    {actualWeldCount(p)?.toLocaleString(locale) ?? "…"}
                  </td>
                  <td className="px-3.5 py-3 text-right font-mono font-semibold text-slate-900">
                    {projectDurationDays(p.startDate, p.endDate)}
                  </td>
                  <td className="px-3.5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {viDate(p.startDate)} → {viDate(p.endDate)}
                  </td>
                  <td className="px-3.5 py-3">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle[p.status]}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="relative px-2 py-3">
                    <button
                      type="button"
                      onClick={() => setMenuOpen(menuOpen === p.id ? null : p.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors duration-150 cursor-pointer"
                      aria-label="Tùy chọn"
                    >
                      <DotsThree size={16} weight="bold" aria-hidden />
                    </button>
                    {menuOpen === p.id && (
                      <div className="absolute right-2 top-10 z-30 w-36 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg animate-in fade-in-50 zoom-in-95 duration-100">
                        <button
                          type="button"
                          className="block w-full px-3.5 py-2 text-left text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0047AB] cursor-pointer transition-colors"
                          onClick={() => {
                            void openProjectModal(p, "view");
                            setMenuOpen(null);
                          }}
                        >
                          Xem
                        </button>
                        <button
                          type="button"
                          className="block w-full px-3.5 py-2 text-left text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0047AB] cursor-pointer transition-colors"
                          onClick={() => {
                            void openProjectModal(p, "edit");
                            setMenuOpen(null);
                          }}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="block w-full px-3.5 py-2 text-left text-xs sm:text-sm font-medium text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                          onClick={() => handleDelete(p)}
                        >
                          Xóa
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-500">
                    <div className="text-sm font-semibold text-slate-800">Không tìm thấy dự án phù hợp</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AllTheoreticalProgressTable
        rows={filteredProgressRows}
        loading={progressLoading}
        importing={importingExcel}
        onDownloadTemplate={() => downloadTheoreticalProgressExcelTemplate()}
        onUploadExcel={(file) => void handleUploadTheoreticalExcel(file)}
        onExportExcel={handleExportTheoreticalExcel}
        onChangeRow={handleChangeProgressRow}
      />

      {modal && (
        <ProjectModal
          project={modal.project}
          mode={modal.mode}
          onClose={() => setModal(null)}
          onSave={
            modal.mode === "edit"
              ? handleSave
              : modal.mode === "create"
                ? handleCreate
                : undefined
          }
          onSavePersonnel={modal.mode === "edit" ? handleSavePersonnel : undefined}
          onStartEdit={() => setModal((m) => (m ? { ...m, mode: "edit" } : null))}
          personnelOptions={personnelOptions}
          machineOptions={machineOptions}
          railOptions={railOptions}
          weldOptions={weldOptions}
        />
      )}
    </main>
  );
}
