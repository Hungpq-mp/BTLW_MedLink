'use client';

import React, { useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Activity, AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, LockKeyhole,
  Mail, Phone, Stethoscope, UserRound
} from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';
import type { AuthMode, User } from '@/types';

interface AuthPageProps {
  mode: AuthMode;
  setMode: (mode: AuthMode) => void;
  onLogin: (user: User) => void;
  onContact: () => void;
  goHome: () => void;
}

interface RegisterForm {
  username: string;
  name: string;
  phone: string;
  email: string;
  birthYear: string;
  address: string;
  bloodType: string;
  condition: string;
}

type RegisterField = keyof RegisterForm;

export default function AuthPage({ mode, setMode, onLogin, onContact, goHome }: AuthPageProps) {
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [form, setForm] = useState({ username: '', name: '', phone: '', email: '', birthYear: '', address: '', bloodType: '', condition: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const update = (key: RegisterField, value: string) =>
    setForm(previous => ({ ...previous, [key]: value }));
  const switchMode = (next: AuthMode) => {
    setNotice('');
    setError('');
    setPassword('');
    setMode(next);
  };

  const submitRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await api.auth.register({ ...form, password });
      await api.auth.logout().catch(() => {});
      setNotice('Tạo tài khoản thành công. Bạn có thể đăng nhập bằng tên đăng nhập hoặc email vừa đăng ký.');
      setIdentity(form.username || form.email);
      setPassword('');
      setMode('login');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const submitLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const user = await api.auth.login(identity, password);
      onLogin(user);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const proEntry = (
    <button type="button" className="professional-entry" onClick={onContact}>
      <span className="pro-icon"><Stethoscope size={18} /></span>
      <span><b>Dành cho nhân viên y tế / cơ sở y tế</b><small>Gửi yêu cầu chuyên môn hoặc đăng ký bệnh viện, nhà thuốc</small></span>
      <ArrowRight size={17} />
    </button>
  );

  return (
    <div className={'auth-page ' + (mode === 'login' ? 'is-login' : 'is-register')}>
      <div className="auth-aside">
        <button className="back-home" onClick={goHome}><ChevronLeft size={16} /> Trang chủ</button>
        <Logo light />
        <div className="auth-aside-copy">
          <div className="eyebrow">KẾT NỐI NGUỒN LỰC Y TẾ</div>
          <h1>Chung tay để<br /><em>không ai bị bỏ lại.</em></h1>
          <p>Một kết nối nhỏ hôm nay có thể tạo nên khác biệt lớn cho hành trình chăm sóc sức khỏe ngày mai.</p>
          <div className="aside-stat">
            <div><b>01</b><span>Mạng lưới kết nối</span></div>
            <div><b>∞</b><span>Giá trị sẻ chia</span></div>
          </div>
        </div>
        <div className="aside-foot">MedLink · Kết nối để sẻ chia</div>
      </div>

      <main className="auth-main">
        <div className={'auth-slider-viewport ' + (mode === 'login' ? 'show-login' : 'show-register')}>
          <div className="auth-slider-track">
            <section className="auth-panel register-panel" aria-hidden={mode !== 'register'}>
              <div className="auth-card">
                <div className="auth-icon"><Activity /></div>
                <div className="eyebrow">BẮT ĐẦU CÙNG MedLink</div>
                <h2>Tạo tài khoản</h2>
                <p className="auth-desc">Điền thông tin để tham gia mạng lưới kết nối và sẻ chia nguồn lực y tế.</p>
                {error && mode === 'register' && <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span></div>}
                <form onSubmit={submitRegister}>
                  <div className="form-two">
                    <Field label="Tên đăng nhập" value={form.username} onChange={v => update('username', v)} required placeholder="Ví dụ: tranbinh" hint="Dùng để đăng nhập sau này." icon={UserRound} />
                    <Field label="Họ và tên" value={form.name} onChange={v => update('name', v)} required placeholder="Nguyễn Văn A" hint="Tên đầy đủ theo giấy tờ." icon={UserRound} />
                  </div>
                  <div className="form-two">
                    <Field label="Số điện thoại" value={form.phone} onChange={v => update('phone', v)} required placeholder="09xx xxx xxx" hint="Dùng để xác minh và liên hệ." icon={Phone} />
                    <Field label="Email" type="email" value={form.email} onChange={v => update('email', v)} required placeholder="email@example.com" hint="Email đang sử dụng." icon={Mail} />
                  </div>
                  <div className="form-two">
                    <Field label="Năm sinh" type="number" value={form.birthYear} onChange={v => update('birthYear', v)} placeholder="Ví dụ: 1998" hint="Nhập năm sinh của bạn." />
                    <Field label="Địa chỉ" value={form.address} onChange={v => update('address', v)} placeholder="Quận/Huyện, Tỉnh/Thành phố" hint="Địa chỉ nơi bạn sinh sống hoặc làm việc." />
                  </div>
                  <Field
                    label="Nhóm máu"
                    as="select"
                    value={form.bloodType}
                    onChange={v => update('bloodType', v)}
                    options={['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Chưa biết']}
                    hint="Thông tin hỗ trợ khẩn cấp nếu có."
                  />
                  <Field label="Bệnh lý (nếu có)" as="textarea" value={form.condition} onChange={v => update('condition', v)} placeholder="Chia sẻ thông tin bệnh lý nếu bạn muốn..." hint="Không bắt buộc. Thông tin chỉ phục vụ hỗ trợ phù hợp." />
                  <Field label="Mật khẩu" type="password" value={password} onChange={setPassword} required placeholder="Tạo mật khẩu" hint="Sử dụng mật khẩu tối thiểu 8 ký tự." icon={LockKeyhole} />
                  <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>
                    {loading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'} <ArrowRight size={16} />
                  </button>
                </form>
                <div className="auth-divider"><span />hoặc<span /></div>
                {proEntry}
                <div className="auth-switch">Đã có tài khoản? <button type="button" onClick={() => switchMode('login')}>Đăng nhập <ArrowRight size={13} /></button></div>
              </div>
            </section>

            <section className="auth-panel login-panel" aria-hidden={mode !== 'login'}>
              <div className="auth-card">
                <div className="auth-icon"><Activity /></div>
                <div className="eyebrow">CHÀO MỪNG TRỞ LẠI</div>
                <h2>Đăng nhập</h2>
                <p className="auth-desc">Đăng nhập để tiếp tục hành trình kết nối của bạn.</p>
                {notice && <div className="notice"><CheckCircle2 size={16} /><span>{notice}</span></div>}
                {error && mode === 'login' && <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span></div>}
                <form onSubmit={submitLogin}>
                  <Field label="Tên đăng nhập / SĐT / Email / Họ tên" hint="Nhập một trong các thông tin đã đăng ký." value={identity} onChange={setIdentity} required placeholder="Nhập thông tin đăng nhập" icon={UserRound} />
                  <Field label="Mật khẩu" hint="Mật khẩu được cấp hoặc tạo khi đăng ký." value={password} onChange={setPassword} type="password" required placeholder="Nhập mật khẩu" icon={LockKeyhole} />
                  <div className="auth-forgot-row">
                    <Link className="text-link" href="/auth/forgot">Quên mật khẩu?</Link>
                  </div>
                  <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>
                    {loading ? 'Đang đăng nhập...' : 'Đăng nhập'} <ArrowRight size={16} />
                  </button>
                </form>
                <div className="auth-divider"><span />hoặc<span /></div>
                {proEntry}
                <div className="auth-switch">Chưa có tài khoản? <button type="button" onClick={() => switchMode('register')}>Đăng ký ngay <ArrowRight size={13} /></button></div>
              </div>
            </section>
          </div>
        </div>
        <div className="auth-legal">Bằng việc tiếp tục, bạn đồng ý với <a>Điều khoản sử dụng</a> và <a>Chính sách bảo mật</a>.</div>
      </main>
    </div>
  );
}
