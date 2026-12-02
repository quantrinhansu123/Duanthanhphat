"use client";

import { useState } from "react";
import RowActionsMenu from "@/components/RowActionsMenu";
import { invalidateTb15CatalogCache } from "@/lib/tb15CatalogClient";
import { catalogByKey, type Tb15CatalogKey, type Tb15Field, type Tb15Row } from "@/lib/tb15Catalogs";

const inputClass = "mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return value.toLocaleString("vi-VN", { maximumFractionDigits: 5 });
  return String(value);
}

function emptyDraft(fields: Tb15Field[]) {
  return Object.fromEntries(fields.map((field) => [field.key, field.type === "select" ? field.options?.[0]?.value ?? "" : ""]));
}

/** Bảng danh mục có CRUD đặt trực tiếp trong từng mục A–D của sheet đầu vào. */
export function Tb15CatalogTable({
  catalogKey,
  rows,
  onRowsChanged,
  initialValues,
  canEdit,
  canDelete,
  en = false,
}: {
  catalogKey: Tb15CatalogKey;
  rows: Tb15Row[];
  onRowsChanged: (rows: Tb15Row[]) => void;
  initialValues?: Record<string, string>;
  canEdit: boolean;
  canDelete: boolean;
  en?: boolean;
}) {
  const meta = catalogByKey(catalogKey);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  if (!meta) return null;
  const fields = meta.fields.filter((field) => !field.hiddenInList);

  async function reload() {
    const response = await fetch(`/api/tb15-catalogs/${catalogKey}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.rows)) throw new Error(data.error || "Không tải được danh mục.");
    invalidateTb15CatalogCache();
    onRowsChanged(data.rows as Tb15Row[]);
  }

  function addRow() {
    setEditingId("");
    setDraft({ ...emptyDraft(fields), ...initialValues });
    setStatus("");
  }

  function editRow(row: Tb15Row) {
    setEditingId(String(row.id ?? ""));
    setDraft(Object.fromEntries(fields.map((field) => [field.key, row[field.key] == null ? "" : String(row[field.key])] )));
    setStatus("");
  }

  async function saveRow() {
    if (!draft) return;
    setBusy(true);
    setStatus("");
    try {
      const values = Object.fromEntries(fields.map((field) => [
        field.key,
        field.type === "number" && draft[field.key] !== "" ? Number(draft[field.key]) : draft[field.key],
      ]));
      const editing = Boolean(editingId);
      const response = await fetch(`/api/tb15-catalogs/${catalogKey}`, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(editing ? { id: editingId } : {}), ...values }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không lưu được thông số.");
      await reload();
      setDraft(null);
      setEditingId("");
      setStatus(editing ? "Đã cập nhật thông số." : "Đã thêm thông số.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Không lưu được thông số.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteRow(row: Tb15Row) {
    if (!row.id || !canDelete) return;
    const labelField = fields.find((field) => field.required && field.type !== "number") ?? fields[0];
    const label = labelField ? String(row[labelField.key] ?? row.id) : String(row.id);
    if (!window.confirm(`${en ? "Delete" : "Xóa"} ${label}?`)) return;
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch(`/api/tb15-catalogs/${catalogKey}?id=${encodeURIComponent(String(row.id))}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không xóa được thông số.");
      if (editingId === row.id) { setDraft(null); setEditingId(""); }
      await reload();
      setStatus("Đã xóa thông số.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Không xóa được thông số.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 p-3 sm:p-4">
      {(canEdit || canDelete) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{en ? meta.descriptionEn : meta.description}</p>
          {canEdit && <button type="button" disabled={busy} onClick={addRow} className="h-9 rounded-lg bg-[#0047AB] px-3 text-sm font-semibold text-white disabled:opacity-50">{en ? "Add" : "Thêm"}</button>}
        </div>
      )}
      {draft && canEdit && (
        <form className="rounded-lg border border-blue-200 bg-blue-50/50 p-3" onSubmit={(event) => { event.preventDefault(); void saveRow(); }}>
          <h4 className="mb-3 text-sm font-bold text-[#0047AB]">{editingId ? (en ? "Edit parameter" : "Sửa thông số") : (en ? "Add parameter" : "Thêm thông số")}</h4>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {meta.fields.map((field) => (
              <label key={field.key} className="text-xs font-semibold text-slate-700">
                {field.label}{field.required ? " *" : ""}
                {field.type === "select" ? (
                  <select required={field.required} value={draft[field.key] ?? ""} onChange={(event) => setDraft((current) => current && { ...current, [field.key]: event.target.value })} className={inputClass}>
                    {!field.required && <option value="">—</option>}
                    {(field.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                ) : (
                  <input
                    type={field.type === "number" ? "number" : "text"}
                    step={field.type === "number" ? field.step ?? "any" : undefined}
                    required={field.required}
                    value={draft[field.key] ?? ""}
                    onChange={(event) => setDraft((current) => current && { ...current, [field.key]: event.target.value })}
                    className={inputClass}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button type="submit" disabled={busy} className="h-9 rounded-lg bg-[#0047AB] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? (en ? "Saving…" : "Đang lưu…") : (en ? "Save" : "Lưu")}</button>
            <button type="button" disabled={busy} onClick={() => { setDraft(null); setEditingId(""); }} className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700">{en ? "Cancel" : "Hủy"}</button>
          </div>
        </form>
      )}
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-max border-collapse text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-600">
            <tr>
              {fields.map((field) => <th key={field.key} className="whitespace-nowrap px-3 py-2">{field.label}</th>)}
              {(canEdit || canDelete) && <th className="px-3 py-2">{en ? "Actions" : "Thao tác"}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, index) => (
              <tr key={String(row.id ?? index)} className="hover:bg-slate-50">
                {fields.map((field) => <td key={field.key} className="whitespace-nowrap px-3 py-2">{displayValue(row[field.key])}</td>)}
                {(canEdit || canDelete) && (
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <RowActionsMenu
                      label={`${en ? "Actions for" : "Thao tác"} ${fields[0] ? String(row[fields[0].key] ?? row.id) : String(row.id)}`}
                      actions={[
                        ...(canEdit ? [{ label: en ? "Edit" : "Sửa", disabled: busy, onSelect: () => editRow(row) }] : []),
                        ...(canDelete ? [{ label: en ? "Delete" : "Xóa", danger: true, disabled: busy, onSelect: () => void deleteRow(row) }] : []),
                      ]}
                    />
                  </td>
                )}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={fields.length + (canEdit || canDelete ? 1 : 0)} className="px-3 py-6 text-center text-slate-500">{en ? "No entries." : "Chưa có dữ liệu."}</td></tr>}
          </tbody>
        </table>
      </div>
      {status && <p role="status" className="text-sm text-slate-700">{status}</p>}
      {!canEdit && !canDelete && <p className="text-xs text-slate-500">{en ? "Read-only access." : "Tài khoản hiện chỉ có quyền xem danh mục này."}</p>}
    </div>
  );
}
