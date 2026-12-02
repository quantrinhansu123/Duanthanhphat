import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const cache = new Map();
const context = { lang: "vi" };
function load(relative) {
  if (cache.has(relative)) return cache.get(relative);
  const exports = {};
  cache.set(relative, exports);
  const source = fs.readFileSync(new URL(`../src/i18n/${relative}`, import.meta.url), "utf8");
  let compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  if (relative === "LanguageProvider.tsx") compiled += "\nexports.translateTextNode = translateTextNode;";
  vm.runInNewContext(compiled, {
    exports,
    HTMLElement: class {},
    require: (name) => name === "react" ? { createContext: () => ({}), useContext: () => context }
      : name === "react/jsx-runtime" ? {}
      : name.startsWith("@/data/") ? load(`../data/${name.slice(7)}.ts`)
      : load(`${name.replace("./", "")}.${name === "./LanguageProvider" ? "tsx" : "ts"}`),
  });
  return exports;
}
const review = load("phrases.review.ts").REVIEW_PHRASES;
const { translate } = load("LanguageProvider.tsx");
const rows = JSON.parse(fs.readFileSync(new URL("./language-review-rows.json", import.meta.url), "utf8"));
assert.equal(rows.length, 1254);
for (const [vi, en] of Object.entries(review)) {
  assert.equal(translate(vi), en, vi);
  assert.equal(translate(en), en, `English must be stable: ${vi}`);
  assert.ok(!/xác nhận|định dạng|cần áp dụng|số thay đổi/.test(en), vi);
}
const cases = [
  ["  Chưa có thông báo.  ", "  No notifications yet.  "],
  ["Phát phiếu yêu cầu mới (12 mối)", "Issue new request (12 welds)"],
  ["Tiếp tục · 12 mối đã chọn", "Continue · 12 welds selected"],
  ["Đã chọn (25)", "Selected (25)"],
  ["50 dòng/page", "50 rows per page"],
  ["Trang 2 / 97", "Page 2 of 97"],
  ["Đang hiển thị 7/15 items", "Showing 7 of 15 items"],
  ["9 lần cấp · tổng đã đổ 3.150 L", "9 supply entries · total supplied: 3,150 L"],
  ["Chưa chọn kho: 99 bộ", "No warehouse selected: 99 units"],
  ["Bánh 9", "Wheel 9"],
  ["Người kiểm tra nhóm B", "Group B inspector"],
  ["Số lượng:", "Quantity:"],
  ["84,76%", "84.76%"],
  ["Date 02 month 12 years 2026", "December 2, 2026"],
  ["Ngày 03 tháng 12 năm 2026", "December 3, 2026"],
  ["Ảnh phụ tùng", "Spare part photo"],
  ["Thượng Hải (Shanghai)", "Shanghai"],
  ["PQ-FBW-02-12-26-0001", "PQ-FBW-02-12-26-0001"],
  ["Km18+430", "Km18+430"],
  ["18.43 km", "18.43 km"],
  ["1,202 h", "1,202 h"],
  ["Thời tiết buổi chiều", "Afternoon weather"],
  ["Chi tiết tối / nhiệt độ (°C)", "Evening details / temperature (°C)"],
  ["tổng đã đổ 3,150 L", "total supplied: 3,150 L"],
  ["Ứng suất chưa khai báo (MPa)", "Ứng suất chưa khai báo (MPa)"],
  ["Giám đốc chi nhánh - kỹ sư - Welder", "Branch Director - Engineer - Welder"],
  ["Site Manager - Ky Su - Welder", "Site Manager - Engineer - Welder"],
  ["TP kế hoạch - kỹ sư - Welder", "Head of Planning - Engineer - Welder"],
  ["dòng/trang", "rows per page"],
  ["4/5 gói đạt mốc", "4/5 packages reached the milestone"],
  ["1.555.000.000 VNĐ", "VND 1,555,000,000"],
];
for (const [vi, en] of cases) {
  assert.equal(translate(vi), en, vi);
  assert.equal(translate(en), en, `Stable output: ${en}`);
}
// This VM replaces React's useContext with the plain test context above.
const displayFormat = load("useDisplayFormat.ts").useDisplayFormat;
context.lang = "vi";
assert.equal(displayFormat().fmt(3010), "3.010");
assert.equal(displayFormat().pct(822, 1000), "82,2%");
context.lang = "en";
assert.equal(displayFormat().fmt(3010), "3,010");
assert.equal(displayFormat().pct(822, 1000), "82.2%");
assert.equal(displayFormat().fmt(84.76), "84.76");
assert.equal(displayFormat().pct(1, 0), "—");
const optionValues = new Map();
const option = {
  tagName: "OPTION", parentElement: null, textContent: "Có video",
  getAttribute: (key) => optionValues.get(key) ?? null,
  hasAttribute: (key) => optionValues.has(key),
  setAttribute: (key, value) => optionValues.set(key, value),
};
const optionText = { parentElement: option, nodeValue: "Có video" };
load("LanguageProvider.tsx").translateTextNode(optionText);
assert.equal(optionText.nodeValue, "Has video");
assert.equal(optionValues.get("value"), "Có video", "Keep original select/filter values");
optionValues.set("value", "custom-id");
optionText.nodeValue = "Có video";
load("LanguageProvider.tsx").translateTextNode(optionText);
assert.equal(optionValues.get("value"), "custom-id", "Never replace explicit IDs");
const sourceWorkbook = JSON.parse(fs.readFileSync(new URL("../src/features/lwr/data/tb10015.json", import.meta.url), "utf8"));
const climate = sourceWorkbook.sheets.find((sheet) => sheet.name === "Tra cứu").rows.filter((row) => row.number >= 120);
assert.equal(climate.length, 254);
for (const row of climate) {
  const name = row.cells.A;
  assert.notEqual(translate(name), name, `Climate name ${row.number}`);
  assert.ok(!load("deaccent.ts").hasVietnameseDiacritics(translate(name)), `International climate name ${row.number}`);
}
const { acceptanceLog } = load("../data/acceptanceLog.ts");
const { ACCEPTANCE_LOG_PHRASES } = load("acceptanceLog.en.ts");
for (const [vi, en] of Object.entries(ACCEPTANCE_LOG_PHRASES)) {
  assert.equal(translate(vi), en, `Audit evidence display: ${vi}`);
  assert.equal(translate(en), en, `Stable audit display: ${en}`);
}
for (const entry of acceptanceLog) {
  for (const key of ["item", "requirement", "solution", "before", "after"]) {
    assert.ok(ACCEPTANCE_LOG_PHRASES[entry[key]], `${entry.id}: ${key}`);
  }
  for (const row of entry.requirementRows ?? []) {
    for (const key of ["requirement", "note", "statusDetail", "beforeImageNote", "afterImageLabel"]) {
      assert.ok(ACCEPTANCE_LOG_PHRASES[row[key]], `${entry.id}/${row.id}: ${key}`);
    }
  }
}
const formulaText = { parentElement: { tagName: "CODE", parentElement: null }, nodeValue: "='Nhập liệu'!$D$28" };
load("LanguageProvider.tsx").translateTextNode(formulaText);
assert.equal(formulaText.nodeValue, "='Nhập liệu'!$D$28", "Never translate Excel formula references");
const demo = load("../lib/aiReportDemo.ts");
const viChars = load("deaccent.ts").hasVietnameseDiacritics;
for (const item of demo.AI_CONTRACT_MODULES) {
  for (const text of [item.title, ...item.details]) {
    assert.notEqual(translate(text), text, `AI module ${item.id}: ${text}`);
  }
}
for (const scenario of demo.COMPUTER_USE_SCENARIOS) {
  const labels = [scenario.badge, scenario.title, scenario.subtitle, scenario.appWindowTitle, ...scenario.summaryPoints,
    ...scenario.steps.flatMap((step) => [step.shortTitle, step.actionLog, step.cursorLabel])];
  for (const text of labels.filter(viChars)) assert.notEqual(translate(text), text, `AI scenario ${scenario.id}: ${text}`);
}
console.log(`${rows.length} review rows indexed; ${Object.keys(review).length} catalog keys, ${Object.keys(ACCEPTANCE_LOG_PHRASES).length} audit translations, ${climate.length} climate locations and ${cases.length} dynamic/identifier checks passed.`);
