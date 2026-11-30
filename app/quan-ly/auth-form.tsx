"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import styles from "./auth-form.module.css";

type AuthMode = "sign-in" | "sign-up";
type AuthAudience = "pharmacy" | "community";

export function AuthForm({
  mode,
  audience = "pharmacy",
}: {
  mode: AuthMode;
  audience?: AuthAudience;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSignUp = mode === "sign-up";
  const isCommunity = audience === "community";
  const signInPath = isCommunity ? "/tai-khoan/dang-nhap" : "/quan-ly/dang-nhap";
  const signUpPath = isCommunity ? "/tai-khoan/dang-ky" : "/quan-ly/dang-ky";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = isSignUp
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password });

      if (result.error) {
        setError(
          isSignUp
            ? "Không thể tạo tài khoản với thông tin này. Vui lòng kiểm tra lại hoặc thử email khác."
            : "Email hoặc mật khẩu chưa chính xác. Vui lòng thử lại.",
        );
        return;
      }

      router.replace(isCommunity ? "/" : "/quan-ly");
      router.refresh();
    } catch {
      setError("Chưa thể kết nối đến MedLink. Vui lòng thử lại sau.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.shell} aria-labelledby="auth-title">
        <div className={styles.brandPanel}>
          <Link className={styles.brand} href="/" aria-label="MedLink, về trang chủ">
            <span className={styles.brandMark}>
              <Activity size={19} strokeWidth={2.4} />
            </span>
            <span>MedLink</span>
          </Link>

          <div className={styles.brandCopy}>
            <span className={styles.kicker}>
              {isCommunity ? "CỘNG ĐỒNG MEDLINK" : "CỔNG ĐỐI TÁC Y TẾ"}
            </span>
            <h1>
              {isCommunity
                ? "Kết nối chăm sóc sức khỏe cùng MedLink."
                : "Kết nối chăm sóc sức khỏe, bắt đầu từ nhà thuốc."}
            </h1>
            <p>
              {isCommunity
                ? "Tạo tài khoản để lưu thông tin và kết nối với cộng đồng MedLink."
                : "Quản lý tồn kho, theo dõi lô thuốc và phối hợp cùng mạng lưới MedLink trong một không gian thống nhất."}
            </p>
          </div>

          <div className={styles.trustCard}>
            <span className={styles.trustIcon}>
              <ShieldCheck size={18} />
            </span>
            <span>
              <strong>Đăng nhập bảo mật</strong>
              <small>Mật khẩu được mã hóa, phiên làm việc được bảo vệ.</small>
            </span>
          </div>
          <div className={styles.decorativeOrbit} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className={styles.formPanel}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={15} />
            Về MedLink
          </Link>

          <div className={styles.formContent}>
            <span className={styles.formIcon}>
              {isSignUp ? <Activity size={20} /> : <LockKeyhole size={20} />}
            </span>
            <p className={styles.eyebrow}>
              {isCommunity ? "TÀI KHOẢN CỘNG ĐỒNG" : "KHÔNG GIAN NHÀ THUỐC"}
            </p>
            <h2 id="auth-title">
              {isSignUp
                ? isCommunity
                  ? "Tạo tài khoản MedLink"
                  : "Tạo tài khoản nhà thuốc"
                : "Đăng nhập"}
            </h2>
            <p className={styles.subtitle}>
              {isSignUp
                ? isCommunity
                  ? "Tạo tài khoản để bắt đầu sử dụng các tính năng dành cho thành viên."
                  : "Tạo tài khoản để bắt đầu kết nối với mạng lưới MedLink."
                : isCommunity
                  ? "Đăng nhập để tiếp tục kết nối với cộng đồng MedLink."
                  : "Đăng nhập để tiếp tục quản lý hoạt động nhà thuốc của bạn."}
            </p>

            <form className={styles.form} onSubmit={handleSubmit}>
              {isSignUp && (
                <label className={styles.field} htmlFor="name">
                  <span>Họ và tên</span>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Nguyễn Minh Anh"
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
              )}

              <label className={styles.field} htmlFor="email">
                <span>Email</span>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={isCommunity ? "ten@email.com" : "ten@nhathuoc.vn"}
                  maxLength={254}
                  required
                />
              </label>

              <label className={styles.field} htmlFor="password">
                <span>Mật khẩu</span>
                <span className={styles.passwordField}>
                  <input
                    id="password"
                    name="password"
                    type={passwordVisible ? "text" : "password"}
                    autoComplete={isSignUp ? "new-password" : "current-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={isSignUp ? "Tối thiểu 8 ký tự" : "Nhập mật khẩu"}
                    minLength={8}
                    maxLength={128}
                    required
                  />
                  <button
                    type="button"
                    className={styles.visibilityButton}
                    aria-label={passwordVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    aria-pressed={passwordVisible}
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>

              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}

              <button
                className={styles.submitButton}
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                {isSubmitting
                  ? "Đang xử lý…"
                  : isSignUp
                    ? "Tạo tài khoản"
                    : "Đăng nhập"}
              </button>
            </form>

            <p className={styles.switchMode}>
              {isSignUp ? "Đã có tài khoản? " : "Chưa có tài khoản? "}
              <Link href={isSignUp ? signInPath : signUpPath}>
                {isSignUp
                  ? "Đăng nhập"
                  : isCommunity
                    ? "Tạo tài khoản MedLink"
                    : "Tạo tài khoản nhà thuốc"}
              </Link>
            </p>

            <p className={styles.securityNote}>
              <ShieldCheck size={14} />
              Thông tin tài khoản được bảo vệ bằng phiên đăng nhập an toàn.
            </p>
          </div>
          <footer className={styles.footer}>
            <span>MedLink · Kết nối chăm sóc sức khỏe</span>
            <span>© 2026</span>
          </footer>
        </div>
      </section>
    </main>
  );
}
