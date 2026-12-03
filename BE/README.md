# BloomCraft Backend — Identity, Catalog, Banner, Giỏ hàng, Địa chỉ và Đơn hàng API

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

### `POST /identity/forgot-password`

Body `{ "email": "..." }`. **Luôn trả `200 { success: true }`** dù email có tồn tại hay không, để không lộ danh sách tài khoản. Nếu tài khoản tồn tại và đang `ACTIVE`, BE tạo OTP 6 chữ số (lưu dạng HMAC, không lưu mã thô) và gửi qua email. OTP hiệu lực 10 phút, chỉ một OTP còn hiệu lực mỗi người (OTP mới vô hiệu OTP cũ), gửi lại trong vòng 60 giây bị bỏ qua. Rate limit: 5 request/IP/15 phút.

### `POST /identity/reset-password`

Body `{ "email": "...", "otp": "123456", "newPassword": "..." }` (mật khẩu theo policy đăng ký). Thành công: đổi mật khẩu, huỷ OTP và **thu hồi mọi refresh token** của người dùng. Mọi lý do thất bại (email lạ, sai OTP, hết hạn, đã dùng) đều trả `400 INVALID_OTP`. Sai quá 5 lần thì OTP bị khoá, phải xin mã mới. Rate limit: 10 request/IP/15 phút.

### `POST /identity/google`

Body `{ "idToken": "<ID token từ Google Identity Services>", "rememberMe": false }`. BE tự kiểm tra token (chữ ký RS256 theo khoá công khai của Google, `iss`, `aud` = `GOOGLE_CLIENT_ID`, `exp`, `email_verified`), không dùng thư viện ngoài. Thứ tự xử lý: tìm tài khoản đã liên kết theo `sub` của Google, nếu chưa có thì tìm theo email và liên kết vào, nếu vẫn chưa có thì tạo khách hàng mới (mật khẩu ngẫu nhiên đã băm, `email_verified_at` được ghi). Trả cùng dạng với `/login`. Lỗi: `401 INVALID_GOOGLE_TOKEN`, `401 GOOGLE_EMAIL_NOT_VERIFIED`, `403 ACCOUNT_NOT_ACTIVE`, `502 GOOGLE_UNAVAILABLE`, `503 GOOGLE_NOT_CONFIGURED`. Cần migration `0002_add_password_reset_and_social.sql` (bảng `identity.password_reset_otps` và `identity.social_accounts`).

### `POST /identity/login`

```json
{
  "email": "customer@example.com",
  "password": "Valid@123",
  "rememberMe": false
}
```

`rememberMe` (boolean, mặc định `false`): `true` thì cookie `refreshToken` có `Max-Age` 30 ngày (`REFRESH_TOKEN_TTL_DAYS`); `false` thì là cookie phiên và token chỉ sống `REFRESH_SESSION_TTL_HOURS` giờ. `POST /identity/refresh` giữ nguyên loại phiên của token cũ.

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

## Giỏ hàng, sổ địa chỉ và đơn hàng API

Mọi route dưới `/cart`, `/addresses` và `/orders` yêu cầu `Authorization: Bearer <accessToken>` (mọi role). Thiếu đăng nhập trả `401 AUTHENTICATION_REQUIRED`. Mọi dữ liệu luôn lọc theo người dùng đang đăng nhập; đơn hoặc địa chỉ của người khác trả `404`.

### Giỏ hàng (`/cart`)

| Method | Path | Body | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/cart` | - | Giỏ hiện tại kèm giá hiện hành, tồn khả dụng và trạng thái từng dòng (`OK`, `UNAVAILABLE`, `OUT_OF_STOCK`, `INSUFFICIENT_STOCK`) |
| `POST` | `/cart/items` | `{ productId, quantity? }` | Cộng thêm vào giỏ, trả `201` |
| `PATCH` | `/cart/items/:productId` | `{ quantity }` | Đặt số lượng tuyệt đối |
| `DELETE` | `/cart/items/:productId` | - | Xóa dòng (idempotent) |
| `DELETE` | `/cart` | - | Xóa toàn bộ giỏ |

Mỗi dòng tối đa `min(20, tồn khả dụng)`. Tồn khả dụng = `on_hand_qty - reserved_qty`; sản phẩm chưa có dòng tồn kho coi là hết hàng. Giá không lưu trong giỏ, luôn lấy hiện tại từ catalog.

### Sổ địa chỉ (`/addresses`)

| Method | Path | Body | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/addresses` | - | Danh sách, địa chỉ mặc định đứng đầu |
| `POST` | `/addresses` | `recipientName`, `recipientPhone`, `province`, `addressLine`, `ward?`, `label?`, `isDefault?` | Thêm, trả `201` |
| `PATCH` | `/addresses/:addressId` | Một hoặc nhiều trường trên, `isDefault` chỉ nhận `true` | Sửa |
| `PUT` | `/addresses/:addressId/default` | - | Đặt làm mặc định |
| `DELETE` | `/addresses/:addressId` | - | Xóa |

Quy tắc: tối đa 10 địa chỉ mỗi người (`422 ADDRESS_LIMIT_REACHED`); địa chỉ đầu tiên tự là mặc định; xóa địa chỉ mặc định thì địa chỉ cũ nhất còn lại thành mặc định; số điện thoại Việt Nam (`0xxxxxxxxx` hoặc `+84xxxxxxxxx`), khoảng trắng, dấu chấm, gạch ngang được chuẩn hóa; lỗi `404 ADDRESS_NOT_FOUND`.

### Đơn hàng (`/orders`)

| Method | Path | Body / Query | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/orders/quote` | - | Báo giá checkout: `cart`, `subtotal`, `shippingFee`, `discountAmount`, `totalAmount`, `freeShippingThreshold`, `minDeliveryDate`, `maxDeliveryDate` |
| `POST` | `/orders` | Xem bên dưới | Đặt hàng từ giỏ, trả `201` kèm chi tiết đơn |
| `GET` | `/orders` | `page` (mặc định 1), `limit` (mặc định 10, tối đa 50) | Danh sách đơn của tôi, mới nhất trước, có `meta` phân trang |
| `GET` | `/orders/:orderId` | - | Chi tiết đơn: sản phẩm, địa chỉ giao, tổng tiền, lịch sử trạng thái |
| `POST` | `/orders/:orderId/cancel` | `{ reason? }` | Khách huỷ đơn khi còn `PENDING` |

Body đặt hàng (`.strict()`, client không được gửi giá hay phí ship):

```json
{
  "addressId": "uuid (địa chỉ đã lưu)",
  "address": { "recipientName": "...", "recipientPhone": "...", "province": "...", "ward": "...", "addressLine": "..." },
  "saveAddress": false,
  "deliveryDate": "YYYY-MM-DD",
  "deliveryNote": "tối đa 500 ký tự",
  "paymentMethod": "COD"
}
```

Chọn đúng một trong `addressId` hoặc `address`. `saveAddress` chỉ có tác dụng với `address` mới; nếu đã đủ 10 địa chỉ thì đơn vẫn được tạo và địa chỉ không được lưu.

Quy tắc:

- **Thanh toán:** chỉ `COD`; `payment_status` là `UNPAID`. Không có voucher: `discountAmount` luôn `0.00`.
- **Phí ship:** `30000.00`, miễn phí khi tạm tính từ `500000.00`. Hằng số nằm ở `src/modules/orders/orders.rules.ts`.
- **Ngày giao:** từ ngày mai tới tối đa 30 ngày, tính theo giờ Việt Nam; ngoài khoảng trả `422 INVALID_DELIVERY_DATE` kèm `minDeliveryDate`, `maxDeliveryDate`.
- **Mã đơn:** `BC-YYMMDD-XXXX`, 4 ký tự bỏ `O`, `0`, `I`, `1`; trùng thì tạo lại tối đa 5 lần (`503 ORDER_NUMBER_UNAVAILABLE` nếu vẫn trùng).
- **Tồn kho:** trong một transaction, khóa giỏ rồi khóa dòng `finished_goods_inventory` theo thứ tự id sản phẩm, kiểm tra lại giá và tồn, tăng `reserved_qty`, ghi `inventory_reservations` `ACTIVE`, ghi `order_status_histories`, xóa giỏ. Thiếu hàng trả `409 INSUFFICIENT_STOCK` với `details.items` là các dòng thiếu (`requestedQuantity`, `availableQuantity`, `maxQuantity`, `status`) và giỏ được giữ nguyên.
- **Huỷ:** chỉ khi `PENDING` (`422 ORDER_NOT_CANCELLABLE` nếu khác); trả lại `reserved_qty`, reservation chuyển `RELEASED`, `payment_status` giữ `UNPAID`.
- **Dòng đơn:** `item_type = STANDARD`; `product_name_snapshot` và `unit_price` là giá tại thời điểm đặt; `recipe_snapshot` hiện là `{ sku, slug }` vì công thức bó hoa chưa triển khai.
- Lỗi khác: `422 CART_EMPTY`, `404 ADDRESS_NOT_FOUND`, `404 ORDER_NOT_FOUND`.

Chưa có test chạy trên DB thật cho phần khóa dòng và chống bán lố (xem QA-01 trong `docs/COMING_SOON.md`).

### Quản trị đơn hàng (`/admin/orders`)

Yêu cầu `Authorization: Bearer <accessToken>` và role `ADMIN` (thiếu đăng nhập trả `401 AUTHENTICATION_REQUIRED`, sai role trả `403 FORBIDDEN`).

| Method | Path | Body / Query | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/admin/orders` | `page`, `limit` (mặc định 20, tối đa 100), `status`, `paymentStatus`, `deliveryFrom`, `deliveryTo` (`YYYY-MM-DD`), `search` | Danh sách mọi đơn, mới nhất trước, có `meta` phân trang |
| `GET` | `/admin/orders/:orderId` | - | Chi tiết: khách, địa chỉ giao, sản phẩm, tổng tiền, lịch sử (kèm người đổi) và `transitions` |
| `PATCH` | `/admin/orders/:orderId/status` | `{ status, reason? }` | Chuyển sang bước kế tiếp hoặc huỷ |

Quy tắc:

- `search` khớp một phần, không phân biệt hoa thường, trên mã đơn, tên người nhận hoặc số điện thoại (số điện thoại được chuẩn hóa nên gõ `090 123` vẫn khớp). Ký tự `%`, `_`, `\` được escape.
- `deliveryFrom` không được sau `deliveryTo`.
- **Trạng thái:** chỉ đi tiến từng bước `PENDING → CONFIRMED → PROCESSING → SHIPPING → COMPLETED`. Huỷ (`CANCELLED`) chỉ ở `PENDING`, `CONFIRMED`, `PROCESSING` và **bắt buộc** có `reason`; từ `SHIPPING` không huỷ được. Bước sai trả `422 INVALID_STATUS_TRANSITION` kèm `details: { currentStatus, next, canCancel }`. `transitions: { next, canCancel }` trong chi tiết cho biết các thao tác đang được phép.
- Dòng đơn được khóa (`FOR UPDATE`) và kiểm tra bước sau khi khóa, nên hai admin thao tác cùng lúc thì người sau nhận `422`.
- **Sang `SHIPPING`:** xuất kho trong cùng transaction. Giảm cả `on_hand_qty` và `reserved_qty`, reservation `ACTIVE` chuyển `CONSUMED`, ghi `inventory_transactions` loại `OUT` (`reference_type = ORDER`) cho từng sản phẩm. Nếu tồn lệch so với đơn thì trả `409 INVENTORY_MISMATCH` (kèm `productId`) và không ghi gì.
- **Huỷ:** trả lại tồn đã giữ (reservation `RELEASED`), `payment_status` giữ nguyên (`UNPAID`).
- **Sang `COMPLETED`:** đơn COD đang `UNPAID` tự chuyển `PAID`.
- Mỗi lần đổi ghi `order_status_histories` kèm `changed_by` là admin thực hiện và `reason`.

### Quản trị người dùng (`/admin/users`)

Yêu cầu `Authorization: Bearer <accessToken>` và role `ADMIN` (thiếu đăng nhập trả `401`, sai role trả `403`).

| Method | Path | Query | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/admin/users` | `page`, `limit` (mặc định 20, tối đa 100), `search` (email, tên hoặc số điện thoại), `status` (`ACTIVE`, `INACTIVE`, `BLOCKED`) | Danh sách người dùng, mới tạo trước, kèm `roles` và `orderCount` |
| `GET` | `/admin/users/:userId` | - | Chi tiết: thông tin, vai trò, số đơn, toàn bộ địa chỉ, `isSelf` và `actions: { canLock, canUnlock }` |
| `PUT` | `/admin/users/:userId/roles` | `{ "roles": ["FLORIST", "ADMIN"] }` | Đặt tập vai trò cấp thêm (`ADMIN`, `FLORIST`); `CUSTOMER` luôn được giữ. Gỡ vai trò thì thu hồi refresh token của người đó. Lỗi: `422 CANNOT_REMOVE_OWN_ADMIN`, `409 LAST_ADMIN` (không gỡ admin cuối cùng đang hoạt động), `409 FLORIST_HAS_ACTIVE_JOURNEYS` (phải phân công lại bó hoa trước). Thao tác được ghi log `[audit] ROLE_CHANGE` (chưa có bảng kiểm toán, cần migration) |
| `POST` | `/admin/users/:userId/lock` | - | Khóa tài khoản |
| `POST` | `/admin/users/:userId/unlock` | - | Mở khóa tài khoản |

Quy tắc:

- **Khóa:** đặt `status = BLOCKED` và thu hồi mọi refresh token chưa thu hồi của người đó trong cùng một transaction (dòng người dùng được khóa `FOR UPDATE`). Người dùng không làm mới được phiên nữa, đăng nhập bị từ chối, và access token còn hạn cũng bị từ chối ở các route cần đăng nhập (`403 ACCOUNT_NOT_ACTIVE`) vì tài khoản không còn `ACTIVE`.
- **Mở khóa:** chỉ với tài khoản đang `BLOCKED`, đưa về `ACTIVE`; người dùng phải đăng nhập lại.
- **Admin không tự khóa mình:** `422 CANNOT_LOCK_SELF`. Khóa tài khoản đã bị khóa trả `422 USER_ALREADY_BLOCKED`; mở khóa tài khoản không bị khóa trả `422 USER_NOT_BLOCKED`; không tìm thấy trả `404 USER_NOT_FOUND`.
- Response chỉ gồm các trường an toàn (không có mật khẩu hay token). Việc sửa vai trò chưa có API (xem `CS-03` trong `docs/COMING_SOON.md`).

### Quản trị tồn kho

Yêu cầu `Authorization: Bearer <accessToken>` và role `ADMIN` (thiếu đăng nhập trả `401`, sai role trả `403`). Mọi thao tác ghi chạy trong một transaction: khóa dòng tồn (`FOR UPDATE`), cập nhật số lượng và ghi sổ `inventory_transactions` kèm `created_by` là admin thực hiện. Dòng tồn được tạo ở lần nhập kho đầu tiên (hoặc bằng `pnpm db:seed` cho dữ liệu demo), và sản phẩm chưa có dòng tồn được coi là hết hàng.

#### Tồn kho thành phẩm (`/admin/inventory/products`)

| Method | Path | Body / Query | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/admin/inventory/products` | `page`, `limit` (mặc định 20, tối đa 100), `search` (tên hoặc SKU), `stock` (`IN` còn hàng, `OUT` hết hàng) | Mọi sản phẩm chưa xóa kèm `onHandQty`, `reservedQty`, `availableQty`; sản phẩm chưa có dòng tồn hiện tồn 0 |
| `GET` | `/admin/inventory/products/:productId` | - | Tồn của một sản phẩm |
| `GET` | `/admin/inventory/products/:productId/transactions` | `page`, `limit` | Sổ giao dịch, mới nhất trước, kèm người thực hiện và mã đơn khi là xuất kho cho đơn hàng |
| `POST` | `/admin/inventory/products/:productId/receive` | `{ quantity, note? }` | Nhập kho, trả `201`. Ghi sổ `IN`. `quantity` là số nguyên 1 đến 1.000.000 |
| `POST` | `/admin/inventory/products/:productId/adjust` | `{ newOnHandQty, note }` | Kiểm kê: đặt lại tồn thực tế. Ghi sổ `ADJUSTMENT` với phần chênh lệch (có thể âm). `note` bắt buộc |

Quy tắc: tồn thực tế mới không được thấp hơn `reservedQty` (`422 STOCK_BELOW_RESERVED`, kèm `details.reservedQty`); số mới bằng tồn hiện tại trả `422 STOCK_NOT_CHANGED`; sản phẩm không tồn tại hoặc đã xóa trả `404 PRODUCT_NOT_FOUND`. `reservedQty` do luồng đặt hàng quản lý, admin không sửa trực tiếp.

#### Nguyên liệu và tồn nguyên liệu (`/admin/inventory/ingredients`)

| Method | Path | Body / Query | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/admin/inventory/ingredients` | `page`, `limit`, `search` (tên hoặc mã), `type` (`FLOWER`, `WRAPPING`, `ACCESSORY`) | Danh sách kèm tồn |
| `POST` | `/admin/inventory/ingredients` | `code`, `name`, `ingredientType`, `unit`, `unitCost`, `color?`, `isActive?` | Tạo, trả `201`, kèm dòng tồn 0 |
| `GET` | `/admin/inventory/ingredients/:ingredientId` | - | Chi tiết |
| `PATCH` | `/admin/inventory/ingredients/:ingredientId` | `name`, `ingredientType`, `unit`, `unitCost`, `color`, `isActive` (cần ít nhất một) | Sửa; **không đổi được `code`**; ngừng dùng bằng `isActive: false` (không xóa vì được công thức và sổ kho tham chiếu) |
| `GET` | `/admin/inventory/ingredients/:ingredientId/transactions` | `page`, `limit` | Sổ giao dịch, kèm đơn giá tại thời điểm |
| `POST` | `/admin/inventory/ingredients/:ingredientId/receive` | `{ quantity, note? }` | Nhập kho, trả `201`. Ghi sổ `IN` kèm `unit_cost_snapshot` |
| `POST` | `/admin/inventory/ingredients/:ingredientId/adjust` | `{ newOnHandQty, note }` | Kiểm kê, ghi sổ `ADJUSTMENT`. `note` bắt buộc |

Quy tắc: số lượng và đơn giá là số thập phân, trả về dạng chuỗi (số lượng 3 chữ số, ví dụ `"12.500"`; đơn giá 2 chữ số). Số lượng nhập tối đa 3 chữ số thập phân và nhỏ hơn 1.000.000; đơn giá tối đa 2 chữ số thập phân. Số lượng được tính bằng đơn vị nghìn (số nguyên) để tránh sai số số thực. Trùng mã trả `409 INGREDIENT_CODE_EXISTS`; không tìm thấy trả `404 INGREDIENT_NOT_FOUND`; các lỗi tồn kho giống phần thành phẩm. Tìm kiếm escape `%`, `_`, `\`.

### Công thức bó hoa (`/admin/recipes`)

Yêu cầu `Authorization: Bearer <accessToken>` và role `ADMIN` (thiếu đăng nhập trả `401`, sai role trả `403`).

| Method | Path | Body / Query | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/admin/recipes` | `page`, `limit` (mặc định 20, tối đa 100), `search` (tên hoặc mã), `source` (`STANDARD`, `AI_CUSTOM`) | Danh sách, mới nhất trước, kèm `itemCount` và `productCount` |
| `POST` | `/admin/recipes` | `recipeCode`, `name`, `laborCost`, `sellingPrice`, `items: [{ ingredientId, quantity, isSubstitution? }]` | Tạo công thức chuẩn, trả `201` |
| `GET` | `/admin/recipes/:recipeId` | - | Chi tiết: nguyên liệu (kèm tồn khả dụng và `enough`), sản phẩm đang dùng, `feasibleNow`, `editable` |
| `PATCH` | `/admin/recipes/:recipeId` | `name`, `laborCost`, `sellingPrice`, `items` (cần ít nhất một) | Sửa; gửi `items` thì thay toàn bộ nguyên liệu; **không đổi được `recipeCode`** |
| `DELETE` | `/admin/recipes/:recipeId` | - | Xóa công thức chưa gắn với sản phẩm nào |
| `PUT` | `/admin/recipes/:recipeId/products` | `{ products: [{ productId, isDefault? }] }` | Thay toàn bộ danh sách sản phẩm dùng công thức |

Quy tắc:

- **Chi phí do server tính:** `material_cost` = tổng (số lượng × đơn giá hiện tại của nguyên liệu), làm tròn từng dòng theo đơn vị nhỏ nhất. Mỗi dòng lưu `unit_cost_snapshot` là đơn giá tại thời điểm lưu. Client không gửi được chi phí nguyên liệu, nguồn hay khả năng làm được (field lạ bị từ chối).
- **Nguyên liệu:** 1 đến 30 dòng, không trùng nguyên liệu; nguyên liệu phải tồn tại (`422 INGREDIENT_NOT_FOUND`) và còn dùng (`422 INGREDIENT_INACTIVE`), kèm `details.ingredientIds`. Số lượng lớn hơn 0, tối đa 3 chữ số thập phân.
- **Khả năng làm được:** `is_feasible` được lưu lúc tạo hoặc sửa; `feasibleNow` tính lại theo tồn khả dụng ở mỗi lần đọc (mọi nguyên liệu còn dùng và đủ tồn).
- **Công thức `AI_CUSTOM` chỉ đọc:** sửa hoặc xóa trả `422 RECIPE_READ_ONLY`.
- **Gắn sản phẩm:** mỗi sản phẩm chỉ có một công thức mặc định; đặt công thức này làm mặc định thì bỏ cờ mặc định của các công thức khác của sản phẩm đó. Sản phẩm không tồn tại hoặc đã xóa trả `422 PRODUCT_NOT_FOUND`.
- Lỗi khác: `409 RECIPE_CODE_EXISTS` (trùng mã), `409 RECIPE_IN_USE` (xóa công thức còn gắn sản phẩm, kèm `details.productCount`), `404 RECIPE_NOT_FOUND`.
- Công thức hiện chưa tự trừ tồn nguyên liệu khi có đơn (xem `CS-09` trong `docs/COMING_SOON.md`).

## AI Designer API (`/designs`)

Cần đăng nhập (mọi role). Mỗi người chỉ thấy thiết kế của mình; thiết kế của người khác trả `404 DESIGN_NOT_FOUND`. Không có migration: dùng các bảng `ai_designer.*` và `inventory.bouquet_recipes` sẵn có.

| Phương thức | Đường dẫn | Mô tả |
| --- | --- | --- |
| `POST` | `/designs` | Tạo thiết kế và sinh tối đa 3 phương án (đồng bộ). Body: `prompt` (10-1000 ký tự), `occasion`, `recipientType`, `budget` (VND), `colors` (tối đa 6), `style` |
| `GET` | `/designs?page=&limit=` | Lịch sử thiết kế của tôi, mới nhất trước (mặc định 10 dòng) |
| `GET` | `/designs/:designId` | Chi tiết cùng mọi phiên bản, nguyên liệu, định lượng, giá dự kiến và cảnh báo |
| `POST` | `/designs/:designId/regenerate` | Sinh thêm phiên bản mới (giữ phiên bản cũ, số phiên bản tăng tiếp) |
| `POST` | `/designs/:designId/versions/:versionId/select` | Chọn một phiên bản |

Quy trình mỗi lượt: **PARSE** (prompt thành JSON có cấu trúc, bỏ qua khi tạo lại vì đã lưu ở `parsed_requirements`) → BE chọn tối đa 60 nguyên liệu ứng viên (còn dùng, còn tồn khả dụng, ưu tiên màu khách chọn) → **OPTIMIZE** (AI đề xuất `ingredientId` và số lượng) → BE kiểm tra từng phương án → lưu phương án hợp lệ.

- **AI không quyết định giá.** BE kiểm tra bằng Zod và quy tắc: `ingredientId` phải thuộc danh sách ứng viên; không trùng dòng; có ít nhất một hoa; tối đa 30 dòng; hoa và phụ kiện là số nguyên, vật liệu gói tối đa 3 chữ số thập phân (≤ 999); không vượt tồn khả dụng (`on_hand - reserved`); giá dự kiến không vượt ngân sách, không dung sai. Phương án sai bị loại, không lưu gì.
- **Giá:** nguyên liệu = tổng (số lượng × `unit_cost`); công cố định 50.000đ; giá dự kiến = (nguyên liệu + công) × 1,3 làm tròn lên bội số 1.000đ (hằng số trong `designs.rules.ts`).
- **Lưu:** mỗi phiên bản hợp lệ có đúng một công thức `AI_CUSTOM` riêng (mã `AI-YYMMDD-XXXXXX`, chỉ đọc), lưu cùng phiên bản trong một transaction. Thiết kế chuyển `DRAFT` → `GENERATED`.
- **Chọn phiên bản:** kiểm tra lại tồn khả dụng; phiên bản đó thành `SELECTED`, các phiên bản còn lại `REJECTED`, thiết kế `CONFIRMED`. Chưa giữ chỗ tồn kho, chưa thêm vào giỏ hay tạo đơn (xem `CS-07`). Thiết kế `CONFIRMED` không tạo lại hoặc chọn lại được (`409 DESIGN_CONFIRMED`).
- **Giới hạn:** 10 lượt tạo hoặc tạo lại mỗi người mỗi giờ (`DESIGN_GENERATION_LIMIT_PER_HOUR`), `429 DESIGN_RATE_LIMITED`.
- **Mã lỗi:** `503 AI_NOT_CONFIGURED` (thiếu `OPENAI_API_KEY`), `504 AI_TIMEOUT`, `502 AI_UNAVAILABLE`, `502 AI_INVALID_RESPONSE` (JSON sai, đã thử lại 1 lần), `422 NO_VALID_PROPOSAL` (kèm `details.rejected` theo lý do), `422 NOT_ENOUGH_INGREDIENTS` (kho chưa có hoa), `422 BUDGET_TOO_LOW` (ngân sách dưới 65.000đ, `details.minBudget`, không tạo thiết kế và không gọi AI), `409 INSUFFICIENT_STOCK` khi chọn. Khi lỗi xảy ra sau khi thiết kế được tạo, `details.designId` cho phép FE mở lại hoặc tạo lại.
- **Nhật ký** `ai_generation_logs`: chỉ lưu thao tác, model, thời gian, số lượng và lý do loại; không lưu nguyên văn prompt hay phản hồi của AI. Prompt của khách được đưa vào AI như dữ liệu không tin cậy.
- Gọi OpenAI Chat Completions bằng `fetch` (không thêm thư viện) qua interface `AiProvider`; test thay bằng bản giả.

## Hành trình hoa, phân công florist và QC (`/admin/journeys`, `/florist/journeys`)

Mỗi đơn vị của mỗi dòng đơn có một hành trình với 5 bước tuần tự: `PREPARING`, `ARRANGING`, `QC`, `READY`, `HANDOVER`. Hành trình được tạo khi admin chuyển đơn sang `CONFIRMED`. Không cần migration (dùng bảng `fulfillment.*` sẵn có).

- **Admin** (`/api/v1/admin/journeys`, role ADMIN): `GET /` (lọc `status`, `assigned`, `open`, `floristId`, `search` theo mã đơn, phân trang), `GET /florists` (florist kèm số việc đang làm), `GET /:id`, `POST /:id/assign`, `POST /:id/unassign`, `POST /:id/qc`, `POST /:id/steps/:step/start|complete`, `POST /:id/steps/:step/photos`.
- **Florist** (`/api/v1/florist/journeys`, role FLORIST): `GET /` (chỉ việc của mình), `GET /:id`, `POST /:id/steps/:step/start|complete`, `POST /:id/steps/:step/photos`. Hành trình không phải của mình trả `404 JOURNEY_NOT_FOUND`.
- **Quyền theo bước**: florist được phân công làm `PREPARING`, `ARRANGING`, `READY`; `QC` và `HANDOVER` chỉ admin. Admin làm thay được mọi bước. Vi phạm trả `403 FORBIDDEN`.
- **QC**: `{ "result": "APPROVED" | "REJECTED", "remarks": "..." }`, từ chối bắt buộc có `remarks`. Từ chối đưa `ARRANGING` về `REWORK_REQUIRED` để làm lại, lần QC sau tăng `attempt_number`.
- **Ảnh**: multipart field `image` (JPG, PNG, WebP, tối đa 5MB) cùng `caption` và `isPublic`. Khách chỉ thấy ảnh công khai, ở `GET /orders/:id` (trường `journeys`).
- **Đồng bộ với đơn**: đơn có hành trình thì chuyển `SHIPPING` chỉ khi mọi hành trình đã `READY` hoặc `COMPLETED` (`409 JOURNEYS_NOT_READY`). Huỷ đơn thì hành trình thành `CANCELLED` và bỏ phân công. Đơn đã xác nhận trước tính năng này không có hành trình và không bị chặn.
- **Lỗi bước**: `409 INVALID_STEP_TRANSITION` (kèm `details.reason`), `409 JOURNEY_CLOSED`, `422 FLORIST_INVALID`.
- **Thời gian**: `unassigned_at` dùng đồng hồ của DB (`now()`) vì ràng buộc `unassigned_at >= assigned_at` so với `assigned_at` mặc định của DB; đồng hồ máy chạy BE có thể lệch.

## Migration

Các migration `0001`–`0003` (banner, OTP đặt lại mật khẩu và đăng nhập Google, giao dịch thanh toán) **đã được áp lên database** bằng cách chạy tay file SQL. Journal `meta/_journal.json` chưa có mục cho `0003` và thiếu snapshot `0002`–`0003` nên **không dùng `pnpm db:migrate`**: nó sẽ chạy lại các bảng đã có và lỗi.

Chỉ mục truy vấn bổ sung nằm ở `scripts/sql/add-query-indexes.sql` (idempotent): áp bằng `pnpm db:apply-indexes`.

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
| `REFRESH_SESSION_TTL_HOURS` | Không | `24` |
| `GOOGLE_CLIENT_ID` | Không | (trống: `POST /identity/google` trả 503) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Không | Gửi email OTP. Thiếu `SMTP_HOST` thì mail chỉ được in ra console ở môi trường phát triển (production không in). Mặc định `SMTP_PORT=587`. Gmail: dùng mật khẩu ứng dụng (App Password) cho `SMTP_PASS` |
| `FORGOT_PASSWORD_RATE_LIMIT_PER_15_MINUTES`, `RESET_PASSWORD_RATE_LIMIT_PER_15_MINUTES` | Không | `5`, `10` |
| `CORS_ORIGIN` | Không | `http://localhost:5173` |
| `COOKIE_SECURE` | Không | `false` |
| `DATABASE_SSL` | Không | `true` |
| `REGISTER_RATE_LIMIT_PER_HOUR` | Không | `5` |
| `LOGIN_RATE_LIMIT_PER_15_MINUTES` | Không | `10` |
| `REFRESH_RATE_LIMIT_PER_15_MINUTES` | Không | `30` |
| `CLOUDINARY_CLOUD_NAME` | Chỉ khi upload ảnh | - |
| `CLOUDINARY_API_KEY` | Chỉ khi upload ảnh | - |
| `CLOUDINARY_API_SECRET` | Chỉ khi upload ảnh | - |
| `OPENAI_API_KEY` | Chỉ khi dùng AI Designer | - |
| `OPENAI_MODEL` | Không | `gpt-4o-mini` |
| `AI_TIMEOUT_MS` | Không | `45000` |
| `DESIGN_GENERATION_LIMIT_PER_HOUR` | Không | `10` |

Thiếu `OPENAI_API_KEY` thì `/designs` tạo và tạo lại trả `503 AI_NOT_CONFIGURED`; xem lịch sử và các route khác vẫn hoạt động. Đặt khoá trong `BE/.env`, không commit.

Ba biến `CLOUDINARY_*` dùng chung cho ảnh sản phẩm và ảnh banner. Thiếu một trong ba thì các route upload/xóa ảnh trả `503 IMAGE_STORAGE_NOT_CONFIGURED`; các route còn lại vẫn hoạt động.

Cookie refresh dùng `HttpOnly`, `SameSite=Lax`, path `/api/v1/identity`; `Secure` luôn bật trong production hoặc khi `COOKIE_SECURE=true`. CORS chỉ cho phép đúng `CORS_ORIGIN` và bật credentials.

## Dữ liệu demo, kiểm tra toàn vẹn và tài liệu API

```bash
pnpm db:seed          # tạo tài khoản, danh mục, sản phẩm, nguyên liệu demo (chạy lại không nhân đôi)
pnpm db:integrity     # kiểm tra toàn vẹn dữ liệu (chỉ đọc), thoát mã 1 nếu có vi phạm
pnpm db:apply-indexes # áp chỉ mục bổ sung (idempotent)
```

- Seed dùng email `@demo.bloomcraft.local` và mã `DEMO-…` để tách khỏi dữ liệu test (`TEST…`). Mật khẩu lấy từ `DEMO_PASSWORD` (mặc định ghi trong `scripts/seed-demo.ts`).
- `api-docs/`: Postman collection (`BloomCraft.postman_collection.json`), environment và `openapi.json` (mô tả tối giản các route; chi tiết trường dữ liệu xem các phần trên).
- Log ghi dạng JSON một dòng, che trường nhạy cảm (mật khẩu, token, khoá). Mỗi phản hồi có header `X-Request-Id`; lỗi 500 trả kèm `details.requestId` để tra log. `GET /health` kiểm tra cả kết nối DB (503 nếu lỗi).

## Kiểm tra chất lượng

```bash
pnpm typecheck
pnpm typecheck:test
pnpm build
pnpm test
pnpm test:integration
```

Integration suite kết nối trực tiếp PostgreSQL thật qua `DATABASE_URL`. Các test mới dọn dữ liệu `TEST` (kể cả tài khoản) sau khi chạy; một số test cũ vẫn để lại tài khoản `test.*@bloomcraft.local`. Chỉ chạy suite trên database mà bạn cho phép chứa dữ liệu kiểm thử. `tests/integration/e2e-roles-and-flow.integration.test.ts` kiểm tra ma trận phân quyền và luồng mua COD → florist → QC → giao hàng.