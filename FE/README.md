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

## Auth pages

`AuthLayout` (shared by `/login` and `/register`) renders a "Quay lại trang chủ" link above the
card so visitors who only want to browse can return to `/` from both pages.

## Source layout

- `src/app` contains app-wide providers, Redux store, TanStack Query, and router configuration.
- `src/features` contains domain features and their pages/components.
- `src/shared` contains cross-feature Axios clients, interceptors, configuration, form,
  layout, and UI code.
