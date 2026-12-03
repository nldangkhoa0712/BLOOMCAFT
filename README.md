# BloomCraft

Cửa hàng hoa trực tuyến có **AI Designer** (khách mô tả, AI đề xuất bó hoa theo tồn kho thật), **hành trình làm hoa** (florist làm từng bước, admin kiểm tra chất lượng, khách theo dõi kèm ảnh thật) và quản trị kho, đơn hàng, thanh toán.

## Công nghệ

| Phần | Công nghệ |
| --- | --- |
| BE (`BE/`) | Node.js, Express 5, TypeScript, Drizzle ORM, PostgreSQL (Neon), Zod, JWT |
| FE (`FE/`) | React 19, Vite, TypeScript, Chakra UI v3, Tailwind CSS 4, TanStack Query |
| Dịch vụ ngoài (tuỳ chọn) | OpenAI (AI Designer), Cloudinary (ảnh), VNPay sandbox, SMTP (OTP), Google OAuth |

## Chạy local

Yêu cầu: Node.js 20+, pnpm, một database PostgreSQL (khuyến nghị Neon).

```bash
# 1. Backend
cd BE
cp .env.example .env        # điền DATABASE_URL, JWT_ACCESS_SECRET (>= 32 ký tự)...
pnpm install
pnpm dev                    # http://localhost:5000 (PORT trong .env)

# 2. Frontend
cd ../FE
cp .env.example .env        # VITE_API_BASE_URL phải khớp PORT của BE
pnpm install
pnpm dev                    # http://localhost:5173
```

Thiếu khoá dịch vụ ngoài thì chỉ tính năng tương ứng báo "chưa cấu hình", phần còn lại vẫn chạy: không có `OPENAI_API_KEY` thì AI Designer trả 503; không có `CLOUDINARY_*` thì không tải ảnh được; chỉ dùng COD nếu không có VNPay.

### Dữ liệu demo

```bash
cd BE
pnpm db:seed         # tài khoản, danh mục, sản phẩm, nguyên liệu (chạy lại an toàn)
pnpm db:integrity    # kiểm tra toàn vẹn dữ liệu (chỉ đọc)
```

| Vai trò | Email | Dùng để |
| --- | --- | --- |
| Khách | `customer@demo.bloomcraft.local` | mua hàng, AI Designer, theo dõi đơn |
| Admin | `admin@demo.bloomcraft.local` | xác nhận đơn, phân công, QC, kho |
| Florist | `florist1@demo.bloomcraft.local`, `florist2@demo.bloomcraft.local` | làm hoa, tải ảnh tiến độ |

Mật khẩu: giá trị `DEMO_PASSWORD` (mặc định xem `BE/scripts/seed-demo.ts`). Đổi trước khi dùng ngoài máy cá nhân.

## Luồng nghiệp vụ chính

1. Khách chọn sản phẩm hoặc nhờ AI thiết kế bó hoa → giỏ/đặt hàng (COD hoặc VNPay). Hệ thống giữ chỗ tồn kho khi đặt.
2. Admin xác nhận đơn → tạo hành trình cho từng bó, phân công florist.
3. Florist làm `PREPARING` (nguyên liệu được xuất kho ở bước này) → `ARRANGING` (bắt buộc có ảnh thành phẩm).
4. Admin QC: duyệt, hoặc từ chối kèm lý do để làm lại. Chỉ sau khi duyệt mới `READY`.
5. Admin giao hàng (`SHIPPING`) → hoàn tất. Khách xem timeline và ảnh công khai ở trang đơn hàng.

## Kiểm thử

```bash
cd BE && pnpm typecheck && pnpm test             # unit
cd BE && pnpm test:integration                    # cần DATABASE_URL, chạy trên DB thật (chậm, vài phút)
cd FE && pnpm exec tsc -p tsconfig.app.json --noEmit && pnpm lint && pnpm test && pnpm build
```

## Tài liệu

- API chi tiết: [`BE/README.md`](BE/README.md). Postman và OpenAPI: [`BE/api-docs/`](BE/api-docs/).
- Giao diện và design system: [`FE/README.md`](FE/README.md), [`FE/DESIGN_SYSTEM.md`](FE/DESIGN_SYSTEM.md).

## Lưu ý vận hành

- Không commit `.env`. Chỉ `.env.example` được theo dõi.
- Không dùng `pnpm db:migrate` (xem mục Migration trong `BE/README.md`); migration được áp tay.
- Log của BE là JSON một dòng, đã che mật khẩu và token. Mỗi phản hồi có `X-Request-Id`.
