'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';

export default function PharmacyRegistrationPage() {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [referenceCode, setReferenceCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({
    pharmacyName: '',
    licenseNo: '',
    address: '',
    phone: '',
    contactEmail: '',
    representativeName: '',
    representativePhone: '',
    responsibleLicenseNo: '',
    username: '',
  });
  const update = (key: keyof typeof data, value: string) => setData((old) => ({ ...old, [key]: value }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await api.pharmacyApplications.submit(data);
      setReferenceCode(result.referenceCode);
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
          <div className="eyebrow">ĐĂNG KÝ ĐỐI TÁC NHÀ THUỐC</div>
          <h1>Tạo tài khoản quản lý<br /><em>nhà thuốc trên MedLink.</em></h1>
          <p>Hồ sơ sẽ được quản trị viên xác minh. Tài khoản quản lý chỉ được tạo sau khi hồ sơ được duyệt.</p>
        </div>
        <div className="contact-card">
          {sent ? (
            <div className="success-state">
              <h2>Đã gửi yêu cầu</h2>
              <p>Mã tra cứu trạng thái: <strong>{referenceCode}</strong></p>
              <p>Sau khi được duyệt, tài khoản sẽ sử dụng mật khẩu ban đầu của hệ thống và cần đổi mật khẩu ở lần đăng nhập đầu tiên.</p>
              <button className="btn btn-primary" type="button" onClick={() => router.push('/auth')}>Về trang đăng nhập</button>
            </div>
          ) : (
            <form onSubmit={submit}>
              {error && <div className="notice notice-error">{error}</div>}
              <Field label="Tên nhà thuốc" value={data.pharmacyName} onChange={(v) => update('pharmacyName', v)} required suggestionType="organization" />
              <div className="form-two">
                <Field label="Giấy phép hoạt động" value={data.licenseNo} onChange={(v) => update('licenseNo', v)} required />
                <Field label="Số điện thoại nhà thuốc" value={data.phone} onChange={(v) => update('phone', v)} required />
              </div>
              <Field label="Địa chỉ đầy đủ" value={data.address} onChange={(v) => update('address', v)} required hint="Địa chỉ được dùng để xác định vị trí nhà thuốc sau khi duyệt." />
              <Field label="Email liên hệ chính thức" type="email" value={data.contactEmail} onChange={(v) => update('contactEmail', v)} required />
              <div className="form-two">
                <Field label="Người đại diện / phụ trách" value={data.representativeName} onChange={(v) => update('representativeName', v)} required />
                <Field label="Số điện thoại người đại diện" value={data.representativePhone} onChange={(v) => update('representativePhone', v)} required />
              </div>
              <Field label="Chứng chỉ hành nghề dược" value={data.responsibleLicenseNo} onChange={(v) => update('responsibleLicenseNo', v)} required />
              <Field label="Tên đăng nhập quản trị" value={data.username} onChange={(v) => update('username', v)} required hint="Dài 3-40 ký tự, gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang." />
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
