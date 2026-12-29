"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Package } from "@/components/icons";
import { loadEquipmentLocations, saveWarehouse, deleteWarehouse } from "@/lib/warehousesDb";
import type { EquipmentLocation, LocationBundle } from "@/lib/warehouses";

/** Số bộ của một mã đang nằm trong kho (kể cả khi mã chia ở nhiều kho). */
function qtyInWarehouse(m: EquipmentLocation, warehouseId: string) {
  if (m.stock.length) return m.stock.filter((s) => s.warehouseId === warehouseId).reduce((sum, s) => sum + s.quantity, 0);
  return m.warehouseId === warehouseId ? m.warehouseQuantity : 0;
}
import ProjectEquipmentTable from "@/components/ProjectEquipmentTable";
import { useAccess } from "@/lib/useAccess";

const empty = { id: "", name: "", address: "", railCount: "", managerName: "", managerPhone: "", guardName: "", guardPhone: "" };

function RailStack({ count }: { count?: number }) {
  const layers = Math.min(count ?? 0, 4);
  return (
    <span className="flex items-center gap-2">
      {layers > 0 && (
        <span aria-hidden className="relative inline-block h-10 w-12 shrink-0">
          {Array.from({ length: layers }, (_, index) => (
            <Image
              key={index}
              src="/symbols/rail-stock-profile.png"
              alt=""
              width={22}
              height={25}
              className="absolute"
              style={{
                left: index * 6,
                bottom: index * 4,
                clipPath: "polygon(46% 2%, 54% 2%, 63% 2.5%, 68% 3.5%, 71% 5%, 73% 9%, 74% 22%, 73% 23.5%, 60% 27.5%, 58% 29.5%, 56% 37%, 55.5% 45%, 55.5% 66%, 56% 74%, 58% 81%, 60% 83.5%, 81% 89.8%, 96% 91.2%, 98% 93%, 98% 97%, 97% 98%, 3% 98%, 2% 97%, 2% 93%, 4% 91.2%, 19% 89.8%, 40% 83.5%, 42% 81%, 44% 74%, 44.5% 66%, 44.5% 45%, 44% 37%, 42% 29.5%, 40% 27.5%, 27% 23.5%, 26% 22%, 27% 9%, 29% 5%, 32% 3.5%, 37% 2.5%)",
              }}
            />
          ))}
        </span>
      )}
      <span>{count === undefined ? "Chưa nhập số thanh ray" : `${count.toLocaleString("vi-VN")} thanh ray`}</span>
    </span>
  );
}

function contactLine(name?: string, phone?: string) {
  const n = (name ?? "").trim();
  const p = (phone ?? "").trim();
  if (n && p) return `${n} · ${p}`;
  if (n) return n;
  if (p) return p;
  return "—";
}

export default function WarehouseManagement() {
  const { can } = useAccess();
  const [bundle, setBundle] = useState<LocationBundle>({ warehouses: [], projects: [], locations: [] });
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState("");
  const [removing, setRemoving] = useState("");
  useEffect(() => {
    let live = true;
    loadEquipmentLocations().then((r) => { if (live) setBundle(r); }).catch((e) => { if (live) setStatus(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setStatus("");
    try {
      await saveWarehouse({ ...form, id: form.id || undefined, railCount: form.railCount === "" ? null : Number(form.railCount) });
      setBundle(await loadEquipmentLocations()); setForm(empty); setStatus("Đã lưu kho.");
    } catch (e) { setStatus(e instanceof Error ? e.message : "Không lưu được kho."); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    setBusy(true); setStatus("");
    try { await deleteWarehouse(id); setBundle(await loadEquipmentLocations()); setRemoving(""); if (form.id === id) setForm(empty); setStatus("Đã xóa kho."); }
    catch (e) { setStatus(e instanceof Error ? e.message : "Không xóa được kho."); }
    finally { setBusy(false); }
  }
  const missing = bundle.locations.filter((m) => !m.warehouseId).reduce((sum, m) => sum + m.warehouseQuantity, 0);
  const conflicts = bundle.locations.filter((m) => m.excessQuantity > 0 || m.projects.some((p) => p.missing));
  return <div className="space-y-5 px-4 pb-8 sm:px-6">
    <p className="text-sm text-slate-600">Chọn kho trong hồ sơ máy/thiết bị. Số bộ trong kho tự giảm khi gán thiết bị cho dự án và tăng khi bỏ gán.</p>
    <Link href="/danh-sach-may" className="inline-block text-sm font-semibold text-[#0047AB] underline">Mở danh sách máy và thiết bị để gán kho / xem dự án</Link>
    {can("quan-ly-kho", "edit") && <form onSubmit={save} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
      <h2 className="font-bold sm:col-span-2">{form.id ? "Sửa kho" : "Thêm kho"}</h2>
      <label className="text-sm font-semibold">Tên kho<input required maxLength={200} disabled={busy} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Kho 1 Hà Nội" className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <label className="text-sm font-semibold">Địa chỉ / vị trí kho<input required maxLength={500} disabled={busy} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Địa chỉ cụ thể của kho" className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <label className="text-sm font-semibold">Số thanh ray<input type="number" min={0} max={Number.MAX_SAFE_INTEGER} step={1} disabled={busy} value={form.railCount} onChange={(e) => setForm({ ...form, railCount: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <label className="text-sm font-semibold">Người quản lý<input maxLength={200} disabled={busy} value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} placeholder="Họ tên người quản lý kho" className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <label className="text-sm font-semibold">SĐT người quản lý<input type="tel" maxLength={40} disabled={busy} value={form.managerPhone} onChange={(e) => setForm({ ...form, managerPhone: e.target.value })} placeholder="Số điện thoại" className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <label className="text-sm font-semibold">Người bảo vệ<input maxLength={200} disabled={busy} value={form.guardName} onChange={(e) => setForm({ ...form, guardName: e.target.value })} placeholder="Họ tên người bảo vệ kho" className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <label className="text-sm font-semibold">SĐT người bảo vệ<input type="tel" maxLength={40} disabled={busy} value={form.guardPhone} onChange={(e) => setForm({ ...form, guardPhone: e.target.value })} placeholder="Số điện thoại" className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal" /></label>
      <div className="flex gap-2 sm:col-span-2"><button disabled={busy || loading} className="rounded-lg bg-[#0047AB] px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? "Đang lưu…" : "Lưu kho"}</button>{form.id && <button type="button" disabled={busy} onClick={() => setForm(empty)} className="rounded-lg border px-4 py-2">Hủy sửa</button>}</div>
    </form>}
    {status && <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm">{status}</p>}
    {loading ? <p role="status">Đang tải danh sách kho…</p> : <>
      {missing > 0 && <p className="text-sm text-amber-800">Còn {missing} bộ chưa chọn kho lưu trữ.</p>}
      {(conflicts.length > 0 || missing > 0) && (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          {conflicts.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <h2 className="font-bold">Phân công thiết bị cần kiểm tra</h2>
            <ul className="mt-2 space-y-2">{conflicts.map((m) => <li key={m.id}>
              <Link href={`/danh-sach-may?${new URLSearchParams({ may: m.code })}`} className="font-semibold underline">{m.code}</Link>
              {m.excessQuantity > 0 && <span>: đang gán vượt {m.excessQuantity} bộ.</span>}
              {m.projects.filter((p) => p.missing).map((p) => <span key={p.id}> Phân công {p.quantity} bộ còn tham chiếu {p.name.toLowerCase()}.</span>)}
            </li>)}</ul>
            <Link href="/quan-ly-du-an" className="mt-2 inline-block font-semibold underline">Mở dự án để kiểm tra phân công</Link>
          </section>}
          {missing > 0 && <section className="rounded-xl border border-amber-200 bg-white p-4 text-sm">
            <h2 className="font-bold">Thiết bị cần bổ sung vị trí kho</h2>
            <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">{bundle.locations.filter((m) => !m.warehouseId && m.warehouseQuantity > 0).map((m) => <li key={m.id}>
              <Link href={`/danh-sach-may?${new URLSearchParams({ may: m.code })}`} className="font-semibold text-[#0047AB] underline">{m.code} · {m.name}</Link>: {m.warehouseQuantity} bộ
            </li>)}</ul>
          </section>}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {bundle.warehouses.map((w) => <article key={w.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
          <button
            type="button"
            disabled={busy}
            aria-expanded={expanded === w.id}
            onClick={() => setExpanded(expanded === w.id ? "" : w.id)}
            className={`flex w-full items-start gap-3 p-4 text-left hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 disabled:opacity-50 ${expanded === w.id ? "bg-blue-50" : ""}`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <Package size={26} aria-hidden />
            </span>
            <span className="min-w-0 space-y-1">
              <span className="block break-words font-bold text-slate-900">{w.name}</span>
              <span className="block break-words text-slate-600">{w.address}</span>
              <RailStack count={w.railCount} />
              <span className="block font-semibold text-blue-700">
                {bundle.locations.reduce((sum, m) => sum + qtyInWarehouse(m, w.id), 0)} bộ · {expanded === w.id ? "Ẩn thiết bị" : "Xem thiết bị"}
              </span>
            </span>
          </button>
          <div className="mt-auto space-y-2 border-t border-slate-100 p-4">
            <p className="break-words text-slate-600">Người quản lý <span className="font-medium text-slate-800">{contactLine(w.managerName, w.managerPhone)}</span></p>
            <p className="break-words text-slate-600">Người bảo vệ <span className="font-medium text-slate-800">{contactLine(w.guardName, w.guardPhone)}</span></p>
            <div className="flex flex-wrap gap-3">
          {can("quan-ly-kho", "edit") && <button type="button" disabled={busy} onClick={() => setForm({
            id: w.id,
            name: w.name,
            address: w.address,
            railCount: w.railCount?.toString() ?? "",
            managerName: w.managerName ?? "",
            managerPhone: w.managerPhone ?? "",
            guardName: w.guardName ?? "",
            guardPhone: w.guardPhone ?? "",
          })} className="text-[#0047AB]">Sửa</button>}
          {can("quan-ly-kho", "delete") && (removing === w.id ? <><button type="button" disabled={busy} onClick={() => void remove(w.id)} className="text-rose-700">Xác nhận xóa</button><button type="button" disabled={busy} onClick={() => setRemoving("")}>Hủy</button></> : <button type="button" disabled={busy} onClick={() => setRemoving(w.id)} className="text-rose-700">Xóa</button>)}
            </div>
          </div>
        </article>)}
        {!bundle.warehouses.length && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Chưa có kho.</p>}
      </div>
      {bundle.warehouses.filter((w) => w.id === expanded).map((w) => <section key={w.id} className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-3 font-bold">Thiết bị tại {w.name} · {w.address}</h2><ProjectEquipmentTable rows={bundle.locations.filter((m) => qtyInWarehouse(m, w.id) > 0).map((m) => ({ ...m, quantity: qtyInWarehouse(m, w.id) }))} /></section>)}
    </>}
  </div>;
}
