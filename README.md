# MedLink — Next.js + TypeScript

Ứng dụng web hỗ trợ **tra cứu thuốc, chia sẻ thuốc giữa các cơ sở y tế, hỗ trợ cấp cứu trên bản đồ và quản trị bệnh viện**, xây bằng **Next.js 16 (App Router) + TypeScript**. Đây là bản chuyển đổi của **BTL-LT_Web** (Express + Vite/React): backend Express được thay bằng Route Handlers (`src/app/api/**`), nên chỉ còn **một** server và **một** origin — không cần CORS, không cần chạy hai terminal. Riêng tính năng nhận dạng đơn thuốc dùng thêm một **OCR server Python** (PaddleOCR) chạy riêng.

## Mục lục

1. [Tính năng](#tính-năng)
2. [Yêu cầu hệ thống](#yêu-cầu-hệ-thống)
3. [Cài đặt và chạy nhanh](#cài-đặt-và-chạy-nhanh)
4. [Đăng nhập lần đầu và tài khoản kiểm thử](#đăng-nhập-lần-đầu-và-tài-khoản-kiểm-thử)
5. [OCR server (nhận dạng đơn thuốc)](#ocr-server-nhận-dạng-đơn-thuốc)
6. [Biến môi trường](#biến-môi-trường)
7. [Các lệnh thường dùng](#các-lệnh-thường-dùng)
8. [Triển khai production](#triển-khai-production)
9. [Xử lý sự cố](#xử-lý-sự-cố)
10. [Bảo mật và Git](#bảo-mật-và-git)
11. [Cấu trúc thư mục](#cấu-trúc-thư-mục)
12. [Bảng đối chiếu Express → Next.js](#bảng-đối-chiếu-express--nextjs)
13. [Thay đổi hành vi cần biết](#thay-đổi-hành-vi-cần-biết)

## Tính năng

- **Xác thực và phân quyền**: đăng ký, đăng nhập, quên/đặt lại/đổi mật khẩu; đăng ký nhân viên và đăng ký cơ sở y tế chờ duyệt.
- **Nhóm vai trò và phạm vi truy cập**, mỗi nhóm có trang chủ riêng:

  | Vai trò | Trang chủ | Mô tả |
  |---|---|---|
  | `patient` | `/patient` | Bệnh nhân: tra cứu thuốc, lưu đơn thuốc, gửi yêu cầu, báo cấp cứu |
  | `staff` | `/dashboard` | Nhân viên y tế: xử lý yêu cầu, tồn kho, cấp cứu |
  | `hospital_admin`, `department_admin` | `/hospital-admin` | Quản trị bệnh viện: khoa/phòng, nhân sự, duyệt yêu cầu tham gia |
  | `admin`, `super_admin`, `ops_admin` | `/admin` | Quản trị vận hành hệ thống: bệnh viện, người dùng, nhân sự và hồ sơ đăng ký |
  | `medical_reviewer` | `/admin` | Xem và xử lý dữ liệu cấp cứu theo quyền chuyên môn |
  | `content_moderator` | `/admin` | Kiểm duyệt nội dung thuốc và tin chia sẻ |

- **Thuốc và tồn kho**: danh mục thuốc, lô/tồn kho, yêu cầu chia sẻ thuốc (tự trừ/hoàn kho khi đổi trạng thái).
- **Cấp cứu và bản đồ**: báo cấp cứu, tìm bệnh viện gần nhất, dẫn đường qua Vietmap.
- **Nhận dạng đơn thuốc (OCR)**: chụp/tải ảnh đơn thuốc, hệ thống đề xuất danh sách thuốc để người dùng chỉnh sửa rồi lưu.
- **Trợ lý sức khỏe (chatbot)**: dùng Groq (`llama-3.3-70b-versatile`), chỉ cung cấp thông tin phổ thông, không chẩn đoán hay kê đơn.

## Yêu cầu hệ thống

| Thành phần | Yêu cầu |
|---|---|
| Node.js | 20.9 trở lên (yêu cầu của Next.js 16) |
| pnpm | Phiên bản khai báo trong `packageManager` của `package.json`. Cài nhanh: `corepack enable` |
| PostgreSQL | Có extension **PostGIS**; ứng dụng còn dùng `pgcrypto`, `pg_trgm`, `unaccent` (thường nằm trong gói contrib) |
| Python | **3.10–3.13** (chỉ cần cho OCR server). Python 3.14 chưa dùng được vì PaddlePaddle chưa có bản cho nó |
| Internet | Lần đầu chạy OCR server để tải model; chạy chatbot, bản đồ, gửi email |
| Khóa dịch vụ (tùy chọn) | Vietmap (bản đồ), Groq (chatbot), SMTP (email) |

## Cài đặt và chạy nhanh

### 1. Lấy mã nguồn và cài thư viện

```bash
pnpm install
```

### 2. Tạo cơ sở dữ liệu PostgreSQL

Ứng dụng **không tự tạo database**, chỉ tạo schema và extension bên trong database đã có. Tạo database trước:

```sql
CREATE DATABASE medlink;
```

Khi khởi tạo schema, ứng dụng chạy `CREATE EXTENSION IF NOT EXISTS` cho `postgis`, `pgcrypto`, `pg_trgm`, `unaccent`. PostGIS không phải extension "trusted", nên tài khoản trong `DATABASE_URL` cần đủ quyền (ví dụ superuser), hoặc bạn cài sẵn các extension này bằng tài khoản quản trị trước.

### 3. Cấu hình biến môi trường

```bash
cp .env.example .env.local      # Windows PowerShell: Copy-Item .env.example .env.local
```

Mở `.env.local` và điền tối thiểu:

```env
DATABASE_URL=postgresql://postgres:<mật_khẩu>@localhost:5432/medlink
JWT_SECRET=<chuỗi-ngẫu-nhiên-dài>
BOOTSTRAP_ADMIN_EMAIL=admin@medlink.vn
BOOTSTRAP_ADMIN_USERNAME=admin
BOOTSTRAP_ADMIN_PASSWORD=<mật_khẩu_tối_thiểu_8_ký_tự>
HOSPITAL_INITIAL_PASSWORD=<mật_khẩu_tối_thiểu_8_ký_tự>
```

Các khóa còn lại (Vietmap, Groq, SMTP, OCR) chỉ cần khi dùng tính năng tương ứng; xem [Biến môi trường](#biến-môi-trường). **Không commit `.env.local`.**

### 4. Chạy ứng dụng

```bash
pnpm dev                        # http://localhost:3000
```

Lần gọi API đầu tiên sẽ tự tạo schema và seed dữ liệu demo (khu vực, nhà thuốc, danh mục thuốc, lô/tồn kho, cơ sở y tế). Có thể mất vài giây. Kiểm tra nhanh:

```bash
curl http://localhost:3000/api/health      # {"ok":true,"database":...}
```

Mỗi lần ứng dụng khởi tạo kết nối database, seed cũng tạo thêm 15 bệnh viện, 15 nhà thuốc và 45 sản phẩm demo, kèm danh mục thuốc, lô, giá, nhà cung cấp, phiếu nhập và tồn kho. Chạy lại seed bằng cách khởi động lại ứng dụng. Các địa chỉ, điện thoại, giấy phép và tọa độ trong nhóm này là dữ liệu mô phỏng; tọa độ chỉ đại diện khu vực, không dùng để dẫn đường ngoài đời. Có thể kiểm tra kết quả bằng `scripts/verify-healthcare-demo-seed.sql`.

### 5. (Tùy chọn) Chạy OCR server

Chỉ cần khi dùng tính năng nhận dạng đơn thuốc. Xem [OCR server](#ocr-server-nhận-dạng-đơn-thuốc).

## Đăng nhập lần đầu và tài khoản kiểm thử

- **Quản trị viên đầu tiên**: khai báo đủ ba biến `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` trong `.env.local`, rồi khởi động (hoặc khởi động lại) ứng dụng để seed tạo tài khoản, sau đó đăng nhập tại `/auth`. Seed chỉ tạo tài khoản nếu chưa có; đổi biến môi trường về sau **không** đặt lại mật khẩu đang dùng.
- **Tài khoản bệnh viện, nhà thuốc và nhân viên** được duyệt/tạo mới dùng mật khẩu ban đầu là `HOSPITAL_INITIAL_PASSWORD`. Họ phải đổi mật khẩu ở lần đăng nhập đầu tiên; API nghiệp vụ bị khóa cho đến khi đổi xong.
- **Tài khoản kiểm thử (chỉ development)**: đặt `SEED_TEST_ACCOUNTS=true` để tạo `hospital_test`, `staff_test`, `patient_test` cùng một bệnh viện kiểm thử. Cả ba dùng `HOSPITAL_INITIAL_PASSWORD`; tài khoản bệnh viện và nhân viên phải đổi mật khẩu lần đầu. Seed này không chạy ở production (bật sẽ báo lỗi) và không ghi đè mật khẩu đã đổi.
- **Tài khoản bệnh viện và nhà thuốc demo**: seed tạo 15 tài khoản quản trị bệnh viện (`hospital_01` đến `hospital_15`) và 15 tài khoản dược sĩ quản trị nhà thuốc (`pharmacy_01` đến `pharmacy_15`). Mật khẩu lấy từ `DEMO_ACCOUNT_PASSWORD`, sau đó `HOSPITAL_INITIAL_PASSWORD`; khi không khai báo biến nào trong development, mật khẩu mặc định là `MedLink@2026`. Tài khoản mới bắt buộc đổi mật khẩu lần đầu và seed không ghi đè mật khẩu đã đổi.
- **Đăng ký cơ sở y tế / nhân viên mới**: người dùng gửi đơn tại `/professional-access`, `/hospital-registration` hoặc `/pharmacy-registration`. Quản trị viên duyệt hồ sơ bệnh viện/nhà thuốc; quản trị viên hoặc quản trị bệnh viện duyệt nhân viên.

## OCR server (nhận dạng đơn thuốc)

Là một dịch vụ Flask trong thư mục `ocr-server/`, dùng [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) (PaddleOCR 3.7, mặc định model PP-OCRv6, ngôn ngữ `vi`). Ứng dụng Next.js gọi tới `OCR_URL` (mặc định `http://127.0.0.1:5001`). Ảnh chỉ được gửi tới OCR server đã cấu hình và **không được lưu**.

### Cài đặt

**Windows** (khuyên dùng): script tự chọn Python 3.12 (hỗ trợ 3.10–3.13), tạo virtualenv tại `%LOCALAPPDATA%\MedLink\ocr-server-venv-<phiên bản>` và cài thư viện.

```powershell
cd ocr-server
.\install.ps1
```

Nếu chưa có Python 3.12: `winget install --id Python.Python.3.12 --exact`, **mở terminal mới** rồi chạy lại `install.ps1`. Nếu PowerShell chặn script: `powershell -ExecutionPolicy Bypass -File .\install.ps1`.

**Cài thủ công** (mọi hệ điều hành), trong thư mục `ocr-server`:

```powershell
# Windows
py -3.12 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

```bash
# Linux / macOS
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

> Luôn dùng `python -m pip` để chắc chắn cài đúng virtualenv đang kích hoạt. Thư mục `.venv` **không** được commit (đã khai báo trong `.gitignore`).

### Chạy

```bash
python ocr_server.py            # lắng nghe cổng OCR_PORT (mặc định 5001)
```

Lần khởi động đầu tiên, PaddleOCR tải model nhận dạng về máy (cần Internet, lưu ở thư mục `.paddlex` trong thư mục người dùng), nên cần chờ. Khi sẵn sàng sẽ thấy log `PaddleOCR model loaded!`. Sau đó giữ server chạy song song với `pnpm dev`.

Kiểm tra (mở terminal khác, chạy từ thư mục gốc dự án):

```bash
curl http://127.0.0.1:5001/health
curl -F "image=@test_data/don-thuoc-1016.png" http://127.0.0.1:5001/ocr/prescription
```

### Giao diện HTTP

| Method | Đường dẫn | Mô tả |
|---|---|---|
| `GET` | `/health` | Trạng thái server: `{"status":"ok","model_loaded":true,"engine":"paddleocr"}` |
| `POST` | `/ocr/prescription` | Nhận ảnh đơn thuốc (multipart, trường `image`, tối đa 10 MB), trả `{success, items:[{name, quantity, unit, prescriptionRequired}], rawText}` |
| `POST` | `/ocr` | Đọc hóa đơn: trả `{success, amount, storeName, date, rawText}` |

Phía Next.js (`/api/prescription`) chỉ nhận JPEG/PNG/WebP, tối đa 10 MB, tối đa 30 thuốc mỗi ảnh, và hết hạn sau 90 giây.

### Cấu hình OCR server

Đặt các biến này trong môi trường của tiến trình OCR server (không thuộc `.env.local` của Next.js):

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `OCR_PORT` | `5001` | Cổng dịch vụ |
| `PADDLEOCR_VERSION` | (trống) | `PP-OCRv6` hoặc `PP-OCRv5`. Trống = mặc định của PaddleOCR cho tiếng Việt (PP-OCRv6). Thử `PP-OCRv5` nếu kết quả tiếng Việt chưa tốt |
| `PADDLEOCR_DEVICE` | `cpu` | `cpu` hoặc `gpu:0` |
| `OCR_MAX_SIDE` | `2560` | Cạnh dài tối đa (px) của ảnh trước khi OCR; ảnh lớn hơn sẽ được thu nhỏ |
| `PADDLEOCR_MKLDNN` | tắt | `1` để bật tăng tốc oneDNN trên CPU. Mặc định tắt vì PaddlePaddle 3.x có thể báo lỗi `ConvertPirAttribute2RuntimeAttribute` |
| `OCR_DOC_ORIENTATION` | tắt | `1` để tự xoay ảnh scan bị lật (tải thêm một model nhỏ) |

Ví dụ PowerShell: `$env:PADDLEOCR_VERSION="PP-OCRv5"; python ocr_server.py`

### Chạy bằng GPU (tùy chọn)

Cần card NVIDIA. Bản `paddlepaddle` trên PyPI chỉ chạy CPU, nên phải cài bản GPU từ kho của Paddle và gỡ bản CPU (hai bản dùng chung package `paddle`):

```powershell
python -m pip uninstall -y paddlepaddle
python -m pip install paddlepaddle-gpu -i https://www.paddlepaddle.org.cn/packages/stable/cu126/
python -c "import paddle; paddle.utils.run_check()"
$env:PADDLEOCR_DEVICE="gpu:0"
python ocr_server.py
```

- Dùng `cu126` nếu driver mới, đổi thành `cu118` nếu driver cũ (xem bảng tương thích trong tài liệu PaddlePaddle).
- Đừng chạy lại `pip install -r requirements.txt` sau khi cài GPU, vì nó kéo bản CPU về đè lên.
- Card RTX 50 trên Windows cần wheel riêng, xem tài liệu cài đặt PaddleX.

### Kiểm thử OCR server

```bash
cd ocr-server
python -m unittest                                   # test parser, adapter và endpoint (không cần tải model)
python smoke_test.py ../test_data/*.png              # chạy PaddleOCR thật trên ảnh mẫu, in văn bản và danh sách thuốc
```

`smoke_test.py` cần Internet ở lần đầu (tải model). Có thể chạy lại với `PADDLEOCR_VERSION` khác để so sánh chất lượng giữa các model.

### Lưu ý khi triển khai OCR server

- Server **không có xác thực** và đang mở CORS, nên chỉ chạy trong mạng nội bộ hoặc chặn truy cập từ bên ngoài bằng firewall; chỉ ứng dụng Next.js nên gọi được tới nó.
- Trên Linux có thể chạy bằng gunicorn (đã có trong `requirements.txt`), mỗi worker nạp một bản model nên nên dùng ít worker: `gunicorn -w 1 -b 127.0.0.1:5001 --timeout 120 ocr_server:app`. Gunicorn không chạy trên Windows.
- `start.sh` dùng cho môi trường container (giả định mã nguồn ở `/app/ocr-server`).

## Biến môi trường

Khai báo trong `.env.local` (mẫu ở `.env.example`). Biến không có tiền tố `NEXT_PUBLIC_` chỉ chạy trên server.

| Biến | Dùng ở | Ghi chú |
|---|---|---|
| `DATABASE_URL` | server | **Bắt buộc.** Chuỗi kết nối PostgreSQL/PostGIS |
| `JWT_SECRET` | server | **Bắt buộc ở production** (dev có giá trị mặc định) |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` | server | Cần khai báo cùng nhau để tạo super admin đầu tiên; mật khẩu tối thiểu 8 ký tự |
| `BOOTSTRAP_ADMIN_NAME` | server | Tên hiển thị (mặc định `System Administrator`) |
| `HOSPITAL_INITIAL_PASSWORD` | server | Mật khẩu ban đầu cho tài khoản bệnh viện/nhà thuốc/nhân viên; tối thiểu 8 ký tự, không commit giá trị thật |
| `SEED_TEST_ACCOUNTS` | server | Bật/tắt tạo tài khoản kiểm thử; chỉ dùng development, mặc định tắt |
| `APP_URL` | server | Gốc URL dùng trong email đặt lại mật khẩu (mặc định `http://localhost:3000`) |
| `COOKIE_SECURE` | server | `true` khi chạy HTTPS |
| `EMERGENCY_PHONE` | server | Số điện thoại đội điều phối dùng để gọi bác sĩ/xe cứu thương |
| `NEXT_PUBLIC_EMERGENCY_PHONE` | client | Số thử nút gọi SOS khi chạy `pnpm dev`; để trống dùng 115, production luôn dùng 115 |
| `VIETMAP_API_KEY` | server | Key Vietmap Route, Reverse, Geocode và Place API |
| `NEXT_PUBLIC_VIETMAP_TILEMAP_API_KEY` | client | Key tile map (trước là `VITE_VIETMAP_TILEMAP_API_KEY`); được nhúng vào bundle trình duyệt |
| `GROQ_API_KEY` | server | Key Groq cho trợ lý sức khỏe; thiếu key thì chatbot báo lỗi |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | server | Không cấu hình thì email được in ra console |
| `OCR_URL` | server | URL nội bộ của OCR server (mặc định `http://127.0.0.1:<OCR_PORT>`) |
| `OCR_PORT` | server + OCR server | Cổng OCR (mặc định `5001`); dùng để suy ra `OCR_URL` mặc định và làm cổng lắng nghe của OCR server |

Các biến riêng của OCR server (`PADDLEOCR_*`, `OCR_MAX_SIDE`, `OCR_DOC_ORIENTATION`) nằm ở [phần OCR](#cấu-hình-ocr-server).

## Các lệnh thường dùng

| Lệnh | Tác dụng |
|---|---|
| `pnpm dev` | Chạy chế độ phát triển (http://localhost:3000) |
| `pnpm build` | Build production |
| `pnpm start` | Chạy bản build production |
| `pnpm typecheck` | Kiểm tra kiểu TypeScript (`tsc --noEmit`) |
| `python ocr-server/ocr_server.py` | Chạy OCR server |
| `python -m unittest` (trong `ocr-server/`) | Chạy test của OCR server |

## Triển khai production

```bash
pnpm build && pnpm start
```

Checklist trước khi lên production:

- Đặt `JWT_SECRET` ngẫu nhiên, đủ dài (thiếu sẽ báo lỗi thay vì dùng secret mặc định).
- Đặt `APP_URL` đúng domain công khai và `COOKIE_SECURE=true` khi chạy sau HTTPS.
- **Không** bật `SEED_TEST_ACCOUNTS` (bật ở production sẽ báo lỗi).
- Đặt `HOSPITAL_INITIAL_PASSWORD` và `BOOTSTRAP_ADMIN_*` bằng giá trị mạnh, không dùng giá trị mẫu.
- Chạy OCR server trong mạng nội bộ và trỏ `OCR_URL` tới nó.
- Cấu hình SMTP thật để gửi email đặt lại mật khẩu.

## Xử lý sự cố

| Triệu chứng | Nguyên nhân và cách xử lý |
|---|---|
| `ModuleNotFoundError: No module named 'numpy'` (hoặc `flask`, `PIL`) khi chạy OCR server | Virtualenv chưa cài đủ thư viện hoặc đang dùng nhầm Python. Chạy `python -m pip install -r requirements.txt` trong venv đã kích hoạt |
| VS Code (Pylance) báo `Import "flask" could not be resolved` | Chọn đúng interpreter: `Ctrl+Shift+P` → **Python: Select Interpreter** → chọn Python trong venv; sau đó **Developer: Reload Window** |
| `No matching distribution found for paddlepaddle` | Python không phải 3.10–3.13 (ví dụ 3.14). Tạo lại venv bằng Python 3.12 |
| `ConvertPirAttribute2RuntimeAttribute not support ...` khi OCR | Lỗi oneDNN của PaddlePaddle 3.x trên CPU. Bản hiện tại đã tắt oneDNN mặc định; kiểm tra `PADDLEOCR_MKLDNN` không bị đặt thành `1`. Nếu vẫn lỗi, thử `PADDLEOCR_VERSION=PP-OCRv5` hoặc `python -m pip install paddlepaddle==3.2.2` |
| OCR server khởi động rất lâu lần đầu / lỗi tải model | Đang tải model từ Internet. Kiểm tra mạng/proxy; model được lưu trong thư mục `.paddlex` của người dùng nên các lần sau chạy nhanh |
| Trang đơn thuốc báo "Dịch vụ nhận dạng ảnh chưa sẵn sàng" | OCR server chưa chạy hoặc sai `OCR_URL`/`OCR_PORT`. Kiểm tra `curl http://127.0.0.1:5001/health` |
| "Nhận dạng ảnh mất quá nhiều thời gian" | Quá 90 giây. Thử ảnh nhỏ/rõ hơn, giảm `OCR_MAX_SIDE`, hoặc dùng GPU |
| Kết quả OCR thiếu hoặc sai thuốc | Thử ảnh chụp thẳng, đủ sáng, rõ chữ; so sánh `PP-OCRv6` và `PP-OCRv5` bằng `smoke_test.py` |
| Lỗi tạo extension `postgis` khi khởi tạo schema | Chưa cài PostGIS trên máy chủ PostgreSQL, hoặc tài khoản kết nối thiếu quyền tạo extension |
| Lỗi kết nối cơ sở dữ liệu | Kiểm tra `DATABASE_URL`, đã tạo database chưa, và PostgreSQL đang chạy |
| `pnpm: command not found` | Chạy `corepack enable` hoặc cài pnpm theo hướng dẫn chính thức |

## Bảo mật và Git

- **Không commit** `.env`, `.env.local`, `env.txt` (đã có trong `.gitignore`) vì chứa khóa API, mật khẩu cơ sở dữ liệu và SMTP.
- `.env.example` chỉ nên chứa **giá trị trống hoặc giá trị mẫu**. Nếu từng đưa khóa thật vào file này hoặc đã đẩy khóa lên repo, hãy **thu hồi và tạo khóa mới** (Vietmap, Groq, SMTP).
- Thư mục `.venv/`, `venv/`, `__pycache__/` (Python) và `node_modules/`, `.next/` (Node) **không** được commit. Nếu lỡ commit, gỡ bằng `git rm -r --cached <đường dẫn>`.
- Thư mục `test_data/` (ảnh đơn thuốc mẫu) đang nằm trong `.gitignore`; không đưa ảnh chứa thông tin bệnh nhân thật lên repo công khai.
- OCR server không có xác thực, xem [lưu ý triển khai](#lưu-ý-khi-triển-khai-ocr-server).

## Cấu trúc thư mục

```
src/
  app/
    layout.tsx, page.tsx, not-found.tsx
    auth/ (page, forgot/, reset/, change-password/)
    professional-access/  hospital-registration/  pharmacy-registration/  hospital-admin/
    dashboard/  admin/  patient/
    api/                      ← thay cho backend/src/routes/*.js
  views/                      ← các trang cũ (pages/*.tsx), là Client Components
  components/                 ← CommonUI, DashboardParts, EmergencyMap, HealthChatbot, vietmap, AppShell
  context/AuthContext.tsx     ← state đăng nhập + guard theo vai trò (thay App.tsx)
  lib/                        ← api.ts (client fetch), routes.ts
  server/                     ← db, auth, mail, http, schema, chatbotService, ... (chỉ chạy trên server)
  styles/  types/
ocr-server/
  ocr_server.py               ← Flask app: /health, /ocr, /ocr/prescription
  ocr_engine.py               ← lớp bọc PaddleOCR (tiền xử lý ảnh, chuyển đổi kết quả)
  prescription_parser.py      ← tách tên thuốc/số lượng/đơn vị từ văn bản OCR
  test_*.py, smoke_test.py    ← test và script chạy thử trên ảnh thật
  requirements.txt, install.ps1, start.sh
test_data/                    ← ảnh đơn thuốc mẫu (không commit)
```

## Bảng đối chiếu Express → Next.js

| Express | Next.js |
|---|---|
| `routes/auth.js` → `/auth/*` | `app/api/auth/{register,login,logout,me,forgot-password,reset-password,change-password,staff-application}/route.ts` |
| `routes/medicines.js` | `app/api/medicines/route.ts`, `[id]/route.ts` |
| `routes/requests.js` | `app/api/requests/route.ts`, `[id]/route.ts` |
| `routes/emergencies.js` | `app/api/emergencies/route.ts`, `[id]/route.ts` |
| `routes/hospitals.js`, `maps.js` | `app/api/hospitals/route.ts`, `app/api/maps/{route,reverse}/route.ts` |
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
- Nhận dạng đơn thuốc dùng **PaddleOCR** thay cho EasyOCR; giao diện HTTP của OCR server giữ nguyên nên phía Next.js không đổi.
