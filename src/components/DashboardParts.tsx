'use client';

import React, { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, BadgeCheck, Check, Pill } from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field } from './CommonUI';
import type { Medicine, MedicineStatus, User } from '@/types';

export const navItems = [
  ['Tổng quan', 'LayoutDashboard'],
  ['Chia sẻ thuốc', 'Pill'],
  ['Tạo đề nghị trao tặng', 'HeartHandshake'],
  ['Điều phối hỗ trợ', 'Truck'],
  ['Yêu cầu hỗ trợ', 'ClipboardList'],
  ['Kho thuốc bệnh viện', 'Package'],
  ['Tạo hóa đơn', 'ReceiptText']
];

const statusLabelMap: Record<MedicineStatus, [string, string]> = {
  available: ['Còn hàng', 'mint'],
  pending: ['Chờ xác minh', 'gold'],
  reserved: ['Đã giữ chỗ', 'rose']
};

export function formatDateVi(value: string | null | undefined) {
  if (!value) return 'Chưa rõ';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('vi-VN');
}

interface MedTableProps {
  meds: Medicine[];
  onSelect?: (medicine: Medicine) => void;
  actionLabel?: string;
  showFacility?: boolean;
}

export function MedTable({ meds, onSelect, actionLabel = 'Chi tiết', showFacility = false }: MedTableProps) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Tên thuốc</th>
            <th>Dạng bào chế</th>
            {showFacility && <th>Đơn vị</th>}
            <th>Số lượng</th>
            <th>Hạn dùng</th>
            <th>Trạng thái</th>
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {meds.map(m => {
            const [label, tone] = statusLabelMap[m.status] || ['Khác', 'gold'];
            return (
              <tr key={m.id}>
                <td>
                  <div className="medicine-name">
                    <span><Pill size={16} /></span>
                    <div>
                      <b>{m.name}</b>
                      {m.ingredient && <small className="med-sub">{m.ingredient}</small>}
                    </div>
                  </div>
                </td>
                <td>{m.form || 'Chưa phân loại'}</td>
                {showFacility && <td>{m.hospital || m.owner_name || 'Cơ sở y tế'}</td>}
                <td><b>{Number(m.quantity || 0).toLocaleString('vi-VN')}</b></td>
                <td>{formatDateVi(m.expiry)}</td>
                <td>
                  <span className={'status status-' + tone}>{label}</span>
                </td>
                <td>
                  <button type="button" className="table-action" onClick={() => onSelect?.(m)}>
                    {actionLabel} <ArrowUpRight size={13} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!meds.length && <div className="empty-state">Không tìm thấy dữ liệu phù hợp.</div>}
    </div>
  );
}

type EditableProfileField = 'name' | 'age' | 'address' | 'bloodType' | 'hospital' | 'phone' | 'email' | 'license' | 'bio';

interface ProfilePanelProps {
  profile: User;
  setProfile: (profile: User) => void;
  notify: (message: string) => void;
}

export function ProfilePanel({ profile, setProfile, notify }: ProfilePanelProps) {
  const [form, setForm] = useState(profile);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  const upd = (key: EditableProfileField, value: string) =>
    setForm(previous => ({ ...previous, [key]: value }));

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.auth.updateMe({
        name: form.name,
        age: form.age,
        address: form.address,
        hospital: form.hospital,
        phone: form.phone,
        email: form.email,
        bloodType: form.bloodType,
        license: form.license,
        bio: form.bio
      });
      setProfile(updated);
      notify('Đã cập nhật hồ sơ thành công.');
    } catch (err) {
      notify(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel page-panel profile-edit">
      <div className="panel-title">
        <div>
          <h3>Thông tin hồ sơ</h3>
          <p>Cập nhật thông tin cá nhân và đơn vị công tác</p>
        </div>
        <span className="verified"><BadgeCheck size={14} /> Tài khoản chuyên môn</span>
      </div>
      <div className="profile-cover edit-cover">
        <div className="profile-avatar">{form.name?.split(' ').slice(-1)[0]?.[0] || 'A'}</div>
        <div>
          <h3>{form.name}</h3>
          <span>{form.hospital || 'Đơn vị y tế'} · @{form.username}</span>
        </div>
      </div>
      <form onSubmit={save}>
        <div className="profile-form-grid">
          <Field label="Họ và tên" value={form.name || ''} onChange={v => upd('name', v)} required hint="Họ tên đầy đủ." />
          <Field label="Tuổi" value={form.age || ''} onChange={v => upd('age', v)} hint="Tuổi hiện tại." />
          <Field label="Địa chỉ" value={form.address || ''} onChange={v => upd('address', v)} hint="Địa chỉ liên hệ." />
          <Field
            label="Nhóm máu"
            as="select"
            value={form.bloodType || ''}
            onChange={v => upd('bloodType', v)}
            options={['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Chưa biết']}
            hint="Thông tin hỗ trợ khẩn cấp."
          />
          <Field label="Bệnh viện / Đơn vị công tác" value={form.hospital || ''} onChange={v => upd('hospital', v)} hint="Gợi ý từ danh mục cơ sở đang hoạt động." suggestionType="organization" />
          <Field label="Số điện thoại" value={form.phone || ''} onChange={v => upd('phone', v)} hint="Số điện thoại liên hệ." />
          <Field label="Email" type="email" value={form.email || ''} onChange={v => upd('email', v)} hint="Email công việc." />
          <Field label="Mã chứng chỉ hành nghề" value={form.license || ''} onChange={v => upd('license', v)} hint="Thông tin xác minh chuyên môn." />
          <div className="wide-field">
            <Field label="Giới thiệu / Thông tin liên quan" as="textarea" value={form.bio || ''} onChange={v => upd('bio', v)} hint="Kinh nghiệm, chuyên môn hoặc phạm vi phụ trách." />
          </div>
        </div>
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? 'Đang lưu...' : 'Lưu thay đổi'} <Check size={15} />
        </button>
      </form>
    </section>
  );
}
