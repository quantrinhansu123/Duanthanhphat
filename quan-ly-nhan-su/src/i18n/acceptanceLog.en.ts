import { acceptanceLog } from "@/data/acceptanceLog";

// Display-only translations of the audit log. The Vietnamese evidence, dates,
// result codes, file paths, IDs and image coordinates remain unchanged.
type Fields = Record<string, string>;
const entries: Record<string, Fields> = {
  "2026-11-28-nhat-ky-thi-cong-phan-b": {
    item: "Construction diary / Part B. Daily construction progress (B-01..B-07, D-01..D-03)",
    requirement: "Check and complete form B. DAILY CONSTRUCTION PROGRESS against docs/yeu-cau-bao-cao-thi-cong-theo-anh.md (B-01..B-07, D-01..D-03): heading and November 5 date, Rain at 28.3°C (26/31/28°C), personnel 4/3/12, section 2.2 equipment and materials, 12 weld codes including FBW-0511260009, pagination for long equipment lists (D-01), and continuous page numbering for combined printouts (D-02).",
    solution: "Move section 2.2 Equipment into the shared line-wrapping array (useWrapped + Rows) with section 3 so long lists continue onto middle pages (D-01, B-07); add onPages(key, 2 + midCount) to accumulate actual page counts for multi-day printing (D-02); add the missing-field-code count warning in diaryWorkText (B-06).",
    before: "No screenshot of the old UI was taken before the change (Worker 3 confirmed there was no real UI baseline; simulated nktc-b06-d01-d02-before/after HTML files were removed to avoid confusing them with real UI screenshots). In baseline commit 89e5277, section 2.2 used a fixed <Ruled> on page 1 outside the pagination area (D-01); combined printing used pageOf = printStart + index * 2, assuming two pages per day (D-02); welds without field codes were silently omitted without a missing-code count (B-06).",
    after: "Verified in the real UI / source for 8 of 10 IDs (B-01, B-02, B-03 and B-04 passed in the real UI and the November 5 fixture; B-06, B-07, D-01 and D-02 passed source review and actual A4 preview checks, but remain pending real PDF export, actual multi-page overflow data and comparison with cropped image areas). B-05 retains the '1 unit' suffix for materials as shown in the user image and required by the coordinator; it is pending only full code/specification comparison in cropped areas and confirmation of unit sources. D-03 awaits confirmation of the entry workflow.",
  },
  "2026-11-27-nguoi-ky-nghiem-thu": {
    item: "Acceptance / Signatories for acceptance reports, RFIs and notification letters",
    requirement: "Nguyen Minh Duc signs work, completion and stress-release acceptance reports as Technical Officer. Nguyen Tat Dat signs individual RFIs, bulk RFIs and all five notification letter templates as Site Manager.",
    solution: "Separate and fix the main contractor's name and position for each document type; ignore legacy in_ntc_ten/in_ntc_chuc_vu and localStorage overrides on RFIs, and lock the corresponding signature fields.",
    before: "Legacy DB/localStorage values could override signatories on work and completion acceptance reports and individual/bulk RFIs. Stress-release reports lacked the Technical Officer position. All five notification letter templates defaulted to Nguyen Minh Duc and allowed the signatory to be edited.",
    after: "Work, completion and stress-release acceptance reports use Nguyen Minh Duc — Technical Officer. Individual RFIs, bulk RFIs (including legacy records), and all five notification letter templates (Ultrasonic, Phu Thanh Concrete, LAS-XD845, 50×5 Flat Steel and Round Steel) use Nguyen Tat Dat — Site Manager in the handwritten-signature preview, with no signature image inserted. Comparison with signature images in configuration remains pending.",
  },
  "2026-11-27-dau-dong-co": {
    item: "Equipment / Engine oil",
    requirement: "Show a red alert at 656 welds. Change oil at approximately 275 operating hours. Clear the alert after the oil change.",
    solution: "Count welds and operating hours since the latest engine oil change. Show an alert only when the machine reaches the defined threshold.",
    before: "No engine oil alert followed this rule.",
    after: "Count from the latest engine oil change: red at at least 656 welds or 275 hours; yellow at at least 600 welds or 250 hours while below the red threshold.",
  },
  "2026-11-27-bbntcv-so-pyc": {
    item: "Acceptance / Work acceptance report (BBNTCV)",
    requirement: "Number work acceptance reports using the inspection request (PYC) number.",
    solution: "See sheet (2) BBNTCV under Print report in the Geometry/Ultrasonic Inspection tab at /bien-ban-moi-han.",
    before: "BBNTCV numbers incremented with each print (for example FBW/23/BBNTCV), independently of the request's PYC number.",
    after: "The BBNTCV number uses the PYC number, padded to three digits, with the welding process (PYC 020-SA becomes 020-FBW/BBNTCV). Legacy numbers such as FBW/23/BBNTCV are converted; other manually entered numbers are retained. Without a PYC number, sequential numbering is used.",
  },
};

const requirements: Record<string, Fields> = {
  "B-01": {
    requirement: "Heading 'B. DAILY CONSTRUCTION PROGRESS' and the corresponding date (November 5; year taken from the selected date).",
    note: "Verified in the real UI screenshot (November 5, 2026 preview). The year 2026 comes from the selected application date, not an inference from the reference image.",
  },
  "B-02": {
    requirement: "Weather Normal/Rain/Sunny (Rain selected ☑); average of 26°C, 31°C and 28°C is 28.3°C; print all morning, afternoon and evening details.",
    note: "Verified in the real UI screenshot: Rain ☑, average 28.3°C, morning Cloudy 26°C, afternoon Rain 31°C, evening Cloudy 28°C.",
  },
  "B-03": {
    requirement: "Three default personnel fields: 4 site management staff / 3 technical staff / 12 workers; editable and reflected in printed section 2.1.",
    note: "Verified in the real UI form and A4 preview: the three fields match the 4 / 3 / 12 sample and remain editable.",
  },
  "B-04": {
    requirement: "Section 2.2 shows 'UN5-150ZC2-C6 mobile flash-butt welding machine: 1 unit' (group 1) and other machines/equipment separated by semicolons (group 2).",
    note: "Verified in the UI with current data: diaryMachineName normalizes UN5-150ZC2-C6 to 1 unit, and group 2 joins items with '; '. Rows outside the visible reference image are application/fixture data only.",
  },
  "B-05": {
    requirement: "Group 3 materials in section 2.2 show cutting/grinding discs with the visible codes, specifications and quantities, retaining the '1 unit' suffix shown in the image.",
    note: "The user image shows materials with a '1 unit' suffix, which the coordinator explicitly required retaining. This remains pending only because cropped image edges prevent a full code/specification comparison and the unit source in bao_cao_ngay_thiet_bi is not fully verified.",
  },
  "B-06": {
    requirement: "Section 3.1: down-line flash-butt welding, 12 welds, including FBW-0511260009 and the visible IDs; warn if codes are missing.",
    note: "Verified in source and application/fixture data: FBW-0511260009 is spelled correctly and a note '(N welds still have no field code)' is added when needed. The reference image is cropped, showing only FBW-0511260009 and part of the sequence; the ..FBW-0511260020 range in the UI is application/fixture data, not evidence for the cropped area.",
  },
  "B-07": {
    requirement: "Fixed A4 print layout (210×296 mm); equipment, materials and weld codes remain legible without overlap or clipping.",
    note: "Checked in the real UI preview (nktc-b01-b07-preview-after.png): 28 lines in sections 2.2 + 3.1 align with the 27 px dotted lines on page 1. Remains pending because only the browser preview was checked, without an actual printed PDF or direct comparison with the original image file.",
  },
  "D-01": {
    requirement: "Safely paginate long equipment lists (2.2), continuing on subsequent pages instead of clipping with overflow:hidden.",
    note: "Passed source review: Worker 3 moved '2.2 Equipment:' and equipmentLines (minimum five lines) into the shared all array with section 3 through cap[0], midCount and cap[1]. Remains pending: only the November 5 case fitting one page was captured in the UI; no UI/PDF test with equipment exceeding one page has run.",
  },
  "D-02": {
    requirement: "Number pages continuously using the actual page count (2 + midCount) when combining multiple days.",
    note: "Passed source review: DiaryPages reports onPages(pageKey, 2 + midCount) to pageCounts, and pageOf(index) accumulates actual page counts. Remains pending: no UI/PDF capture of a two-day combined printout whose first day spans at least three pages; the message at line 630 also still refers to 'an estimated two pages per day'.",
  },
  "D-03": {
    requirement: "Clarify entry points and labels between Daily Report (/bc-bao-cao-ngay) and Part B Construction Diary (/bien-ban-moi-han → Project diary).",
    note: "Awaiting confirmation: retain the two separate flows under plan sections 2 and 9.4 until the user confirms the entry workflow.",
  },
};

const labels: Record<string, string> = {
  "Không có ảnh UI trước thật": "No actual before-UI image",
  "Không có ảnh UI trước thật (baseline đã có sẵn)": "No actual before-UI image (baseline already existed)",
  "Không có ảnh UI trước thật (không sửa code)": "No actual before-UI image (no code change)",
  "Đạt (UI thật / fixture)": "Passed (real UI / fixture)",
  "Đạt theo mã / Chờ đối chiếu ảnh": "Passed source review / Image comparison pending",
  "Đạt theo mã & fixture / Chờ đối chiếu ảnh": "Passed source review & fixture / Image comparison pending",
  "Đạt theo mã & xem trước UI / Chờ xuất PDF thật": "Passed source review & UI preview / Actual PDF export pending",
  "Đạt theo mã (code review) / Chờ test UI danh sách tràn trang": "Passed source review / UI overflow-list test pending",
  "Đạt theo mã (code review) / Chờ test UI in ghép nhiều trang": "Passed source review / Combined multi-page UI print test pending",
  "Chờ xác nhận quy trình": "Workflow confirmation pending",
  "Ảnh UI thật": "Actual UI screenshot",
  "Ảnh UI thật - ca 1 trang": "Actual UI screenshot - single-page case",
  "Ảnh UI thật - ca 1 ngày": "Actual UI screenshot - single-day case",
  "Không có ảnh chụp UI trước khi sửa: Worker 3 xác nhận chưa chụp baseline UI trước thực tế và không có file ảnh gốc trong repo. Không dùng HTML mô phỏng giải thích code làm ảnh chứng minh UI trước.": "No screenshot of the UI before the change: Worker 3 confirmed no real before-UI baseline was captured and no original image exists in the repository. Simulated HTML explaining code is not used as evidence of the previous UI.",
  "B-01 & B-02 (Ảnh UI thật): Tiêu đề phần B, ngày 05/11 và thời tiết Mưa ☑, trung bình 28.3 °C (26/31/28°C)": "B-01 & B-02 (actual UI): Part B heading, November 5, Rain ☑, average 28.3°C (26/31/28°C)",
  "B-03, B-04, B-05 & D-01 (Ảnh UI thật): Nhân lực 4/3/12; mục 2.2 Thiết bị & Vật tư (giữ nguyên hậu tố '1 bộ' theo ảnh) đưa vào mảng chia dòng chung useWrapped + Rows": "B-03, B-04, B-05 & D-01 (actual UI): personnel 4/3/12; section 2.2 Equipment & Materials, retaining the '1 unit' suffix from the image, moved into the shared useWrapped + Rows array",
  "B-06 & B-07 (Ảnh UI thật): Mục 3.1 hiển thị mã FBW-0511260009 (dải ..0020 là dữ liệu app/fixture, không chứng minh phần ảnh khuất)": "B-06 & B-07 (actual UI): section 3.1 shows FBW-0511260009; the ..0020 range is application/fixture data, not evidence for the obscured image area",
  "BBNTCV cố định Nguyễn Minh Đức — Cán bộ kỹ thuật": "Work acceptance report fixes Nguyen Minh Duc — Technical Officer",
  "BBNT hoàn thành cố định Nguyễn Minh Đức — Cán bộ kỹ thuật": "Completion acceptance report fixes Nguyen Minh Duc — Technical Officer",
  "BBNT-GTUS hiển thị Nguyễn Minh Đức và chức vụ Cán bộ kỹ thuật": "Stress-release acceptance report shows Nguyen Minh Duc — Technical Officer",
  "RFI lẻ & hàng loạt (kể cả dữ liệu cũ) cố định Nguyễn Tất Đạt — Chỉ huy trưởng": "Individual & bulk RFIs, including legacy data, fix Nguyen Tat Dat — Site Manager",
  "Đủ 5 mẫu Thư báo cố định Nguyễn Tất Đạt — Chỉ huy trưởng": "All five notification letter templates fix Nguyen Tat Dat — Site Manager",
  "Tiêu đề cảnh báo": "Alert heading",
  "Quy tắc 250h / 275h / 656 mối": "250 h / 275 h / 656 weld rule",
  "Máy KCM-01 chạm mốc đỏ và thanh tiến độ": "KCM-01 reaches the red threshold, with a progress bar",
  "Nút Đổ dầu động cơ cho KCM-01": "Engine oil change button for KCM-01",
  "Máy KCM-02 sắp đến hạn và thanh tiến độ": "KCM-02 approaches its due threshold, with a progress bar",
  "Nút Đổ dầu động cơ cho KCM-02": "Engine oil change button for KCM-02",
  "Nhãn ĐỔ DẦU ĐC trên dòng lịch": "ENGINE OIL CHANGE label in the schedule row",
  "Số BBNTCV đổi sang 020-FBW/BBNTCV theo số PYC": "BBNTCV number changes to 020-FBW/BBNTCV based on the PYC number",
  "PYC số: 020-SA đối chiếu nguồn số": "PYC no. 020-SA: number source comparison",
};

export const ACCEPTANCE_LOG_PHRASES: Record<string, string> = { ...labels };
for (const entry of acceptanceLog) {
  for (const [key, english] of Object.entries(entries[entry.id] ?? {})) {
    const vietnamese = entry[key as keyof typeof entry];
    if (typeof vietnamese === "string") ACCEPTANCE_LOG_PHRASES[vietnamese] = english;
  }
  for (const row of entry.requirementRows ?? []) {
    for (const [key, english] of Object.entries(requirements[row.id] ?? {})) {
      const vietnamese = row[key as keyof typeof row];
      if (typeof vietnamese === "string") ACCEPTANCE_LOG_PHRASES[vietnamese] = english;
    }
    if (row.afterImageLabel) {
      ACCEPTANCE_LOG_PHRASES[row.afterImageLabel] = row.afterImageLabel.replace(
        /\(([^)]+)\)/g, (_, label: string) => `(${labels[label] ?? label})`,
      );
    }
  }
}
