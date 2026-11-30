'use client';

import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';

export default function ResetPasswordPage({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Thiếu mã xác thực đặt lại mật khẩu trên đường dẫn.');
      return;
    }
    if (password.length < 8) {
      setError('Mật khẩu mới cần tối thiểu 8 ký tự.');
      return;
    }
    if (password !== confirm) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.auth.resetPassword(token, password);
      setDone(res.message || 'Đã đặt lại mật khẩu. Bạn có thể đăng nhập.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page is-login">
      <div className="auth-aside">
        <Link className="back-home" href="/auth"><ChevronLeft size={16} /> Quay lại đăng nhập</Link>
        <Logo light />
        <div className="auth-aside-copy">
          <div className="eyebrow">THIẾT LẬP MẬT KHẨU MỚI</div>
          <h1>Hoàn tất bảo mật<br /><em>tài khoản của bạn.</em></h1>
          <p>Tạo mật khẩu mới có tối thiểu 8 ký tự để tiếp tục sử dụng mạng lưới điều phối An Mạch.</p>
        </div>
        <div className="aside-foot">An Mạch · Bảo mật tài khoản</div>
      </div>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-icon"><ShieldCheck /></div>
          <div className="eyebrow">XÁC NHẬN ĐẶT LẠI</div>
          <h2>Tạo mật khẩu mới</h2>
          <p className="auth-desc">Liên kết chỉ sử dụng một lần và hết hạn sau 30 phút kể từ lúc được tạo.</p>

          {error && <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span></div>}
          {done ? (
            <div className="success-state">
              <CheckCircle2 size={38} />
              <h3>Đặt lại mật khẩu thành công</h3>
              <p>{done}</p>
              <Link className="btn btn-primary" href="/auth">Đăng nhập ngay <ArrowRight size={16} /></Link>
            </div>
          ) : (
            <form onSubmit={submit}>
              <Field
                label="Mật khẩu mới"
                type="password"
                value={password}
                onChange={setPassword}
                required
                placeholder="Tối thiểu 8 ký tự"
                hint="Nên kết hợp chữ hoa, chữ thường và số."
                icon={LockKeyhole}
              />
              <Field
                label="Nhập lại mật khẩu mới"
                type="password"
                value={confirm}
                onChange={setConfirm}
                required
                placeholder="Xác nhận mật khẩu"
                icon={LockKeyhole}
              />
              <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>
                {loading ? 'Đang cập nhật...' : 'Lưu mật khẩu mới'} <ArrowRight size={16} />
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
