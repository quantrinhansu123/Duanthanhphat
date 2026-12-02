/** Khổ 1.435 mm: H = 2.300 mm và S = 1.500 mm cho β = 0,002·Δh (A.0.2-3). Khổ 1.000 mm nhập H và S. */

export type GaugeMm = 1000 | 1435;
export type VehicleKind = "dau_may" | "toa_xe";

export type GaugeDraft = {
  gauge: GaugeMm;
  /** Khoảng cách tim ray trong – ray ngoài, mm. Khổ 1.435 cố định 1.500. */
  railCenterMm: string;
  cgLocomotiveMm: string;
  cgWagonMm: string;
  vehicle: VehicleKind;
  /** Siêu cao không cân bằng của khổ 1.435 mm, mm. */
  deltaH1435: string;
  /** Siêu cao không cân bằng của khổ 1.000 mm, mm. */
  deltaH1000: string;
};

export const GAUGE_STANDARD: GaugeDraft = {
  gauge: 1435,
  railCenterMm: "1500",
  cgLocomotiveMm: "2300",
  cgWagonMm: "2300",
  vehicle: "dau_may",
  deltaH1435: "0",
  deltaH1000: "0",
};

export function deltaHText(draft: GaugeDraft) {
  return draft.gauge === 1000 ? draft.deltaH1000 : draft.deltaH1435;
}

export function withDeltaH(draft: GaugeDraft, value: string): GaugeDraft {
  return draft.gauge === 1000 ? { ...draft, deltaH1000: value } : { ...draft, deltaH1435: value };
}

export function activeDeltaH(draft: GaugeDraft) {
  const n = Number(deltaHText(draft));
  return Number.isFinite(n) ? n : 0;
}

const PROFILE_KEY = "tb15-gauge-profile";

export type GaugeProfile = GaugeDraft;

function standardFill(current: GaugeDraft) {
  return current.railCenterMm === "1500" && current.cgLocomotiveMm === "2300" && current.cgWagonMm === "2300";
}

export function draftForGauge(gauge: GaugeMm, current: GaugeDraft): GaugeDraft {
  if (gauge === 1000 && current.gauge !== 1000 && standardFill(current)) {
    return { ...current, gauge, railCenterMm: "", cgLocomotiveMm: "", cgWagonMm: "" };
  }
  return { ...current, gauge };
}

export function gaugeNumbers(draft: GaugeDraft): { cgHeightMm: number; railCenterMm: number } | { error: string } {
  if (draft.gauge === 1435) return { cgHeightMm: 2300, railCenterMm: 1500 };
  const rawH = draft.vehicle === "dau_may" ? draft.cgLocomotiveMm : draft.cgWagonMm;
  const H = Number(rawH);
  const S = Number(draft.railCenterMm);
  if (!Number.isFinite(H) || H <= 0 || !Number.isFinite(S) || S <= 0) {
    return { error: "Nhập chiều cao trọng tâm H và khoảng cách tim ray S lớn hơn 0." };
  }
  return { cgHeightMm: H, railCenterMm: S };
}

export function loadGaugeProfile(): GaugeProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<GaugeProfile> & { deltaH?: unknown };
    if (value.gauge !== 1000 && value.gauge !== 1435) return null;
    if (value.vehicle !== "dau_may" && value.vehicle !== "toa_xe") return null;
    const legacy = value.deltaH == null ? "0" : String(value.deltaH);
    return {
      gauge: value.gauge,
      vehicle: value.vehicle,
      railCenterMm: String(value.railCenterMm ?? ""),
      cgLocomotiveMm: String(value.cgLocomotiveMm ?? ""),
      cgWagonMm: String(value.cgWagonMm ?? ""),
      deltaH1435: value.deltaH1435 == null ? (value.gauge === 1435 ? legacy : "0") : String(value.deltaH1435),
      deltaH1000: value.deltaH1000 == null ? (value.gauge === 1000 ? legacy : "0") : String(value.deltaH1000),
    };
  } catch {
    return null;
  }
}

export function saveGaugeProfile(profile: GaugeProfile) {
  window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function deleteGaugeProfile() {
  window.localStorage.removeItem(PROFILE_KEY);
}
