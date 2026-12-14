import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyJournalListFilters, orderJournalByWeldTime, resolveLispWeldIds, WELD_TEST_STATUSES,
  type WeldJournalPageQuery, type WeldJournalPageResult, type WeldReportRow } from "@/lib/weldReportData";
import { deviationMaximum, emptyWeldInspection, GEOMETRY_CRITERIA, normalizeWeldQualityStatus, parseWeldMeasurement, validateGeometryLimits, WELD_QUALITY_STATUSES, WELD_QUALITY_STATUS_ALIASES,
  type GeometryLimits, type QualityResult, type SavedWeldInspection, type SavedWeldQualityRule } from "@/lib/weldQuality";
import { loadWeldQuality, saveWeldQualityInspection } from "@/lib/server/weldQualityDb";
import { QualityApiError } from "@/lib/server/weldQualityAuth";
import { createAndApplyQualityRule } from "@/lib/server/weldQualityRules";

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new QualityApiError("Dữ liệu phải là một đối tượng.");
  return value as Record<string, unknown>;
}

export function qualityUuid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new QualityApiError("Mã bản ghi không hợp lệ.");
  return value;
}

function text(value: unknown, max = 1000): string {
  if (typeof value !== "string" || value.length > max) throw new QualityApiError("Nội dung văn bản không hợp lệ.");
  return value.trim();
}

export function qualityDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new QualityApiError("Ngày không hợp lệ.");
  return value;
}

function version(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new QualityApiError("Phiên bản kiểm tra không hợp lệ.");
  return value;
}

function result(value: unknown): QualityResult {
  if (value == null || value === "") return null;
  if (value !== "Đạt" && value !== "Không đạt") throw new QualityApiError("Kết quả kiểm tra không hợp lệ.");
  return value;
}

export function parseQualityFilters(value: unknown): WeldJournalPageQuery {
  const v = object(value);
  const page = v.page ?? 1, pageSize = v.pageSize ?? 50;
  if (typeof page !== "number" || !Number.isSafeInteger(page) || page < 1 || typeof pageSize !== "number" || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new QualityApiError("Phân trang không hợp lệ.");
  if (v.projects != null && (!Array.isArray(v.projects) || v.projects.length > 100)) throw new QualityApiError("Bộ lọc dự án không hợp lệ.");
  const qualityStatusFilter = text(v.qualityStatusFilter ?? "Tất cả", 300);
  const resultFilter = text(v.resultFilter ?? "Tất cả", 40);
  const linkedWeldFilter = text(v.linkedWeldFilter ?? "Tất cả", 40);
  const weldTypeFilter = text(v.weldTypeFilter ?? "Tất cả", 40);
  const weldMethodFilter = text(v.weldMethodFilter ?? "Tất cả", 20);
  const knownQuality = new Set<string>([...WELD_QUALITY_STATUSES, ...Object.keys(WELD_QUALITY_STATUS_ALIASES)]);
  if (!(qualityStatusFilter === "Tất cả" || qualityStatusFilter.split(",").every((s) => knownQuality.has(s) || Boolean(normalizeWeldQualityStatus(s)))) || !["Tất cả", ...WELD_TEST_STATUSES].includes(resultFilter) ||
    !["Tất cả", "Có liên kết", "Chưa liên kết"].includes(linkedWeldFilter) ||
    !["Tất cả", "Sản xuất", "Đào tạo", "Thử nghiệm", "Chấp thuận", "Tần suất"].includes(weldTypeFilter) ||
    !["Tất cả", "FBW", "ATW"].includes(weldMethodFilter)) throw new QualityApiError("Giá trị bộ lọc không hợp lệ.");
  const dateFrom = qualityDate(v.dateFrom), dateTo = qualityDate(v.dateTo);
  if (dateFrom && dateTo && dateFrom > dateTo) throw new QualityApiError("Từ ngày phải trước hoặc bằng đến ngày.");
  const seq = (x: unknown) => { const n = Math.floor(Number(x)); return Number.isFinite(n) && n > 0 && n < 100000 ? String(n) : ""; };
  return { page, pageSize, qualityStatusFilter, resultFilter, linkedWeldFilter, weldTypeFilter, weldMethodFilter,
    welderName: text(v.welderName ?? "", 100).replace(/[(),%*]/g, " ").trim(),
    lispCode: text(v.lispCode ?? "", 40).replace(/[(),%*]/g, " ").trim(),
    query: text(v.query ?? "", 200).replace(/[(),]/g, " "), projects: (v.projects as unknown[] ?? []).map((p) => text(p, 300)), dateFrom: dateFrom ?? "", dateTo: dateTo ?? "", seqFrom: seq(v.seqFrom), seqTo: seq(v.seqTo) };
}

/** true sau migration cache cột trên bao_cao; null = chưa dò. */
let journalHasCachedQuality: boolean | null = null;

function isMissingQualityCacheColumn(message: string | undefined) {
  return Boolean(message && /tinh_trang_chat_luong|column .* does not exist|42703/i.test(message));
}

/** View nối nhật ký + chất lượng (fallback khi chưa có cột cache). */
function heavyJournalRequest(filters: WeldJournalPageQuery, selectionOnly = false) {
  return orderJournalByWeldTime(applyJournalListFilters(createAdminClient().from("nhat_ky_han_chat_luong")
    .select(selectionOnly ? "id,ma_lich_su,phien_ban_chat_luong" : "*", { count: "exact" }), filters), true, true);
}

/** Nhật ký từ bao_cao — sau migration đã có tinh_trang_chat_luong để lọc tab chất lượng. */
function lightJournalRequest(filters: WeldJournalPageQuery, withCount = true, withQualityFilter = true) {
  return orderJournalByWeldTime(applyJournalListFilters(
    createAdminClient().from("bao_cao_moi_han_theo_du_an").select("*", withCount ? { count: "exact" } : undefined),
    withQualityFilter ? filters : { ...filters, qualityStatusFilter: "Tất cả" },
  ), true, true);
}

/** Đếm NDT trên view nhật ký nhẹ — tránh quét view chất lượng. */
async function loadNdtCounts(filters: WeldJournalPageQuery) {
  const base = { ...filters, qualityStatusFilter: "Tất cả", resultFilter: "Tất cả" as const };
  return Promise.all(WELD_TEST_STATUSES.map(async (status) => {
    if (filters.resultFilter !== "Tất cả" && filters.resultFilter !== status) return 0;
    const res = await applyJournalListFilters(
      createAdminClient().from("bao_cao_moi_han_theo_du_an").select("id", { count: "exact", head: true }).eq("tinh_trang_thi_nghiem", status),
      base,
    );
    if (res.error) throw res.error;
    return res.count ?? 0;
  }));
}

/** Tập tên trạng thái chất lượng (kèm alias cũ). */
function qualityStatusSet(qualityStatusFilter: string): Set<string> {
  const statuses = new Set<string>();
  for (const raw of qualityStatusFilter.split(",")) {
    const s = raw.trim();
    if (!s) continue;
    statuses.add(s);
    const normalized = normalizeWeldQualityStatus(s);
    if (normalized) statuses.add(normalized);
    for (const [oldName, neu] of Object.entries(WELD_QUALITY_STATUS_ALIASES)) {
      if (neu === s || neu === normalized) statuses.add(oldName);
    }
  }
  return statuses;
}

/** Gắn phiên bản kiểm tra (+ tình trạng nếu chưa có cột cache) theo id trang. */
async function enrichRowsWithQuality(rows: WeldReportRow[]): Promise<WeldReportRow[]> {
  if (!rows.length) return rows;
  const admin = createAdminClient();
  const map = new Map<string, { tinh_trang?: string; phien_ban: number | null }>();
  const ids = rows.map((r) => r.id);
  const needStatus = rows.some((r) => !r.tinh_trang_chat_luong);

  for (let offset = 0; offset < ids.length; offset += 200) {
    const chunk = ids.slice(offset, offset + 200);
    if (needStatus) {
      const { data, error } = await admin.from("chat_luong_moi_han")
        .select("moi_han_id,tinh_trang,phien_ban")
        .in("moi_han_id", chunk);
      if (error) throw error;
      for (const row of data ?? []) {
        map.set(String(row.moi_han_id), {
          tinh_trang: String(row.tinh_trang),
          phien_ban: row.phien_ban == null ? null : Number(row.phien_ban),
        });
      }
    } else {
      const { data, error } = await admin.from("kiem_tra_moi_han")
        .select("moi_han_id,phien_ban")
        .in("moi_han_id", chunk);
      if (error) throw error;
      for (const row of data ?? []) {
        map.set(String(row.moi_han_id), {
          phien_ban: row.phien_ban == null ? null : Number(row.phien_ban),
        });
      }
    }
  }

  return rows.map((row) => {
    const q = map.get(row.id);
    if (!q) return row;
    return {
      ...row,
      tinh_trang_chat_luong: (q.tinh_trang ?? row.tinh_trang_chat_luong) as WeldReportRow["tinh_trang_chat_luong"],
      phien_ban_chat_luong: q.phien_ban ?? row.phien_ban_chat_luong ?? 0,
    };
  });
}

async function loadLightJournalRows(filters: WeldJournalPageQuery, withQualityFilter = true): Promise<WeldReportRow[]> {
  const rows: WeldReportRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await lightJournalRequest(filters, false, withQualityFilter).range(offset, offset + 999);
    if (error) throw error;
    const chunk = (data ?? []) as WeldReportRow[];
    rows.push(...chunk);
    if (chunk.length < 1000) break;
  }
  return rows;
}

/** Ngưỡng fallback khi chưa có cột cache. */
const QUALITY_FILTER_IN_MEMORY_MAX = 3000;

export async function loadQualityJournalPage(input: WeldJournalPageQuery): Promise<WeldJournalPageResult> {
  const filters: WeldJournalPageQuery = { ...input, lispWeldIds: await resolveLispWeldIds(createAdminClient(), input.lispCode) };
  const pageSize = filters.pageSize ?? 50;
  const needsQualityFilter = Boolean(filters.qualityStatusFilter && filters.qualityStatusFilter !== "Tất cả");
  const countsPromise = loadNdtCounts(filters);
  const useCache = journalHasCachedQuality !== false;

  // Ưu tiên bao_cao + cột cache (nhanh, lọc tab chất lượng trên DB).
  if (useCache) {
    const { data, error, count } = await lightJournalRequest(filters, true, true)
      .range((filters.page - 1) * pageSize, filters.page * pageSize - 1);
    if (!error) {
      journalHasCachedQuality = true;
      const [counts, rows] = await Promise.all([countsPromise, enrichRowsWithQuality((data ?? []) as WeldReportRow[])]);
      return {
        rows, total: count ?? 0, page: filters.page, pageSize,
        pendingCount: counts[0], passCount: counts[1], failCount: counts[2], untestedCount: counts[3],
      };
    }
    if (!isMissingQualityCacheColumn(error.message)) throw error;
    journalHasCachedQuality = false;
  }

  // Chưa chạy migration cache: đường cũ (gắn từ view theo trang / lọc trong bộ nhớ).
  if (!needsQualityFilter) {
    const { data, error, count } = await lightJournalRequest(filters, true, false)
      .range((filters.page - 1) * pageSize, filters.page * pageSize - 1);
    if (error) throw error;
    const [counts, rows] = await Promise.all([countsPromise, enrichRowsWithQuality((data ?? []) as WeldReportRow[])]);
    return {
      rows, total: count ?? 0, page: filters.page, pageSize,
      pendingCount: counts[0], passCount: counts[1], failCount: counts[2], untestedCount: counts[3],
    };
  }

  const lightCountRes = await applyJournalListFilters(
    createAdminClient().from("bao_cao_moi_han_theo_du_an").select("id", { count: "exact", head: true }),
    { ...filters, qualityStatusFilter: "Tất cả" },
  );
  if (lightCountRes.error) throw lightCountRes.error;
  if ((lightCountRes.count ?? 0) <= QUALITY_FILTER_IN_MEMORY_MAX) {
    const enriched = await enrichRowsWithQuality(await loadLightJournalRows(filters, false));
    const allowed = qualityStatusSet(filters.qualityStatusFilter!);
    const filtered = enriched.filter((row) => row.tinh_trang_chat_luong && allowed.has(String(row.tinh_trang_chat_luong)));
    const start = (filters.page - 1) * pageSize;
    const counts = await countsPromise;
    return {
      rows: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page: filters.page,
      pageSize,
      pendingCount: counts[0], passCount: counts[1], failCount: counts[2], untestedCount: counts[3],
    };
  }

  const { data, error, count } = await heavyJournalRequest(filters).range((filters.page - 1) * pageSize, filters.page * pageSize - 1);
  if (error) throw error;
  const counts = await countsPromise;
  return {
    rows: data as unknown as WeldReportRow[], total: count ?? 0, page: filters.page, pageSize,
    pendingCount: counts[0], passCount: counts[1], failCount: counts[2], untestedCount: counts[3],
  };
}

export async function loadQualityJournalRows(input: WeldJournalPageQuery, selectionOnly = false) {
  const filters: WeldJournalPageQuery = { ...input, lispWeldIds: await resolveLispWeldIds(createAdminClient(), input.lispCode) };
  const needsQualityFilter = Boolean(filters.qualityStatusFilter && filters.qualityStatusFilter !== "Tất cả");
  const useCache = journalHasCachedQuality !== false;

  if (useCache) {
    try {
      let rows = await enrichRowsWithQuality(await loadLightJournalRows(filters, true));
      journalHasCachedQuality = true;
      if (selectionOnly) {
        return rows.map((row) => ({
          id: row.id,
          ma_lich_su: row.ma_lich_su,
          phien_ban_chat_luong: row.phien_ban_chat_luong ?? 0,
        })) as unknown as WeldReportRow[];
      }
      return rows;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isMissingQualityCacheColumn(message)) throw error;
      journalHasCachedQuality = false;
    }
  }

  const lightCountRes = await applyJournalListFilters(
    createAdminClient().from("bao_cao_moi_han_theo_du_an").select("id", { count: "exact", head: true }),
    { ...filters, qualityStatusFilter: "Tất cả" },
  );
  if (lightCountRes.error) throw lightCountRes.error;

  if (!needsQualityFilter || (lightCountRes.count ?? 0) <= QUALITY_FILTER_IN_MEMORY_MAX) {
    let rows = await enrichRowsWithQuality(await loadLightJournalRows(filters, false));
    if (needsQualityFilter) {
      const allowed = qualityStatusSet(filters.qualityStatusFilter!);
      rows = rows.filter((row) => row.tinh_trang_chat_luong && allowed.has(String(row.tinh_trang_chat_luong)));
    }
    if (selectionOnly) {
      return rows.map((row) => ({
        id: row.id,
        ma_lich_su: row.ma_lich_su,
        phien_ban_chat_luong: row.phien_ban_chat_luong ?? 0,
      })) as unknown as WeldReportRow[];
    }
    return rows;
  }

  const rows: WeldReportRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await heavyJournalRequest(filters, selectionOnly).range(offset, offset + 999);
    if (error) throw error;
    rows.push(...data as unknown as WeldReportRow[]);
    if (data.length < 1000) break;
  }
  return rows;
}

export async function loadQualityDetail(weldId: string) {
  const { data: weld, error } = await createAdminClient().from("lich_su_moi_han").select("id,du_an_id,cong_nghe_han,loai_moi_han,so_luong_thuc_hien,ma_lich_su").eq("id", weldId).single();
  if (error) throw error;
  const [quality, rules] = await Promise.all([
    loadWeldQuality(weldId),
    createAdminClient().from("tieu_chuan_nghiem_thu_moi_han").select("*").eq("du_an_id", weld.du_an_id)
      .eq("cong_nghe_han", weld.cong_nghe_han).eq("loai_moi_han", weld.loai_moi_han).order("phien_ban", { ascending: false }),
  ]);
  if (rules.error) throw rules.error;
  return { ...quality, weld, rules: rules.data as SavedWeldQualityRule[] };
}

export function parseQualityInspection(value: unknown, actor: string): SavedWeldInspection {
  const v = object(value);
  const measurements = object(v.gia_tri_do ?? {});
  if (Object.keys(measurements).some((k) => !GEOMETRY_CRITERIA.includes(k as typeof GEOMETRY_CRITERIA[number]))) throw new QualityApiError("Tiêu chí số đo không hợp lệ.");
  const phuong_phap_ndt = v.phuong_phap_ndt ?? "Siêu âm";
  if (phuong_phap_ndt !== "Siêu âm" && phuong_phap_ndt !== "Từ tính" && phuong_phap_ndt !== "Thẩm thấu") throw new QualityApiError("Phương pháp NDT không hợp lệ.");
  const xuLy = v.xu_ly_truc_quan == null || v.xu_ly_truc_quan === "" ? null : v.xu_ly_truc_quan;
  if (xuLy !== null && xuLy !== "sua_chua" && xuLy !== "khong_dat") throw new QualityApiError("Cách xử lý trực quan/độ lệch không hợp lệ.");
  const parsed: SavedWeldInspection = { ...emptyWeldInspection(qualityUuid(v.moi_han_id)),
    phien_ban: version(v.phien_ban), tieu_chuan_id: v.tieu_chuan_id ? qualityUuid(v.tieu_chuan_id) : null,
    ngay_mai: qualityDate(v.ngay_mai), truc_quan: result(v.truc_quan),
    gia_tri_do: Object.fromEntries(GEOMETRY_CRITERIA.map((k) => [k, parseWeldMeasurement(measurements[k])])),
    phuong_phap_ndt, ket_qua_ndt: result(v.ket_qua_ndt), ngay_ndt: qualityDate(v.ngay_ndt),
    nguoi_ghi_nhan: actor, ghi_chu: v.ghi_chu == null ? null : text(v.ghi_chu, 4000),
    ly_do_loai_nghiem_thu: v.ly_do_loai_nghiem_thu == null ? null : text(v.ly_do_loai_nghiem_thu, 4000) || null,
    xu_ly_truc_quan: xuLy };
  if (parsed.truc_quan && !parsed.ngay_mai) throw new QualityApiError("Hãy nhập ngày mài trước khi kết luận trực quan.");
  if (parsed.ket_qua_ndt && !parsed.ngay_ndt) throw new QualityApiError("Hãy nhập ngày thí nghiệm NDT.");
  return parsed;
}

export async function markQualityBatch(body: Record<string, unknown>, actor: string) {
  if (body.kind !== "visual" && body.kind !== "ndt" && body.kind !== "grind") throw new QualityApiError("Thao tác kiểm tra không hợp lệ.");
  const date = qualityDate(body.date);
  if (!date || !Array.isArray(body.entries) || !body.entries.length || body.entries.length > 100) throw new QualityApiError("Chọn 1–100 mối mỗi lượt và nhập ngày kiểm tra.");
  const entries = body.entries.map((v) => {
    const e = object(v);
    const ket_qua = e.ket_qua == null || e.ket_qua === "" ? "Đạt" : result(e.ket_qua);
    if (ket_qua !== "Đạt" && ket_qua !== "Không đạt") throw new QualityApiError("Kết quả hàng loạt chỉ nhận Đạt hoặc Không đạt.");
    const ghi_chu = e.ghi_chu == null || e.ghi_chu === "" ? undefined : text(e.ghi_chu, 4000);
    return { id: qualityUuid(e.id), phien_ban: version(e.phien_ban), ket_qua, ghi_chu };
  });
  if (new Set(entries.map((e) => e.id)).size !== entries.length) throw new QualityApiError("Danh sách mối bị trùng.");
  const results: { id: string; error?: string; phien_ban?: number }[] = [];
  // Giới hạn 5 mối đồng thời để một lượt 100 mối không giữ kết nối DB quá lâu.
  for (let offset = 0; offset < entries.length; offset += 5) {
    await Promise.all(entries.slice(offset, offset + 5).map(async (entry) => {
    try {
      const fill = body.kind === "visual" && entry.ket_qua === "Đạt" && body.fillDeviationMax === true;
      const detail = fill ? await loadQualityDetail(entry.id) : null;
      const { inspection } = detail ?? await loadWeldQuality(entry.id);
      const current = inspection ?? emptyWeldInspection(entry.id);
      if (current.phien_ban !== entry.phien_ban) throw new QualityApiError("Dữ liệu đã thay đổi; hãy tải lại.", 409);
      if (body.kind === "grind" && current.truc_quan) throw new QualityApiError("Mối đã có kết quả trực quan; sửa ngày mài trong Kiểm tra chất lượng.", 409);
      const patch =
        body.kind === "grind"
          // Mài xong: chỉ ghi ngày hoàn thành mài → trạng thái «Mài xong», chờ duyệt hình học.
          ? { ngay_mai: date }
          : body.kind === "visual"
          ? {
              // Giữ ngày mài đã ghi ở bước «Mài xong»; chưa có thì lấy ngày duyệt.
              ngay_mai: current.ngay_mai ?? date,
              truc_quan: entry.ket_qua,
              ...(entry.ket_qua === "Không đạt"
                ? { xu_ly_truc_quan: current.xu_ly_truc_quan ?? "sua_chua" }
                : { xu_ly_truc_quan: null }),
            }
          : {
              ngay_ndt: date,
              ket_qua_ndt: entry.ket_qua,
              phuong_phap_ndt: body.method ?? "Siêu âm",
            };
      const next = {
        ...current,
        ...patch,
        ...(entry.ghi_chu !== undefined ? { ghi_chu: entry.ghi_chu } : {}),
      };
      if (detail) {
        const rule = current.tieu_chuan_id
          ? detail.rules.find(r => r.id === current.tieu_chuan_id)
          : detail.rules.find(r => r.dang_ap_dung);
        if (rule) {
          next.tieu_chuan_id = rule.id;
          next.gia_tri_do = { ...current.gia_tri_do };
          for (const key of GEOMETRY_CRITERIA) {
            const max = deviationMaximum(key, rule.dung_sai);
            if (next.gia_tri_do[key] == null && max != null) next.gia_tri_do[key] = max;
          }
        }
      }
      const saved = await saveWeldQualityInspection(parseQualityInspection(next, actor));
      // Siêu âm Đạt: đồng bộ ngày đạt → ngày siêu âm thực tế trên phiếu tách (nhật ký mục 3.2 đọc cột này).
      if (body.kind === "ndt" && entry.ket_qua === "Đạt") {
        try {
          const db = createAdminClient();
          const linked = await db.from("phieu_nt_tach_moi").select("phieu_id").eq("moi_han_id", entry.id).eq("loai", "sieu-am");
          if (!linked.error && linked.data?.length) {
            const phieuIds = [...new Set(linked.data.map((r) => r.phieu_id as string))];
            await db.from("phieu_nt_tach_moi").update({ ngay_sieu_am_thuc_te: date }).eq("moi_han_id", entry.id).eq("loai", "sieu-am");
            await db.from("phieu_nt_tach").update({ nhat_ky_theo_ngay_sieu_am: true }).in("id", phieuIds).eq("loai", "sieu-am");
          }
        } catch { /* chưa có cột ngày siêu âm thực tế → bỏ qua */ }
      }
      results.push({ id: entry.id, phien_ban: saved.phien_ban });
    } catch (error) { results.push({ id: entry.id, error: error instanceof Error ? error.message : "Không lưu được kiểm tra." }); }
    }));
  }
  return results;
}

/** Đưa các mối về «Chờ mài»: xoá ngày mài và mọi kết quả kiểm tra. Mối đã nằm trong phiếu nghiệm thu hoặc đã có thanh toán thì từ chối (xoá phiếu / thanh toán trước). */
export async function resetQualityToWaitingGrind(body: Record<string, unknown>, actor: string) {
  if (!Array.isArray(body.entries) || !body.entries.length || body.entries.length > 100) throw new QualityApiError("Chọn 1–100 mối mỗi lượt.");
  const entries = body.entries.map((v) => { const e = object(v); return { id: qualityUuid(e.id), phien_ban: version(e.phien_ban) }; });
  if (new Set(entries.map((e) => e.id)).size !== entries.length) throw new QualityApiError("Danh sách mối bị trùng.");
  const ids = entries.map((e) => e.id);
  const db = createAdminClient();
  const blocked = new Map<string, string>();
  const tickets = await db.from("phieu_nt_tach_moi").select("moi_han_id,phieu_nt_tach!inner(so_phieu)").in("moi_han_id", ids).limit(2000);
  if (tickets.error) throw tickets.error;
  for (const row of tickets.data as unknown as { moi_han_id: string; phieu_nt_tach: { so_phieu: string } | { so_phieu: string }[] }[]) {
    const t = Array.isArray(row.phieu_nt_tach) ? row.phieu_nt_tach[0] : row.phieu_nt_tach;
    blocked.set(row.moi_han_id, `đã nằm trong phiếu ${t?.so_phieu ?? ""} — xoá phiếu trước`);
  }
  const rfis = await db.from("phieu_yeu_cau_nghiem_thu_moi").select("moi_han_id,phieu_yeu_cau_nghiem_thu!inner(so_phieu)").in("moi_han_id", ids).limit(2000);
  if (rfis.error) throw rfis.error;
  for (const row of rfis.data as unknown as { moi_han_id: string; phieu_yeu_cau_nghiem_thu: { so_phieu: string } | { so_phieu: string }[] }[]) {
    const r = Array.isArray(row.phieu_yeu_cau_nghiem_thu) ? row.phieu_yeu_cau_nghiem_thu[0] : row.phieu_yeu_cau_nghiem_thu;
    blocked.set(row.moi_han_id, `đã nằm trong RFI ${r?.so_phieu ?? ""} — xoá RFI trước`);
  }
  const pays = await db.from("thanh_toan_moi_han").select("moi_han_id").in("moi_han_id", ids).limit(2000);
  if (pays.error) throw pays.error;
  for (const row of pays.data) blocked.set(row.moi_han_id as string, "đã có thanh toán — xoá thanh toán trước");
  const results: { id: string; error?: string; phien_ban?: number }[] = [];
  for (const entry of entries) {
    try {
      const reason = blocked.get(entry.id);
      if (reason) throw new QualityApiError(`Mối ${reason}.`, 409);
      const { inspection } = await loadWeldQuality(entry.id);
      const current = inspection ?? emptyWeldInspection(entry.id);
      if (current.phien_ban !== entry.phien_ban) throw new QualityApiError("Dữ liệu đã thay đổi; hãy tải lại.", 409);
      const saved = await saveWeldQualityInspection(parseQualityInspection({ ...emptyWeldInspection(entry.id), phien_ban: current.phien_ban }, actor));
      results.push({ id: entry.id, phien_ban: saved.phien_ban });
    } catch (error) { results.push({ id: entry.id, error: error instanceof Error ? error.message : "Không đưa về Chờ mài được." }); }
  }
  return results;
}

export async function importQualityBatch(body: Record<string, unknown>, actor: string) {
  if (!Array.isArray(body.entries) || !body.entries.length || body.entries.length > 100) throw new QualityApiError("Chọn 1–100 kiểm tra mỗi lượt.");
  const allowed = ["tieu_chuan_id", "ngay_mai", "truc_quan", "gia_tri_do", "phuong_phap_ndt", "ket_qua_ndt", "ngay_ndt", "ghi_chu"];
  const entries = body.entries.map((value) => {
    const e = object(value), patch = object(e.patch);
    if (Object.keys(patch).some((k) => !allowed.includes(k))) throw new QualityApiError("Cột kiểm tra không hợp lệ.");
    return { id: qualityUuid(e.moi_han_id), phien_ban: version(e.phien_ban), patch };
  });
  if (new Set(entries.map((e) => e.id)).size !== entries.length) throw new QualityApiError("Danh sách bị trùng mối hàn.");
  const results: { id: string; error?: string }[] = [];
  for (let offset = 0; offset < entries.length; offset += 5) {
    await Promise.all(entries.slice(offset, offset + 5).map(async (e) => {
    try {
      const { inspection } = await loadWeldQuality(e.id);
      const current = inspection ?? emptyWeldInspection(e.id);
      if (current.phien_ban !== e.phien_ban) throw new QualityApiError("Dữ liệu đã thay đổi; hãy xuất lại Excel.", 409);
      const next = { ...current, ...e.patch, moi_han_id: e.id, phien_ban: e.phien_ban,
        gia_tri_do: { ...current.gia_tri_do, ...(e.patch.gia_tri_do == null ? {} : object(e.patch.gia_tri_do)) } };
      await saveWeldQualityInspection(parseQualityInspection(next, actor));
      results.push({ id: e.id });
    } catch (error) { results.push({ id: e.id, error: error instanceof Error ? error.message : "Không lưu được kiểm tra." }); }
    }));
  }
  return results;
}

const WELD_TECHS = ["FBW", "ATW"] as const;
const WELD_TYPES = ["Đào tạo", "Thử nghiệm", "Chấp thuận", "Sản xuất", "Tần suất"] as const;

export async function createQualityRuleForWeld(body: Record<string, unknown>, actor: string) {
  if (body.confirmed !== true) throw new QualityApiError("Cần xác nhận tiêu chí áp dụng cho dự án.");
  let du_an_id: string;
  let cong_nghe_han: (typeof WELD_TECHS)[number];
  let loai_moi_han: (typeof WELD_TYPES)[number];
  if (body.weldId) {
    const { weld } = await loadQualityDetail(qualityUuid(body.weldId));
    du_an_id = weld.du_an_id;
    cong_nghe_han = weld.cong_nghe_han as (typeof WELD_TECHS)[number];
    loai_moi_han = weld.loai_moi_han as (typeof WELD_TYPES)[number];
  } else {
    du_an_id = qualityUuid(body.du_an_id);
    const tech = text(body.cong_nghe_han, 8);
    const type = text(body.loai_moi_han, 40);
    if (!(WELD_TECHS as readonly string[]).includes(tech)) throw new QualityApiError("Công nghệ hàn không hợp lệ.");
    if (!(WELD_TYPES as readonly string[]).includes(type)) throw new QualityApiError("Loại mối hàn không hợp lệ.");
    cong_nghe_han = tech as (typeof WELD_TECHS)[number];
    loai_moi_han = type as (typeof WELD_TYPES)[number];
  }
  const limitsInput = object(body.dung_sai);
  const dung_sai = Object.fromEntries(GEOMETRY_CRITERIA.map((k) => {
    const b = object(limitsInput[k]);
    return [k, { min: parseWeldMeasurement(b.min), max: parseWeldMeasurement(b.max), minInclusive: b.minInclusive, maxInclusive: b.maxInclusive }];
  }));
  validateGeometryLimits(dung_sai);
  if (typeof body.yeu_cau_ndt !== "boolean" || typeof body.ndt_truoc_rfi !== "boolean") throw new QualityApiError("Quy tắc thí nghiệm không hợp lệ.");
  const exemption = text(body.can_cu_mien_ndt ?? "", 2000);
  if (!body.yeu_cau_ndt && !exemption) throw new QualityApiError("Cần nêu căn cứ miễn NDT.");
  return createAndApplyQualityRule({ du_an_id, cong_nghe_han, loai_moi_han,
    ten: text(body.ten, 300), dung_sai: dung_sai as GeometryLimits,
    yeu_cau_ndt: body.yeu_cau_ndt, ndt_truoc_rfi: body.ndt_truoc_rfi,
    can_cu_mien_ndt: exemption || null, nguoi_xac_nhan: actor });
}

/** Danh sách tiêu chí theo dự án (cài đặt ngoài form kiểm tra từng mối). */
export async function listQualityRules(duAnId: string) {
  const { data, error } = await createAdminClient().from("tieu_chuan_nghiem_thu_moi_han")
    .select("*").eq("du_an_id", qualityUuid(duAnId)).order("cong_nghe_han").order("loai_moi_han").order("phien_ban", { ascending: false });
  if (error) throw error;
  return { rules: (data ?? []) as SavedWeldQualityRule[] };
}
