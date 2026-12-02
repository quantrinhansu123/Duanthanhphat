"use client";
import { useDisplayFormat } from "@/i18n/useDisplayFormat";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Eye, Printer, TrashSimple, Warning, X } from "@/components/icons";
import {
  formatScheduleDate,
  type LookupOption,
  type MachineOption,
  type MachineRunSchedule,
} from "@/data/machineAssignments";
import { WELD_TYPE_OPTIONS } from "@/data/weldTypes";
import { compareNewestDate } from "@/lib/dateOrder";
import {
  deleteMachineRunSchedule,
  importMachineRunReport,
  loadMachineRunScheduleBundle,
  loadScheduleJournalDetails,
  MACHINE_RUN_SYNC_EVENT,
} from "@/lib/machineRunSchedulesDb";
import { resolveWeldTestStatus, type WeldReportRow } from "@/lib/weldReportData";
import {
  clearDailyFuelRefill,
  deleteDailyFuel,
  formatFuelDate,
  fuelLevelAfter,
  loadDailyFuelRows,
  OIL_LEVEL_UNITS,
  upsertDailyFuel,
  type DailyFuelFormValues,
  type DailyFuelRow,
} from "@/lib/dailyFuelDb";
import { notifyOilReport } from "@/lib/notificationsDb";
import Pager, { usePaged } from "@/components/Pager";
import MachineRunReportPrint, {
  buildMachineRunReportRows,
  type MachineRunReportRow,
} from "@/components/MachineRunReportPrint";
import {
  buildCodeToMachineIdMap,
  computeEngineOilStatuses,
  ENGINE_OIL_AVG_WELDS_PER_DAY,
  ENGINE_OIL_BASE_HOURS,
  ENGINE_OIL_HOURS_PER_DAY,
  ENGINE_OIL_MAX_HOURS,
  ENGINE_OIL_RED_ALERT_WELDS,
  resolveEngineOilMachineId,
  type EngineOilMachineStatus,
} from "@/lib/engineOilAlerts";

const WELD_METHOD_OPTIONS = ["FBW", "ATW"] as const;

function isLiterUnit(unit: string) {
  const value = unit.trim().toLowerCase();
  return value === "lít" || value === "lit" || value === "l";
}

function fuelKey(date: string, machineId: string) {
  return `${date}|${machineId}`;
}

function emptyOilForm(date: string, machineId: string, personId = ""): DailyFuelFormValues {
  return {
    date,
    machineId,
    added: 0,
    actual: 0,
    engineOilLiters: 0,
    generatorHours: 0,
    unit: "lít",
    personId,
    note: "",
  };
}

function oilFormFromRow(row: Pick<DailyFuelRow, "date" | "machineId" | "added" | "liters" | "unit" | "personId" | "note" | "engineOilLiters" | "generatorHours">): DailyFuelFormValues {
  return {
    date: row.date,
    machineId: row.machineId,
    added: row.added,
    actual: row.liters,
    engineOilLiters: row.engineOilLiters ?? 0,
    generatorHours: row.generatorHours ?? 0,
    unit: row.unit || "lít",
    personId: row.personId,
    note: row.note,
  };
}

function readProjectFilterFromUrl(projects: LookupOption[]) {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  const projectId = params.get("projectId")?.trim() || params.get("duAn")?.trim() || "";
  if (projectId && projects.some((item) => item.id === projectId)) return projectId;
  const projectName = params.get("project")?.trim() || params.get("du_an")?.trim() || "";
  if (!projectName) return projectId;
  const matched = projects.find(
    (item) => item.label.localeCompare(projectName, "vi", { sensitivity: "accent" }) === 0,
  );
  return matched?.id ?? "";
}

export default function MachineAssignmentList() {
  const { locale } = useDisplayFormat();
  const [fuelShortcut] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fuel") === "1");
  const [list, setList] = useState<MachineRunSchedule[]>([]);
  const [machines, setMachines] = useState<MachineOption[]>([]);
  const [projects, setProjects] = useState<LookupOption[]>([]);
  const [personnel, setPersonnel] = useState<LookupOption[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [machineId, setMachineId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [personId, setPersonId] = useState("");
  const [weldMethod, setWeldMethod] = useState("");
  const [weldType, setWeldType] = useState("");

  const [fuelRows, setFuelRows] = useState<DailyFuelRow[]>([]);
  const [fuelError, setFuelError] = useState("");
  const [fuelSaving, setFuelSaving] = useState(false);
  const [fuelModal, setFuelModal] = useState<"add" | "edit" | null>(fuelShortcut ? "add" : null);
  const [fuelEditId, setFuelEditId] = useState<string | null>(null);
  const [fuelForm, setFuelForm] = useState<DailyFuelFormValues>(emptyOilForm(fuelShortcut ? new Date().toLocaleDateString("sv-SE") : "", ""));
  const [fuelFormError, setFuelFormError] = useState("");
  const [fuelDateEditable, setFuelDateEditable] = useState(fuelShortcut);
  const [oilHistoryMachine, setOilHistoryMachine] = useState<{
    id: string;
    code: string;
    name: string;
    defaultDate: string;
    defaultPersonId: string;
  } | null>(null);
  const [toast, setToast] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [reportSaving, setReportSaving] = useState(false);
  const [reportError, setReportError] = useState("");
  const [printOpen, setPrintOpen] = useState(false);
  const [printAuto, setPrintAuto] = useState(false);
  const [printRows, setPrintRows] = useState<MachineRunReportRow[]>([]);
  const [printFrom, setPrintFrom] = useState("");
  const [printTo, setPrintTo] = useState("");
  const [printProjectLabel, setPrintProjectLabel] = useState("");
  const [detailSchedule, setDetailSchedule] = useState<MachineRunSchedule | null>(null);
  const [detailRows, setDetailRows] = useState<WeldReportRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const reloadFuel = useCallback(async () => {
    const result = await loadDailyFuelRows();
    setFuelRows(result.rows);
    setFuelError(result.error ?? "");
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    const bundle = await loadMachineRunScheduleBundle();
    setList(bundle.schedules);
    setMachines(bundle.machines);
    setProjects(bundle.projects);
    setPersonnel(bundle.personnel);
    setLoadError(bundle.error ?? "");
    const fromUrl = readProjectFilterFromUrl(bundle.projects);
    if (fromUrl) setProjectId(fromUrl);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
    void reloadFuel();
  }, [reload, reloadFuel]);

  useEffect(() => {
    function onJournalSynced() {
      void reload();
    }
    window.addEventListener(MACHINE_RUN_SYNC_EVENT, onJournalSynced);
    return () => window.removeEventListener(MACHINE_RUN_SYNC_EVENT, onJournalSynced);
  }, [reload]);

  const filtered = useMemo(() => {
    return list.filter((row) => {
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (machineId && row.machineId !== machineId) return false;
      if (projectId && row.projectId !== projectId) return false;
      if (personId && row.personInChargeId !== personId) return false;
      if (weldMethod && (row.weldMethod || "") !== weldMethod) return false;
      if (weldType && (row.weldType || "") !== weldType) return false;
      return true;
    }).sort(
      (a, b) => compareNewestDate(a.date, b.date) || a.machineCode.localeCompare(b.machineCode, "vi"),
    );
  }, [list, dateFrom, dateTo, machineId, projectId, personId, weldMethod, weldType]);
  const paged = usePaged(filtered);

  const fuelByScheduleKey = useMemo(() => {
    const map = new Map<string, DailyFuelRow>();
    const merge = (prev: DailyFuelRow, next: DailyFuelRow): DailyFuelRow => ({
      ...prev,
      ...next,
      added: Math.max(prev.added || 0, next.added || 0),
      hasActual: prev.hasActual || next.hasActual,
      liters: next.hasActual ? next.liters : prev.hasActual ? prev.liters : next.liters,
      remaining: next.hasActual ? next.remaining : prev.hasActual ? prev.remaining : next.remaining,
    });
    for (const row of fuelRows) {
      const key = fuelKey(row.date, row.machineId);
      const prev = map.get(key);
      map.set(key, prev ? merge(prev, row) : row);
    }
    // Alias theo mã máy để lịch cũ (machineId = code:…) vẫn khớp được báo cáo dầu.
    const idToCode = new Map(machines.map((item) => [item.id, item.code.trim().toLowerCase()]));
    for (const row of fuelRows) {
      const code = idToCode.get(row.machineId);
      if (!code) continue;
      const aliasKey = fuelKey(row.date, `code:${code}`);
      if (!map.has(aliasKey)) map.set(aliasKey, row);
    }
    return map;
  }, [fuelRows, machines]);

  const totalWelds = filtered.reduce((sum, row) => sum + (row.weldCount ?? 0), 0);
  const totalFailed = filtered.reduce((sum, row) => sum + (row.failedWeldCount ?? 0), 0);
  const machineCount = new Set(filtered.map((row) => row.machineId)).size;
  const oilReportCount = useMemo(() => {
    const keys = new Set(filtered.map((row) => fuelKey(row.date, row.machineId)));
    let count = 0;
    for (const key of keys) {
      if (fuelByScheduleKey.has(key)) count += 1;
    }
    return count;
  }, [filtered, fuelByScheduleKey]);
  const codeToMachineId = useMemo(() => buildCodeToMachineIdMap(machines), [machines]);

  const engineOilStatuses = useMemo(
    () => computeEngineOilStatuses(list, fuelRows, codeToMachineId),
    [list, fuelRows, codeToMachineId],
  );

  const engineOilStatusByMachine = useMemo(
    () => new Map(engineOilStatuses.map((item) => [item.machineId, item])),
    [engineOilStatuses],
  );

  const activeEngineOilWarnings = useMemo(
    () => engineOilStatuses.filter((item) => item.level !== "ok"),
    [engineOilStatuses],
  );

  const hasFilter = Boolean(
    dateFrom || dateTo || machineId || projectId || personId || weldMethod || weldType,
  );

  function openDetail(row: MachineRunSchedule) {
    setDetailSchedule(row);
    setDetailRows([]);
    setDetailError("");
    setDetailLoading(true);
    void loadScheduleJournalDetails(row)
      .then((rows) => setDetailRows(rows))
      .catch((error) => setDetailError(error instanceof Error ? error.message : "Không tải được danh sách"))
      .finally(() => setDetailLoading(false));
  }

  function openReport() {
    setReportFrom(dateFrom);
    setReportTo(dateTo);
    setReportError("");
    setReportOpen(true);
  }

  function openReportPage(
    schedules: MachineRunSchedule[],
    from: string,
    to: string,
    autoPrint = false,
    machineOptions: MachineOption[] = machines,
    projectOptions: LookupOption[] = projects,
  ) {
    const quotaMap = new Map(machineOptions.map((item) => [item.id, item.oilQuota]));
    const codeToMachineId = new Map(
      machineOptions.map((item) => [item.code.trim().toLowerCase(), item.id] as const),
    );
    const rows = buildMachineRunReportRows(schedules, fuelRows, quotaMap, codeToMachineId, { from, to }).sort(
      (a, b) => compareNewestDate(a.date, b.date) || a.machineCode.localeCompare(b.machineCode, "vi"),
    );
    setPrintRows(rows);
    setPrintFrom(from);
    setPrintTo(to);
    const filteredProjectLabel = projectOptions.find((item) => item.id === projectId)?.label || "";
    const rowProjectNames = [
      ...new Set(rows.map((row) => row.projectName?.trim()).filter(Boolean) as string[]),
    ];
    setPrintProjectLabel(
      filteredProjectLabel ||
        (rowProjectNames.length <= 2
          ? rowProjectNames.join("; ")
          : `${rowProjectNames.slice(0, 2).join("; ")} (+${rowProjectNames.length - 2})`),
    );
    setPrintAuto(autoPrint);
    setPrintOpen(true);
  }

  function viewFilteredReport() {
    openReportPage(filtered, dateFrom, dateTo, false);
  }

  function printFilteredReport() {
    openReportPage(filtered, dateFrom, dateTo, true);
  }

  async function handleImportReport() {
    if (!reportFrom || !reportTo) {
      setReportError("Chọn từ ngày và đến ngày.");
      return;
    }
    if (reportFrom > reportTo) {
      setReportError("Từ ngày phải trước hoặc bằng đến ngày.");
      return;
    }
    setReportSaving(true);
    setReportError("");
    try {
      const count = await importMachineRunReport(reportFrom, reportTo);
      setReportOpen(false);
      setDateFrom(reportFrom);
      setDateTo(reportTo);
      const bundle = await loadMachineRunScheduleBundle();
      setList(bundle.schedules);
      setMachines(bundle.machines);
      setProjects(bundle.projects);
      setPersonnel(bundle.personnel);
      setLoadError(bundle.error ?? "");
      setLoading(false);
      const nextRows = bundle.schedules.filter((row) => {
        if (row.date < reportFrom || row.date > reportTo) return false;
        if (projectId && row.projectId !== projectId) return false;
        return true;
      });
      showToast(`Đã lưu ${count.toLocaleString("vi-VN")} dòng báo cáo`);
      openReportPage(nextRows, reportFrom, reportTo, false, bundle.machines, bundle.projects);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Không lấy được báo cáo");
    } finally {
      setReportSaving(false);
    }
  }

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2500);
  }

  /** Xóa một dòng phân công máy đã tổng hợp. */
  async function handleDeleteSchedule(row: MachineRunSchedule) {
    const label = `${row.machineCode} · ${formatScheduleDate(row.date)}`;
    if (!window.confirm(`Xóa dòng phân công ${label}?\n\nLưu ý: nếu Nhật ký hàn đồng bộ lại ngày này, dòng sẽ được tạo lại.`)) return;
    setDeletingId(row.id);
    try {
      await deleteMachineRunSchedule(row.id);
      setList((prev) => prev.filter((item) => item.id !== row.id));
      showToast("Đã xóa dòng phân công");
      void reload();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không xóa được dòng phân công");
    } finally {
      setDeletingId(null);
    }
  }

  function syncProjectToUrl(nextProjectId: string) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextProjectId) url.searchParams.set("projectId", nextProjectId);
    else url.searchParams.delete("projectId");
    url.searchParams.delete("duAn");
    url.searchParams.delete("project");
    url.searchParams.delete("du_an");
    window.history.replaceState({}, "", url.toString());
  }

  function openOilReport(schedule: MachineRunSchedule) {
    const existing = fuelByScheduleKey.get(fuelKey(schedule.date, schedule.machineId));
    setFuelDateEditable(false);
    if (existing) {
      setFuelForm(oilFormFromRow(existing));
      setFuelEditId(existing.id);
      setFuelFormError("");
      setFuelModal("edit");
      return;
    }
    setFuelForm(emptyOilForm(schedule.date, schedule.machineId, schedule.personInChargeId || ""));
    setFuelEditId(null);
    setFuelFormError("");
    setFuelModal("add");
  }

  function openOilHistory(schedule: MachineRunSchedule) {
    setOilHistoryMachine({
      id: schedule.machineId,
      code: schedule.machineCode,
      name: schedule.machineName || schedule.machineCode,
      defaultDate: schedule.date,
      defaultPersonId: schedule.personInChargeId || "",
    });
  }

  function openOilHistoryAdd() {
    if (!oilHistoryMachine) return;
    setFuelDateEditable(true);
    setFuelForm(
      emptyOilForm(
        oilHistoryMachine.defaultDate,
        oilHistoryMachine.id,
        oilHistoryMachine.defaultPersonId,
      ),
    );
    setFuelEditId(null);
    setFuelFormError("");
    setFuelModal("add");
  }

  function openOilHistoryEdit(row: DailyFuelRow) {
    setFuelDateEditable(true);
    setFuelForm(oilFormFromRow(row));
    setFuelEditId(row.id);
    setFuelFormError("");
    setFuelModal("edit");
  }

  function openEngineOilRefill(status: EngineOilMachineStatus) {
    const today = new Date().toLocaleDateString("sv-SE");
    const matchedMachine = machines.find(
      (item) =>
        item.id === status.machineId ||
        item.code.trim().toLowerCase() === status.machineCode.trim().toLowerCase(),
    );
    const targetMachineId = matchedMachine?.id || status.machineId;
    const latestSchedule = list.find(
      (row) =>
        resolveEngineOilMachineId(row.machineId, row.machineCode, codeToMachineId) ===
        status.machineId,
    );
    setOilHistoryMachine(null);
    setFuelDateEditable(true);
    setFuelForm(emptyOilForm(today, targetMachineId, latestSchedule?.personInChargeId || ""));
    setFuelEditId(null);
    setFuelFormError("");
    setFuelModal("add");
  }

  const addedTotalByMachine = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of fuelRows) if (isLiterUnit(r.unit)) map.set(r.machineId, (map.get(r.machineId) ?? 0) + r.added);
    return map;
  }, [fuelRows]);

  const oilHistoryRows = useMemo(() => {
    if (!oilHistoryMachine) return [];
    return fuelRows
      .filter((row) => row.machineId === oilHistoryMachine.id)
      .sort((a, b) => compareNewestDate(a.date, b.date) || b.id.localeCompare(a.id));
  }, [fuelRows, oilHistoryMachine]);

  async function handleFuelSave() {
    if (!fuelForm.date) {
      setFuelFormError("Thiếu ngày báo cáo.");
      return;
    }
    if (!fuelForm.machineId) {
      setFuelFormError("Thiếu máy cần báo cáo.");
      return;
    }
    const refill = fuelDateEditable;
    const addedVal = Number(fuelForm.added) || 0;
    const engineOilVal = Number(fuelForm.engineOilLiters) || 0;
    const generatorHoursVal = Number(fuelForm.generatorHours) || 0;
    if (refill) {
      if (!Number.isFinite(fuelForm.added) || addedVal < 0 || !Number.isFinite(fuelForm.engineOilLiters) || engineOilVal < 0) {
        setFuelFormError("Số lít dầu không hợp lệ.");
        return;
      }
      if (addedVal <= 0 && engineOilVal <= 0) {
        setFuelFormError("Nhập số lít dầu máy phát hoặc dầu động cơ lớn hơn 0.");
        return;
      }
    } else if (!Number.isFinite(fuelForm.actual) || fuelForm.actual < 0) {
      setFuelFormError("Số thực tế không hợp lệ.");
      return;
    }
    if (refill && engineOilVal > 0 && !(generatorHoursVal > 0)) {
      setFuelFormError("Đổ dầu động cơ thì nhập số giờ báo trên máy phát.");
      return;
    }
    setFuelSaving(true);
    setFuelFormError("");
    try {
      // Lần đổ mới trong cùng ngày thì cộng dồn dầu máy phát; giữ dầu động cơ cũ nếu chỉ đổ thêm dầu máy phát.
      const prior = fuelRows.find((r) => r.id === fuelEditId)
        ?? fuelRows.find((r) => r.machineId === fuelForm.machineId && r.date === fuelForm.date);
      const addedTotal = refill && !fuelEditId
        ? Math.round(((prior?.added ?? 0) + addedVal) * 100) / 100
        : addedVal;
      const mergedEngineOilLiters = refill
        ? (engineOilVal > 0 ? engineOilVal : (!fuelEditId ? (prior?.engineOilLiters ?? 0) : 0))
        : (prior?.engineOilLiters ?? 0);
      const mergedGeneratorHours = refill
        ? (engineOilVal > 0 ? generatorHoursVal : (!fuelEditId ? (prior?.generatorHours ?? 0) : 0))
        : (prior?.generatorHours ?? 0);
      const savedId = await upsertDailyFuel(
        refill
          ? {
              ...fuelForm,
              added: addedTotal,
              engineOilLiters: mergedEngineOilLiters,
              generatorHours: mergedGeneratorHours,
            }
          : fuelForm,
        fuelEditId ?? undefined,
        refill ? "refill" : "report",
      );
      setFuelModal(null);
      const machine = machines.find((item) => item.id === fuelForm.machineId);
      const actual = fuelLevelAfter(fuelForm);
      const added = addedVal;
      // Chỉ thay đúng dòng vừa lưu (cùng máy+ngày bị upsert đè thì bỏ dòng cũ), không tải lại cả danh sách.
      const savedRow: DailyFuelRow = {
        id: savedId,
        date: fuelForm.date,
        machineId: fuelForm.machineId,
        machineCode: machine?.code || "—",
        machineName: machine?.name || "",
        liters: refill ? (prior?.liters ?? 0) : actual,
        remaining: refill ? (prior?.liters ?? 0) : actual,
        added: refill ? addedTotal : (prior?.added ?? 0),
        hasActual: refill ? (prior?.hasActual ?? false) : true,
        engineOilLiters: mergedEngineOilLiters > 0 ? mergedEngineOilLiters : null,
        generatorHours: mergedEngineOilLiters > 0 && mergedGeneratorHours > 0 ? mergedGeneratorHours : null,
        unit: fuelForm.unit.trim() || "lít",
        personId: fuelForm.personId.trim(),
        personName: personnel.find((p) => p.id === fuelForm.personId)?.label || "—",
        note: fuelForm.note.trim(),
      };
      setFuelRows((rows) =>
        [savedRow, ...rows.filter((r) => r.id !== savedId && !(r.machineId === savedRow.machineId && r.date === savedRow.date))].sort(
          (x, y) => compareNewestDate(x.date, y.date) || y.id.localeCompare(x.id),
        ),
      );
      const quota = machine?.oilQuota ?? null;
      const belowQuota =
        quota != null && !refill && isLiterUnit(fuelForm.unit) && actual < quota;
      if (machine && !fuelEditId) {
        const level = `${actual.toLocaleString("vi-VN")} ${fuelForm.unit}`;
        const refillParts: string[] = [];
        if (added > 0) {
          refillParts.push(`đổ thêm ${added.toLocaleString("vi-VN")} ${fuelForm.unit} dầu máy phát (tổng ${addedTotal.toLocaleString("vi-VN")})`);
        }
        if (engineOilVal > 0) {
          refillParts.push(`đổ ${engineOilVal.toLocaleString("vi-VN")} lít dầu động cơ (${generatorHoursVal.toLocaleString("vi-VN")} giờ máy phát)`);
        }
        const message = belowQuota && quota != null
          ? `${machine.code} ngày ${formatFuelDate(fuelForm.date)}: thực tế ${level} dưới định mức ${quota.toLocaleString("vi-VN")} lít.`
          : `${machine.code} ngày ${formatFuelDate(fuelForm.date)}: ${refill ? refillParts.join(" · ") : `thực tế ${level}`}.`;
        await notifyOilReport(message, { belowQuota });
        showToast(
          engineOilVal > 0
            ? `Đã ghi nhận đổ dầu động cơ — đã xóa cảnh báo · ${machine.code}`
            : `Đã ghi báo cáo mức dầu — đã báo Tiến · ${machine.code}`,
        );
      } else {
        showToast(
          fuelEditId
            ? "Đã cập nhật báo cáo mức dầu"
            : engineOilVal > 0
              ? "Đã ghi nhận đổ dầu động cơ — đã xóa cảnh báo"
              : "Đã ghi báo cáo mức dầu",
        );
      }
    } catch (error) {
      setFuelFormError(error instanceof Error ? error.message : "Không lưu được báo cáo mức dầu");
    } finally {
      setFuelSaving(false);
    }
  }

  async function deleteHistoryEntry(row: DailyFuelRow) {
    const onlyRefill = row.hasActual && (row.added > 0 || (row.engineOilLiters ?? 0) > 0);
    const code = row.machineCode || machines.find((m) => m.id === row.machineId)?.code || "";
    const text = onlyRefill
      ? `Xóa lần cấp dầu (${row.added > 0 ? `${row.added.toLocaleString("vi-VN")} ${row.unit} máy phát` : ""}${row.added > 0 && row.engineOilLiters ? " + " : ""}${row.engineOilLiters ? `${row.engineOilLiters.toLocaleString("vi-VN")} lít động cơ` : ""}) của ${code} ngày ${formatFuelDate(row.date)}? (giữ báo cáo Thực tế)`
      : `Xóa dòng cấp phát/báo cáo của ${code} ngày ${formatFuelDate(row.date)}?`;
    if (!window.confirm(text)) return;
    setFuelSaving(true);
    try {
      if (onlyRefill) {
        await clearDailyFuelRefill(row.id);
        setFuelRows((rows) =>
          rows.map((r) =>
            r.id === row.id ? { ...r, added: 0, engineOilLiters: null, generatorHours: null } : r,
          ),
        );
      } else {
        await deleteDailyFuel(row.id);
        setFuelRows((rows) => rows.filter((r) => r.id !== row.id));
      }
      showToast("Đã xóa");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không xóa được");
    } finally {
      setFuelSaving(false);
    }
  }

  async function handleFuelDelete() {
    if (!fuelEditId) return;
    if (fuelDateEditable) {
      const row = fuelRows.find((r) => r.id === fuelEditId);
      if (row) {
        setFuelModal(null);
        await deleteHistoryEntry(row);
        return;
      }
    }
    const machineLabel =
      machines.find((m) => m.id === fuelForm.machineId)?.code || fuelForm.machineId;
    if (
      !window.confirm(
        document.documentElement.lang === "en"
          ? `Delete the oil level report of ${machineLabel} on ${formatFuelDate(fuelForm.date)}?`
          : `Xóa báo cáo mức dầu ${machineLabel} ngày ${formatFuelDate(fuelForm.date)}?`,
      )
    ) {
      return;
    }
    setFuelSaving(true);
    try {
      await deleteDailyFuel(fuelEditId);
      setFuelModal(null);
      setFuelRows((rows) => rows.filter((r) => r.id !== fuelEditId));
      showToast("Đã xóa báo cáo mức dầu");
    } catch (error) {
      setFuelFormError(error instanceof Error ? error.message : "Không xóa được báo cáo mức dầu");
    } finally {
      setFuelSaving(false);
    }
  }

  return (
    <main className="w-full px-4 pb-8 sm:px-6">
      <section className="mb-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Lịch chạy máy</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={viewFilteredReport}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Eye size={15} weight="bold" aria-hidden />
              Xem báo cáo
            </button>
            <button
              type="button"
              onClick={printFilteredReport}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Printer size={15} weight="bold" aria-hidden />
              In
            </button>
            <button
              type="button"
              onClick={openReport}
              className="h-9 rounded-lg bg-[#0047AB] px-3 text-xs font-semibold text-white hover:bg-[#00388A] sm:text-sm"
            >
              Tổng hợp
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500 lg:col-span-3 xl:col-span-4">
            Dự án
            <select
              value={projectId}
              onChange={(event) => {
                const next = event.target.value;
                setProjectId(next);
                syncProjectToUrl(next);
              }}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Lọc theo dự án"
            >
              <option value="">Tất cả dự án</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
            Phương pháp hàn
            <select
              value={weldMethod}
              onChange={(event) => setWeldMethod(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Lọc theo phương pháp hàn"
            >
              <option value="">Tất cả phương pháp hàn</option>
              {WELD_METHOD_OPTIONS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
            Loại mối hàn
            <select
              value={weldType}
              onChange={(event) => setWeldType(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Lọc theo loại mối hàn"
            >
              <option value="">Tất cả loại mối hàn</option>
              {WELD_TYPE_OPTIONS.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
            Máy
            <select
              value={machineId}
              onChange={(event) => setMachineId(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Lọc theo máy"
            >
              <option value="">Tất cả máy</option>
              {machines
                .filter((machine) => /máy\s+hàn/i.test(machine.name ?? "") && machine.code !== "MHĐT-01")
                .map((machine) => (
                  <option key={machine.id} value={machine.id}>
                    {machine.code}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
            Thợ hàn
            <select
              value={personId}
              onChange={(event) => setPersonId(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Lọc theo thợ hàn"
            >
              <option value="">Tất cả thợ hàn</option>
              {personnel.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
            Từ ngày
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Từ ngày"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-slate-500">
            Đến ngày
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base outline-hidden focus:border-[#0047AB] sm:text-sm"
              aria-label="Đến ngày"
            />
          </label>
          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                setMachineId("");
                setProjectId("");
                setPersonId("");
                setWeldMethod("");
                setWeldType("");
                syncProjectToUrl("");
              }}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </section>

      <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs text-slate-600">
        Tự động cập nhật khi <span className="font-semibold text-[#0047AB]">Nhật ký hàn</span> thay đổi.
        Bấm <span className="font-semibold text-[#0047AB]">Tổng hợp</span> theo khoảng ngày để đồng bộ rồi mở trang báo cáo;
        dùng <span className="font-semibold text-[#0047AB]">Xem báo cáo</span> / <span className="font-semibold text-[#0047AB]">In</span> với bộ lọc hiện tại.
      </div>

      {loadError && (
        <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          Không tải được báo cáo đã lưu: {loadError}
        </div>
      )}

      {fuelError && (
        <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          Không tải được báo cáo mức dầu: {fuelError}
        </div>
      )}

      {activeEngineOilWarnings.length > 0 && (
        <section
          role="alert"
          aria-atomic="true"
          aria-label="Cảnh báo đổ dầu động cơ"
          className={`mb-3 rounded-none border border-l-4 bg-white p-3.5 ${
            activeEngineOilWarnings.some((item) => item.level === "danger")
              ? "border-rose-300 border-l-rose-600"
              : "border-amber-300 border-l-amber-600"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-none ${
                  activeEngineOilWarnings.some((item) => item.level === "danger")
                    ? "bg-rose-600 text-white"
                    : "bg-amber-600 text-white"
                }`}
              >
                <Warning size={14} weight="bold" aria-hidden />
              </span>
              <div>
                <h3
                  className={`text-xs font-bold uppercase tracking-wider sm:text-sm ${
                    activeEngineOilWarnings.some((item) => item.level === "danger")
                      ? "text-rose-800"
                      : "text-amber-900"
                  }`}
                >
                  Cảnh báo đổ dầu động cơ · {activeEngineOilWarnings.length} máy
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                  Định mức {ENGINE_OIL_BASE_HOURS}h · Tối đa (+10%) {ENGINE_OIL_MAX_HOURS}h ·{" "}
                  {ENGINE_OIL_AVG_WELDS_PER_DAY} mối/{ENGINE_OIL_HOURS_PER_DAY}h ·{" "}
                  Cảnh báo đỏ: <strong className="text-rose-700">{ENGINE_OIL_RED_ALERT_WELDS} mối</strong> hoặc{" "}
                  <strong className="text-rose-700">{ENGINE_OIL_MAX_HOURS}h</strong> · Đổ dầu xong tự tắt cảnh báo
                </p>
              </div>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
            {activeEngineOilWarnings.map((item) => {
              const isDanger = item.level === "danger";
              const barWidth = Math.min(100, Math.max(6, item.progressPercent));
              return (
                <div
                  key={item.machineId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-none border border-l-2 bg-slate-50/70 px-3 py-2.5 ${
                    isDanger
                      ? "border-rose-200 border-l-rose-600"
                      : "border-amber-200 border-l-amber-500"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center whitespace-nowrap rounded-none px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white ${
                          isDanger ? "bg-rose-600" : "bg-amber-600"
                        }`}
                      >
                        {isDanger ? "CẢNH BÁO ĐỎ" : "SẮP ĐẾN HẠN"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const found = machines.find(
                            (m) =>
                              m.id === item.machineId ||
                              m.code.trim().toLowerCase() === item.machineCode.trim().toLowerCase(),
                          );
                          if (found) setMachineId(found.id);
                        }}
                        className="truncate font-mono text-xs font-bold text-[#0047AB] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047AB] sm:text-sm"
                        title="Lọc bảng theo máy này"
                      >
                        {item.machineCode}
                      </button>
                      {item.machineLabel !== item.machineCode && (
                        <span className="truncate text-xs text-slate-600">
                          {item.machineLabel}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-700">
                      <span>
                        Mối:{" "}
                        <strong className={item.reachedRedWelds ? "text-rose-700" : "text-slate-900"}>
                          {item.welds.toLocaleString(locale)}/{ENGINE_OIL_RED_ALERT_WELDS}
                        </strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span>
                        Giờ:{" "}
                        <strong
                          className={
                            item.reachedMaxHours
                              ? "text-rose-700"
                              : item.reachedBaseHours
                                ? "text-amber-700"
                                : "text-slate-900"
                          }
                        >
                          {item.hours.toLocaleString(locale, { maximumFractionDigits: 1 })}/{ENGINE_OIL_MAX_HOURS}h
                        </strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="font-sans text-slate-500">
                        {item.since
                          ? `Đổ gần nhất: ${formatScheduleDate(item.since)}`
                          : "Chưa ghi nhận đổ dầu ĐC"}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-none bg-slate-200">
                      <div
                        className={`h-full rounded-none ${isDanger ? "bg-rose-600" : "bg-amber-500"}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEngineOilRefill(item)}
                    className={`h-9 shrink-0 cursor-pointer rounded-none border px-3 text-xs font-bold uppercase tracking-wide text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                      isDanger
                        ? "border-rose-700 bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600"
                        : "border-amber-700 bg-amber-600 hover:bg-amber-700 focus-visible:outline-amber-600"
                    }`}
                  >
                    Đổ dầu động cơ
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="mb-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Lượt chạy</div>
          <div className="font-mono text-lg font-bold tabular-nums leading-tight text-slate-900">{filtered.length}</div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Tổng mối hàn</div>
          <div className="font-mono text-lg font-bold tabular-nums leading-tight text-[#0047AB]">
            {totalWelds.toLocaleString(locale)}
            <span className="ml-1.5 text-[11px] font-semibold text-rose-600">
              Lỗi {totalFailed.toLocaleString(locale)}
            </span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Số máy</div>
          <div className="font-mono text-lg font-bold tabular-nums leading-tight text-emerald-700">{machineCount}</div>
        </div>
        <div className="rounded-lg border border-emerald-200/80 bg-white px-3 py-2 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Báo cáo mức dầu</div>
          <div className="font-mono text-lg font-bold tabular-nums leading-tight text-emerald-700">
            {oilReportCount.toLocaleString(locale)}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] table-fixed border-collapse text-left text-xs sm:text-sm">
            <colgroup>
              <col className="w-[7%]" />
              <col className="w-[13%]" />
              <col className="w-[5%]" />
              <col className="w-[8%]" />
              <col className="w-[5%]" />
              <col className="w-[5%]" />
              <col className="w-[4%]" />
              <col className="w-[11%]" />
              <col className="w-[10%]" />
              <col className="w-[17%]" />
              <col className="w-[7%]" />
              <col className="w-[8%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <th className="px-2.5 py-3 sm:px-3">Ngày</th>
                <th className="px-2.5 py-3 sm:px-3">Máy</th>
                <th className="px-2 py-3 text-center">PP hàn</th>
                <th className="px-2.5 py-3 sm:px-3">Loại mối</th>
                <th className="whitespace-nowrap px-2 py-3 text-center">Ca</th>
                <th className="px-2 py-3 text-right">Mối hàn</th>
                <th className="px-2 py-3 text-right">Lỗi</th>
                <th className="px-2.5 py-3 sm:px-3">Dự án</th>
                <th className="px-2.5 py-3 sm:px-3">Thợ hàn</th>
                <th className="px-2.5 py-3 sm:px-3">Mức dầu</th>
                <th className="px-2 py-3 text-center">Chi tiết</th>
                <th className="px-2 py-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.rows.map((row) => {
                const oil = fuelByScheduleKey.get(fuelKey(row.date, row.machineId));
                const quota = machines.find((item) => item.id === row.machineId)?.oilQuota ?? null;
                const resolvedMachineId = resolveEngineOilMachineId(
                  row.machineId,
                  row.machineCode,
                  codeToMachineId,
                );
                const engineOilStatus = engineOilStatusByMachine.get(resolvedMachineId);
                const oilLow =
                  oil != null &&
                  oil.hasActual &&
                  quota != null &&
                  isLiterUnit(oil.unit || "lít") &&
                  oil.liters < quota;
                return (
                <tr key={row.id} className="transition-colors hover:bg-slate-50/80">
                  <td className="whitespace-nowrap px-2.5 py-3 font-mono text-[11px] font-semibold text-slate-900 sm:px-3 sm:text-xs">
                    {formatScheduleDate(row.date)}
                  </td>
                  <td className="px-2.5 py-3 sm:px-3">
                    <div className="truncate font-mono font-bold text-[#0047AB]" title={row.machineCode}>
                      {row.machineCode}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500" title={row.machineName}>
                      {row.machineName}
                    </div>
                    {engineOilStatus && engineOilStatus.level !== "ok" && (
                      <button
                        type="button"
                        onClick={() => openEngineOilRefill(engineOilStatus)}
                        title={engineOilStatus.reason}
                        className={`mt-1 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-none border border-l-2 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-tight transition-colors ${
                          engineOilStatus.level === "danger"
                            ? "border-rose-300 border-l-rose-600 bg-rose-50 text-rose-800 hover:bg-rose-100"
                            : "border-amber-300 border-l-amber-600 bg-amber-50 text-amber-900 hover:bg-amber-100"
                        }`}
                      >
                        <Warning size={11} weight="bold" aria-hidden className="shrink-0" />
                        <span className="truncate whitespace-nowrap">
                          {engineOilStatus.level === "danger" ? "ĐỔ DẦU ĐC" : "SẮP THAY DẦU"} ·{" "}
                          {engineOilStatus.welds.toLocaleString(locale)}m /{" "}
                          {engineOilStatus.hours.toLocaleString(locale, { maximumFractionDigits: 0 })}h
                        </span>
                      </button>
                    )}
                  </td>
                  <td className="px-2 py-3 text-center font-mono font-semibold text-slate-800">
                    {row.weldMethod || "—"}
                  </td>
                  <td className="px-2.5 py-3 text-slate-700 sm:px-3">
                    <span className="line-clamp-2" title={row.weldType || undefined}>
                      {row.weldType || "—"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-3 text-center text-xs font-semibold text-slate-700">
                    {(row.shifts ?? []).join(", ") || "—"}
                  </td>
                  <td className="px-2 py-3 text-right font-mono font-bold tabular-nums text-[#0047AB]">
                    {(row.weldCount ?? 0).toLocaleString(locale)}
                  </td>
                  <td className="px-2 py-3 text-right font-mono font-bold tabular-nums text-rose-600">
                    {(row.failedWeldCount ?? 0).toLocaleString(locale)}
                  </td>
                  <td className="px-2.5 py-3 sm:px-3">
                    {row.projectId ? (
                      <Link
                        href={`/phan-cong-may?projectId=${encodeURIComponent(row.projectId)}`}
                        onClick={() => {
                          setProjectId(row.projectId);
                          syncProjectToUrl(row.projectId);
                        }}
                        className="line-clamp-2 font-medium text-[#0047AB] hover:underline"
                        title="Lọc theo dự án này"
                      >
                        {row.projectName}
                      </Link>
                    ) : (
                      <span className="line-clamp-2 text-slate-700" title={row.projectName}>
                        {row.projectName}
                      </span>
                    )}
                  </td>
                  <td className="px-2.5 py-3 font-medium text-slate-900 sm:px-3">
                    <span className="line-clamp-2" title={row.personInChargeName}>
                      {row.personInChargeName}
                    </span>
                  </td>
                  <td className="px-2.5 py-3 sm:px-3">
                    {oil ? (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className={`rounded-lg border px-2 py-1.5 ${oilLow ? "border-rose-200 bg-rose-50" : "border-emerald-200 bg-emerald-50"}`}>
                            <div className={`text-[10px] font-semibold uppercase tracking-wide ${oilLow ? "text-rose-600" : "text-emerald-700"}`}>Thực tế</div>
                            <div className={`inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums ${oilLow ? "text-rose-600" : "text-emerald-800"}`}>
                              {oilLow ? (
                                <Warning
                                  size={14}
                                  weight="fill"
                                  aria-label="Mức dầu dưới định mức tối thiểu"
                                  className="shrink-0"
                                />
                              ) : null}
                              {oil.hasActual ? (
                                <span>
                                  {oil.liters.toLocaleString(locale, { maximumFractionDigits: 1 })}{" "}
                                  <span className="text-[11px] font-sans font-medium opacity-80">{oil.unit || "lít"}</span>
                                </span>
                              ) : (
                                <span className="text-[11px] font-sans font-medium text-slate-500">Chưa báo cáo thực tế</span>
                              )}
                            </div>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Tổng đã đổ</div>
                            <div className="font-mono text-sm font-bold tabular-nums text-slate-800">
                              {(addedTotalByMachine.get(row.machineId) ?? 0).toLocaleString(locale, { maximumFractionDigits: 1 })}{" "}
                              <span className="text-[11px] font-sans font-medium text-slate-500">lít</span>
                            </div>
                          </div>
                        </div>
                        {oilLow && (
                          <div className="text-[11px] font-bold leading-snug text-rose-600">
                            Dưới định mức {quota?.toLocaleString(locale)} lít
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => openOilReport(row)}
                            className="h-8 rounded-lg border border-[#0047AB]/25 bg-blue-50 px-1.5 text-[10px] font-semibold leading-tight text-[#0047AB] hover:bg-blue-100 sm:text-[11px]"
                          >
                            Sửa báo cáo
                          </button>
                          <button
                            type="button"
                            onClick={() => openOilHistory(row)}
                            className="min-h-8 rounded-lg border border-slate-300 bg-white px-1.5 text-[10px] font-semibold leading-tight text-slate-700 hover:bg-slate-50 sm:text-[11px]"
                          >
                            Lịch sử cấp phát
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => openOilReport(row)}
                          className="h-8 rounded-lg border border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-semibold leading-tight text-emerald-800 hover:bg-emerald-100 sm:text-[11px]"
                        >
                          Báo cáo mức dầu
                        </button>
                        <button
                          type="button"
                          onClick={() => openOilHistory(row)}
                          className="min-h-8 rounded-lg border border-slate-300 bg-white px-1.5 text-[10px] font-semibold leading-tight text-slate-700 hover:bg-slate-50 sm:text-[11px]"
                        >
                          Lịch sử cấp phát
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-3 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openDetail(row)}
                        className="w-full rounded-lg px-2 py-1.5 text-[11px] font-semibold text-[#0047AB] hover:bg-blue-50 sm:text-xs"
                      >
                        Chi tiết
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === row.id}
                        onClick={() => void handleDeleteSchedule(row)}
                        title="Xóa dòng phân công này"
                        className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 sm:text-xs"
                      >
                        <TrashSimple size={13} weight="bold" aria-hidden />
                        {deletingId === row.id ? "Đang xóa…" : "Xóa"}
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-sm text-slate-500">
                    Chưa có báo cáo đã lưu. Bấm Tổng hợp, chọn từ ngày đến ngày.
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-sm text-slate-500">
                    Đang tải báo cáo đã lưu…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <Pager {...paged.pagerProps} />

      {detailSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4">
          <button
            type="button"
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            aria-label="Đóng"
            onClick={() => setDetailSchedule(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Chi tiết nhật ký hàn</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {formatScheduleDate(detailSchedule.date)}
                  {" · "}
                  <span className="font-mono font-semibold text-[#0047AB]">{detailSchedule.machineCode}</span>
                  {" · "}
                  {detailSchedule.weldMethod || "—"}
                  {" · "}
                  {detailSchedule.weldType || "—"}
                  {" · "}
                  {detailSchedule.projectName}
                  {" · "}
                  {detailSchedule.personInChargeName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailSchedule(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X size={18} weight="bold" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {detailError && (
                <div className="m-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {detailError}
                </div>
              )}
              {detailLoading ? (
                <div className="px-4 py-12 text-center text-sm text-slate-500">Đang tải danh sách…</div>
              ) : (
                <table className="w-full min-w-[760px] border-collapse text-left text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Mã mối hàn</th>
                      <th className="whitespace-nowrap px-3 py-2.5">Ca</th>
                      <th className="px-3 py-2.5">Máy</th>
                      <th className="px-3 py-2.5">Thợ hàn</th>
                      <th className="px-3 py-2.5 text-right">Số lượng</th>
                      <th className="px-3 py-2.5 text-right">Lỗi</th>
                      <th className="px-3 py-2.5">Tình trạng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailRows.map((item) => {
                      const status = resolveWeldTestStatus(item);
                      return (
                        <tr key={item.id}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-[#0047AB]">{item.ma_lich_su}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-800">{item.ca_han || "—"}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-800">{item.ma_may || "Chưa gán máy"}</td>
                          <td className="px-3 py-2.5 text-slate-900">{item.ten_tho_han}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">{item.so_luong_thuc_hien.toLocaleString(locale)}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600">{item.so_luong_loi.toLocaleString(locale)}</td>
                          <td className="px-3 py-2.5">
                            <span className={status === "Đạt" ? "font-semibold text-emerald-700" : status === "Không đạt" ? "font-semibold text-rose-700" : "text-slate-600"}>
                              {status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {!detailLoading && !detailError && detailRows.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                          Không có nhật ký hàn khớp dòng này.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4">
          <button
            type="button"
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            aria-label="Đóng"
            onClick={() => !reportSaving && setReportOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-[420px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Tổng hợp báo cáo thiết bị</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tổng hợp nhật ký hàn trong khoảng ngày, ghi vào Supabase rồi mở trang báo cáo để xem / in.
                  Lấy lại cùng khoảng sẽ thay dữ liệu cũ.
                </p>
              </div>
              <button
                type="button"
                disabled={reportSaving}
                onClick={() => setReportOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X size={18} weight="bold" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-700">
                Từ ngày
                <input
                  type="date"
                  value={reportFrom}
                  onChange={(event) => setReportFrom(event.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Đến ngày
                <input
                  type="date"
                  value={reportTo}
                  onChange={(event) => setReportTo(event.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                />
              </label>
            </div>
            {reportError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {reportError}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={reportSaving}
                onClick={() => setReportOpen(false)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={reportSaving}
                onClick={() => void handleImportReport()}
                className="h-10 rounded-lg bg-[#0047AB] px-4 text-sm font-semibold text-white hover:bg-[#00388A] disabled:opacity-50"
              >
                {reportSaving ? "Đang tổng hợp…" : "Tổng hợp"}
              </button>
            </div>
          </div>
        </div>
      )}

      {fuelModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto p-3 sm:p-4">
          <button
            type="button"
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            aria-label="Đóng"
            onClick={() => !fuelSaving && setFuelModal(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-[480px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {fuelDateEditable
                    ? fuelModal === "add"
                      ? "Điền cấp phát dầu"
                      : "Sửa lần cấp phát dầu"
                    : fuelModal === "add"
                      ? "Báo cáo mức dầu"
                      : "Sửa báo cáo mức dầu"}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {fuelDateEditable
                    ? "Dầu máy phát, dầu động cơ và số giờ máy phát · một máy / một ngày"
                    : "Chỉ ghi số thực tế · một máy / một ngày"}
                </p>
              </div>
              <button
                type="button"
                disabled={fuelSaving}
                onClick={() => setFuelModal(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-700">Ngày</div>
                  {fuelDateEditable ? (
                    <input
                      type="date"
                      value={fuelForm.date}
                      onChange={(e) => setFuelForm((f) => ({ ...f, date: e.target.value }))}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                    />
                  ) : (
                    <div className="mt-1.5 flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-800">
                      {formatFuelDate(fuelForm.date)}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700">Máy</div>
                  {fuelShortcut && fuelModal === "add" && !oilHistoryMachine ? <select aria-label="Máy cấp nhiên liệu" value={fuelForm.machineId} onChange={(e) => setFuelForm((f) => ({ ...f, machineId: e.target.value }))} className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" disabled={loading || fuelSaving}>
                    <option value="">Chọn máy</option>
                    {machines.map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}
                  </select> : <div className="mt-1.5 flex h-10 items-center truncate rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-[#0047AB]">
                    {machines.find((m) => m.id === fuelForm.machineId)?.code ||
                      oilHistoryMachine?.code ||
                      "—"}
                  </div>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {fuelDateEditable && (
                <label className="block text-xs font-semibold text-slate-700">
                  Dầu máy phát (lít)
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={fuelForm.added || ""}
                    onChange={(e) => setFuelForm((f) => ({ ...f, added: Number(e.target.value) }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                    placeholder="Bỏ trống nếu chỉ đổ dầu ĐC"
                  />
                </label>
                )}
                {!fuelDateEditable && (
                <label className="block text-xs font-semibold text-slate-700">
                  Thực tế *
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={fuelForm.actual}
                    onChange={(e) => setFuelForm((f) => ({ ...f, actual: Number(e.target.value) }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                    placeholder="0"
                    data-testid="fuel-level-after"
                  />
                </label>
                )}
                <p className="col-span-2 text-[11px] text-slate-500">
                  {fuelDateEditable ? "Dầu máy phát ghi số lít mỗi lần đổ; tổng hiện ở nút Lịch sử cấp phát." : "Chỉ ghi số Thực tế (so với định mức); số đã đổ nhập ở Lịch sử cấp phát."}
                </p>
                {fuelDateEditable && (
                  <>
                    <label className="block text-xs font-semibold text-slate-700">
                      Dầu động cơ (lít)
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={fuelForm.engineOilLiters || ""}
                        onChange={(e) => setFuelForm((f) => ({ ...f, engineOilLiters: Number(e.target.value) }))}
                        className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                        placeholder="Bỏ trống nếu không đổ"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Số giờ máy phát
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={fuelForm.generatorHours || ""}
                        onChange={(e) => setFuelForm((f) => ({ ...f, generatorHours: Number(e.target.value) }))}
                        className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-[#0047AB]"
                        placeholder="Giờ báo khi đổ dầu động cơ"
                      />
                    </label>
                    <p className="col-span-2 text-[11px] text-slate-500">
                      Dầu động cơ: ghi số lít và số giờ trên máy phát. Định mức {ENGINE_OIL_BASE_HOURS} giờ (tối đa {ENGINE_OIL_MAX_HOURS} giờ, cảnh báo đỏ ở {ENGINE_OIL_RED_ALERT_WELDS} mối). Sau khi lưu sẽ tự loại bỏ cảnh báo.
                    </p>
                  </>
                )}
                <label className="block text-xs font-semibold text-slate-700">
                  Đơn vị
                  <select
                    value={fuelForm.unit}
                    onChange={(e) => setFuelForm((f) => ({ ...f, unit: e.target.value }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-hidden focus:border-[#0047AB]"
                  >
                    {OIL_LEVEL_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                    {fuelForm.unit &&
                      !(OIL_LEVEL_UNITS as readonly string[]).includes(fuelForm.unit) && (
                        <option value={fuelForm.unit}>{fuelForm.unit}</option>
                      )}
                  </select>
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                Người báo cáo
                <select
                  value={fuelForm.personId}
                  onChange={(e) => setFuelForm((f) => ({ ...f, personId: e.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-hidden focus:border-[#0047AB]"
                >
                  <option value="">— Không chọn —</option>
                  {personnel.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Ghi chú
                <textarea
                  rows={2}
                  value={fuelForm.note}
                  onChange={(e) => setFuelForm((f) => ({ ...f, note: e.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-hidden focus:border-[#0047AB]"
                  placeholder="VD: Mức dầu đầu ca, sau khi kiểm tra…"
                />
              </label>
              {fuelFormError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {fuelFormError}
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              {fuelModal === "edit" ? (
                <button
                  type="button"
                  disabled={fuelSaving}
                  onClick={() => void handleFuelDelete()}
                  className="h-10 rounded-lg px-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                >
                  Xóa
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={fuelSaving}
                  onClick={() => setFuelModal(null)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={fuelSaving}
                  onClick={() => void handleFuelSave()}
                  className="h-10 rounded-lg bg-[#0047AB] px-4 text-sm font-semibold text-white hover:bg-[#00388A] disabled:opacity-50"
                >
                  {fuelSaving ? "Đang lưu…" : "Lưu"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {oilHistoryMachine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4">
          <button
            type="button"
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            aria-label="Đóng"
            onClick={() => !fuelSaving && setOilHistoryMachine(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Lịch sử cấp phát dầu</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Máy{" "}
                  <span className="font-mono font-semibold text-[#0047AB]">{oilHistoryMachine.code}</span>
                  {oilHistoryMachine.name && oilHistoryMachine.name !== oilHistoryMachine.code
                    ? ` · ${oilHistoryMachine.name}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={fuelSaving}
                onClick={() => setOilHistoryMachine(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
              <span className="text-xs text-slate-500 sm:text-sm">
                <strong className="font-mono font-semibold tabular-nums text-slate-900">
                  {oilHistoryRows.length}
                </strong>{" "}
                lần cấp · tổng đã đổ{" "}
                <strong className="font-mono font-semibold tabular-nums text-emerald-700">
                  {(oilHistoryMachine ? addedTotalByMachine.get(oilHistoryMachine.id) ?? 0 : 0).toLocaleString(locale, { maximumFractionDigits: 1 })} lít
                </strong>
              </span>
              <button
                type="button"
                onClick={openOilHistoryAdd}
                className="inline-flex h-9 items-center rounded-lg bg-[#0047AB] px-3.5 text-xs font-semibold text-white hover:bg-[#00388A] sm:text-sm"
              >
                + Điền lần cấp mới
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto">
              {oilHistoryRows.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-slate-500">
                  Chưa có lần cấp phát dầu cho máy này. Bấm «Điền lần cấp mới» để ghi.
                </p>
              ) : (
                <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    <tr className="border-b border-slate-200">
                      <th className="px-4 py-2.5">Ngày</th>
                      <th className="px-3.5 py-2.5 text-right">Máy phát</th>
                      <th className="px-3.5 py-2.5 text-right">Động cơ</th>
                      <th className="px-3.5 py-2.5 text-right">Thực tế</th>
                      <th className="px-3.5 py-2.5">Người cấp</th>
                      <th className="px-3.5 py-2.5">Ghi chú</th>
                      <th className="px-3.5 py-2.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {oilHistoryRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/80">
                        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-700">
                          {formatFuelDate(row.date)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {row.added.toLocaleString(locale)}{" "}
                          <span className="font-sans font-medium text-slate-500">{row.unit}</span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono text-slate-800">
                          {row.engineOilLiters
                            ? `${row.engineOilLiters.toLocaleString(locale)} lít${row.generatorHours ? ` · ${row.generatorHours.toLocaleString(locale)} giờ` : ""}`
                            : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-800">
                          {row.hasActual ? (
                            <>
                              {row.liters.toLocaleString(locale)}{" "}
                              <span className="font-sans font-medium text-slate-500">{row.unit}</span>
                            </>
                          ) : "—"}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-700">{row.personName || "—"}</td>
                        <td className="max-w-[200px] px-3.5 py-2.5 text-slate-600">
                          <div className="line-clamp-2">{row.note || "—"}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openOilHistoryEdit(row)}
                            className="rounded-lg px-2.5 py-1 font-semibold text-[#0047AB] hover:bg-blue-50"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={fuelSaving}
                            onClick={() => void deleteHistoryEntry(row)}
                            className="ml-1 rounded-lg px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            Xóa
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl sm:text-sm">
          <Check size={16} weight="bold" aria-hidden className="text-emerald-500" />
          {toast}
        </div>
      )}

      <MachineRunReportPrint
        open={printOpen}
        rows={printRows}
        dateFrom={printFrom}
        dateTo={printTo}
        projectLabel={printProjectLabel}
        autoPrint={printAuto}
        oilWarnings={activeEngineOilWarnings.filter((item) =>
          printRows.some(
            (row) =>
              resolveEngineOilMachineId(row.machineId, row.machineCode, codeToMachineId) ===
              item.machineId,
          ),
        )}
        onClose={() => {
          setPrintOpen(false);
          setPrintAuto(false);
        }}
        onPrint={() => window.print()}
      />
    </main>
  );
}
