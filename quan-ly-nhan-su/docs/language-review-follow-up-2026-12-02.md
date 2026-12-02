# Rà soát ngôn ngữ — vòng tiếp theo, 02/12/2026

## Kết quả

Đã giải quyết theo nguồn các mục **102, 913, 995, 996, 1038–1040, 1238**; bổ sung phần lớn nhãn/mô tả còn thiếu của **93**, nhưng chưa nhận nghiệm thu toàn bộ AI. **1047 vẫn thực sự cần xác nhận chuyên môn.** Không thay dữ liệu nghiệp vụ, workbook, cơ chế xác thực, trạng thái nghiệm thu hoặc thay đổi có sẵn ở `TrackMapCanvas.tsx`.

## Căn cứ và sửa đổi theo mục

| Dòng Excel | Căn cứ | Thực hiện |
| --- | --- | --- |
| 995 | `ErrorLibrary.tsx` khởi tạo/reset `sourceReference` bằng `Bổ sung vận hành`; `machineFaultsDb.ts:120` dùng cùng chuỗi làm nguồn mặc định khi lưu. Đây là giá trị mặc định có ngữ nghĩa rõ, không phải tên người/tên máy. | Hiển thị **Operational addition** trong ô mặc định ở chế độ Anh bằng `t`; state vẫn giữ `Bổ sung vận hành` nếu người dùng không sửa ô. Không sửa DB hay tự dịch nguồn do người dùng nhập khác. Kiểm tra form thật trong browser, không bấm lưu. |
| 996 | `JournalHistoryTable` trong `ErrorLibrary.tsx` có cột **CN**, ô tương ứng đọc `row.cong_nghe_han` (FBW/ATW). Từ điển cũ có `CN → Sun` dùng cho lịch, gây ra `SUN` ở screenshot. | Đổi nhãn **chỉ tại cột này** thành **Welding method** ở chế độ Anh; giữ CN tiếng Việt và giá trị FBW/ATW. Không đổi CN toàn cục. |
| 1038–1040 | `ROLE_PARTS` đã khai báo `giám đốc chi nhánh → Branch Director`, `tp kế hoạch → Head of Planning`, `kỹ sư → Engineer`; file rà soát yêu cầu ba chuỗi ghép với Welder. | Thêm đúng ba ánh xạ hiển thị, gồm dạng không dấu `Ky Su`. Không đổi chức danh/nội dung hồ sơ đã lưu. Test cả ba. |
| 1238 | Bảng nhật ký đã lưu trong `ConstructionDiary.tsx` có ba cột BCH/KT/**CN**, đọc lần lượt `row.diary.banChiHuy`, `canBoKyThuat`, `congNhan`. Vậy SUN ở ảnh là cùng lỗi CN → Sun, không phải dữ liệu hay một thuật ngữ mới. | Nhãn tại ba cột Anh: **SITE MANAGEMENT / TECHNICAL STAFF / WORKERS**. Không đổi giá trị nhân lực hoặc nhãn CN của lịch. |
| 913 | `features/lwr/data/tb10015.json`, sheet `Tra cứu`, dòng từ 120 có **254 địa danh khí hậu**. Một số tỉnh thiếu lặp phiên âm, nhưng có phiên âm ở dòng khác trong chính dataset. | Sinh ánh xạ toàn bộ 254 tên từ phiên âm nguồn; không đoán tên quốc tế. Kiểm tra đủ 254 bằng script. CWR ban đầu có `data-no-i18n=true` ở cả khối nên từ điển vòng đầu không đến được màn hình: đã bỏ chặn toàn khối, dịch chủ động nhãn/giá trị chuỗi trong `SheetView`, giữ nguyên tên sheet nội bộ và công thức, thêm tìm kiếm bằng cả tên gốc và tên Anh. |
| 102 | Nội dung nhật ký bằng chứng là nguồn tĩnh `data/acceptanceLog.ts`, gồm 4 đợt và 10 yêu cầu con của nhật ký thi công. | `i18n/acceptanceLog.en.ts` tạo **75 ánh xạ hiển thị** cho yêu cầu, xử lý, trước/sau, ghi chú, trạng thái mô tả và nhãn ảnh. Không sửa nguồn chứng cứ, đường dẫn, tọa độ ảnh, mã ID, ngày hoặc `pass/fail/pending`. Test đủ các trường của 4 đợt và 10 yêu cầu con. Giữ các giới hạn “chưa có ảnh trước”, “pending”, “fixture không chứng minh phần ảnh khuất” trong bản dịch. |
| 93 | Rà nguồn `ProductOverview`, 17 `AI_CONTRACT_MODULES`, kịch bản demo và các panel; browser phát hiện nhiều mô tả mới không có trong danh mục Excel. | Bổ sung `review-extra.json` cho giới thiệu, cảnh báo phạm vi, đủ chi tiết 17 module, mô tả/nhãn từng bước của 3 kịch bản, dashboard, đọc tệp, tạo hợp đồng và nhãn mẫu. Test đủ tiêu đề/chi tiết 17 module và nhãn/step của 3 kịch bản. Không tuyên bố các tính năng mô phỏng là đã triển khai. Chưa hoàn toàn dịch nội dung tài liệu/quote/input động hoặc tất cả nhánh trạng thái; xem giới hạn dưới. |
| 1047 | Không tìm được chuỗi nguồn hoặc tài liệu chuyên môn độc lập xác nhận “Bơm mở xi lanh đẩy…”; các nguồn chỉ có tên hệ xi lanh/kiểm tra rò rỉ, không xác nhận thao tác này. | **Không dịch phỏng đoán** thành “Pump open / pushing cylinder…”. Cần người phụ trách xác nhận nguyên văn có phải “bơm mỡ” hay thao tác khác, bộ phận cụ thể và tần suất. Không sửa lịch bảo trì hoặc ghi chú đã lưu. |

## Lỗi ngôn ngữ bổ sung được browser phát hiện

- Nhãn `10 dòng/trang` có thể bị từ điển cũ dịch thành `10 dòng/page` ở lượt đầu: thêm ánh xạ mảnh và quy tắc cả hai dạng, kiểm tra đầu ra ổn định.
- `reviewNumber` có thể chuyển số đã định dạng Anh trong chuỗi còn nhãn Việt lần nữa: giữ nguyên số dạng `3,150`/số thập phân Anh, chỉ đổi dạng phân cách Việt nhận diện được.
- Bỏ quy tắc tổng quát “mọi tiếng Việt (Latin) → Latin”: quy tắc đó có thể làm mất nhãn kỹ thuật, ví dụ `Ứng suất … (MPa)` chỉ còn MPa. Tên khí hậu nay dùng danh sách chính xác có nguồn; test bảo vệ nhãn chưa khai báo có đơn vị.
- CWR giữ nguyên công thức như `='Nhập liệu'!$D$28` trong `<code>` và giá trị của `<option>` theo tên sheet gốc, chỉ dịch nhãn nhìn thấy.
- Tìm kiếm hạng mục bàn giao, nhật ký bằng chứng và bảng CWR xét thêm bản dịch Anh, không chỉ nội dung Việt gốc.

## Bằng chứng kiểm thử thực tế

Ứng dụng `http://localhost:3010/` chuyển về `/login` và yêu cầu số điện thoại/mật khẩu; không có phiên đăng nhập trong Orca browser. Không lấy/hiện bí mật, tạo tài khoản, sửa proxy hoặc bỏ xác thực để vào ứng dụng.

Để kiểm tra render một cách trung thực, đã tạo **route fixture tạm** có hậu tố `.fixture`, render **chính các component ứng dụng**, cùng `LanguageProvider`, CSS và dữ liệu mẫu/props fixture. Đây không phải ảnh HTML giả hay kiểm thử luồng có xác thực. Route dùng lối file tĩnh sẵn có của proxy, **không đổi proxy**; không lưu record. Đã xóa route và file type Next sinh riêng cho route sau kiểm thử, dừng terminal dev của vòng này; build cuối chỉ còn 71 trang, không có route fixture.

| Màn hình/thao tác | Quan sát |
| --- | --- |
| Bàn giao | Đã đọc giao diện Việt, chuyển sang Anh bằng `setLang` của provider (có reload), đợi text Anh xuất hiện. Hiển thị 12 hạng mục và nhãn Anh; chọn `Handed over` bằng giá trị gốc `Đã bàn giao` cho đúng **5/12** kết quả. `<option>` giữ value tiếng Việt. Toàn văn nhật ký bằng chứng hiển thị Anh sau bản dịch 75 khóa; kiểm tra text còn Việt và sửa nhãn `Yêu cầu / Tiêu chí`. |
| AI giới thiệu | Đã chuyển **Anh → Việt → Anh**, đợi reload/render hoàn tất bằng `wait --text`, kiểm tra `documentElement.lang=en`, tiêu đề Anh và không còn đoạn `<p>` có dấu Việt trên trang giới thiệu ở trạng thái đã mở. |
| AI các panel | Đã mở All để rà chuỗi còn Việt, sau đó mở đọc tệp, dashboard và tạo hợp đồng. Nhãn/heading/hướng dẫn chính chuyển Anh; form giữ nội dung nhập mẫu Việt như thiết kế bảo toàn dữ liệu. Không import, xuất hợp đồng, gửi chatbot, lưu DB hoặc cấp quyền thư mục. |
| CWR | Sau sửa chặn dịch, mở Source workbook, chọn sheet gốc `Tra cứu`, tìm **Xinjiang**, được **22 dòng**; nhãn và dữ liệu tên hiển thị `Xinjiang – Urumqi`, cả tỉnh bị thiếu phiên âm lặp được giải đúng từ nguồn. Ô số 42.1, -41.5, 62.1 không thay. Ảnh chụp thật đã xem. CWR Project rails báo lỗi/tải lại khi không đủ truy cập dữ liệu; không coi đó là đã test thành công. |
| Thêm lỗi máy | Mở form thật, quan sát `Source / notes` có giá trị **Operational addition**; không bấm Add fault. Thư viện đọc được 28 lỗi; cột lịch sử phương pháp chỉ kiểm bằng nguồn vì chưa mở lịch sử có bản ghi. |
| Báo cáo ảnh | Render component `PhotoReportPrintSheet` với props fixture, xuất bằng `orca pdf` và đọc bằng pypdf. Anh: **December 2, 2026**; Việt: **Ngày 02 tháng 12 năm 2026**. Mỗi bản **1 trang A4** (~595 × 842 pt), nội dung/nhãn đúng; render trang PDF Anh ra ảnh và đã xem, không chồng chữ trong ca fixture. |

Lần xuất PDF đầu dùng mặc định Letter của Orca tạo 2 trang (trang 2 trống). Đã thử lại với CSS A4/margin 0 của fixture tương ứng quy tắc của parent `DailyWorkReportPrint` trong ứng dụng, ra 1 trang A4; **không sửa layout in ứng dụng để che kết quả**. Không coi đây là test báo cáo nhiều ảnh/nhiều ngày bằng dữ liệu vận hành.

Bằng chứng được lưu ở [language-review-evidence](language-review-evidence/README.md): ảnh CWR, form lỗi, form hợp đồng, hai PDF Việt/Anh và ảnh render PDF Anh.

## Kiểm thử mã cuối vòng

- **Đạt** `node scripts/test-language-review.mjs`: 1.254 dòng nguồn, **4.968 khóa/cách viết**, **75 bản dịch bằng chứng**, **254 tên khí hậu**, **31 ca chuỗi động/mã định danh**; thêm đủ chi tiết 17 module và nhãn/step 3 kịch bản, định dạng số, giữ giá trị option và không dịch công thức.
- **Đạt** `node node_modules/next/dist/bin/next build --webpack`: compile, TypeScript và **71 trang**. Lần đầu sau xóa fixture báo type Next dev còn tham chiếu route tạm; xóa đúng file type sinh từ fixture của vòng này rồi chạy lại đạt.
- **Đạt** ESLint trên toàn bộ TS/TSX/script đã sửa thêm trong vòng này: **0 lỗi, 0 cảnh báo**.
- **Đạt** `git diff --check`.

## Điều còn mở — không cần đoán hoặc sửa DB

1. **Cần người dùng/người phụ trách chuyên môn xác nhận:** duy nhất nội dung bảo trì dòng **1047** nêu trên. Không còn cần hỏi SUN là gì vì hai vị trí đã có căn cứ nguồn.
2. **93 chưa nghiệm thu toàn bộ:** một số nhãn trợ năng/nhánh trạng thái, quote pháp lý trong demo, nội dung hợp đồng sinh sẵn hoặc nhập/upload mới và ảnh minh họa SVG vẫn có thể còn tiếng Việt. Các input/textarea đang nhập không tự dịch. Không đồng nhất “dịch giao diện” với “tạo bản hợp đồng/pháp lý Anh chính thức”; file tải xuống từ generator hiện vẫn theo nội dung/mẫu nguồn.
3. Chưa kiểm thử phiên đăng nhập thật, dữ liệu dự án và vòng nhập–lưu–mở lại trên UI nghiệp vụ. Muốn kiểm tra phần đó cần phiên đăng nhập hợp lệ; không tự lấy tài khoản hoặc thay cơ chế bảo mật.
4. Chưa đối chiếu toàn bộ 1.254 mục, màn hình mobile, nội dung tràn nhiều trang và các kiểu bản in RFI/nghiệm thu. Các thay đổi đã được test mức component/nguồn nêu rõ, không tuyên bố nghiệm thu vận hành toàn hệ thống.
