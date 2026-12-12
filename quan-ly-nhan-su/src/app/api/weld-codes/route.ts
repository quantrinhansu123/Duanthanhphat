import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAccess } from "@/lib/server/requireAccess";
import { formatSupabaseError } from "@/lib/supabase/env";

/**
 * Trả về mã hệ thống theo tiền tố hoặc mã hiện trường theo dự án,
 * dùng chung dữ liệu cấp số cho mọi tài khoản có quyền xem nhật ký.
 */
export async function POST(request: Request) {
  try {
    const denied = await requireAccess("nhat-ky-han", "view");
    if (denied) return denied;
    const body = (await request.json()) as { prefix?: unknown; projectId?: unknown };
    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
    const prefix = typeof body.prefix === "string" ? body.prefix.trim() : "";
    const valid = projectId
      ? /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(projectId)
      : Boolean(prefix && prefix.length <= 40 && !/[%_,]/.test(prefix));
    if (!valid) {
      return NextResponse.json({ error: "Tiền tố mã không hợp lệ." }, { status: 400 });
    }
    const db = createAdminClient();
    const column = projectId ? "ma_hien_truong" : "ma_lich_su";
    const codes: string[] = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const query = db.from("lich_su_moi_han").select(column)
        .order(projectId ? "id" : "ma_lich_su", { ascending: Boolean(projectId) })
        .range(offset, offset + pageSize - 1);
      const { data, error } = await (projectId
        ? query.eq("du_an_id", projectId).neq("loai_moi_han", "Tần suất").not(column, "is", null)
        : query.ilike(column, `${prefix}%`));
      if (error) throw error;
      const page = (data ?? [])
        .map((row) => String((row as Partial<Record<typeof column, string | null>>)[column] ?? "").trim())
        .filter(Boolean);
      codes.push(...page);
      if ((data?.length ?? 0) < pageSize) break;
    }
    return NextResponse.json({ codes }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = formatSupabaseError(error);
    const status = /đăng nhập|Không có quyền|Unauthorized|403|401/i.test(message) ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
