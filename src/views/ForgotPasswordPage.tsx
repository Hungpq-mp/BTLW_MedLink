'use client';

import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, KeyRound, Mail } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await api.auth.forgotPassword(email.trim());
      setMessage(res.message || 'Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu.');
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
          <div className="eyebrow">KHÔI PHỤC TÀI KHOẢN</div>
          <h1>Lấy lại quyền<br /><em>truy cập an toàn.</em></h1>
          <p>Nhập địa chỉ email đã đăng ký với MedLink để nhận liên kết đặt lại mật khẩu có hiệu lực trong 30 phút.</p>
        </div>
        <div className="aside-foot">MedLink · Bảo mật tài khoản</div>
      </div>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-icon"><KeyRound /></div>
          <div className="eyebrow">QUÊN MẬT KHẨU</div>
          <h2>Đặt lại mật khẩu</h2>
          <p className="auth-desc">Chúng tôi sẽ gửi một liên kết xác nhận đến email của bạn (hoặc hiển thị trong console API nếu chưa cấu hình SMTP).</p>

          {error && <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span></div>}
          {message && <div className="notice"><CheckCircle2 size={16} /><span>{message}</span></div>}

          <form onSubmit={submit}>
            <Field
              label="Email đã đăng ký"
              type="email"
              value={email}
              onChange={setEmail}
              required
              placeholder="email@example.com"
              hint="Áp dụng cho tài khoản bệnh nhân, nhân viên y tế và quản trị viên."
              icon={Mail}
            />
            <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>
              {loading ? 'Đang gửi...' : 'Gửi hướng dẫn đặt lại'} <ArrowRight size={16} />
            </button>
          </form>

          <div className="auth-switch">
            Đã nhớ mật khẩu? <Link className="inline-link" href="/auth">Quay lại đăng nhập</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
