import { NextResponse } from "next/server";
import {
  checkPermission,
  defaultPermissions,
  initialAccounts,
  type StoredSystemConfiguration,
} from "@/data/systemConfig";
import { requireAuthenticatedUser } from "@/lib/server/requireAccess";
import { readPrivateJson } from "@/lib/server/privateJsonStorage";
import { listAllCatalogs } from "@/lib/server/tb15CatalogStore";
import { catalogByKey, TB15_CATALOG_KEYS, type Tb15CatalogKey } from "@/lib/tb15Catalogs";

/** Một request cho mọi bảng danh mục. Tránh chín lần xác thực và chín lần biên dịch route. */
export async function GET() {
  const { denied, user } = await requireAuthenticatedUser();
  if (denied) return denied;
  let keys: Tb15CatalogKey[] = [...TB15_CATALOG_KEYS];
  if (user?.email) {
    try {
      const stored = await readPrivateJson<StoredSystemConfiguration>("system-configuration.json");
      const config = { accounts: stored?.accounts ?? initialAccounts, permissions: stored?.permissions ?? defaultPermissions };
      keys = TB15_CATALOG_KEYS.filter((key) => {
        const meta = catalogByKey(key);
        return meta ? checkPermission(config, user.email, meta.tabId, "view") : false;
      });
    } catch {
      return NextResponse.json({ error: "Không xác minh được quyền truy cập." }, { status: 401 });
    }
  }
  try {
    const { catalogs } = await listAllCatalogs(keys);
    return NextResponse.json({ catalogs });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không tải được danh mục.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
