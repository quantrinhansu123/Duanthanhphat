# Rà soát ngôn ngữ Việt–Anh — 02/12/2026

> **Cập nhật sau kiểm thử trình duyệt:** xem [báo cáo tiếp tục](language-review-follow-up-2026-12-02.md). Các mục 102, 913, 995, 996, 1038–1040 và 1238 đã có xử lý/bằng chứng mới; bảng “còn vướng” bên dưới là trạng thái của vòng đầu, không phải kết luận cuối.

## Nguồn và phạm vi

- Đọc toàn bộ sheet **Rà soát English**, dòng Excel **4–1257**, gồm **1.254 mục** của `../Rà soát Thành Phát ( chưa xong ).xlsx` bằng `openpyxl`, ở cả chế độ công thức và giá trị cache. Không ghi lại hoặc thay đổi bảng tính.
- Chỉ thay lớp hiển thị/ngôn ngữ trong `quan-ly-nhan-su`. Không cập nhật DB, migration, hồ sơ, nhật ký hay dữ liệu nghiệp vụ. Không sửa thay đổi sẵn có tại `src/features/lwr/components/track/TrackMapCanvas.tsx`.
- Danh sách từng mục, vị trí và số dòng Excel: `scripts/language-review-rows.json`. Đây là danh mục yêu cầu, **không phải bằng chứng đã nghiệm thu từng màn hình**.

## Đã sửa

| Nhóm | Thay đổi |
| --- | --- |
| Từ điển dùng chung | `src/i18n/phrases.review.ts`: 3.153 khóa/cách viết và mảnh nhãn, sinh từ các đề xuất trong Excel và bổ sung các nội dung mẫu bàn giao. Các bản dịch rà soát ưu tiên hơn từ điển cũ. |
| Truy vết | `scripts/import-language-review.py`: đọc workbook, bỏ ghi chú biên tập khỏi tiếng Anh, tách nhãn ghép, không dịch nhầm ký hiệu công thức A/B/C hoặc số thành nhãn. Có thể chạy lại để tái tạo danh mục. |
| Các nhóm màn hình trong Excel | Bổ sung nhãn, tiêu đề, nút, hướng dẫn, tooltip, aria-label, placeholder, trạng thái và tên danh mục mẫu cho Dashboard; máy/nhiên liệu/kho; đào tạo/chứng chỉ; nhật ký/mối lỗi/RFI/nghiệm thu; LWR/CWR và các nhãn workbook nguồn; dự án; tài liệu; AI; bàn giao; cấu hình/tài khoản. Từ điển áp dụng cho nội dung DOM qua cơ chế dịch hiện có, không sửa dữ liệu gốc. |
| Chuỗi có số động | `reviewTranslation.ts`: số mục được chọn, số phiếu in/phát, phân trang, số bộ chưa gán kho, lịch sử nhiên liệu, bánh xe, nhóm người kiểm tra, thời tiết, số ít `1 document`, ngày tháng và địa danh có phiên âm Latin. Không chỉ dịch đúng các số mẫu trong ảnh. |
| Số English (US) | `useDisplayFormat.ts` và các component `YearlyWeldReport`, `QualityReportDashboard`, `TrainingList`, `ProjectManagement`, `FuelHistoryList`, `MachineAssignmentList`: chuyển dấu phân cách hàng nghìn/thập phân theo lựa chọn ngôn ngữ; giữ nguyên phép tính và dữ liệu nhập/lưu. |
| Báo cáo ảnh | `PhotoReportPrintSheet.tsx`: chế độ Anh hiển thị ngày đầy đủ, ví dụ `December 2, 2026`, thay câu ghép `Date … month … years …`. |
| Nhật ký dự án | `ConstructionDiary.tsx`: ghép nguyên nhãn thời tiết/chi tiết nhiệt độ để tránh dịch từng mảnh thành câu Việt–Anh lẫn lộn. |
| Bàn giao | Dịch 12 hạng mục mẫu và mô tả; `DeploymentHandoverList.tsx` hiển thị `Showing … of …`; dịch đúng cảnh báo dữ liệu mẫu, không biến thành dữ liệu đã nghiệm thu. |
| Ký hiệu GA | `StructureManager.tsx`: cột tên Anh thiếu dữ liệu của mã GA hiển thị dự phòng `Station`; không tự ghi DB. |
| Bảo toàn giá trị bộ lọc | `LanguageProvider.tsx`: khi dịch `<option>` không có thuộc tính `value`, giữ giá trị tiếng Việt ban đầu. Tránh chọn nhãn Anh làm hỏng so khớp trạng thái/bộ lọc. Giá trị ID đã khai báo không bị sửa. |

Những chuỗi trùng trong workbook có đề xuất khác nhau dùng đề xuất ở dòng sau làm mặc định; riêng `Hạng mục` dùng **Work item** làm nhãn chung, không áp nhãn **Module** của cửa sổ AI cho mọi bảng nghiệp vụ. Đây chỉ là lựa chọn cách diễn đạt, không đổi ý nghĩa trạng thái.

## Kiểm thử

- **Đạt:** `node scripts/test-language-review.mjs`: kiểm tra 1.254 dòng nguồn được lập chỉ mục; tất cả 3.153 khóa dịch và tính ổn định khi quét lại tiếng Anh; 23 ca chuỗi động/mã định danh; định dạng Việt/Anh và giữ giá trị `<option>`.
- **Đạt:** `node node_modules/typescript/bin/tsc --noEmit --incremental false`.
- **Đạt:** `node node_modules/next/dist/bin/next build --webpack`, bao gồm TypeScript và tạo **71 trang**.
- **Đạt:** ESLint trên toàn bộ file TypeScript/TSX/script kiểm thử đã sửa: **0 lỗi**, 3 cảnh báo ở nội dung cũ (`<img>` trong báo cáo ảnh; biến `ProjectWorkTab` và `loading` không dùng trong quản lý dự án).
- **Đạt:** `node scripts/test-lunch-break.mjs`.
- **Chưa chạy được đến assertions:** `test-overview-report.mjs` lỗi harness `progressForecast is not defined`; `test-weld-acceptance.mjs` lỗi harness VM `require is not defined`. Các script và nguồn nghiệp vụ mà chúng trích xuất (`OverviewDashboard.tsx`, `weldAcceptance.ts`) không được sửa trong nhiệm vụ này. Không sửa bộ kiểm thử/nghiệp vụ ngoài phạm vi ngôn ngữ.
- **Chưa thực hiện:** kiểm thử tương tác bằng trình duyệt, đăng nhập dữ liệu thật, chuyển qua lại Việt/Anh trên toàn bộ màn hình và đối chiếu bản in/PDF thực tế. Build/test từ điển không thay thế các bước này.

## Các điểm cần xác nhận và giới hạn còn lại

Số dòng dưới đây là **số dòng Excel**, không phải cột STT:

| Dòng | Còn vướng |
| --- | --- |
| 995 | `Bổ sung vận hành`: file yêu cầu xác nhận phạm vi dịch dữ liệu. Chưa tự bổ sung bản dịch mới cho nội dung này. |
| 996 | `SUN` trong bảng lịch sử ATW: cần xác nhận tên cột thực sự là phương pháp hàn; không đổi `SUN` toàn hệ thống thành `Welding method`. |
| 1038–1040 | Chức danh ghép trong hồ sơ: file yêu cầu xác nhận phạm vi dịch dữ liệu hồ sơ. Không tự viết đè tên/chức danh đã lưu; các quy tắc chức danh cũ của ứng dụng vẫn giữ nguyên. |
| 1047 | `Bơm mở xi lanh đẩy…`: chưa rõ nghĩa chuyên môn; không áp bản dịch phỏng đoán `Pump open / pushing cylinder…`. |
| 1238 | `BCH / KT / SUN`: cần xác nhận `SUN` có thật sự là số công nhân; không thay nhãn toàn cục khi chưa rõ. |
| 93 | Yêu cầu tổng quát “dịch toàn bộ 5 tab AI”: đã nhập các bản dịch cụ thể trong workbook, nhưng chưa có kiểm chứng UI tất cả nội dung động, câu trả lời/tài liệu do người dùng đưa vào hoặc tệp xuất. |
| 102 | Yêu cầu tổng quát dịch mô tả/nhật ký bàn giao: đã dịch toàn bộ 12 hạng mục mẫu và nhãn; các đoạn bằng chứng lịch sử dài trong `data/acceptanceLog.ts` chưa được dịch đầy đủ. Không thay đổi nội dung bằng chứng gốc. |
| 913 | Yêu cầu tên quốc tế toàn bảng khí hậu: đã dịch các tên được nêu và thêm quy tắc lấy phiên âm Latin trong ngoặc; địa danh không có phiên âm/không được liệt kê cần rà thêm bằng UI. |

Các trường người dùng đang nhập (`input`, `textarea`, nội dung chỉnh sửa) giữ nguyên dữ liệu, không tự biến thành tiếng Anh để tránh ghi nhầm bản dịch vào DB. Ảnh chụp, PDF/tài liệu nhúng và nội dung ngoài DOM không được cơ chế dịch giao diện tự dịch. Những số hiển thị ngoài các component định dạng đã sửa vẫn cần đối chiếu riêng; không áp thay dấu hàng loạt có thể làm sai mã mối, lý trình, số điều khoản hoặc giá trị kỹ thuật vốn đã dùng dấu chấm.

**Kết luận:** đã triển khai danh mục dịch và các sửa ngôn ngữ/định dạng nêu trên, build và kiểm thử phạm vi đã đạt; chưa tuyên bố nghiệm thu đủ 1.254 mục trên giao diện thật.
