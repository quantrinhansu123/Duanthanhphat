import { useState } from "react";
import RowActionsMenu from "@/components/RowActionsMenu";
import { cantBeta } from "../lib/tb15-ground";
import { activeDeltaH, deleteGaugeProfile, draftForGauge, GAUGE_STANDARD, gaugeNumbers, saveGaugeProfile, type GaugeDraft, type GaugeMm } from "../lib/tb15-gauge";

function fmt(n: number, digits = 4) {
  return n.toLocaleString("vi-VN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

const field = "mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-sm";

/** Bảng chọn khổ 1.000 / 1.435, chiều cao trọng tâm và khoảng cách tim ray. */
export function Tb15GaugeTable({
  en = false,
  draft,
  onChange,
}: {
  en?: boolean;
  draft: GaugeDraft;
  onChange: (next: GaugeDraft) => void;
}) {
  const [saved, setSaved] = useState("");
  const deltaH = activeDeltaH(draft);
  const geometry = gaugeNumbers(draft);
  const sized = "error" in geometry ? null : geometry;
  const beta = sized ? cantBeta(deltaH, sized.cgHeightMm, sized.railCenterMm) : null;

  function save() {
    if ("error" in geometry) {
      setSaved(en ? "Enter H and S greater than 0 before saving." : "Nhập H và S lớn hơn 0 trước khi lưu.");
      return;
    }
    saveGaugeProfile(draft);
    setSaved(en
      ? `Saved. Δh is ${draft.deltaH1435 || "0"} mm for 1,435 and ${draft.deltaH1000 || "0"} mm for 1,000.`
      : `Đã lưu. Δh khổ 1.435 mm là ${draft.deltaH1435 || "0"} mm, khổ 1.000 mm là ${draft.deltaH1000 || "0"} mm.`);
  }

  function removeSaved() {
    if (!window.confirm(en ? "Delete the saved gauge profile and restore defaults?" : "Xóa cấu hình khổ ray đã lưu và khôi phục mặc định?")) return;
    deleteGaugeProfile();
    onChange(GAUGE_STANDARD);
    setSaved(en ? "Saved profile deleted; defaults restored." : "Đã xóa cấu hình lưu; khôi phục giá trị mặc định.");
  }

  function patch(partial: Partial<GaugeDraft>) {
    onChange({ ...draft, ...partial });
  }

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-left text-xs sm:text-sm">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            <tr className="border-b border-slate-200">
              <th className="px-3 py-2">{en ? "Use" : "Chọn"}</th>
              <th className="px-3 py-2">{en ? "Gauge (mm)" : "Khổ ray (mm)"}</th>
              <th className="px-3 py-2">{en ? "Rail spacing S (mm)" : "Khoảng cách tim ray S (mm)"}</th>
              <th className="px-3 py-2">{en ? "Locomotive CG H (mm)" : "H trọng tâm đầu máy (mm)"}</th>
              <th className="px-3 py-2">{en ? "Wagon CG H (mm)" : "H trọng tâm toa xe (mm)"}</th>
            </tr>
          </thead>
          <tbody>
            {([1435, 1000] as GaugeMm[]).map((gauge) => {
              const selected = draft.gauge === gauge;
              return (
                <tr key={gauge} className={selected ? "bg-blue-50" : "hover:bg-slate-50"}>
                  <td className="px-3 py-2">
                    <input
                      type="radio"
                      name="tb15-gauge"
                      checked={selected}
                      onChange={() => onChange(draftForGauge(gauge, draft))}
                      aria-label={en ? `Gauge ${gauge}` : `Khổ ${gauge}`}
                    />
                  </td>
                  <td className="px-3 py-2 font-semibold">{gauge}</td>
                  {gauge === 1435 ? (
                    <>
                      <td className="px-3 py-2 font-mono">1.500</td>
                      <td className="px-3 py-2 font-mono">2.300</td>
                      <td className="px-3 py-2 font-mono">2.300</td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={draft.railCenterMm}
                          placeholder={en ? "Enter S" : "Nhập S"}
                          onFocus={() => { if (!selected) onChange(draftForGauge(1000, draft)); }}
                          onChange={(e) => patch({ gauge: 1000, railCenterMm: e.target.value })}
                          className={field}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={draft.cgLocomotiveMm}
                          placeholder={en ? "Enter H" : "Nhập H"}
                          onFocus={() => { if (!selected) onChange(draftForGauge(1000, draft)); }}
                          onChange={(e) => patch({ gauge: 1000, cgLocomotiveMm: e.target.value })}
                          className={field}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={draft.cgWagonMm}
                          placeholder={en ? "Enter H" : "Nhập H"}
                          onFocus={() => { if (!selected) onChange(draftForGauge(1000, draft)); }}
                          onChange={(e) => patch({ gauge: 1000, cgWagonMm: e.target.value })}
                          className={field}
                        />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="text-xs font-semibold text-slate-700">
          {en ? "H used for β" : "H dùng để tính β"}
        </legend>
        {([
          ["dau_may", en ? "Locomotive" : "Đầu máy"],
          ["toa_xe", en ? "Wagon" : "Toa xe"],
        ] as const).map(([value, label]) => (
          <label key={value} className="inline-flex items-center gap-2">
            <input
              type="radio"
              name="tb15-vehicle"
              checked={draft.vehicle === value}
              onChange={() => patch({ vehicle: value })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
        {beta && sized ? (
          <>
            <p className="font-mono text-base font-bold">
              β = {beta.standard ? "0,002·Δh" : "2·Δh·H/S²"} = {fmt(beta.beta)}
            </p>
            <p className="mt-1 text-xs">
              {beta.standard
                ? (en
                  ? "Standard pair H = 2,300 mm and S = 1,500 mm. The check uses β = 0.002·Δh, matching the workbook."
                  : "Cặp chuẩn H = 2.300 mm, S = 1.500 mm. Sheet kiểm toán dùng β = 0,002·Δh, khớp bảng tính Excel.")
                : (en
                  ? `Using H = ${fmt(sized.cgHeightMm, 0)} mm and S = ${fmt(sized.railCenterMm, 0)} mm.`
                  : `Đang dùng H = ${fmt(sized.cgHeightMm, 0)} mm và S = ${fmt(sized.railCenterMm, 0)} mm.`)}
            </p>
          </>
        ) : (
          <p>{en ? "Enter H and S for the 1,000 mm gauge. Δh is the unbalanced cant in mm." : "Nhập H và S cho khổ 1.000 mm. Δh là siêu cao không cân bằng, tính bằng mm."}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} className="h-9 rounded-lg bg-[#0047AB] px-4 text-sm font-semibold text-white">{en ? "Save" : "Lưu"}</button>
          <RowActionsMenu
            label={en ? "Gauge profile actions" : "Thao tác cấu hình khổ ray"}
            actions={[{ label: en ? "Delete saved profile" : "Xóa cấu hình đã lưu", danger: true, onSelect: removeSaved }]}
          />
          {saved ? <p className="text-sm">{saved}</p> : null}
        </div>
      </div>
    </div>
  );
}
