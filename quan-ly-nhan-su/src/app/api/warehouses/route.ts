import { NextResponse } from "next/server";
import { requireAccess } from "@/lib/server/requireAccess";
import { readPrivateJson, writePrivateJson } from "@/lib/server/privateJsonStorage";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatSupabaseError } from "@/lib/supabase/env";
import type { Warehouse } from "@/lib/warehouses";

const file = "warehouses.json";
export async function GET() {
  const denied = await requireAccess(null);
  if (denied) return denied;
  try { return NextResponse.json({ warehouses: await readPrivateJson<Warehouse[]>(file) ?? [] }); }
  catch (e) { return NextResponse.json({ error: formatSupabaseError(e) }, { status: 500 }); }
}
async function save(request: Request, editing: boolean) {
  const denied = await requireAccess("quan-ly-kho", "edit");
  if (denied) return denied;
  try {
    const raw = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NextResponse.json({ error: "Thông tin kho không hợp lệ." }, { status: 400 });
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    const address = typeof raw.address === "string" ? raw.address.trim() : "";
    const managerName = typeof raw.managerName === "string" ? raw.managerName.trim().slice(0, 200) : "";
    const managerPhone = typeof raw.managerPhone === "string" ? raw.managerPhone.trim().slice(0, 40) : "";
    const guardName = typeof raw.guardName === "string" ? raw.guardName.trim().slice(0, 200) : "";
    const guardPhone = typeof raw.guardPhone === "string" ? raw.guardPhone.trim().slice(0, 40) : "";
    if (raw.railCount != null && (!Number.isSafeInteger(raw.railCount) || raw.railCount < 0)) {
      return NextResponse.json({ error: "Số thanh ray phải là số nguyên không âm." }, { status: 400 });
    }
    if (!name || !address || name.length > 200 || address.length > 500) return NextResponse.json({ error: "Nhập tên kho (tối đa 200 ký tự) và địa chỉ/vị trí kho (tối đa 500 ký tự)." }, { status: 400 });
    const warehouses = await readPrivateJson<Warehouse[]>(file) ?? [];
    const existing = editing ? warehouses.find((w) => w.id === raw.id) : undefined;
    if (editing && !existing) return NextResponse.json({ error: "Kho không còn tồn tại." }, { status: 404 });
    const yard = raw.newRailYard;
    if (yard !== undefined && (!yard || !Number.isInteger(yard.baseCount) || yard.baseCount < 1 || yard.baseCount > 500
      || !Number.isInteger(yard.tiers) || yard.tiers < 1 || yard.tiers > Math.min(11, yard.baseCount))) {
      return NextResponse.json({ error: "Nhập cấu hình lớp đáy và số tầng hợp lệ (tối đa 11 tầng)." }, { status: 400 });
    }
    if (warehouses.some((w) => (!editing || w.id !== raw.id) && w.name.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"))) return NextResponse.json({ error: "Tên kho đã tồn tại." }, { status: 409 });
    const warehouse: Warehouse = {
      id: editing ? raw.id as string : crypto.randomUUID(),
      name,
      address,
      railCount: raw.railCount === undefined ? existing?.railCount : raw.railCount ?? undefined,
      newRailYard: yard === undefined ? existing?.newRailYard : { baseCount: yard.baseCount, tiers: yard.tiers },
      managerName,
      managerPhone,
      guardName,
      guardPhone,
    };
    await writePrivateJson(file, editing ? warehouses.map((w) => w.id === warehouse.id ? warehouse : w) : [...warehouses, warehouse]);
    return NextResponse.json({ warehouse });
  } catch (e) { return NextResponse.json({ error: formatSupabaseError(e) }, { status: e instanceof SyntaxError ? 400 : 500 }); }
}
export const POST = (request: Request) => save(request, false);
export const PUT = (request: Request) => save(request, true);
export async function DELETE(request: Request) {
  const denied = await requireAccess("quan-ly-kho", "delete");
  if (denied) return denied;
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Thiếu mã kho." }, { status: 400 });
    const warehouses = await readPrivateJson<Warehouse[]>(file) ?? [];
    if (!warehouses.some((w) => w.id === id)) return NextResponse.json({ error: "Kho không còn tồn tại." }, { status: 404 });
    const db = createAdminClient();
    const [legacy, split] = await Promise.all([
      db.from("thiet_bi").select("id", { count: "exact", head: true }).contains("thong_so", { warehouseId: id }),
      db.from("thiet_bi").select("id", { count: "exact", head: true }).contains("thong_so", { stockLocations: [{ kind: "warehouse", id }] }),
    ]);
    if (legacy.error) throw legacy.error;
    if (split.error) throw split.error;
    if (legacy.count == null || split.count == null) throw new Error("Chưa xác minh được thiết bị đang gán kho. Vui lòng thử lại.");
    if (legacy.count + split.count) return NextResponse.json({ error: "Kho đang được gán cho thiết bị. Chuyển thiết bị sang kho khác hoặc bỏ gán kho trước khi xóa." }, { status: 409 });
    await writePrivateJson(file, warehouses.filter((w) => w.id !== id));
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: formatSupabaseError(e) }, { status: 500 }); }
}
