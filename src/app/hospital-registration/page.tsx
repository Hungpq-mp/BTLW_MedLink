'use client';

import { useState, type FormEvent } from 'react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';

export default function HospitalRegistrationPage() {
  const [sent, setSent] = useState(false);
  const [referenceCode, setReferenceCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({
    hospitalName: '', licenseNo: '', address: '', phone: '', contactEmail: '',
    representativeName: '', representativePhone: '', username: '',
  });
  const update = (key: keyof typeof data, value: string) => setData((old) => ({ ...old, [key]: value }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await api.hospitalApplications.submit(data);
      setReferenceCode(String(result.referenceCode));
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="contact-page">
      <header className="simple-nav"><Logo /></header>
      <div className="contact-wrap">
        <div className="contact-intro">
          <div className="eyebrow">ĐĂNG KÝ TỔ CHỨC Y TẾ</div>
          <h1>Đăng ký quản lý <em>bệnh viện trên MedLink.</em></h1>
          <p>Yêu cầu sẽ ở trạng thái chờ duyệt. Tài khoản quản trị chỉ được kích hoạt sau khi Super Admin phê duyệt.</p>
        </div>
        <div className="contact-card">
          {sent ? (
            <div className="success-state">
              <h2>Đã gửi yêu cầu</h2>
              <p>Mã tra cứu trạng thái: <strong>{referenceCode}</strong></p>
              <p>Sau khi được duyệt, tài khoản quản trị sẽ dùng mật khẩu ban đầu đã được cấu hình. Hệ thống sẽ yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên.</p>
            </div>
          ) : (
            <form onSubmit={submit}>
              {error && <div className="notice notice-error">{error}</div>}
              <Field label="Tên bệnh viện" value={data.hospitalName} onChange={(v) => update('hospitalName', v)} required suggestionType="organization" />
              <Field label="Mã số / giấy phép hoạt động" value={data.licenseNo} onChange={(v) => update('licenseNo', v)} required />
              <Field label="Địa chỉ" value={data.address} onChange={(v) => update('address', v)} required />
              <Field label="Số điện thoại bệnh viện" value={data.phone} onChange={(v) => update('phone', v)} required />
              <Field label="Email liên hệ chính thức" type="email" value={data.contactEmail} onChange={(v) => update('contactEmail', v)} required />
              <Field label="Người đại diện" value={data.representativeName} onChange={(v) => update('representativeName', v)} required />
              <Field label="Số điện thoại người đại diện" value={data.representativePhone} onChange={(v) => update('representativePhone', v)} required />
              <Field label="Tên đăng nhập quản trị" value={data.username} onChange={(v) => update('username', v)} required />
              <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>
                {loading ? 'Đang gửi...' : 'Gửi yêu cầu đăng ký'}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
