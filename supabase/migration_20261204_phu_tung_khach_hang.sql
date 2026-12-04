-- ============================================================
-- Phụ tùng thay thế: thêm cột Khách hàng (tên khách hàng liên quan tới phụ tùng / tồn kho).
-- Chỉ THÊM cột (nullable-safe, default ''): dữ liệu cũ giữ nguyên, các dòng cũ có khach_hang = ''.
-- Không UPDATE / DELETE dữ liệu. Idempotent. Chạy trong: Supabase Dashboard → SQL Editor.
-- ============================================================

alter table public.phu_tung_thay_the
  add column if not exists khach_hang text not null default '';

comment on column public.phu_tung_thay_the.khach_hang is 'Khách hàng liên quan tới phụ tùng / tồn kho (nhập tay hoặc chọn từ giá trị đã dùng)';

notify pgrst, 'reload schema';
