'use client';

import React, { useState, type FormEvent } from 'react';
import {
  AlertCircle, ArrowRight, BadgeCheck, Building2, CheckCircle2, ChevronLeft, Mail, Phone, ShieldCheck, Store, Users
} from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';

interface ContactAdminPageProps {
  back: () => void;
  registerHospital: () => void;
  registerPharmacy: () => void;
}

interface StaffApplicationForm {
  name: string;
  role: string;
  unit: string;
  license: string;
  email: string;
  phone: string;
  message: string;
}

type StaffApplicationField = keyof StaffApplicationForm;

export default function ContactAdminPage({ back, registerHospital, registerPharmacy }: ContactAdminPageProps) {
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resultMsg, setResultMsg] = useState('');
  const [data, setData] = useState({ name: '', role: 'Bác sĩ', unit: '', license: '', email: '', phone: '', message: '' });
  const upd = (key: StaffApplicationField, value: string) =>
    setData(previous => ({ ...previous, [key]: value }));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.auth.staffApplication({
        name: data.name,
        roleTitle: data.role,
        unit: data.unit,
        license: data.license,
        email: data.email,
        phone: data.phone,
        message: data.message
      });
      setResultMsg(res.message || 'Đã ghi nhận yêu cầu. Quản trị viên sẽ duyệt tài khoản chuyên môn.');
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="contact-page">
      <header className="simple-nav">
        <Logo />
        <button className="text-link" onClick={back}><ChevronLeft size={15} /> Quay lại đăng nhập</button>
      </header>
      <div className="contact-wrap">
        <div className="contact-intro">
          <div className="eyebrow">DÀNH CHO ĐƠN VỊ CHUYÊN MÔN</div>
          <h1>Kết nối cùng<br /><em>mạng lưới MedLink.</em></h1>
          <p>Bác sĩ, dược sĩ và nhân viên y tế có thể gửi yêu cầu tham gia bệnh viện. Đại diện bệnh viện đăng ký tổ chức riêng để được quản trị viên xét duyệt.</p>
          <div className="contact-benefits">
            <span><ShieldCheck /> Xác minh chuyên môn</span>
            <span><Building2 /> Kết nối đơn vị y tế</span>
            <span><Users /> Hỗ trợ thiết lập tài khoản</span>
          </div>
          <div className="contact-org-actions">
            <button className="contact-org-button" type="button" onClick={registerHospital}>
              <span className="contact-org-icon"><Building2 size={20} aria-hidden="true" /></span>
              <span className="contact-org-copy">
                <b>Đăng ký bệnh viện</b>
                <small>Dành cho đại diện cơ sở y tế</small>
              </span>
              <span className="contact-org-arrow"><ArrowRight size={16} aria-hidden="true" /></span>
            </button>
            <button className="contact-org-button" type="button" onClick={registerPharmacy}>
              <span className="contact-org-icon"><Store size={20} aria-hidden="true" /></span>
              <span className="contact-org-copy">
                <b>Đăng ký nhà thuốc</b>
                <small>Tạo tài khoản quản lý nhà thuốc</small>
              </span>
              <span className="contact-org-arrow"><ArrowRight size={16} aria-hidden="true" /></span>
            </button>
          </div>
        </div>
        <div className="contact-card">
          <div className="card-heading">
            <div className="auth-icon"><Mail /></div>
            <div>
              <h2>Gửi yêu cầu cấp tài khoản</h2>
              <p>Thông tin có dấu * là bắt buộc.</p>
            </div>
          </div>
          {error && <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span></div>}
          {sent ? (
            <div className="success-state">
              <CheckCircle2 size={38} />
              <h3>Đã ghi nhận yêu cầu!</h3>
              <p>{resultMsg} Sau khi bệnh viện duyệt yêu cầu, quản trị viên sẽ cung cấp mật khẩu ban đầu. Hệ thống yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên.</p>
              <button className="btn btn-outline" onClick={back}>Quay lại đăng nhập</button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <Field label="Họ và tên" value={data.name} onChange={v => upd('name', v)} required placeholder="Họ tên của bạn" hint="Tên người đại diện liên hệ." />
              <div className="form-two">
                <Field label="Vai trò chuyên môn" as="select" options={['Bác sĩ', 'Dược sĩ', 'Nhân viên bệnh viện / Cơ sở y tế']} value={data.role} onChange={v => upd('role', v)} required hint="Chọn nhóm tài khoản bạn muốn đăng ký." />
                <Field label="Mã chứng chỉ hành nghề" value={data.license} onChange={v => upd('license', v)} placeholder="Ví dụ: HN-DS-02481" hint="Không bắt buộc, giúp duyệt nhanh hơn." icon={BadgeCheck} />
              </div>
              <Field label="Đơn vị công tác" value={data.unit} onChange={v => upd('unit', v)} required placeholder="Tên bệnh viện / nhà thuốc / cơ sở y tế" hint="Gợi ý từ danh mục cơ sở đang hoạt động." suggestionType="organization" />
              <div className="form-two">
                <Field label="Email" type="email" value={data.email} onChange={v => upd('email', v)} required placeholder="email@donvi.vn" icon={Mail} />
                <Field label="Số điện thoại" value={data.phone} onChange={v => upd('phone', v)} required placeholder="09xx xxx xxx" icon={Phone} />
              </div>
              <Field label="Nội dung liên hệ" as="textarea" value={data.message} onChange={v => upd('message', v)} placeholder="Thông tin bổ sung hoặc khung giờ thuận tiện..." hint="Bạn có thể bổ sung phạm vi phụ trách hoặc nhu cầu sử dụng." />
              <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>
                {loading ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu'} <ArrowRight size={16} />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
