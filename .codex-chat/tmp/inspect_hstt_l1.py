import fitz
p = r"D:\Duanthanhphat\Tri thức\20. Hồ sơ phục vụ AI_QS-20261110T151815Z-1-001\20. Hồ sơ phục vụ AI_QS\Tổng hợp HĐ với bên B\I. CÔNG TRÌNH MỄ SỞ\1. Tùng Nguyên\HSTT L1.pdf"
out = r"D:\Duanthanhphat\.codex-chat\tmp"
d=fitz.open(p)
print("pages",len(d))
for i,page in enumerate(d):
    t=page.get_text().strip()
    if t:
        print("PAGE",i+1, t[:3000].replace("\n"," | "))
    else:
        page.get_pixmap(dpi=90).save(f"{out}\\hstt_l1_{i+1:02d}.png")
