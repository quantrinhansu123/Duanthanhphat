from docx import Document
from docx.oxml import OxmlElement
from docx.text.paragraph import Paragraph
p=r"D:\Duanthanhphat\Tri thức\20. Hồ sơ phục vụ AI_QS-20261110T151815Z-1-001\20. Hồ sơ phục vụ AI_QS\Tổng hợp HĐ với bên B\I. CÔNG TRÌNH MỄ SỞ\1. Tùng Nguyên\HĐ Tùng Nguyên - trang 6-10.docx"
d=Document(p)
target="10.3.3. Thanh toán tiền giữ lại bảo hành:"
# Insert the omitted paragraph after the 10.3.4(a) clause, before page 10 starts.
needle="a) Điều kiện thanh toán tiền giữ lại chờ quyết toán (8% giá trị thanh toán): (i) Bên A ký hồ sơ nghiệm thu chuyển giao giai đoạn thi công cọc khoan nhồi và nghiệm thu thanh toán theo khối lượng thực hiện hoàn thành;"
for para in d.paragraphs:
    if para.text == needle:
        el=OxmlElement('w:p')
        para._p.addnext(el)
        q=Paragraph(el, para._parent)
        q.add_run("b) Hồ sơ thanh toán tiền giữ lại chờ quyết toán bao gồm: (i) Công văn đề nghị thanh toán; (ii) Hồ sơ quyết toán Hợp đồng đã được Bên A xác nhận;")
        for r in q.runs:
            r.font.name='Times New Roman'
        break
d.save(p)
print('patched')
