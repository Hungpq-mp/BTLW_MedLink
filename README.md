# MedLink — Next.js + TypeScript

Bản chuyển đổi của **BTL-LT_Web** (Express + Vite/React) sang **một ứng dụng Next.js 16 (App Router) + TypeScript**.
Backend Express được thay bằng Route Handlers (`src/app/api/**`), nên chỉ còn **một** server và **một** origin — không cần CORS, không cần chạy hai terminal.

## Chạy thử

```bash
pnpm install
cp .env.example .env.local     # rồi điền DATABASE_URL, JWT_SECRET, ...
pnpm dev                       # http://localhost:3000
```

- Cần PostgreSQL có extension **PostGIS**. Lần gọi API đầu tiên sẽ tự tạo schema và seed dữ liệu demo cho
  khu vực, nhà thuốc, danh mục thuốc, lô/tồn kho và cơ sở y tế. Seed chỉ tạo tài khoản quản trị nếu đã
  cấu hình đủ biến `BOOTSTRAP_ADMIN_*`.
- Để khởi tạo quản trị viên đầu tiên, đặt `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_USERNAME` và
  `BOOTSTRAP_ADMIN_PASSWORD` trong `.env.local`, rồi khởi động lại ứng dụng để seed tạo tài khoản.
  Seed chỉ tạo tài khoản nếu chưa có; đổi biến môi trường sau đó không đặt lại mật khẩu đang dùng.
- Build production: `pnpm build && pnpm start`. Kiểm tra kiểu: `pnpm typecheck`.

## Biến môi trường

| Biến | Dùng ở | Ghi chú |
|---|---|---|
| `DATABASE_URL` | server | Chuỗi kết nối PostgreSQL/PostGIS |
| `JWT_SECRET` | server | **Bắt buộc ở production** (dev có giá trị mặc định) |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` | server | Cần khai báo cùng nhau để tạo super admin đầu tiên; mật khẩu tối thiểu 8 ký tự |
| `BOOTSTRAP_ADMIN_NAME` | server | Tên hiển thị (mặc định `System Administrator`) |
| `APP_URL` | server | Gốc URL dùng trong email đặt lại mật khẩu (mặc định `http://localhost:3000`) |
| `COOKIE_SECURE` | server | `true` khi chạy HTTPS |
| `EMERGENCY_PHONE`, `VIETMAP_API_KEY` | server | Số cấp cứu; key gọi Vietmap Route API |
| `SMTP_*`, `MAIL_FROM` | server | Không cấu hình thì email được in ra console |
| `NEXT_PUBLIC_VIETMAP_TILEMAP_API_KEY` | client | Key tile map (trước là `VITE_VIETMAP_TILEMAP_API_KEY`) |

## Cấu trúc

```
src/
  app/
    layout.tsx, page.tsx, not-found.tsx
    auth/ (page, forgot/, reset/)  professional-access/  dashboard/  admin/  patient/
    api/                      ← thay cho backend/src/routes/*.js
  views/                      ← các trang cũ (pages/*.tsx), là Client Components
  components/                 ← CommonUI, DashboardParts, EmergencyMap, vietmap, AppShell
  context/AuthContext.tsx     ← state đăng nhập + guard theo vai trò (thay App.tsx)
  lib/                        ← api.ts (client fetch), routes.ts
  server/                     ← db, auth, mail, http, schema, ... (chỉ chạy trên server)
  styles/  types/
```

## Bảng đối chiếu Express → Next.js

| Express | Next.js |
|---|---|
| `routes/auth.js` → `/auth/*` | `app/api/auth/{register,login,logout,me,forgot-password,reset-password,staff-application}/route.ts` |
| `routes/medicines.js` | `app/api/medicines/route.ts`, `[id]/route.ts` |
| `routes/requests.js` | `app/api/requests/route.ts`, `[id]/route.ts` |
| `routes/emergencies.js` | `app/api/emergencies/route.ts`, `[id]/route.ts` |
| `routes/hospitals.js`, `maps.js` | `app/api/hospitals/route.ts`, `app/api/maps/route/route.ts` |
| `routes/admin.js` | `app/api/admin/**` |
| `/health` | `app/api/health/route.ts` |
| `requireUser` + `requireRole` | `authed(roles, handler)` trong `server/auth.ts` |
| `asyncHandler` + error middleware | `handler()` trong `server/http.ts` (ném `HttpError`) |
| `initDb()` lúc khởi động | khởi tạo lười (1 lần/process) trong `server/db.ts`, có advisory lock |
| `sql/schema.sql` | `server/schema.ts` |
| `react-router-dom` | `next/link`, `next/navigation` |
| `import.meta.env.VITE_*` | `process.env.NEXT_PUBLIC_*` |

## Thay đổi hành vi cần biết

- API nay ở `/api/...` cùng origin với giao diện (trước là `http://localhost:4000/...`).
- Lỗi 5xx không còn trả `err.message` thô ra client (chỉ trả "Lỗi máy chủ", chi tiết nằm trong log).
- Logic đổi trạng thái yêu cầu chia sẻ (trừ/hoàn kho) trước đây bị lặp ở `requests.js` và `admin.js`, nay gộp vào `server/shareRequests.ts` (giữ nguyên thông báo lỗi và dạng response của từng route).
- Thiếu `JWT_SECRET` ở production sẽ báo lỗi thay vì dùng secret mặc định.
- Link đặt lại mật khẩu trỏ về `APP_URL` (cổng 3000 thay vì 5173).
- Bảo vệ trang theo vai trò vẫn ở phía client (như bản gốc); dữ liệu thì luôn được kiểm tra quyền ở phía API.
