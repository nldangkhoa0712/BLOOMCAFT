# BloomCraft frontend

React + Vite + TypeScript frontend for BloomCraft.

## Prerequisites

- Node.js 22.12 or another runtime supported by Vite 8
- pnpm 9

## Local development

```powershell
pnpm install
Copy-Item .env.example .env
pnpm dev
```

`VITE_API_BASE_URL` configures the Axios base URL. BloomCraft uses the same `.env`
filename for development and production builds; update its value on the build machine.
Vite embeds every `VITE_*` value into the client bundle, so never put secrets in this file.

Identity requests use credentialed CORS because the backend stores the refresh token in
an `HttpOnly` cookie. The backend `CORS_ORIGIN` must exactly match the frontend origin.
The local backend configured by this repository is `http://localhost:5432`.

## Commands

- `pnpm dev` starts the Vite development server.
- `pnpm build` type-checks and creates a production build.
- `pnpm lint` runs Oxlint.
- `pnpm test` runs the Vitest suite once.
- `pnpm preview` serves the production build locally.

## Home hero carousel and banners

The home page hero (`src/features/home/components/HeroBanner.tsx`) is a carousel driven by
`GET /api/v1/banners`. Each slide has a background image, a heading and an optional subtitle.

- `HeroBanner` fetches banners and falls back to the static `StaticHero` while loading, on
  error, or when no banner is active, so the home page is never empty.
- `HeroCarousel` uses `embla-carousel-react` (the only carousel dependency). Autoplay is a
  6-second timer that pauses on hover and focus, through a pause/play button, and when the OS
  requests `prefers-reduced-motion` (autoplay and slide animation are then disabled). Off-screen
  slides are `inert`, and only the first slide renders the page `<h1>`.
- Text sits on a scrim built from the `background.main` design token so it stays readable in
  Light and Dark mode. Do not hard-code colors in the carousel.
- Banner images are Cloudinary URLs; `optimizeBannerImage` adds `f_auto,q_auto,c_limit,w_<n>`
  and leaves non-Cloudinary or already-transformed URLs untouched.

Admins manage banners at `/admin/banners` (create, edit, replace image, show/hide, reorder,
delete). At most 5 banners can be active at once; the API answers `422 BANNER_ACTIVE_LIMIT`
beyond that. Recommended image size is 1920×800 (about 21:9), JPG/PNG/WebP, up to 5MB.

## Checkout, orders and address book

All routes below require login (`ProtectedRoute`); the server data is per user and is removed from
the query cache on logout.

| Route | Page | Notes |
| --- | --- | --- |
| `/cart` | `CartPage` | "Thanh toán" links to `/checkout`; disabled while a line is unavailable, out of stock or over stock. |
| `/checkout` | `CheckoutPage` + `CheckoutForm` | Pick a saved address or enter a new one (optionally saved to the address book), delivery date, note. Only COD. The voucher field is shown disabled with a "Coming soon" badge. |
| `/account/orders` | `OrdersPage` | Paginated list (`?page=`), newest first. |
| `/account/orders/:orderId` | `OrderDetailPage` | Items, shipping, payment, totals and status timeline. The customer can cancel only while `PENDING`. A success banner shows right after placing an order. |
| `/account/profile` | `ProfilePage` | The profile form plus `AddressBook` (add, edit, delete, set default; max 10 addresses). |

Rules the UI relies on (the server stays authoritative; see `BE/README.md`):

- The checkout summary comes from `GET /api/v1/orders/quote` (subtotal, shipping fee, total and the
  allowed delivery-date range). The client never sends prices or the shipping fee; the order request
  only carries the address, delivery date, note and `saveAddress`.
- A `409 INSUFFICIENT_STOCK` response lists the lines that cannot be ordered (`details.items`);
  the form shows them, the cart is kept and the cart/quote queries are refetched.
- Delivery date is a date-only string (`YYYY-MM-DD`) shown with `formatDateOnly`, so it never
  shifts across time zones. Timestamps use `formatDateTime` in Vietnam time.
- Order status colours live in `features/orders/utils/orderStatus.ts` and use design tokens only.

Code lives in `src/features/addresses` and `src/features/orders` (types, `api` service with zod
contracts, query `hooks`, `schemas`, `components`, `pages`).

## Admin orders

Admins (role `ADMIN`) manage orders from the "Đơn hàng" item of the admin sidebar.

| Route | Page | Notes |
| --- | --- | --- |
| `/admin/orders` | `AdminOrdersPage` | 20 rows per page, newest first. Filters live in the URL: `status`, `paymentStatus`, `deliveryFrom`, `deliveryTo`, `search` (order number, recipient name or phone, debounced) and `page`. Invalid URL values are ignored. |
| `/admin/orders/:orderId` | `AdminOrderDetailPage` | Customer, shipping, items, payment, totals and the status history with who changed it. |

- The detail page shows only the actions the server allows (`transitions: { next, canCancel }`):
  one "next step" button and a cancel button. Moving forward asks for confirmation; cancelling
  opens `CancelOrderDialog`, which requires a reason (max 500 characters).
- "Giao hàng (xuất kho)" deducts stock on the server (see `BE/README.md`); the confirm dialog says
  so and that the order can no longer be cancelled after it.
- After any status change, success or failure, the detail, the order lists, the public catalog and
  the customer's order queries are refetched, because another admin may have changed the order and
  stock availability changes on shipping or cancelling.
- Errors surface as alerts: `422 INVALID_STATUS_TRANSITION` (state changed elsewhere) and
  `409 INVENTORY_MISMATCH` (stock does not match the order; nothing is written).

Code lives in `src/features/admin` (`api/adminOrderService.ts`, `hooks/useAdminOrders.ts`,
`utils/adminOrderHelpers.ts`, `pages/AdminOrder*Page.tsx`, `components/CancelOrderDialog.tsx`).
Status labels and badge colours are shared with the customer pages through `features/orders`.

## Auth pages

`AuthLayout` (shared by `/login` and `/register`) renders a "Quay lại trang chủ" link above the
card so visitors who only want to browse can return to `/` from both pages.

## Source layout

- `src/app` contains app-wide providers, Redux store, TanStack Query, and router configuration.
- `src/features` contains domain features and their pages/components.
- `src/shared` contains cross-feature Axios clients, interceptors, configuration, form,
  layout, and UI code.
