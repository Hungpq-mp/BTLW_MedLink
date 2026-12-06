# MEDLINK P1/P2 Fix Report

Ngày kiểm tra: 2026-12-05

## 1. Các lỗi đã phát hiện

- Các API quản trị bệnh viện vẫn cho `staff` hoặc không đồng nhất với quyền handler.
- API partial update thành viên ghi `NULL` cho các trường không được truyền và luôn ghi lại ba trường cùng lúc.
- Chưa kiểm tra khoa/phòng thuộc đúng bệnh viện trước khi tạo/gán thành viên.
- Cập nhật role thành viên đã thu hồi role hệ thống trên toàn hệ thống, có nguy cơ ảnh hưởng tổ chức khác và `super_admin`.
- Luồng staff application cho phép liên kết tài khoản dựa trên email mà không xác nhận chủ sở hữu tài khoản; cho phép tạo lại application và tự cập nhật đơn đã xử lý.
- Luồng emergency cho phép cập nhật tiếp ca đã đóng.
- Luồng hủy hóa đơn chưa có thao tác hoàn kho chính xác và idempotent.
- Cập nhật license từ `/api/auth/me` có thể tác động đến tất cả membership của user.
- Thiếu test runner/test P1 trong dự án.
- Dự án chưa cấu hình ESLint script/dependency để chạy lint.

## 2. Các lỗi đã sửa

- Hạn chế API xem/thêm/sửa thành viên, khoa/phòng và yêu cầu tham gia chỉ còn `hospital_admin`/`department_admin`.
- Thêm kiểm tra UUID và validation cho member update.
- Member update chỉ thay đổi các trường thực sự có trong body; phân biệt `undefined`, `null` và chuỗi rỗng.
- Thêm kiểm tra department thuộc hospital và kiểm tra department trước khi gán, chuyển hoặc duyệt.
- Chỉ thu hồi role hệ thống khi role đó không còn được active membership của tổ chức khác sử dụng; bảo toàn `super_admin`.
- Chuyển staff application sang luồng đăng nhập bắt buộc, yêu cầu email trùng tài khoản đã xác thực và khóa duplicate application trong transaction.
- Ứng dụng không còn tự tạo tài khoản mới hoặc tài khoản chỉ dựa trên email gửi trong application.
- Thêm ghi nhận reviewer/reviewed_at trong luồng duyệt hiện có và chặn tiếp tục xử lý application không còn pending.
- Chặn sửa ca emergency khi trạng thái database đã là `closed`.
- Thêm action `cancel` cho hóa đơn, khóa hóa đơn, hoàn kho đúng một lần bằng `stock_movement`, chuyển sale sang `void` và payment sang trạng thái hoàn tiền/thất bại.
- Giới hạn cập nhật license trong `/api/auth/me` vào membership hospital mới nhất thay vì toàn bộ membership.
- Thêm unit test chạy bằng Node test runner cho UUID và partial nullable value.

## 3. Nguyên nhân gốc

- Handler từng dựa vào role từ `core.user_role` và membership nhưng không nhất quán ở từng thao tác.
- Partial update sử dụng toán tử `||`/gán cả object thay vì kiểm tra field presence.
- Thiếu kiểm tra liên kết foreign-key ở tầng nghiệp vụ giữa department và hospital.
- `core.user_role` là global role table trong khi quyền tổ chức nằm ở `core.org_member`; code cũ cập nhật/thu hồi như hai model là một.
- Staff application xử lý anonymous và upsert application, dễ tạo tài khoản dựa email chưa xác minh và duyệt trùng.
- Một số route emergency/pharmacy chỉ kiểm tra resource qua owner query ngoài transaction hoặc không có trạng thái kết thúc idempotent.

## 4. File đã thay đổi

- `src/app/api/hospital-admin/members/[id]/route.ts`
- `src/app/api/hospital-admin/members/route.ts`
- `src/app/api/hospital-admin/departments/route.ts`
- `src/app/api/hospital-admin/join-requests/route.ts`
- `src/app/api/hospital-admin/join-requests/[id]/route.ts`
- `src/app/api/auth/staff-application/route.ts`
- `src/app/api/auth/me/route.ts`
- `src/app/api/emergencies/[id]/route.ts`
- `src/app/api/sales/[id]/route.ts`
- `src/server/p1Validation.ts`
- `tests/p1-validation.test.ts`
- `package.json`
- `tsconfig.json`

## 5. API đã cập nhật

- `PATCH /api/hospital-admin/members/[id]`
- `GET/POST /api/hospital-admin/members`
- `GET/POST /api/hospital-admin/departments`
- `GET /api/hospital-admin/join-requests`
- `PATCH /api/hospital-admin/join-requests/[id]`
- `POST /api/auth/staff-application`
- `PATCH /api/auth/me`
- `PATCH /api/emergencies/[id]`
- `PATCH /api/sales/[id]`

## 6. Test đã viết

- Unit: UUID hợp lệ/không hợp lệ.
- Unit: phân biệt trường không được truyền, `null` và chuỗi rỗng.
- Chưa có integration/E2E tự động trong repository sẵn có.

## 7. Kết quả typecheck

`FIXED`

`pnpm typecheck` pass.

## 8. Kết quả lint

`NEEDS CONFIGURATION`

Không có ESLint dependency và không có script lint trong package. Đã chạy `pnpm exec eslint .`, kết quả: executable `eslint` không tồn tại.

## 9. Kết quả build

`FIXED`

`pnpm build` pass, Next.js 16.4.6 compiled, generated types và 47 trang static.

## 10. Kết quả test

`FIXED`

`pnpm test` pass: 2 test, 0 fail.

Không chạy integration/E2E có sẵn vì không có test runner, fixture DB hoặc Playwright test trong dự án hiện tại.

## 11. Lỗi còn tồn tại

- `NOT FIXED`: chưa chạy toàn bộ luồng integration P1/P2 bằng PostgreSQL thực.
- `NOT FIXED`: chưa có test tự động cho oversell, thanh toán trùng, hủy đơn restock, patient record IDOR, và emergency assignment concurrency.
- `NOT FIXED`: chưa audit đầy đủ mọi route chưa được liệt kê do quy mô hệ thống và thiếu database test environment.
- `NEEDS CONFIGURATION`: E2E/browser test cần môi trường app và tài khoản test.
- `NEEDS CONFIGURATION`: lint cần bổ sung ESLint dependency/config theo quy trình riêng.

Các phần P0 không được thay đổi:

- `env.txt`, `.env*`, credentials, secrets
- demo/production seed
- fallback mật khẩu demo
- cơ chế cấu hình P0 đã audit

## 12. Phần cần môi trường bên ngoài

- PostgreSQL + PostGIS để chạy integration transaction/concurrency.
- Tài khoản test/seed theo `SEED_TEST_ACCOUNTS`.
- Cấu hình JWT, cookie, OCR và VietQR nếu cần test luồng liên quan.
- Hạ tầng browser/E2E và dữ liệu không nhạy cảm.
