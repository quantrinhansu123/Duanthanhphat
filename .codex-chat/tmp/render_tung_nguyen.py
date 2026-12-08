import fitz
pdf = r"D:\Duanthanhphat\Tri thức\20. Hồ sơ phục vụ AI_QS-20261110T151815Z-1-001\20. Hồ sơ phục vụ AI_QS\Tổng hợp HĐ với bên B\I. CÔNG TRÌNH MỄ SỞ\1. Tùng Nguyên\HĐ Tùng NGuyên.pdf"
out = r"D:\Duanthanhphat\.codex-chat\tmp"
doc = fitz.open(pdf)
print("pages", len(doc))
for i in range(5, 10):
    doc[i].get_pixmap(dpi=90).save(f"{out}\\tung_nguyen_{i+1:02d}.png")
