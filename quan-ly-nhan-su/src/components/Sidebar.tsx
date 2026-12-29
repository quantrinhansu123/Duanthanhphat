"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { navigation } from "@/data/navigation";
import { groupIcons, childIcons } from "@/data/navigationIcons";
import { isUnderDevelopmentTab } from "@/data/systemConfig";
import { initials, useAccess } from "@/lib/useAccess";
import { prefetchTabModule } from "@/lib/tabModules";
import { useLanguage } from "@/i18n/LanguageProvider";
import BrandLockup from "@/components/BrandLockup";
import {
  SignOut,
  X,
  CaretDown,
  CaretLeft,
  CaretRight,
} from "@/components/icons";

type SidebarProps = {
  activeId?: string;
  onNavigate?: (id: string) => void;
  collapsed?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
};

export default function Sidebar({
  activeId,
  onNavigate,
  collapsed = false,
  onToggle,
  onClose,
}: SidebarProps) {
  const router = useRouter();
  const { lang } = useLanguage();
  const { can, userName } = useAccess();
  const visibleGroups = navigation
    .map((g) => ({
      ...g,
      children: g.children.filter((c) => can(c.id, "view") || isUnderDevelopmentTab(c.id)),
    }))
    .filter((g) => g.children.length > 0);
  const activeGroup = navigation.find((g) => g.children.some((c) => c.id === activeId));

  const [openGroups, setOpenGroups] = useState<string[]>(() => {
    return activeGroup ? [activeGroup.id] : [];
  });

  useEffect(() => {
    if (activeGroup) {
      setOpenGroups([activeGroup.id]);
    } else {
      setOpenGroups([]);
    }
  }, [activeGroup]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => (prev.includes(id) ? [] : [id]));
  }

  function warmTab(id: string) {
    const target = id === "bc-san-luong" ? "bc-tong-quan" : id;
    router.prefetch(`/${target}`);
    prefetchTabModule(target);
  }

  function handleNavigate(id: string) {
    warmTab(id);
    onNavigate?.(id);
    onClose?.();
  }

  return (
    <aside
      className={`relative flex h-dvh flex-col overflow-hidden text-white transition-[width] duration-200 select-none ${
        collapsed ? "w-[78px]" : "w-[280px]"
      }`}
      style={{ background: "linear-gradient(180deg, #071633 0%, #0a254f 60%, #0a2f64 100%)" }}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-4 border-b border-white/[0.08]">
        <Link
          href="/"
          onClick={(e) => {
            setOpenGroups([]);
            if (onNavigate) {
              e.preventDefault();
              onNavigate("");
            }
            onClose?.();
          }}
          className="flex items-center gap-3 min-w-0 cursor-pointer focus:outline-hidden group"
          title="Về trang chủ Công ty cổ phần công trình Thành Phát"
        >
          <div className="relative h-11 w-11 sm:h-12 sm:w-12 flex-none overflow-hidden rounded-full ring-2 ring-blue-400/30 shadow-md transition-transform duration-200 group-hover:scale-105">
            <Image src="/logo.png" alt="Thành Phát" fill className="object-cover" sizes="48px" />
          </div>
          {!collapsed && (
            <BrandLockup size="sm" tone="light" className="min-w-0" />
          )}
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex lg:hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors duration-150 cursor-pointer"
            aria-label="Đóng menu"
          >
            <X size={18} weight="bold" aria-hidden />
          </button>
        )}
      </div>

      <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-3">
        <div className={`mb-2.5 px-2 text-[11px] font-bold uppercase tracking-wider text-blue-300/70 ${collapsed ? "text-center" : ""}`}>
          {collapsed ? "•••" : (lang === "en" ? "System Features" : "Chức năng hệ thống")}
        </div>

        <div className="flex flex-col gap-1 pb-2">
          {visibleGroups.map((item) => {
            const isOpen = openGroups.includes(item.id);
            const isChildActive = item.children.some((c) => c.id === activeId);
            const GroupIcon = groupIcons[item.id];
            const opensPlantMenu = item.id === "nha-may";

            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (collapsed || opensPlantMenu) {
                      handleNavigate(item.children[0].id);
                      return;
                    }
                    toggleGroup(item.id);
                  }}
                  className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-all duration-150 cursor-pointer ${
                    isChildActive
                      ? "bg-white/[0.12] font-semibold text-white shadow-xs"
                      : "text-slate-300 font-medium hover:bg-white/[0.08] hover:text-white"
                  } ${collapsed ? "justify-center px-0" : ""}`}
                  aria-expanded={collapsed || opensPlantMenu ? undefined : isOpen}
                  title={lang === "en" ? (item.labelEn || item.label) : item.label}
                >
                  <span
                    className={`flex h-8 w-8 flex-none items-center justify-center rounded-lg transition-colors duration-150 ${
                      isChildActive
                        ? "bg-[#0047AB] text-white shadow-xs ring-1 ring-white/30"
                        : "bg-white/5 text-blue-200/80 group-hover:bg-white/10 group-hover:text-white"
                    }`}
                  >
                    {GroupIcon ? <GroupIcon size={18} weight={isChildActive ? "fill" : "regular"} aria-hidden /> : null}
                  </span>
                  {!collapsed && (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{lang === "en" ? (item.labelEn || item.label) : item.label}</span>
                      </span>
                      {!opensPlantMenu && <CaretDown
                        size={14}
                        weight="bold"
                        aria-hidden
                        className={`flex-none opacity-70 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                      />}
                    </>
                  )}
                </button>

                {isOpen && !collapsed && !opensPlantMenu && (
                  <div className="mt-1 mb-2 ml-4 space-y-0.5 pl-3 border-l border-white/10">
                    {item.children.map((child) => {
                      const childActive = activeId === child.id;
                      const ChildIcon = childIcons[child.id] ?? GroupIcon;
                      const childTitle = lang === "en" ? (child.labelEn || child.label) : child.label;
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onMouseEnter={() => warmTab(child.id)}
                          onFocus={() => warmTab(child.id)}
                          onClick={() => handleNavigate(child.id)}
                          aria-current={childActive ? "page" : undefined}
                          className={`flex min-h-11 lg:min-h-0 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white transition-all duration-150 cursor-pointer ${
                            childActive
                              ? "bg-[#0047AB] text-white font-semibold shadow-xs"
                              : "text-slate-300 font-medium hover:bg-white/[0.08] hover:text-white"
                          }`}
                        >
                          <ChildIcon size={18} weight="regular" aria-hidden className="shrink-0" />
                          <span className="min-w-0 text-[13px] leading-snug">{childTitle}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      <div className="p-3 border-t border-white/[0.08]">
        {!collapsed ? (
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.08] border border-white/5 px-3 py-2.5">
            <div className="relative h-9 w-9 flex-none overflow-hidden rounded-full bg-[#0047AB] ring-2 ring-white/20">
              <span className="grid h-full place-items-center text-xs font-semibold" aria-hidden>{initials(userName)}</span>
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-xs sm:text-sm font-semibold text-white">{userName || "…"}</div>
              <div className="truncate text-[11px] font-medium text-blue-200/80">
                {lang === "en" ? "Standard welds, safe journeys" : "Mối hàn chuẩn, chuyến tàu an toàn"}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative mx-auto h-9 w-9 overflow-hidden rounded-full bg-[#0047AB] ring-2 ring-white/20">
            <span className="grid h-full place-items-center text-xs font-semibold" aria-hidden>{initials(userName)}</span>
          </div>
        )}
        <button
          type="button"
          onClick={async () => {
            try { sessionStorage.removeItem("tp-access-v1"); await createClient().auth.signOut(); } catch { /* vẫn chuyển về trang đăng nhập */ }
            window.location.assign("/login");
          }}
          aria-label={lang === "en" ? "Sign out" : "Đăng xuất"}
          title={lang === "en" ? "Sign out" : "Đăng xuất"}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-blue-200/80 hover:bg-white/[0.08] hover:text-white transition-colors duration-150 cursor-pointer"
        >
          <SignOut size={16} weight="bold" aria-hidden />
          {!collapsed && <span>{lang === "en" ? "Sign out" : "Đăng xuất"}</span>}
        </button>
        <button
          type="button"
          onClick={onToggle}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-blue-200/80 hover:bg-white/[0.08] hover:text-white transition-colors duration-150 cursor-pointer"
        >
          {collapsed ? <CaretRight size={16} weight="bold" aria-hidden /> : <CaretLeft size={16} weight="bold" aria-hidden />}
          {!collapsed && <span>{lang === "en" ? "Collapse" : "Thu gọn"}</span>}
        </button>
      </div>
    </aside>
  );
}
