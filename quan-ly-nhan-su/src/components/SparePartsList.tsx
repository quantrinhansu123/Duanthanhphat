"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import { Check, MagnifyingGlass, X } from "@/components/icons";
import { uploadToCloudinary } from "@/lib/cloudinaryClient";
import {
  deriveSparePartStatus,
  sparePartCategories,
  type SparePart,
  type SparePartStatus,
} from "@/data/spareParts";
import { MACHINE_MODELS } from "@/data/machines";
import { deleteSpareParts, insertSparePart, loadSpareParts, updateSparePart } from "@/lib/sparePartsDb";
import { canViewUnitPrice } from "@/lib/viewerAccess";
import Pager, { usePaged } from "@/components/Pager";
import { useResource } from "@/lib/useResource";
import StockSplitsEditor from "@/components/StockSplitsEditor";
import { loadEquipmentLocations } from "@/lib/warehousesDb";
import { sumStockSplits, type StockSplit } from "@/lib/stockSplits";

type ModalState =
  | { mode: "add" }
  | { mode: "view" | "edit"; row: SparePart };

const statusStyle: Record<SparePartStatus, string> = {
  "Còn hàng": "border-emerald-200 bg-emerald-50 text-emerald-700",
  "Sắp hết": "border-amber-200 bg-amber-50 text-amber-800",
  "Hết hàng": "border-rose-200 bg-rose-50 text-rose-700",
  "Đặt hàng": "border-blue-200 bg-blue-50 text-[#0047AB]",
};

const statusOptions: SparePartStatus[] = ["Còn hàng", "Sắp hết", "Hết hàng", "Đặt hàng"];

function emptyForm(): SparePart {
  return {
    id: "",
    code: "",
    name: "",
    manufacturer: "",
    compatibleModels: [],
    category: sparePartCategories[0],
    unit: "cái",
    stockQty: 0,
    minStock: 1,
    unitPriceVnd: 0,
    status: "Còn hàng",
    note: "",
  };
}

function formatVnd(value: number) {
  return value.toLocaleString("vi-VN");
}

const NO_PARTS: SparePart[] = [];

export default function SparePartsList() {
  // Cache dùng chung: mở lại tab thấy dữ liệu ngay, làm mới ngầm; lưu/xóa chỉ sửa đúng dòng trong cache.
  const resource = useResource("spare-parts", loadSpareParts);
  const list = resource.data?.parts ?? NO_PARTS;
  const persisted = resource.data?.persisted ?? true;
  const loadError = resource.data?.error ?? "";
  const places = useResource("equipment-locations-bundle", loadEquipmentLocations).data;
  const placeWarehouses = places?.warehouses ?? [];
  const placeProjects = places?.projects ?? [];
  const placeName = (s: StockSplit) =>
    (s.kind === "warehouse" ? placeWarehouses : placeProjects).find((o) => o.id === s.id)?.name ?? "Vị trí không còn tồn tại";
  const setList = (update: (current: SparePart[]) => SparePart[]) =>
    resource.mutate((cur) => ({ ...cur, parts: update(cur.parts) }));
  const [saving, setSaving] = useState(false);
  const [manufacturerFilter, setManufacturerFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [nameQuery, setNameQuery] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [form, setForm] = useState<SparePart>(emptyForm());
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteText, setBulkDeleteText] = useState("");

  const manufacturers = useMemo(() => {
    const set = new Set(list.map((item) => item.manufacturer).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [list]);

  const customers = useMemo(() => {
    const set = new Set(list.map((item) => (item.customer ?? "").trim()).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [list]);

  const models = useMemo(() => {
    const set = new Set<string>([...MACHINE_MODELS]);
    for (const item of list) for (const model of item.compatibleModels) set.add(model);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [list]);

  const filtered = useMemo(() => {
    const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
    const q = fold(nameQuery.trim());
    return list.filter((row) => {
      if (q && !fold(`${row.name} ${row.code} ${row.customer ?? ""}`).includes(q)) return false;
      if (manufacturerFilter && row.manufacturer !== manufacturerFilter) return false;
      if (customerFilter && (row.customer ?? "").trim() !== customerFilter) return false;
      if (modelFilter && !row.compatibleModels.includes(modelFilter)) return false;
      if (categoryFilter && row.category !== categoryFilter) return false;
      if (statusFilter && row.status !== statusFilter) return false;
      return true;
    });
  }, [list, manufacturerFilter, customerFilter, modelFilter, categoryFilter, statusFilter, nameQuery]);
  const paged = usePaged(filtered);

  const lowStockCount = filtered.filter((row) => row.status === "Sắp hết" || row.status === "Hết hàng").length;
  const allFilteredSelected = filtered.length > 0 && filtered.every((row) => selectedIds.includes(row.id));

  function toggleSelectAll() {
    const filteredIds = filtered.map((row) => row.id);
    setSelectedIds((current) =>
      allFilteredSelected
        ? current.filter((id) => !filteredIds.includes(id))
        : Array.from(new Set([...current, ...filteredIds])),
    );
  }

  function toggleSelect(id: string) {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function closeBulkDelete() {
    setBulkDeleteOpen(false);
    setBulkDeleteText("");
  }

  async function handleBulkDelete() {
    if (bulkDeleteText.trim() !== "XÓA HẾT") return;
    const count = selectedIds.length;
    if (persisted) {
      const res = await deleteSpareParts(selectedIds);
      if (res.error) {
        showToast(res.error);
        return;
      }
    }
    setList((current) => current.filter((item) => !selectedIds.includes(item.id)));
    setSelectedIds([]);
    closeBulkDelete();
    showToast(`Đã xóa ${count} phụ tùng`);
  }

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2500);
  }

  function openAdd() {
    setForm(emptyForm());
    setError("");
    setModal({ mode: "add" });
  }

  function openRow(mode: "view" | "edit", row: SparePart) {
    setForm({ ...row, compatibleModels: [...row.compatibleModels] });
    setError("");
    setModal({ mode, row });
  }

  function toggleModel(model: string) {
    setForm((current) => {
      const next = new Set(current.compatibleModels);
      if (next.has(model)) next.delete(model);
      else next.add(model);
      return { ...current, compatibleModels: Array.from(next) };
    });
  }

  async function handleSave() {
    const code = form.code.trim();
    const name = form.name.trim();
    const manufacturer = form.manufacturer.trim();
    if (!code || !name || !manufacturer) {
      setError("Nhập mã, tên phụ tùng và nhà sản xuất.");
      return;
    }
    if (form.compatibleModels.length === 0) {
      setError("Chọn ít nhất một model máy tương thích.");
      return;
    }
    const stockQty = form.locations?.length ? sumStockSplits(form.locations) : Math.max(0, Number(form.stockQty) || 0);
    const minStock = Math.max(0, Number(form.minStock) || 0);
    const unitPriceVnd = Math.max(0, Number(form.unitPriceVnd) || 0);
    const status = deriveSparePartStatus(stockQty, minStock, form.status);
    const payload: SparePart = {
      ...form,
      id: modal?.mode === "edit" ? modal.row.id : `sp-${Date.now()}`,
      code,
      name,
      manufacturer,
      stockQty,
      minStock,
      unitPriceVnd,
      status,
      note: form.note.trim(),
      unit: form.unit.trim() || "cái",
      // Không gửi khach_hang khi DB chưa có cột và người dùng không nhập → vẫn lưu được như cũ.
      customer: (form.customer ?? "").trim().slice(0, 200)
        || (modal?.mode === "edit" && modal.row.customer !== undefined ? "" : undefined),
    };

    if (!persisted) {
      setError(loadError || "Chưa kết nối được database nên không lưu được phụ tùng.");
      return;
    }
    setSaving(true);
    const res = modal?.mode === "edit" ? await updateSparePart(payload) : await insertSparePart(payload);
    setSaving(false);
    if (res.error || !res.part) {
      setError(res.error ?? "Không lưu được phụ tùng.");
      return;
    }
    const saved = res.part;
    if (modal?.mode === "edit") {
      setList((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      showToast("Đã cập nhật phụ tùng");
    } else {
      setList((current) => [saved, ...current]);
      showToast("Đã thêm phụ tùng");
    }
    setModal(null);
  }

  async function handleDelete(row: SparePart) {
    if (!window.confirm(`Xóa phụ tùng ${row.code} — ${row.name}?`)) return;
    if (persisted) {
      const res = await deleteSpareParts([row.id]);
      if (res.error) {
        showToast(res.error);
        return;
      }
    }
    setList((current) => current.filter((item) => item.id !== row.id));
    setSelectedIds((current) => current.filter((id) => id !== row.id));
    showToast("Đã xóa phụ tùng");
  }

  const readOnly = modal?.mode === "view";
  const showUnitPrice = canViewUnitPrice();

  return (
    <main className="w-full px-4 pb-8 sm:px-6">
      {loadError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {loadError} Đang hiển thị dữ liệu mẫu, chưa lưu được.
        </div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Tổng phụ tùng</div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900">{filtered.length}</div>
          <div className="mt-1.5 text-xs text-slate-400">Theo bộ lọc hiện tại</div>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-white p-4.5 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Cần chú ý</div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-amber-700">{lowStockCount}</div>
          <div className="mt-1.5 text-xs text-slate-400">Sắp hết / hết hàng</div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Nhà sản xuất</div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0047AB]">{manufacturers.length}</div>
          <div className="mt-1.5 text-xs text-slate-400">Trong danh mục</div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4.5 shadow-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Model máy</div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-emerald-700">{models.length}</div>
          <div className="mt-1.5 text-xs text-slate-400">Có phụ tùng tương thích</div>
        </div>
      </div>

      <section className="mb-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Danh mục phụ tùng thay thế</h2>
            <p className="mt-0.5 text-xs text-slate-500">Theo nhà sản xuất và model máy hàn tương thích</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={manufacturerFilter}
            onChange={(event) => setManufacturerFilter(event.target.value)}
            className="h-10 w-full min-w-0 sm:w-auto sm:min-w-[150px] sm:flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
            aria-label="Lọc theo nhà sản xuất"
          >
            <option value="">Tất cả nhà sản xuất</option>
            {manufacturers.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            value={customerFilter}
            onChange={(event) => setCustomerFilter(event.target.value)}
            className="h-10 w-full min-w-0 sm:w-auto sm:min-w-[150px] sm:flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
            aria-label="Lọc theo khách hàng"
          >
            <option value="">Tất cả khách hàng</option>
            {customers.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            value={modelFilter}
            onChange={(event) => setModelFilter(event.target.value)}
            className="h-10 w-full min-w-0 sm:w-auto sm:min-w-[150px] sm:flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
            aria-label="Lọc theo model máy"
          >
            <option value="">Tất cả model máy</option>
            {models.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="h-10 w-full min-w-0 sm:w-auto sm:min-w-[150px] sm:flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
            aria-label="Lọc theo nhóm"
          >
            <option value="">Tất cả nhóm</option>
            {sparePartCategories.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="h-10 w-full min-w-0 sm:w-auto sm:min-w-[150px] sm:flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
            aria-label="Lọc theo trạng thái"
          >
            <option value="">Tất cả trạng thái</option>
            {statusOptions.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[150px] sm:flex-1">
            <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={nameQuery}
              onChange={(event) => setNameQuery(event.target.value)}
              autoComplete="off"
              placeholder="Tìm theo tên, mã hoặc khách hàng..."
              aria-label="Tìm theo tên, mã hoặc khách hàng"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs outline-hidden focus:border-[#0047AB] sm:text-sm"
            />
          </div>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-rose-300 bg-rose-50 px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 sm:text-sm"
              >
                Xóa {selectedIds.length} phụ tùng đã chọn
              </button>
            )}
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#0047AB] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#00388A] sm:text-sm"
            >
              <span className="text-base leading-none">+</span> Thêm phụ tùng
            </button>
          </div>
        </div>
      </section>

      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1300px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <th className="w-10 py-3 pl-4">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    disabled={filtered.length === 0}
                    onChange={toggleSelectAll}
                    aria-label="Chọn tất cả phụ tùng đang hiển thị"
                    className="h-4 w-4 cursor-pointer accent-[#0047AB]"
                  />
                </th>
                <th className="px-4 py-3">Mã / Tên</th>
                <th className="px-3.5 py-3">Nhà sản xuất</th>
                <th className="px-3.5 py-3">Khách hàng</th>
                <th className="px-3.5 py-3">Model máy</th>
                <th className="px-3.5 py-3">Nhóm</th>
                <th className="px-3.5 py-3 text-right">Tồn kho</th>
                {showUnitPrice ? <th className="px-3.5 py-3 text-right">Đơn giá</th> : null}
                <th className="px-3.5 py-3">Trạng thái</th>
                <th className="px-3.5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.rows.map((row) => (
                <tr key={row.id} className={`transition-colors hover:bg-slate-50/80 ${selectedIds.includes(row.id) ? "bg-blue-50/50" : ""}`}>
                  <td className="py-3 pl-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(row.id)}
                      onChange={() => toggleSelect(row.id)}
                      aria-label={`Chọn phụ tùng ${row.code}`}
                      className="h-4 w-4 cursor-pointer accent-[#0047AB]"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="relative h-12 w-12 flex-none overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        {row.imageUrl ? (
                          <Image src={row.imageUrl} alt={row.name} fill className="object-cover" sizes="48px" />
                        ) : null}
                      </div>
                      <div>
                        <div className="font-mono font-bold text-[#0047AB]">{row.code}</div>
                        <div className="mt-0.5 font-medium text-slate-900">{row.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-slate-700">{row.manufacturer}</td>
                  <td className="px-3.5 py-3 text-slate-700">{row.customer?.trim() || "—"}</td>
                  <td className="px-3.5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {row.compatibleModels.map((model) => (
                        <span key={model} className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                          {model}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-slate-700">{row.category}</td>
                  <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-900">
                    {row.stockQty.toLocaleString("vi-VN")} {row.unit}
                    {row.locations?.length ? (
                      <ul className="mt-1 space-y-0.5 text-left font-sans text-[11px] font-normal text-slate-600">
                        {row.locations.map((s) => (
                          <li key={`${s.kind}:${s.id}`}>+ {placeName(s)}: {s.quantity.toLocaleString("vi-VN")}</li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                  {showUnitPrice ? (
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatVnd(row.unitPriceVnd)} ₫
                    </td>
                  ) : null}
                  <td className="px-3.5 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusStyle[row.status]}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => openRow("view", row)} className="rounded-lg px-2.5 py-1.5 font-semibold text-[#0047AB] hover:bg-blue-50">Xem</button>
                      <button type="button" onClick={() => openRow("edit", row)} className="rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100">Sửa</button>
                      <button type="button" onClick={() => handleDelete(row)} className="rounded-lg px-2.5 py-1.5 font-medium text-rose-600 hover:bg-rose-50">Xóa</button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={showUnitPrice ? 10 : 9} className="px-4 py-12 text-center text-sm text-slate-500">
                    Chưa có phụ tùng phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <Pager {...paged.pagerProps} />

      {modal && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onClick={() => setModal(null)}>
          <div
            className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">Phụ tùng thay thế</div>
                <h3 className="mt-0.5 text-base font-bold text-slate-900">
                  {modal.mode === "add" ? "Thêm phụ tùng" : modal.mode === "edit" ? "Sửa phụ tùng" : "Chi tiết phụ tùng"}
                </h3>
              </div>
              <button type="button" onClick={() => setModal(null)} aria-label="Đóng" className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</div>
              )}
              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                  Mã phụ tùng
                  <input
                    value={form.code}
                    disabled={readOnly}
                    onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                  Nhóm
                  <select
                    value={form.category}
                    disabled={readOnly}
                    onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                  >
                    {sparePartCategories.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Tên phụ tùng
                <input
                  value={form.name}
                  disabled={readOnly}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                />
              </label>
              <div className="text-xs font-semibold text-slate-700 sm:text-[13px]">
                Ảnh phụ tùng
                <div className="mt-1.5 flex items-center gap-3">
                  <div className="relative h-20 w-28 flex-none overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    {form.imageUrl ? (
                      <Image src={form.imageUrl} alt="Ảnh phụ tùng" fill className="object-cover" sizes="112px" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-normal text-slate-400">Chưa có ảnh</div>
                    )}
                  </div>
                  {!readOnly && (
                    <div className="flex flex-col items-start gap-1.5">
                      <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                        {uploadingImage ? "Đang tải ảnh..." : form.imageUrl ? "Đổi ảnh" : "Chọn ảnh"}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingImage}
                          onChange={async (event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (!file) return;
                            setUploadingImage(true);
                            setError("");
                            const { result, error: uploadError } = await uploadToCloudinary(file, "thanhphat/spare-parts");
                            setUploadingImage(false);
                            if (uploadError || !result) {
                              setError(uploadError || "Tải ảnh thất bại.");
                              return;
                            }
                            setForm((current) => ({ ...current, imageUrl: result.secure_url }));
                          }}
                        />
                      </label>
                      {form.imageUrl ? (
                        <button type="button" onClick={() => setForm((current) => ({ ...current, imageUrl: "" }))} className="text-xs font-semibold text-rose-600 hover:underline">
                          Xóa ảnh
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
              <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Nhà sản xuất
                <input
                  value={form.manufacturer}
                  disabled={readOnly}
                  onChange={(event) => setForm((current) => ({ ...current, manufacturer: event.target.value }))}
                  placeholder="VD: Chengdu Aigre Technology / TCW"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Khách hàng
                <input
                  value={form.customer ?? ""}
                  disabled={readOnly}
                  maxLength={200}
                  list="spare-part-customers"
                  onChange={(event) => setForm((current) => ({ ...current, customer: event.target.value }))}
                  placeholder="Chọn khách hàng đã có hoặc nhập tên mới"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                />
                <datalist id="spare-part-customers">
                  {customers.map((item) => <option key={item} value={item} />)}
                </datalist>
              </label>
              <div className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Model máy tương thích
                <div className="mt-1.5 max-h-36 overflow-y-auto rounded-lg border border-slate-300 bg-white p-2">
                  {models.map((model) => (
                    <label key={model} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs font-mono text-slate-700 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={form.compatibleModels.includes(model)}
                        onChange={() => toggleModel(model)}
                        className="h-4 w-4 accent-[#0047AB]"
                      />
                      {model}
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                  Đơn vị
                  <input
                    value={form.unit}
                    disabled={readOnly}
                    onChange={(event) => setForm((current) => ({ ...current, unit: event.target.value }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                  Tồn kho
                  <input
                    type="number"
                    min={0}
                    value={form.locations?.length ? sumStockSplits(form.locations) : form.stockQty}
                    disabled={readOnly || Boolean(form.locations?.length)}
                    onChange={(event) => setForm((current) => ({ ...current, stockQty: Number(event.target.value) }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                  Tồn tối thiểu
                  <input
                    type="number"
                    min={0}
                    value={form.minStock}
                    disabled={readOnly}
                    onChange={(event) => setForm((current) => ({ ...current, minStock: Number(event.target.value) }))}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                  />
                </label>
                {showUnitPrice ? (
                  <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                    Đơn giá (₫)
                    <input
                      type="number"
                      min={0}
                      value={form.unitPriceVnd}
                      disabled={readOnly}
                      onChange={(event) => setForm((current) => ({ ...current, unitPriceVnd: Number(event.target.value) }))}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                    />
                  </label>
                ) : null}
              </div>
              <div className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Tồn kho theo vị trí (cùng 1 mã)
                <p className="mt-0.5 text-xs font-normal text-slate-500">VD: Phú Quốc 400, Kho Lương Sơn 100. Có chia vị trí thì Tồn kho tự bằng tổng.</p>
                <div className="mt-1.5 font-normal">
                  <StockSplitsEditor
                    splits={form.locations ?? []}
                    warehouses={placeWarehouses}
                    projects={placeProjects}
                    unit={form.unit || "cái"}
                    readOnly={readOnly}
                    onChange={(next) => setForm((current) => ({ ...current, locations: next, stockQty: next.length ? sumStockSplits(next) : current.stockQty }))}
                  />
                </div>
              </div>
              <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Trạng thái
                <select
                  value={form.status}
                  disabled={readOnly}
                  onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as SparePartStatus }))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                >
                  {statusOptions.map((item) => (
                    <option key={item} value={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700 sm:text-[13px]">
                Ghi chú
                <textarea
                  value={form.note}
                  disabled={readOnly}
                  rows={3}
                  onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-hidden focus:border-[#0047AB] disabled:bg-slate-100 sm:text-sm"
                />
              </label>
            </div>

            {!readOnly && (
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
                <button type="button" onClick={() => setModal(null)} className="h-10 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm">
                  Hủy
                </button>
                <button type="button" onClick={() => void handleSave()} disabled={saving} className="h-10 disabled:opacity-60 rounded-lg bg-[#0047AB] px-4 text-xs font-semibold text-white hover:bg-[#00388A] sm:text-sm">
                  Lưu
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}

      {bulkDeleteOpen && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4" onClick={closeBulkDelete}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="bulk-delete-title" className="text-base font-bold text-slate-900">
              Xóa {selectedIds.length} phụ tùng đã chọn?
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Thao tác này xóa toàn bộ phụ tùng đã chọn khỏi danh sách. Gõ <strong className="font-mono text-rose-700">XÓA HẾT</strong> để xác nhận.
            </p>
            <input
              autoFocus
              value={bulkDeleteText}
              onChange={(event) => setBulkDeleteText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") handleBulkDelete();
              }}
              placeholder="XÓA HẾT"
              className="mt-3 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm outline-hidden focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeBulkDelete}
                className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={bulkDeleteText.trim() !== "XÓA HẾT"}
                className="h-10 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Xóa hết
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl sm:text-sm">
          <Check size={16} weight="bold" aria-hidden className="text-emerald-500" />
          {toast}
        </div>
      )}
    </main>
  );
}
