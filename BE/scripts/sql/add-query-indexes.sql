-- Chỉ mục bổ sung cho truy vấn danh sách/lọc của admin. Idempotent: chạy lại an toàn.
-- Áp dụng: pnpm db:apply-indexes
CREATE INDEX IF NOT EXISTS ix_orders_created ON commerce.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS ix_orders_payment_status ON commerce.orders (payment_status);
CREATE INDEX IF NOT EXISTS ix_journeys_status ON fulfillment.flower_journeys (status);