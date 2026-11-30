# BTLW_MedLink

## Seed tài khoản Super Admin

Thêm các biến sau vào `.env.local` trước khi chạy `pnpm seed:db`:

```env
SUPER_ADMIN_EMAIL=admin@example.com
SUPER_ADMIN_NAME=MedLink Admin
SUPER_ADMIN_PASSWORD=thay-bang-mat-khau-ngau-nhien-it-nhat-12-ky-tu
```

Thay email và mật khẩu mẫu bằng thông tin riêng của môi trường; không commit
`.env.local` hoặc chia sẻ mật khẩu. Mật khẩu phải có ít nhất 12 ký tự.

Seed tạo tài khoản Better Auth nếu email chưa tồn tại và gán vai trò
`super_admin` trong `core.user_role`. Nếu tài khoản đã tồn tại, seed giữ nguyên
mật khẩu hiện tại và chỉ gán lại vai trò. Bỏ trống cả ba biến thì bước seed
Super Admin được bỏ qua; chỉ cấu hình một phần sẽ báo lỗi.
