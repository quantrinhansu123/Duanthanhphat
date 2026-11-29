"use client";

import type { ReactNode } from "react";

type Tone = "blue" | "green" | "red" | "solid";

const toneClass: Record<Tone, string> = {
  blue: "border-[#1d4f91] bg-[#e8f2fc] text-[#1d4f91]",
  green: "border-[#1f7a3a] bg-[#e7f6ec] text-[#166534]",
  red: "border-[#c0392b] bg-[#fdecec] text-[#9b2c2c]",
  solid: "border-[#1d4f91] bg-[#1d4f91] text-white",
};

function FlowBox({ step, title, lines, tone = "blue" }: { step?: string; title: string; lines: string[]; tone?: Tone }) {
  return (
    <div className={`rounded-md border-2 px-4 py-3 text-center shadow-sm ${toneClass[tone]}`}>
      <p className="text-sm font-bold leading-5">{step ? `${step}. ${title}` : title}</p>
      {lines.map((line) => (
        <p key={line} className={`mt-1 text-xs leading-5 ${tone === "solid" ? "text-white/90" : "text-slate-800"}`}>{line}</p>
      ))}
    </div>
  );
}

function Down({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center text-[#1d4f91]" aria-hidden>
      {label ? <span className="text-[11px] font-semibold text-slate-600">{label}</span> : null}
      <span className="block h-5 w-0.5 bg-[#1d4f91]" />
      <span className="block h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-[#1d4f91]" />
    </div>
  );
}

function Pair({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

export default function CwrProcessOverview({ en = false }: { en?: boolean }) {
  return (
    <article className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white px-4 py-6 shadow-sm sm:px-8" aria-labelledby="cwr-overview-title">
      <header className="text-center">
        <h2 id="cwr-overview-title" className="text-xl font-bold tracking-tight text-[#1d4f91] sm:text-2xl">
          {en ? "CWR CALCULATION SEQUENCE" : "SƠ ĐỒ TRÌNH TỰ TÍNH TOÁN CWR"}
        </h2>
        <p className="mt-1 text-sm text-slate-600">TB 10015-2012 · {en ? "Ballasted track on formation" : "Đường có ba lát trên nền đường"}</p>
      </header>

      <div className="mx-auto mt-6 max-w-xl space-y-0">
        <FlowBox
          step="1"
          title={en ? "INPUT DATA" : "NHẬP DỮ LIỆU ĐẦU VÀO"}
          lines={[en ? "Rail, track structure, loads, Tmin, Tmax" : "Ray, kết cấu đường, tải trọng, Tmin, Tmax"]}
        />
        <Down />
        <Pair>
          <FlowBox step="2" title={en ? "Dynamic stress" : "Tính ứng suất động"} lines={["M₀ → Md → σd"]} />
          <FlowBox
            step="4"
            title={en ? "Allowable temperature rise" : "Tăng nhiệt cho phép"}
            lines={["R′, ω, l, foe → Pw → [P]", "[ΔTu] = [P] / (2EαF)", en ? "Appendix B" : "Phụ lục B"]}
          />
        </Pair>
        <Down />
        <FlowBox
          step="3"
          title={en ? "Allowable temperature drop" : "Giảm nhiệt cho phép"}
          lines={["[ΔTd] = ([σ] − σd − σf − σz) / (Eα)", en ? "Clause 4.1.2" : "Điều 4.1.2"]}
        />
        <Down />
        <FlowBox
          step="5"
          tone="green"
          title={en ? "LOCKING TEMPERATURE" : "XÁC ĐỊNH NHIỆT ĐỘ KHÓA RAY"}
          lines={[
            en ? "Tu, Td — Clause 4.4" : "Tu, Td — Điều 4.4",
            "ΔTd,max = Tu − Tmin;  ΔTu,max = Tmax − Td",
          ]}
        />
        <Down />
        <Pair>
          <FlowBox
            step="6"
            title={en ? "Strength check" : "Kiểm toán cường độ"}
            lines={["σt = Eα × ΔTd,max", "σd + σt + σf + σz ≤ [σ]"]}
          />
          <FlowBox
            step="7"
            title={en ? "Stability check" : "Kiểm toán ổn định"}
            lines={["Pt = 2EαF × ΔTu,max", "Pt ≤ [P]"]}
          />
        </Pair>
        <Down />
        <FlowBox step="8" title={en ? "Broken-rail gap" : "Kiểm tra khe hở đứt ray"} lines={["λ ≤ [λ]"]} />
        <Down />

        <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <div className="hidden sm:block" />
          <div className="mx-auto grid size-28 place-items-center rotate-45 rounded-md border-2 border-[#e07a00] bg-[#fff4e5] text-[#9a3412] shadow-sm">
            <p className="-rotate-45 px-2 text-center text-sm font-bold">{en ? "All passed?" : "Đều đạt?"}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden h-0.5 w-6 bg-[#c0392b] sm:block" aria-hidden />
            <div>
              <p className="text-[11px] font-semibold text-[#9b2c2c]">{en ? "Not passed" : "Không đạt"}</p>
              <FlowBox tone="red" title={en ? "Revise the design and recalculate" : "Điều chỉnh thiết kế và tính lại"} lines={[en ? "Return to step 1" : "Quay lại bước 1"]} />
            </div>
          </div>
        </div>

        <Down label={en ? "Passed" : "Đạt"} />
        <FlowBox step="9" title={en ? "Breathing zone" : "Tính co giãn ray vùng đệm"} lines={[]} />
        <Down />
        <FlowBox step="10" tone="solid" title={en ? "ISSUE THE SUMMARY" : "XUẤT KẾT QUẢ TỔNG HỢP"} lines={[]} />
      </div>

      <p className="mx-auto mt-6 max-w-xl text-xs leading-5 text-slate-600">
        {en
          ? "Note: The locking temperature issued for Te is taken from the allowable temperature rise. Bridges, turnouts, and ballastless track need their own model."
          : "Ghi chú: Nhiệt độ khóa để xuất cho Te được xác định từ giới hạn tăng nhiệt. Đường trên cầu, khu vực ghi và đường không ba lát cần mô hình tính riêng."}
      </p>
    </article>
  );
}
