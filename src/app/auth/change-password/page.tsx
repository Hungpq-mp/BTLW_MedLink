'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, KeyRound } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Field, Logo } from '@/components/CommonUI';
import { api, getErrorMessage } from '@/lib/api';
import { homeForRole } from '@/lib/routes';

export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, ready, setUser, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/auth');
    else if (!user.mustChangePassword) router.replace(homeForRole(user.role));
  }, [ready, user, router]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.auth.changePassword(currentPassword, newPassword);
      setUser(updated);
      router.replace(homeForRole(updated.role));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!ready || !user?.mustChangePassword) return null;

  return (
    <main className="contact-page">
      <header className="simple-nav">
        <Logo />
        <button className="text-link" type="button" onClick={() => void logout()}>Đăng xuất</button>
      </header>
      <div className="contact-wrap">
        <section className="contact-intro">
          <div className="eyebrow">BẢO MẬT TÀI KHOẢN</div>
          <h1>Đổi mật khẩu<br /><em>để tiếp tục.</em></h1>
          <p>Đây là lần đăng nhập đầu tiên. Hãy tạo mật khẩu mới để bảo vệ tài khoản của bạn.</p>
        </section>
        <section className="contact-card">
          <div className="card-heading">
            <div className="auth-icon"><KeyRound /></div>
            <div>
              <h2>Đổi mật khẩu bắt buộc</h2>
              <p>Mật khẩu mới cần có ít nhất 8 ký tự.</p>
            </div>
          </div>
          {error && <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span></div>}
          <form onSubmit={submit}>
            <Field
              label="Mật khẩu hiện tại"
              type="password"
              value={currentPassword}
              onChange={setCurrentPassword}
              required
            />
            <Field
              label="Mật khẩu mới"
              type="password"
              value={newPassword}
              onChange={setNewPassword}
              required
            />
            <Field
              label="Xác nhận mật khẩu mới"
              type="password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              required
            />
            <button className="btn btn-primary auth-submit" type="submit" disabled={saving}>
              {saving ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
