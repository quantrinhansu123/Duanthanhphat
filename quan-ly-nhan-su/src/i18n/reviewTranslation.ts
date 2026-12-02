import { REVIEW_PHRASES } from "./phrases.review";

/** Only Vietnamese-formatted display quantities, never IDs, dates or inputs. */
export function reviewNumber(value: string): string {
  // A locale-aware component may already have formatted the counter in EN
  // while the surrounding source label remains Vietnamese.
  if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value)) return value;
  if (!value.includes(",") && !/^-?\d{1,3}(?:\.\d{3})+$/.test(value)) return value;
  return value.replace(/[.,]/g, (separator) => separator === "." ? "," : ".");
}

type Rule = [RegExp, (...values: string[]) => string];
const rules: Rule[] = [
  [/^Chỉ mối hàn sản xuất \(đã lọc (\d+) dự án\)$/, (n) => `Production welds only (${n} ${n === "1" ? "project" : "projects"} selected)`],
  [/^TB ([\d.,]+)\/(?:day|ngày)$/, (n) => `Avg. ${reviewNumber(n)} per day`],
  [/^Đã chọn \(([\d.]+)\)$/, (n) => `Selected (${reviewNumber(n)})`],
  [/^([\d.]+) mối đã chọn$/, (n) => `${reviewNumber(n)} welds selected`],
  [/^Phát phiếu yêu cầu mới \(([\d.]+) mối\)$/, (n) => `Issue new request (${reviewNumber(n)} welds)`],
  [/^In hàng loạt \(([\d.]+) phiếu\)$/, (n) => `Print in bulk (${reviewNumber(n)} requests)`],
  [/^Đánh dấu đã ký \(([\d.]+)\)$/, (n) => `Mark as signed (${reviewNumber(n)})`],
  [/^([\d.]+) dòng\/(?:page|trang)$/, (n) => `${reviewNumber(n)} rows per page`],
  [/^Trang ([\d.]+) \/ ([\d.]+)$/, (a, b) => `Page ${reviewNumber(a)} of ${reviewNumber(b)}`],
  [/^([\d.]+) dòng có mối hàn$/, (n) => `${reviewNumber(n)} rows containing welds`],
  [/^Đang hiển thị ([\d.]+)\/([\d.]+) (?:items|hạng mục)$/, (a, b) => `Showing ${reviewNumber(a)} of ${reviewNumber(b)} items`],
  [/^Chưa chọn kho: ([\d.]+) bộ$/, (n) => `No warehouse selected: ${reviewNumber(n)} units`],
  [/^Còn ([\d.]+) bộ chưa chọn kho lưu trữ\.$/, (n) => `${reviewNumber(n)} units have no assigned warehouse.`],
  [/^Đang gán vượt ([\d.]+) bộ; cần kiểm tra lại phân công dự án$/, (n) => `${reviewNumber(n)} units are overassigned; review project assignments.`],
  [/^([\d.]+) lần cấp$/, (n) => `${reviewNumber(n)} supply entries`],
  [/^([\d.]+) hợp đồng mẫu$/, (n) => `${reviewNumber(n)} sample contracts`],
  [/^Đã thanh toán ([\d.,]+)%$/, (n) => `${reviewNumber(n)}% paid`],
  [/^(\d+)\/(\d+) gói đạt mốc$/, (a, b) => `${a}/${b} packages reached the milestone`],
  [/^(\d+)\/(\d+) hợp đồng chốt$/, (a, b) => `${a}/${b} contracts finalized`],
  [/^tổng đã đổ ([\d.,]+) L$/, (n) => `total supplied: ${reviewNumber(n)} L`],
  [/^TỔNG ĐÃ ĐỔ ([\d.,]+) L$/, (n) => `TOTAL FUEL ADDED ${reviewNumber(n)} L`],
  [/^Bánh (\d+)$/, (n) => `Wheel ${n}`],
  [/^Người kiểm tra nhóm ([A-E])$/, (group) => `Group ${group} inspector`],
  [/^Thời tiết buổi (sáng|chiều|tối)$/, (period) => `${{ sáng: "Morning", chiều: "Afternoon", tối: "Evening" }[period]} weather`],
  [/^Chọn thời tiết buổi (sáng|chiều|tối)$/, (period) => `Select ${{ sáng: "morning", chiều: "afternoon", tối: "evening" }[period]} weather`],
  [/^Chi tiết (sáng|chiều|tối) \/ nhiệt độ \(°C\)$/, (period) => `${{ sáng: "Morning", chiều: "Afternoon", tối: "Evening" }[period]} details / temperature (°C)`],
  [/^HLV:\s*(.*)$/, (name) => `Trainer:${name ? ` ${name}` : ""}`],
  [/^Số lượng tại (.+)$/, (place) => `Quantity at ${REVIEW_PHRASES[place] ?? place}`],
  [/^(\d+) documents$/, (n) => `${n} ${n === "1" ? "document" : "documents"}`],
  [/^Date (\d{1,2}) month (\d{1,2}) years (\d{4})$/, (day, month, year) =>
    new Date(Number(year), Number(month) - 1, Number(day)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })],
  [/^Ngày (\d{1,2}) tháng (\d{1,2}) năm (\d{4})$/, (day, month, year) =>
    new Date(Number(year), Number(month) - 1, Number(day)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })],
];

/** Return undefined when this review has no rule; existing translations follow. */
export function translateReview(core: string): string | undefined {
  const exact = REVIEW_PHRASES[core];
  if (exact) return exact;
  const currency = core.match(/^([+-]?[\d.,]+) VNĐ$/);
  if (currency) return `VND ${reviewNumber(currency[1])}`;
  // Sample counts have rules as well, rather than only matching the screenshot.
  for (const [pattern, render] of rules) {
    const match = core.match(pattern);
    if (match) return render(...match.slice(1));
  }
  // Preserve decimal precision; don't guess whether plain "1.202" is an ID
  // or an English decimal. Locale-aware components format standalone numbers.
  const quantity = core.match(/^(-?[\d.]+(?:,\d+)?)\s*(%|h|L)$/);
  if (quantity && quantity[1].includes(",") && !/^-?\d+,\d{3}$/.test(quantity[1])) {
    return `${reviewNumber(quantity[1])}${quantity[2] === "%" ? "" : " "}${quantity[2]}`;
  }
  return undefined;
}
