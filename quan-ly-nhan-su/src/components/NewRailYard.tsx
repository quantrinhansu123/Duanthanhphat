"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAccess } from "@/lib/useAccess";
import type { Warehouse } from "@/lib/warehouses";
import { loadWarehouses, saveWarehouse } from "@/lib/warehousesDb";

const railProfile = "M7 1 Q12 0 17 1 L18 6 Q18 7 14 8 V17 Q14 19 22 20 L23 22 H1 L2 20 Q10 19 10 17 V8 Q6 7 6 6 Z";

function YardCrossSection({ yard }: { yard: Warehouse & { newRailYard: NonNullable<Warehouse["newRailYard"]> } }) {
  const { baseCount, tiers } = yard.newRailYard;
  const capacity = tiers * (2 * baseCount - tiers + 1) / 2;
  const count = yard.railCount ?? 0;
  const columns = Math.max(7, baseCount);
  const cellWidth = Math.max(12, Math.min(28, 840 / columns));
  const width = columns * cellWidth + 68;
  const height = tiers * 28 + 44;
  const rows = Array.from({ length: tiers }, (_, index) => {
    const slots = baseCount - index;
    const start = index * (2 * baseCount - index + 1) / 2;
    return { slots, start, occupied: Math.max(0, Math.min(slots, count - start)) };
  });
  const top = rows.findLastIndex((row) => row.occupied > 0);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-bold text-slate-900">Mặt cắt 1-1 · {yard.name}</h2>
      <p className="mt-1 text-sm text-slate-600">Lớp đáy {baseCount} thanh · {tiers} tầng · Sức chứa {capacity.toLocaleString("vi-VN")} thanh</p>
      <p className="mt-2 text-sm text-slate-700">
        {yard.railCount === undefined ? "Chưa nhập tồn kho" : `Đang lưu bãi ${count.toLocaleString("vi-VN")} thanh`}
        {top >= 0 && <span className="ml-4 font-semibold text-amber-700">Tầng lấy ray T{top + 1}</span>}
        {count > capacity && <span className="ml-4 font-semibold text-rose-700">Vượt sức chứa {(count - capacity).toLocaleString("vi-VN")} thanh</span>}
      </p>
      <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Sơ đồ xếp ray theo tầng">
        <svg width={width} height={height} role="img" aria-label={`Mặt cắt bãi ${yard.name}, ${tiers} tầng`}>
          {rows.map((row, index) => {
            const y = 8 + (tiers - 1 - index) * 28;
            const x = 34 + (columns - row.slots) * cellWidth / 2;
            return (
              <g key={index}>
                <text x={4} y={y + 17} fontSize={12} fill={index === top ? "#92400e" : "#64748b"}>T{index + 1}</text>
                {Array.from({ length: row.slots }, (_, slot) => (
                  <path
                    key={slot}
                    d={railProfile}
                    transform={`translate(${x + slot * cellWidth} ${y}) scale(${cellWidth / 27} 1)`}
                    fill={slot >= row.occupied ? "#f8fafc" : index === top ? "#d97706" : "#1e3a8a"}
                    stroke={slot >= row.occupied ? "#cbd5e1" : index === top ? "#92400e" : "#172554"}
                  />
                ))}
              </g>
            );
          })}
          <line x1={30} x2={width - 30} y1={tiers * 28 + 5} y2={tiers * 28 + 5} stroke="#475569" strokeWidth={2} />
        </svg>
      </div>
    </section>
  );
}

export default function NewRailYard() {
  const { can } = useAccess();
  const [yards, setYards] = useState<Warehouse[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const selected = yards.find((yard) => yard.id === selectedId) ?? yards[0];
  const canEdit = can("quan-ly-bai-ray-moi", "edit") && can("quan-ly-kho", "edit");

  useEffect(() => {
    let active = true;
    loadWarehouses()
      .then((result) => { if (active) setYards(result); })
      .catch((error: Error) => { if (active) setStatus(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>, yard: Warehouse) {
    event.preventDefault();
    if (!canEdit || busy) return;
    const data = new FormData(event.currentTarget);
    const baseCount = Number(data.get("baseCount"));
    const tiers = Number(data.get("tiers"));
    const railCount = Number(data.get("railCount"));
    setBusy(true);
    setStatus("");
    try {
      const result = await saveWarehouse({ ...yard, railCount, newRailYard: { baseCount, tiers } });
      setYards((current) => current.map((item) => item.id === yard.id ? result.warehouse : item));
      setStatus("Đã lưu cấu hình và số thanh ray.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Không lưu được bãi ray.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 px-4 pb-8 sm:px-6">
      {status && <p className="text-sm text-slate-700" role="status">{status}</p>}
      {loading && <p role="status">Đang tải danh sách bãi…</p>}
      {!loading && !selected && <p>Chưa có bãi. <Link className="text-blue-700 underline" href="/quan-ly-kho">Mở Quản lý kho</Link></p>}
      {selected && (
        <>
          <label className="block max-w-md text-sm font-semibold">
            Kho lưu ray 25 m
            <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2" value={selected.id} disabled={busy} onChange={(event) => { setSelectedId(event.target.value); setStatus(""); }}>
              {yards.map((yard) => <option key={yard.id} value={yard.id}>{yard.name}</option>)}
            </select>
          </label>
          {selected.newRailYard
            ? <YardCrossSection yard={{ ...selected, newRailYard: selected.newRailYard }} />
            : <p className="text-sm text-slate-600">Bãi này chưa có cấu hình xếp ray.</p>}
          {canEdit && (
            <form key={selected.id} onSubmit={(event) => void save(event, selected)} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <label className="text-sm font-semibold">Số thanh lớp đáy<input className="ml-2 w-24 rounded border border-slate-300 p-2" type="number" name="baseCount" min={1} max={500} required defaultValue={selected.newRailYard?.baseCount} disabled={busy} /></label>
              <label className="text-sm font-semibold">Số tầng<input className="ml-2 w-20 rounded border border-slate-300 p-2" type="number" name="tiers" min={1} max={11} required defaultValue={selected.newRailYard?.tiers} disabled={busy} /></label>
              <label className="text-sm font-semibold">Số thanh đang lưu<input className="ml-2 w-28 rounded border border-slate-300 p-2" type="number" name="railCount" min={0} max={Number.MAX_SAFE_INTEGER} required defaultValue={selected.railCount} disabled={busy} /></label>
              <button type="submit" disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Đang lưu…" : "Lưu bãi ray"}</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
