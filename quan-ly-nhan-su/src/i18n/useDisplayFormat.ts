"use client";

import { useLanguage } from "./LanguageProvider";

export function useDisplayFormat() {
  const { lang } = useLanguage();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const fmt = (value: number, options?: Intl.NumberFormatOptions) =>
    value.toLocaleString(locale, options);
  const pct = (part: number, total: number) =>
    total <= 0 ? "—" : `${fmt(part / total * 100, { maximumFractionDigits: 1 })}%`;
  return { locale, fmt, pct };
}
