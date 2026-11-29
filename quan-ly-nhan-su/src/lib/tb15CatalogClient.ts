import type { Tb15CatalogKey, Tb15Row } from "@/lib/tb15Catalogs";

export type Tb15CatalogBundle = Partial<Record<Tb15CatalogKey, { rows: Tb15Row[]; backend?: string }>>;

let cache: Tb15CatalogBundle | null = null;
let inflight: Promise<Tb15CatalogBundle> | null = null;

export function invalidateTb15CatalogCache() {
  cache = null;
}

/** Tải mọi bảng danh mục một lần. Lần mở tab sau trong cùng phiên dùng bản đã có. */
export function loadTb15CatalogBundle(): Promise<Tb15CatalogBundle> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = fetch("/api/tb15-catalogs", { cache: "no-store" })
    .then(async (response) => {
      const value = await response.json();
      if (!response.ok || !value || typeof value.catalogs !== "object") {
        throw new Error(typeof value?.error === "string" ? value.error : "Không tải được danh mục.");
      }
      cache = value.catalogs as Tb15CatalogBundle;
      return cache;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
