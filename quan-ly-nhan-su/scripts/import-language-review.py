"""Read (never save) the review workbook and generate its UI translation catalog."""
import json
import re
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / "Rà soát Thành Phát ( chưa xong ).xlsx"
# Instructions are not literal phrases. CN/SUN abbreviations are handled only
# at their proven component locations; the maintenance wording remains unclear.
DEFERRED = {93, 102, 913, 996, 1047, 1238}
workbook = openpyxl.load_workbook(SOURCE, data_only=False)
cached = openpyxl.load_workbook(SOURCE, data_only=True)
phrases = {}
rows = []
for sheet in workbook:
    for cells in list(sheet)[3:]:
        number, menu, location, vi, en = [c.value for c in cells[:5]]
        if not vi or not en:
            continue
        row = cells[0].row
        # Parentheses below are reviewer notes, not part of the English UI.
        en = re.sub(r"\s+\((?:định dạng|cần áp dụng|áp dụng|số thay đổi|đề xuất|xác nhận)[^)]*\)", "", str(en))
        rows.append({"row": row, "menu": menu, "location": location,
                     "vi": vi, "en": en, "deferred": row in DEFERRED})
        if row in DEFERRED:
            continue
        phrases[str(vi).strip()] = en.strip()
        if menu == "AI Report" and "Bản đồ 17 module" in str(location):
            title = re.fullmatch(r"(.+?) \([A-Za-z][^)]*\)", str(vi))
            if title:
                phrases[title[1]] = en.strip()
        # JSX inserts counters as separate Text nodes. Keep the adjacent label
        # fragments too; only known display-count examples, never engineering
        # formulas, equipment IDs or standard clause numbers.
        if row in {5, 131, 136, 335, 377, 431, 496, 715, 985, 989,
                   1026, 1033, 1035, 1147, 1193, 1194, 1246}:
            left = re.split(r"\d[\d.,]*", str(vi))
            right = re.split(r"\d[\d.,]*", en)
            if len(left) == len(right):
                for a, b in zip(left, right):
                    if a.strip() and b.strip() and re.search(r"[^\x00-\x7f]", a):
                        phrases.setdefault(a.strip(), b.strip())
        # The review sometimes groups independent labels/options in one cell.
        for separator in (" / ", "; ", " · ", " … "):
            left, right = str(vi).split(separator), en.split(separator)
            if len(left) > 1 and len(left) == len(right):
                for a, b in zip(left, right):
                    # Never turn an isolated formula symbol (A/B/C, I_x, ...)
                    # or number into a label from a grouped screenshot cell.
                    if re.search(r"[^\x00-\x7f]", a):
                        phrases[a.strip()] = b.strip()

# Some review cells quote an already partially translated screen. Include the
# original Vietnamese labels too, so the first translation pass is correct.
for vi, en in list(phrases.items()):
    original = vi.replace("Photo of ", "Ảnh ").replace("View trước ", "Xem trước ")
    original = original.replace("Collapse cửa sổ", "Thu gọn cửa sổ")
    phrases.setdefault(original, en)

# Climate names are reference data, not arbitrary "Vietnamese (English)" text.
# Read all 254 names, including rows whose province omits a repeated romanization.
# Resolve that province only from another row in the same source dataset.
reference = json.loads((ROOT / "src/features/lwr/data/tb10015.json").read_text(encoding="utf-8"))
climate = [r["cells"]["A"] for s in reference["sheets"] if s["name"] == "Tra cứu"
           for r in s["rows"] if r["number"] >= 120]
places = {}
for name in climate:
    for part in name.split(" – "):
        match = re.fullmatch(r"(.+?) \(([^)]+)\)", part)
        if match:
            places.setdefault(match[1], match[2])
            phrases[part] = match[2]
for name in climate:
    parts = []
    for part in name.split(" – "):
        match = re.fullmatch(r"(.+?) \(([^)]+)\)", part)
        if match:
            parts.append(match[2])
        elif part in places:
            parts.append(places[part])
        else:
            raise ValueError(f"No source romanization for climate location: {part}")
    phrases[name] = " – ".join(parts)

phrases.update(json.loads((ROOT / "src/i18n/review-extra.json").read_text(encoding="utf-8")))

# Exact case variants cover headings styled in source rather than via CSS.
phrases["Hạng mục"] = "Work item"
phrases.update({
    "Thời tiết buổi sáng": "Morning weather",
    "chiều": "Afternoon",
    "tối": "Evening",
    "Dữ liệu mẫu tĩnh — chưa lưu xác nhận nghiệm thu.": "Static sample data — acceptance confirmations are not saved.",
    "UAT – Quản lý nhân sự": "UAT – Personnel management",
    "Kiểm thử hồ sơ nhân sự, thợ hàn, lọc và tìm kiếm": "Test personnel and welder profiles, filtering and search",
    "UAT – Đào tạo & chứng chỉ": "UAT – Training & certificates",
    "Kiểm thử khóa đào tạo, quản lý chứng chỉ, tra cứu lịch sử": "Test training courses, certificate management and history lookup",
    "UAT – Quản lý máy móc": "UAT – Equipment management",
    "Kiểm thử danh sách máy, khay hàn, lịch bảo trì, phân công máy": "Test the machine list, welding trays, maintenance schedules and machine assignments",
    "UAT – Báo cáo & thống kê": "UAT – Reports & statistics",
    "Kiểm thử báo cáo tổng quan, sản lượng, chất lượng, máy móc, nhân sự": "Test overview, output, quality, equipment and personnel reports",
    "Triển khai server": "Server deployment",
    "Cài đặt Next.js, Supabase, cấu hình domain và SSL production": "Install Next.js and Supabase; configure the production domain and SSL",
    "Hướng dẫn sử dụng – Admin": "User guide – Administrator",
    "Video hướng dẫn quản trị hệ thống, phân quyền, cấu hình danh mục": "Video guide to system administration, permissions and catalogue configuration",
    "Hướng dẫn sử dụng – Thợ hàn": "User guide – Welder",
    "Video hướng dẫn tra cứu lịch sử hàn, chứng chỉ và phân công ca": "Video guide to welding history, certificates and shift assignments",
    "Bàn giao phiên bản 1.0": "Version 1.0 handover",
    "Biên bản nghiệm thu, tài liệu kỹ thuật và bàn giao source code": "Acceptance report, technical documentation and source code handover",
    "UAT – Quản lý hàn ray LWR": "UAT – LWR rail welding management",
    "Kiểm thử sơ đồ ray hàn dài, giải tỏa ứng suất và công thức TB10015": "Test the long welded rail layout, stress release and TB10015 formulas",
    "UAT – Quản lý chất lượng & NDT": "UAT – Quality management & NDT",
    "Kiểm thử biên bản nghiệm thu BBNTCV, phát phiếu RFI và thư viện lỗi": "Test work acceptance reports, RFI issuance and the defect library",
    "UAT – Quản lý dự án & Tọa độ": "UAT – Project & coordinate management",
    "Kiểm thử chuỗi đứt lý trình, tọa độ mối hàn tuyến thượng/tuyến hạ": "Test chainage discontinuities and weld coordinates on up and down lines",
    "Hướng dẫn sử dụng – Giám sát": "User guide – Supervisor",
    "Tài liệu hướng dẫn nghiệm thu mối hàn và ký duyệt biên bản": "Guide to weld inspection and report approval",
})
for vi, en in list(phrases.items()):
    phrases.setdefault(vi.upper(), en.upper())
    if vi:
        phrases.setdefault(vi[0].upper() + vi[1:], en)

target = ROOT / "src/i18n/phrases.review.ts"
target.write_text(
    "// Generated by scripts/import-language-review.py; do not edit by hand.\n"
    "// Source workbook is read-only. Later review rows resolve duplicate wording.\n"
    "export const REVIEW_PHRASES: Record<string, string> = "
    + json.dumps(phrases, ensure_ascii=False, indent=2) + ";\n",
    encoding="utf-8",
)
(ROOT / "scripts/language-review-rows.json").write_text(
    json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"{len(rows)} review rows; {len(phrases)} phrases/label variants; "
      f"{sum(r['deferred'] for r in rows)} deferred rows")
