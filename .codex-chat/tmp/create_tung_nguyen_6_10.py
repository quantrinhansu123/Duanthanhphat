from docx import Document
from docx.shared import Pt, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

out = r"D:\Duanthanhphat\Tri thức\20. Hồ sơ phục vụ AI_QS-20261110T151815Z-1-001\20. Hồ sơ phục vụ AI_QS\Tổng hợp HĐ với bên B\I. CÔNG TRÌNH MỄ SỞ\1. Tùng Nguyên\HĐ Tùng Nguyên - trang 6-10.docx"
pages = [
[
"c) Bên B sẽ, nếu được Bên A yêu cầu, trong vòng 7 ngày sau khi nhận được yêu cầu trên sẽ trình lên Bên A để được phê duyệt về chi tiết kế hoạch tiến độ xây dựng về nhân công, hoạt động xây dựng và trình tự các hoạt động cần thiết để hoàn thành công việc trên. Bên B sẽ phải sửa đổi tiến độ nếu Bên A yêu cầu;",
"d) Bên B phải huy động máy móc, trang thiết bị, nguyên vật liệu, nhân công đầy đủ để thực hiện công việc theo yêu cầu của Bên A trong thời gian quy định. Bên B phải thực hiện công việc của Hợp đồng đúng thời gian và phương thức như vậy để Bên A có thể hoàn thành công việc trong hợp đồng thầu chính;",
"e) Trong trường hợp Bên B chậm tiến độ, Bên B bằng những biện pháp bổ sung phải thực hiện công việc kể cả ngoài giờ để đảm bảo tuân theo tiến độ của Bên A. Trong trường hợp Bên B không hoàn thành công việc theo như tiến độ khiến Bên A phải chịu trách nhiệm cho những thiệt hại do chậm trễ đó, Bên B sẽ phải chịu trách nhiệm hoàn trả tất cả thiệt hại do sự chậm trễ đó cho Bên A;",
"f) Nếu đối với Bên A vào bất cứ thời điểm nào mà tiến độ thực tế của công việc Hợp đồng không còn phù hợp với tiến độ đã được phê duyệt, thì Bên A sẽ có quyền yêu cầu Bên B lập bản tiến độ sửa đổi cho biết các sửa đổi cần thiết đối với bản tiến độ gốc nhằm đảm bảo hoàn thành công việc bên B;",
"g) Bên B sẽ chuẩn bị và được sự chấp thuận theo những yêu cầu của Hợp đồng này đối với tất cả biện pháp thi công, bản vẽ thi công, bản vẽ chi tiết, mẫu và những thứ cần thiết khác để thực hiện công việc theo đúng tiến độ;",
"h) Thời gian hoàn thành bàn giao: Theo quy định tại Hợp đồng này và Tiến độ đã hai Bên thống nhất.",
"7.2. Tiến độ thực hiện",
"a) Việc chấp thuận tiến độ thi công chi tiết của Bên A sẽ không thay thế hoặc làm giảm bất kỳ nghĩa vụ nào của Bên B theo Hợp đồng. Tiến độ thi công chi tiết do Bên B lập được Bên A thống nhất là cơ sở pháp lý trong quá trình thi công, nghiệm thu bàn giao Hạng mục công trình, là cơ sở tính thời gian chậm tiến độ trong quá trình thi công.",
"b) Trường hợp bổ sung khối lượng công việc của Hợp đồng, Bên B phải đưa khối lượng công việc được bổ sung vào Biểu tiến độ thi công chi tiết.",
"7.3. Hậu quả của việc chậm tiến độ thực hiện",
"a) Trường hợp Bên B kéo dài thời gian thi công hơn thời gian đã quy định nêu trên và trong tiến độ đã được Bên A thống nhất mà không được sự chấp thuận bằng văn bản của Bên A thì coi như vi phạm tiến độ thực hiện Hợp đồng và phải chịu phạt theo các quy định về phạt vi phạm tiến độ trong Hợp đồng. Ngoài ra, Bên B còn phải bồi thường toàn bộ các chi phí mà Bên A bị thiệt hại và bị Chủ đầu tư phạt chậm tiến độ do việc chậm tiến độ của Bên B gây ra.",
"b) Trường hợp tiến độ thi công bị chậm trễ hoặc có nguy cơ bị chậm trễ, Bên B phải ngay lập tức có các biện pháp hiệu quả để khắc phục sự chậm trễ như huy động thêm máy và thiết bị thi công, nhân lực, vật tư và/hoặc tăng ca, … để đảm bảo tiến độ thi công được duyệt bằng chi phí của Bên B.",
"c) Trong vòng 07 ngày kể từ ngày Bên A gửi thông báo bằng văn bản và/hoặc biên bản cuộc họp cho Bên B về sự chậm trễ đó mà Bên B không có biện pháp khắc phục có hiệu quả hoặc cố tình không đẩy nhanh tiến độ thi công, thì Bên A có quyền đơn phương chấm dứt toàn bộ phần việc chậm trễ đó để tự thực hiện hoặc thuê đơn vị khác thực hiện. Chi phí để Bên A tự thực hiện hoặc thuê đơn vị khác thực hiện cho phần việc chậm trễ nêu trên sẽ trừ vào giá trị thanh toán cho Bên B.",
"Điều 8. BẢO HIỂM VÀ BẢO HÀNH"
],
[
"8.1. Bảo hiểm:",
"a) Chủ đầu tư đã mua bảo hiểm Công trình. Khi có tổn thất, thiệt hại xảy ra đối với Công trình, mà tổn thất, thiệt hại đó thuộc phạm vi công việc của Bên B thì Bên B phải thực hiện các thủ tục cần thiết theo quy định của hợp đồng cung cấp dịch vụ bảo hiểm Công trình và đơn vị cung cấp dịch vụ bảo hiểm Công trình để được bồi thường. Bên B sẽ phải hoàn toàn chịu trách nhiệm không thực hiện những thủ tục trên.",
"b) Bên B phải mua bảo hiểm đối với thiết bị; bảo hiểm đối với người lao động thi công trên Công trường; bảo hiểm trách nhiệm dân sự đối với bên thứ ba đối với phần công việc do Bên B thực hiện theo Hợp đồng này.",
"c) Bên B phải chịu chi trả bất cứ khoản giá trị hay phải chịu các tổn thất chưa có bảo hiểm (do Bên B không mua bảo hiểm) hoặc các khoản chưa được bồi thường (do giới hạn trách nhiệm, loại trừ, miễn thường hay vượt mức) theo quy định của các hợp đồng cung cấp dịch vụ bảo hiểm.",
"8.2. Bảo hành:",
"a) Thời hạn bảo hành: 24 tháng kể từ ngày thi công đổ bê tông hoàn thành cọc cuối cùng được Bên A chấp thuận nghiệm thu.",
"b) Tiền giữ lại bảo hành và giữ lại chờ quyết toán: 10% giá trị của Hợp đồng được chấp thuận (giữ lại bảo hành 2%, giữ lại chờ quyết toán 8%).",
"c) Trách nhiệm bảo hành:",
"(i) Trong thời gian bảo hành, nếu sai sót, khiếm khuyết, hư hỏng, sự cố xảy ra do lỗi của Bên B, Bên B phải tiến hành sửa chữa, khắc phục sự cố theo yêu cầu của Bên A, chịu mọi chi phí liên quan. Trong vòng 14 ngày kể từ khi có yêu cầu sửa chữa, khắc phục sự cố của Bên A, nếu Bên B không triển khai công việc theo yêu cầu, Bên A sẽ tự thực hiện hoặc thuê một đơn vị khác để khắc phục sự cố đó lỗi của Bên B; Chi phí sửa chữa, khắc phục sự cố này được Bên A quyết định trừ vào giá trị Hợp đồng.",
"(ii) Khi kết thúc thời gian bảo hành, Bên B lập báo cáo hoàn thành công tác bảo hành gửi Bên A để được xác nhận hoàn thành bảo hành Hạng mục công trình.",
"d) Bên B sẽ được hoàn trả 2% giá trị bảo hành sau khi kết thúc thời hạn bảo hành và được Bên A xác nhận đã hoàn thành công việc bảo hành. Trường hợp, Bên A được Chủ đầu tư chấp thuận thanh toán trả tiền giữ lại cho bảo hành thì Bên A sẽ thanh toán cho Bên B tiền bảo hành sau khi Bên B phải nộp cho Bên A bảo lãnh để thực hiện nghĩa vụ bảo hành công trình.",
"Điều 9. GIÁ HỢP ĐỒNG",
"9.1. Hình thức giá Hợp đồng: Hợp đồng theo đơn giá cố định",
"9.2. Tính đầy đủ của giá Hợp đồng:",
"Trước khi ký Hợp đồng này, Bên B xem như đã có được tất cả các thông tin, số liệu, tài liệu cần thiết về thiết kế cơ sở, bản vẽ thi công, mặt bằng, điều kiện và biện pháp thi công xây dựng Hạng mục công trình và các thông tin, số liệu, tài liệu khác có liên quan; khảo sát hiện trường Hạng mục công trình; bằng năng lực và kinh nghiệm của mình đã xét tới toàn bộ các vấn đề có thể ảnh hưởng đến biện pháp thi công, tiến độ thực hiện Hợp đồng, giá Hợp đồng, trách nhiệm của Bên B, và chi phí cho các yếu tố này đã được Bên B tính đầy đủ trong giá Hợp đồng.",
"9.3. Giá hợp đồng:",
"a) Giá hợp đồng (tạm tính): 28.029.456.000 đồng",
"(Bằng chữ: Hai mươi tám tỷ, không trăm hai mươi chín triệu, bốn trăm năm mươi sáu ngàn đồng./.)"
],
[
"Chi tiết xem Biểu 01[Chi tiết giá hợp đồng] đính kèm Hợp đồng.",
"Khối lượng công việc được nêu trong Biểu giá Hợp đồng được coi là những khối lượng tạm tính và sẽ được điều chỉnh khối lượng thực tế và đúng của công việc mà Bên B phải thực hiện. Việc thanh toán được thực hiện trên cơ sở khối lượng thực tế hoàn thành (kể cả khối lượng tăng hoặc giảm, nếu có) được nghiệm thu hợp lệ theo đúng quy định của Hợp đồng.",
"b) Giá Hợp đồng đã bao gồm:",
"(1) Thuế giá trị gia tăng theo quy định hiện hành (8%), các khoản thuế, phí khác có liên quan;",
"(2) Toàn bộ các chi phí cần thiết để đáp ứng công tác thi công cọc khoan nhồi trụ MS-P1, MS-P2 và MS-P3, trừ các loại vật liệu do Bên A cấp được quy định tại Điều 15, Khoản 15.1 của hợp đồng này. Các chi phí bao gồm nhưng không giới hạn bởi các chi phí: Chi phí bảo hiểm, khoản doanh nghiệp, tài chính, lợi nhuận; Chi phí điều hành sản xuất tại công trường, Chi phí điện nước tiêu thụ hàng tháng; Chi phí xây dựng nhà tạm để ở và điều hành thi công tại hiện trường; Chi phí xây dựng công trình tạm, phụ trợ phục vụ thi công của Bên B; Chi phí huy động và giải thể; Chi phí an toàn lao động, bảo vệ môi trường cho người lao động trên công trường và môi trường xung quanh; Chi phí hoàn trả hạ tầng kỹ thuật (nếu có); Chi phí bơm nước, vét bùn, Chi phí thực hiện thí nghiệm, kiểm định chất lượng vật liệu do Bên cung cấp thuộc trách nhiệm của Bên B (bentonite,...); Chi phí duy tu mặt bằng, đường công vụ trong phạm vi của Bên B; Chi phí bảo hành; Chi phí bảo vệ tối ưu rò rỉ có thể xảy ra trong quá trình thực hiện Hợp đồng; Chi phí thực hiện các trách nhiệm của Bên B,… và các chi phí liên quan đến biện pháp thi công của Bên B để hoàn thành trọn vẹn nội dung công việc của Hợp đồng này, trừ các khoản chi phí được nêu tại điểm Khoản 9.3 Điều này.",
"c) Giá Hợp đồng không bao gồm: Chi phí khảo sát, thiết kế bản vẽ thi công; Chi phí trắc đạc, hồ sơ chất lượng cọc; Chi phí thanh thải đất thải khoan; Chi phí duy trì và đảm bảo giao thông thủy; Chi phí chủ đường công vụ, san lấp làm mặt bằng bãi gia công cốt thép theo yêu cầu của dự án; Chi phí quan trắc, Chi phí thí nghiệm, kiểm tra chất lượng vật liệu thép, bê tông, ống Sonic; Chi phí thí nghiệm cọc khoan nhồi, O-cell; Chi phí vật liệu do Bên A cấp cho Bên B theo Điều 14, Khoản 14.1 của hợp đồng này. Các chi phí này do Bên A chịu.",
"d) Bên B sẽ chịu trách nhiệm chi trả các chi phí liên quan đến việc vượt hao hụt vật liệu cho phép được quy định trong Biểu 3 của Hợp đồng.",
"Điều 10. THANH TOÁN HỢP ĐỒNG",
"10.1. Hình thức thanh toán: Thanh toán bằng chuyển khoản.",
"10.2. Đồng tiền thanh toán: Đồng tiền Việt Nam (VND).",
"10.3. Phương thức thanh toán:",
"10.3.1. Tạm ứng:",
"a) Tạm ứng Hợp đồng",
"- Trong vòng 07 ngày làm việc, Bên A tạm ứng cho Bên B 10% giá trị Hợp đồng ngay sau khi ký Hợp đồng; 10% còn lại sau khi Bên A đã nhận được tiền tạm ứng từ Chủ đầu tư và Bên A nhận được các hồ sơ sau:",
"(i) Công văn đề nghị tạm ứng kèm theo bảo lãnh tạm ứng của Bên B;",
"(ii) Biên bản xác nhận của Ban chỉ huy công trường của Bên A rằng Bên B đã huy động máy móc thiết bị, nhân lực đến công trường.",
"b) Thu hồi tiền tạm ứng: Tiền tạm ứng được thu hồi dần qua các lần thanh toán khối lượng hoàn thành của hợp đồng, việc thu hồi vốn tạm ứng được bắt đầu ngay khi thanh toán lần đầu, mức thu hồi tạm ứng từng lần tương ứng (Tỷ lệ thu hồi tiền tạm ứng = Tỷ lệ tạm ứng x 100/80), đảm bảo việc thu hồi tạm ứng hết khi giá trị thanh toán khối lượng hoàn thành đạt 80% giá trị hợp đồng"
],
[
"đồng. Trường hợp tiền tạm ứng vẫn chưa được hoàn trả trước khi ký biên bản nghiệm thu hoàn thành Hạng mục công trình hoặc trước khi chấm dứt Hợp đồng, khi đó toàn bộ số tiền tạm ứng này sẽ là nợ hạn Bên B phải chịu trách nhiệm thanh toán cho Bên A.",
"c) Sử dụng tiền tạm ứng:",
"(i) Bên B phải sử dụng tiền tạm ứng đúng mục đích để triển khai thực hiện các công việc theo Hợp đồng. Bên B chỉ được sử dụng tiền tạm ứng cho việc chi trả lương cho người lao động, huy động thiết bị, nhà xưởng, vật tư và các chi phí huy động cần thiết cho việc thực hiện Hợp đồng.",
"(ii) Trong trường hợp cần thiết Bên A có quyền yêu cầu Bên B phải chứng minh rằng khoản tiền tạm ứng đã được sử dụng đúng mục đích, đúng đối tượng bằng cách nộp bản sao các hóa đơn, chứng từ hoặc tài liệu liên quan cho Bên A. Nếu phát hiện vốn tạm ứng được sử dụng không đúng mục đích, Bên A có quyền thu hồi.",
"10.3.2. Thanh toán:",
"a) Hai bên chốt khối lượng thanh toán hàng tháng. Bên A sẽ thanh toán cho Bên B đến 90% giá trị khối lượng thực hiện hoàn thành, khấu trừ tạm ứng theo điều kiện Hợp đồng (giữ lại 8% quyết toán và 2% bảo hành). Bên A sẽ thanh toán cho Bên B trong vòng tối đa 15 ngày kể từ ngày đổ bê tông hoàn thành cọc cuối cùng của đợt thanh toán và Bên A nhận được hồ sơ của Bên B gồm:",
"- Đề nghị thanh toán của Bên B;",
"- Bảng giá trị, khối lượng thực hiện hoàn thành có xác nhận của Ban chỉ huy công trường của Bên A;",
"- Hóa đơn tài chính theo giá trị thực hiện.",
"b) Xác nhận khối lượng:",
"- Chiều dài cọc khoan nhồi D1500, D2000 thanh toán: Tính từ cao độ mũi cọc đến cao độ đáy bệ.",
"c) Thời hạn thanh toán: Trong vòng 07 ngày làm việc, kể từ ngày Bên A nhận được hồ sơ thanh toán hợp lệ của Bên B.",
"10.3.3. Thanh toán tiền giữ lại bảo hành:",
"a) Điều kiện thanh toán tiền giữ lại bảo hành (2% giá trị thanh toán): (i) Hai bên đã đủ căn cứ để xác định giá trị quyết toán Hợp đồng; (ii) Bên B đã được Bên A xác nhận hoàn thành công tác bảo hành Hạng mục công trình.",
"b) Trường hợp, Chủ đầu tư trả tiền giữ lại bảo hành công trình trước khi Bên B hoàn thành nghĩa vụ bảo hành thì Bên B phải nộp bảo lãnh cho Bên A để thực hiện nghĩa vụ bảo hành công trình. Bảo lãnh phải do ngân hàng cấp theo mẫu được Bên A chấp thuận và có hiệu lực đến khi Bên A thông báo Bên B đã thực hiện xong nghĩa vụ bảo hành theo quy định.",
"c) Hồ sơ thanh toán tiền giữ lại bảo hành bao gồm: (i) Công văn đề nghị thanh toán; (ii) Báo cáo hoàn thành công tác bảo hành Hạng mục công trình đã được Bên A xác nhận.",
"d) Thời hạn thanh toán tiền giữ lại bảo hành: Trong vòng 07 ngày làm việc, kể từ ngày Bên A nhận được hồ sơ thanh toán tiền giữ lại bảo hành của Bên B, Bên A sẽ thanh toán toàn bộ số tiền giữ lại bảo hành Hạng mục công trình cho Bên B.",
"10.3.4. Thanh toán tiền giữ lại chờ quyết toán:",
"a) Điều kiện thanh toán tiền giữ lại chờ quyết toán (8% giá trị thanh toán): (i) Bên A ký hồ sơ nghiệm thu chuyển giao giai đoạn thi công cọc khoan nhồi và nghiệm thu thanh toán theo khối lượng thực hiện hoàn thành;"
],
[
"c) Thời hạn thanh toán tiền giữ lại chờ quyết toán: Trong vòng 07 ngày làm việc, kể từ ngày Bên A nhận được hồ sơ thanh toán tiền giữ lại chờ quyết toán của Bên B, Bên A sẽ thanh toán toàn bộ số tiền giữ lại chờ quyết toán cho Bên B.",
"10.4. Hoá đơn:",
"Bên B phải xuất hóa đơn cho Bên A theo đúng quy định của pháp luật có liên quan, đảm bảo tính hợp pháp, hợp lệ. Hóa đơn phát hành cho giai đoạn quyết toán thanh lý Hợp đồng phải ghi hết toàn bộ phần giá trị chưa viết hóa đơn còn lại.",
"10.5. Hồ sơ thanh toán:",
"Khi tiến hành thanh toán giai đoạn, quyết toán, thanh lý Hợp đồng, Bên B gửi cho Bên A các tài liệu bao gồm như sau:",
"a) Công văn đề nghị thanh toán, trong đó ghi rõ giá trị hóa đơn đã xuất, số tiền Bên A đã thanh toán cho Bên B, số tiền Bên B còn được hưởng và tài khoản chuyển tiền;",
"b) Hóa đơn theo quy định tại Khoản 11.4 Điều này;",
"c) Phiếu giá thanh toán tạm thời có xác nhận của đại diện Bên A;",
"10.6. Trong trường hợp Bên B cấp cho nhà thầu phụ và/hoặc chậm trễ thanh toán cho các nhà cung cấp của mình làm ảnh hưởng tới tiến độ thi công xây dựng Hạng mục công trình và/hoặc gây thiệt hại cho Bên A thì Bên A có thể thanh toán trực tiếp cho các nhà cung cấp của Bên B. Mọi chi phí liên quan sẽ được Bên A trừ vào giá trị thanh toán Hợp đồng và Bên B phải chấp nhận giá trị khấu trừ vô điều kiện.",
"10.7. Việc xác nhận giá trị khối lượng hoàn thành giữa kỳ chỉ là tạm thời. Bên A, trong bất cứ lần thanh toán nào cũng có thể điều chỉnh hoặc sửa chữa cho phù hợp với bất kỳ lần thanh toán trước đó. Hồ sơ thanh toán giữa kỳ (giai đoạn) sẽ không được coi là biên bản nghiệm thu, phê duyệt hoặc đồng ý của Bên A. Giá trị cuối cùng của Hợp đồng mà Bên A thanh toán cho Bên B là giá trị quyết toán Hợp đồng.",
"10.8. Nếu bất kỳ giá trị cung cấp hoặc công việc được thực hiện bởi Bên B không đúng với Hợp đồng, chi phí thanh toán cho hạng mục công việc phải sửa chữa hay thay thế có thể bị từ chối cho đến khi việc sửa chữa hoặc thay thế đã hoàn tất.",
"10.9. Trường hợp Bên B không thực hiện nghĩa vụ theo Hợp đồng, Bên A có quyền giữ lại một số tiền tối đa bằng 10% giá trị của Hợp đồng trong kỳ thanh toán gần nhất của Bên B. Số tiền này sẽ được Bên A thanh toán cho Bên B ở kỳ thanh toán tiếp theo sau khi Bên B đã thực hiện đúng nghĩa vụ của mình theo Hợp đồng.",
"10.10. Trường hợp tại thời điểm thanh toán mà Bên B còn nợ Bên A bất kỳ khoản tiền nào thì Bên A có quyền bù trừ các khoản nợ này các khoản thanh toán đến hạn của Bên B theo Hợp đồng.",
"Điều 11. QUYỀN VÀ NGHĨA VỤ CHUNG CỦA BÊN A",
"11.1. Quyền chung của Bên A:",
"a) Tổ chức thi công, giám sát, yêu cầu Bên B thực hiện đúng Hợp đồng đã ký kết; kiểm tra chất lượng, tiến độ, biện pháp đảm bảo an toàn lao động, bảo vệ môi trường, phòng chống cháy nổ của Bên B; được quyền vào các nơi trên Công trường và các nơi khai thác nguyên vật liệu tự nhiên, sản xuất vật liệu, cấu kiện của Bên B để kiểm tra. Những hoạt động này của Bên A không làm giảm đi bất cứ nghĩa vụ nào của Bên B.",
"b) Có quyền điều chỉnh tiến độ thi công Hạng mục công trình theo yêu cầu của Chủ đầu tư, điều chỉnh phạm vi công việc khi Bên B không đáp ứng được yêu cầu của Hợp đồng.",
"c) Nhận đủ hồ sơ nghiệm thu, thanh toán, quyết toán và thanh lý Hợp đồng và các tài liệu khác liên quan do Bên B giao theo đúng quy định của pháp luật và Bên A đối với nội dung công"
]
]

doc = Document()
sec = doc.sections[0]
sec.top_margin = Cm(1.9); sec.bottom_margin = Cm(1.8); sec.left_margin = Cm(2.6); sec.right_margin = Cm(2.4)
style = doc.styles['Normal']
style.font.name = 'Times New Roman'; style.font.size = Pt(11)
style._element.rPr.rFonts.set(qn('w:eastAsia'), 'Times New Roman')
style.paragraph_format.line_spacing = 1.0
style.paragraph_format.space_after = Pt(0)
for page_index, lines in enumerate(pages):
    for line in lines:
        p = doc.add_paragraph()
        p.paragraph_format.first_line_indent = Cm(0)
        p.paragraph_format.space_after = Pt(0)
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        run = p.add_run(line)
        run.font.name = 'Times New Roman'; run.font.size = Pt(11)
        run._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'), 'Times New Roman')
        if line.startswith(('Điều ', '7.2.', '7.3.', '8.1.', '8.2.', '9.1.', '9.2.', '9.3.', '10.', '11.1.')):
            run.bold = True
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(4)
    p.add_run(str(page_index + 6)).font.name = 'Times New Roman'
    if page_index < len(pages)-1:
        doc.add_page_break()
doc.save(out)
print(out)
