# BloomCraft Backend — Identity, Catalog và Banner API

Base URL: `/api/v1`

## Quy ước chung

- Request và response dùng JSON, trừ refresh token được truyền bằng cookie `HttpOnly`.
- Access token được gửi qua header `Authorization: Bearer <accessToken>`.
- Response thành công: `{ "success": true, "data": ... }`. Riêng đăng ký và logout chỉ trả `{ "success": true }`.
- Response lỗi: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`.
- `price` là decimal string để giữ nguyên độ chính xác, ví dụ `"350000.00"`.
- Public Catalog chỉ trả sản phẩm `ACTIVE`, chưa bị soft-delete và category đang active.

## Identity API

### `POST /identity/register`

Tạo user `ACTIVE` và gán role `CUSTOMER` trong cùng transaction.

```json
{
  "email": "customer@example.com",
  "password": "Valid@123",
  "fullName": "Bloom Customer",
  "phone": "0900000000"
}
```

- Email được trim và chuyển lowercase.
- Password dài 8–32 ký tự, có chữ hoa, chữ thường, chữ số và ký tự đặc biệt không phải khoảng trắng.
- Thành công: `201 { "success": true }`.
- Email trùng: `409 EMAIL_ALREADY_EXISTS`.
- Rate limit mặc định: 5 request/IP/giờ.

### `POST /identity/login`

```json
{
  "email": "customer@example.com",
  "password": "Valid@123"
}
```

Thành công trả `accessToken` và profile public. Refresh token opaque được đặt trong cookie `refreshToken`, không xuất hiện trong JSON.

```json
{
  "success": true,
  "data": {
    "accessToken": "...",
    "profile": {
      "id": "uuid",
      "email": "customer@example.com",
      "fullName": "Bloom Customer",
      "phone": "0900000000",
      "avatarUrl": null,
      "roles": ["CUSTOMER"]
    }
  }
}
```

- Credential hoặc trạng thái account không hợp lệ: `401 INVALID_CREDENTIALS` với thông báo chung.
- Rate limit mặc định: 10 request/IP/15 phút.

### `POST /identity/refresh`

Yêu cầu cookie `refreshToken`. Token hiện tại được revoke và token mới được tạo trong cùng transaction; replay token cũ trả `401`.

```json
{
  "success": true,
  "data": { "accessToken": "..." }
}
```

Rate limit mặc định: 30 request/IP/15 phút.

### `POST /identity/logout`

Yêu cầu cookie refresh hợp lệ. Revoke phiên hiện tại và xóa cookie. Thành công trả `{ "success": true }`.

### `GET /identity/profile`

Yêu cầu Bearer access token. Trả `id`, `email`, `fullName`, `phone`, `avatarUrl`, `roles`.

### `PATCH /identity/profile`

Yêu cầu Bearer access token. Nhận ít nhất một trong các field sau:

```json
{
  "fullName": "Tên mới",
  "phone": null,
  "avatarUrl": "https://example.com/avatar.jpg"
}
```

Không nhận `email`, `password`, `roles`, `status` hoặc address. Field ngoài allowlist trả `422 VALIDATION_ERROR`.

## Authorization middleware

- `authenticate` xác minh JWT rồi tải user từ database để bảo đảm account còn `ACTIVE`.
- JWT chứa role đã ký; `authorizeRoles(...roles)` kiểm tra role mà không nhận role tự khai báo từ client.
- Thay đổi role có hiệu lực khi access token hiện tại hết hạn, tối đa 15 phút theo cấu hình mặc định.

## Catalog API

### `GET /catalog/categories`

Trả danh sách category active dạng phẳng, sắp xếp theo tên. Field public: `id`, `name`, `slug`, `description`, `parentId`.

### `GET /catalog/products`

Query parameters:

| Tên | Mặc định | Quy tắc |
| --- | --- | --- |
| `page` | `1` | Số nguyên dương |
| `limit` | `20` | Từ 1 đến 100 |
| `search` | - | Tìm không phân biệt hoa thường trong tên/mô tả |
| `category` | - | Category slug trực tiếp |
| `sort` | `newest` | `newest`, `price_asc`, `price_desc` |

Mỗi item chỉ trả ảnh primary. Pagination metadata gồm `page`, `limit`, `totalItems`, `totalPages`, `hasNextPage`, `hasPreviousPage`. Category không tồn tại hoặc page vượt phạm vi trả mảng rỗng với HTTP `200`.

### `GET /catalog/products/:slug`

Trả product public cùng toàn bộ `images` được sắp xếp và `categories` active. Product không tồn tại, inactive hoặc đã soft-delete trả `404 PRODUCT_NOT_FOUND`.

## Banner API

Banner là các slide ở đầu trang chủ: ảnh nền, tiêu đề (`title`) và phụ đề (`subtitle`). Code nằm ở `src/modules/banner/`, dữ liệu ở bảng `catalog.banners`.

### `GET /banners` (công khai)

Chỉ trả banner đang bật (`isActive = true`), sắp xếp theo `sortOrder`, tối đa 5 phần tử. Không yêu cầu đăng nhập.

```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "title": "Những bó hoa tinh tế",
      "subtitle": "Dành cho mỗi câu chuyện",
      "imageUrl": "https://res.cloudinary.com/.../banners/abc.jpg"
    }
  ]
}
```

### Admin Banner API

Mọi route dưới `/admin/banners` yêu cầu `Authorization: Bearer <accessToken>` và role `ADMIN` (thiếu đăng nhập trả `401 AUTHENTICATION_REQUIRED`, sai role trả `403 FORBIDDEN`).

| Method | Path | Body | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/admin/banners` | - | Toàn bộ banner (cả đang ẩn), kèm `isActive`, `sortOrder`, `createdAt`, `updatedAt` |
| `POST` | `/admin/banners` | `multipart/form-data`: `image` (bắt buộc), `title` (bắt buộc), `subtitle`, `isActive` (`true`/`false`, mặc định `true`) | Tạo banner, trả `201` |
| `PATCH` | `/admin/banners/:id` | JSON: `title`, `subtitle` (chuỗi rỗng hoặc `null` để xóa), `isActive`; cần ít nhất một field | Sửa chữ và bật/tắt |
| `PUT` | `/admin/banners/:id/image` | `multipart/form-data`: `image` | Thay ảnh; ảnh cũ được xóa trên Cloudinary |
| `PUT` | `/admin/banners/order` | JSON: `{ "bannerIds": ["uuid", ...] }` | Đặt lại thứ tự; danh sách phải khớp đúng tập banner hiện có |
| `DELETE` | `/admin/banners/:id` | - | Xóa banner và ảnh trên Cloudinary |

Quy tắc:

- `title` dài 1–150 ký tự, `subtitle` tối đa 300 ký tự.
- Ảnh: JPG, PNG hoặc WebP, tối đa 5MB, lưu ở thư mục Cloudinary `bloomcraft/banners`. Khuyến nghị 1920×800 (tỷ lệ ~21:9).
- Tối đa **5 banner đang bật** cùng lúc. Tạo hoặc bật thêm banner khi đã đủ trả `422 BANNER_ACTIVE_LIMIT`. Việc đếm được khóa bằng advisory lock trong transaction nên không bị vượt giới hạn khi có request song song.
- Banner mới được đặt cuối danh sách (`sortOrder` lớn nhất + 1).
- Lỗi thường gặp: `404 BANNER_NOT_FOUND`, `422 BANNER_SET_MISMATCH` (sắp xếp sai tập id), `413 IMAGE_TOO_LARGE`, `422 INVALID_IMAGE_TYPE`, `503 IMAGE_STORAGE_NOT_CONFIGURED` (thiếu cấu hình Cloudinary), `502 IMAGE_UPLOAD_FAILED` / `IMAGE_DELETE_FAILED`.
- Khi xóa, ảnh trên Cloudinary được xóa trước; nếu bước này lỗi thì dòng DB được giữ nguyên. Khi upload thành công nhưng ghi DB thất bại, ảnh vừa upload được dọn lại.

## Migration

Migration mới nhất: `src/db/drizzle/0001_add_banners.sql` (bảng `catalog.banners`, index `ix_banners_active_sort`).

> **Lưu ý khi áp migration.** Database hiện tại được tạo bằng `drizzle-kit pull`, chưa có bảng `drizzle.__drizzle_migrations`, và các bảng của `0000` đã tồn tại sẵn. Vì vậy `pnpm db:migrate` sẽ cố chạy lại `0000` và lỗi. `0001` đã được áp thủ công (chạy riêng file SQL trong một transaction). Trước khi dùng `db:migrate` cho migration sau, cần đánh dấu `0000` và `0001` là đã chạy.
>
> `drizzle-kit generate` có thể sinh thêm lệnh `DROP/CREATE INDEX uq_users_email_lower` do so sánh sai index biểu thức. Hãy xem lại file SQL được sinh ra và bỏ các lệnh này nếu chúng không liên quan đến thay đổi của bạn.

## Cấu hình môi trường

Ứng dụng fail-fast nếu thiếu cấu hình bắt buộc. Không commit secret vào repository.

| Biến | Bắt buộc | Mặc định |
| --- | --- | --- |
| `DATABASE_URL` | Có | - |
| `JWT_ACCESS_SECRET` | Có, tối thiểu 32 ký tự | - |
| `JWT_ISSUER` | Có | - |
| `JWT_AUDIENCE` | Có | - |
| `PORT` | Không | `5000` |
| `ACCESS_TOKEN_TTL_SECONDS` | Không | `900` |
| `REFRESH_TOKEN_TTL_DAYS` | Không | `30` |
| `CORS_ORIGIN` | Không | `http://localhost:5173` |
| `COOKIE_SECURE` | Không | `false` |
| `DATABASE_SSL` | Không | `true` |
| `REGISTER_RATE_LIMIT_PER_HOUR` | Không | `5` |
| `LOGIN_RATE_LIMIT_PER_15_MINUTES` | Không | `10` |
| `REFRESH_RATE_LIMIT_PER_15_MINUTES` | Không | `30` |
| `CLOUDINARY_CLOUD_NAME` | Chỉ khi upload ảnh | - |
| `CLOUDINARY_API_KEY` | Chỉ khi upload ảnh | - |
| `CLOUDINARY_API_SECRET` | Chỉ khi upload ảnh | - |

Ba biến `CLOUDINARY_*` dùng chung cho ảnh sản phẩm và ảnh banner. Thiếu một trong ba thì các route upload/xóa ảnh trả `503 IMAGE_STORAGE_NOT_CONFIGURED`; các route còn lại vẫn hoạt động.

Cookie refresh dùng `HttpOnly`, `SameSite=Lax`, path `/api/v1/identity`; `Secure` luôn bật trong production hoặc khi `COOKIE_SECURE=true`. CORS chỉ cho phép đúng `CORS_ORIGIN` và bật credentials.

## Kiểm tra chất lượng

```bash
pnpm typecheck
pnpm typecheck:test
pnpm build
pnpm test
pnpm test:integration
```

Integration suite kết nối trực tiếp PostgreSQL thật qua `DATABASE_URL`. Mọi record được tạo có marker `TEST` và được giữ lại để nhận diện, không tự xóa sau test. Chỉ chạy suite trên database mà bạn cho phép chứa dữ liệu kiểm thử.
