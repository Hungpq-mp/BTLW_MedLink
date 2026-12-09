'use client';

import React, { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, BadgeCheck, Check, CheckCircle2, ChevronRight,
  ClipboardList, HeartHandshake, Hospital, LayoutDashboard, LogOut, Menu,
  Pencil, Pill, Plus, RefreshCw, Search, ShieldCheck, Store, Trash2, Truck, Users, X,
  type LucideIcon,
} from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';
import { formatDateVi } from '@/components/DashboardParts';
import type {
  AdminSummary,
  ApiPayload,
  Emergency,
  Hospital as HospitalData,
  HospitalApplication,
  Medicine,
  MedicineStatus,
  PharmacyApplication,
  RequestStatus,
  ShareRequest,
  User,
  UserRole,
  UserStatus,
} from '@/types';

const adminNav: [string, LucideIcon][] = [
  ['Tổng quan', LayoutDashboard],
  ['Tài khoản', Users],
  ['Thuốc', Pill],
  ['Yêu cầu chia sẻ', ClipboardList],
  ['Cấp cứu', Truck],
  ['Bệnh viện', Hospital],
  ['Nhà thuốc', Store]
];

const userRoleLabel: Record<UserRole, string> = {
  super_admin: 'Quản trị hệ thống',
  ops_admin: 'Quản trị vận hành',
  medical_reviewer: 'Duyệt cấp cứu',
  content_moderator: 'Kiểm duyệt nội dung',
  hospital_admin: 'Quản trị bệnh viện',
  department_admin: 'Quản trị khoa/phòng',
  doctor: 'Bác sĩ',
  nurse: 'Điều dưỡng',
  pharmacist: 'Dược sĩ',
  admin: 'Quản trị viên',
  staff: 'Nhân viên y tế',
  patient: 'Người bệnh'
};

const userStatusTone: Record<UserStatus, [string, string]> = {
  active: ['Hoạt động', 'mint'],
  pending: ['Chờ duyệt', 'gold'],
  suspended: ['Tạm khóa', 'rose']
};

interface AdminPageProps {
  user: User;
  onLogout: () => void;
}

interface MedicineDraft {
  quantity: string;
  status: MedicineStatus;
}

interface StaffForm {
  name: string;
  username: string;
  email: string;
  phone: string;
  hospital: string;
  license: string;
  password: string;
}

interface HospitalForm {
  name: string;
  phone: string;
  lat: string;
  lng: string;
}

function isMedicineStatus(value: string): value is MedicineStatus {
  return value === 'available' || value === 'pending' || value === 'reserved';
}

function isRequestStatus(value: string): value is RequestStatus {
  return value === 'pending' || value === 'accepted' || value === 'declined';
}

export default function AdminPage({ user, onLogout }: AdminPageProps) {
  const [active, setActive] = useState('Tổng quan');
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<AdminSummary>({
    users: 0,
    medicines: 0,
    openRequests: 0,
    openEmergencies: 0,
  });
  const [users, setUsers] = useState<User[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [requests, setRequests] = useState<ShareRequest[]>([]);
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [hospitals, setHospitals] = useState<HospitalData[]>([]);
  const [hospitalApplications, setHospitalApplications] = useState<HospitalApplication[]>([]);
  const [pharmacyApplications, setPharmacyApplications] = useState<PharmacyApplication[]>([]);
  const [approvedHospitalsMissingFacility, setApprovedHospitalsMissingFacility] = useState<HospitalApplication[]>([]);
  const [rejectingApplication, setRejectingApplication] = useState<HospitalApplication | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectingPharmacyApplication, setRejectingPharmacyApplication] = useState<PharmacyApplication | null>(null);
  const [pharmacyRejectionReason, setPharmacyRejectionReason] = useState('');

  const [staffModal, setStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState<StaffForm>({
    name: '',
    username: '',
    email: '',
    phone: '',
    hospital: '',
    license: '',
    password: ''
  });

  const [medDrafts, setMedDrafts] = useState<Record<string, MedicineDraft>>({});
  const [hospitalModal, setHospitalModal] = useState(false);
  const [editingHospital, setEditingHospital] = useState<HospitalData | null>(null);
  const [hospitalForm, setHospitalForm] = useState<HospitalForm>({
    name: '',
    phone: '',
    lat: '21.0285',
    lng: '105.8002',
  });

  const notify = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(prev => (prev === t ? '' : prev)), 3000);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, u, m, r, e, h, ha, pa, missingFacilities] = await Promise.all([
        api.admin.summary(),
        api.admin.users(),
        api.admin.medicines(),
        api.admin.requests(),
        api.admin.emergencies(),
        api.admin.hospitals(),
        api.admin.hospitalApplications(),
        api.admin.pharmacyApplications(),
        api.admin.approvedHospitalsMissingFacility()
      ]);
      setSummary(sum);
      setUsers(u);
      setMedicines(m);
      const drafts: Record<string, MedicineDraft> = {};
      m.forEach(row => {
        drafts[row.id] = { quantity: String(row.quantity), status: row.status };
      });
      setMedDrafts(drafts);
      setRequests(r);
      setEmergencies(e);
      setHospitals(h);
      setHospitalApplications(ha);
      setPharmacyApplications(pa);
      setApprovedHospitalsMissingFacility(missingFacilities);
    } catch (err) {
      notify(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const pendingStaffCount = users.filter(u => u.role === 'staff' && u.status === 'pending').length;

  const handleUserStatus = async (id: string, status: UserStatus) => {
    try {
      await api.admin.updateUser(id, status);
      await loadAll();
      notify(status === 'active' ? 'Đã kích hoạt tài khoản.' : 'Đã tạm khóa tài khoản.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleCreateStaff = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await api.admin.createStaff({ ...staffForm });
      setStaffModal(false);
      setStaffForm({ name: '', username: '', email: '', phone: '', hospital: '', license: '', password: '' });
      await loadAll();
      notify('Đã tạo tài khoản nhân viên và gửi thông báo qua email.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleSaveMedicine = async (id: string) => {
    const draft = medDrafts[id];
    if (!draft) return;
    try {
      await api.admin.updateMedicine(id, {
        quantity: Number(draft.quantity),
        status: draft.status
      });
      await loadAll();
      notify('Đã cập nhật thông tin thuốc.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleDeleteMedicine = async (id: string) => {
    try {
      await api.admin.deleteMedicine(id);
      await loadAll();
      notify('Đã xóa thuốc.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleRequestStatus = async (id: string, status: RequestStatus) => {
    try {
      await api.admin.updateRequest(id, status);
      await loadAll();
      notify('Đã cập nhật trạng thái yêu cầu.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleEmergencyChange = async (id: string, payload: ApiPayload) => {
    try {
      await api.admin.updateEmergency(id, payload);
      await loadAll();
      notify('Đã cập nhật ca cấp cứu.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const openHospitalCreate = () => {
    setEditingHospital(null);
    setHospitalForm({ name: '', phone: '', lat: '21.0285', lng: '105.8002' });
    setHospitalModal(true);
  };

  const openHospitalEdit = (h: HospitalData) => {
    setEditingHospital(h);
    setHospitalForm({
      name: h.name || '',
      phone: h.phone || '',
      lat: String(h.lat ?? ''),
      lng: String(h.lng ?? '')
    });
    setHospitalModal(true);
  };

  const handleSaveHospital = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      const payload = {
        name: hospitalForm.name,
        phone: hospitalForm.phone,
        lat: Number(hospitalForm.lat),
        lng: Number(hospitalForm.lng)
      };
      if (editingHospital) {
        await api.admin.updateHospital(editingHospital.id, payload);
        notify('Đã cập nhật bệnh viện.');
      } else {
        await api.admin.createHospital(payload);
        notify('Đã thêm bệnh viện mới.');
      }
      setHospitalModal(false);
      await loadAll();
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleDeleteHospital = async (id: string) => {
    try {
      await api.admin.deleteHospital(id);
      await loadAll();
      notify('Đã xóa bệnh viện.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleApproveHospitalApplication = async (application: HospitalApplication) => {
    try {
      await api.admin.decideHospitalApplication(application.id, 'approve');
      await loadAll();
      notify(`Đã duyệt yêu cầu đăng ký ${application.hospital_name}.`);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleSyncApprovedHospital = async (application: HospitalApplication) => {
    try {
      await api.admin.syncApprovedHospital(application.id);
      await loadAll();
      notify(`Đã đưa ${application.hospital_name} vào danh sách bệnh viện đang hoạt động.`);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleRejectHospitalApplication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rejectingApplication || !rejectionReason.trim()) return;
    try {
      await api.admin.decideHospitalApplication(
        rejectingApplication.id,
        'reject',
        rejectionReason.trim(),
      );
      const hospitalName = rejectingApplication.hospital_name;
      setRejectingApplication(null);
      setRejectionReason('');
      await loadAll();
      notify(`Đã từ chối yêu cầu đăng ký ${hospitalName}.`);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleApprovePharmacyApplication = async (application: PharmacyApplication) => {
    try {
      await api.admin.decidePharmacyApplication(application.id, 'approve');
      await loadAll();
      notify(`Đã duyệt yêu cầu đăng ký ${application.pharmacy_name}.`);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleRejectPharmacyApplication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rejectingPharmacyApplication || !pharmacyRejectionReason.trim()) return;
    try {
      await api.admin.decidePharmacyApplication(
        rejectingPharmacyApplication.id,
        'reject',
        pharmacyRejectionReason.trim(),
      );
      const pharmacyName = rejectingPharmacyApplication.pharmacy_name;
      setRejectingPharmacyApplication(null);
      setPharmacyRejectionReason('');
      await loadAll();
      notify(`Đã từ chối yêu cầu đăng ký ${pharmacyName}.`);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const filteredUsers = users.filter(u => {
    const q = search.toLowerCase();
    const matchText =
      (u.name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.hospital || '').toLowerCase().includes(q);
    const matchStatus = userFilter === 'all' || u.status === userFilter || u.role === userFilter;
    return matchText && matchStatus;
  });

  const renderHeaderAction = () => {
    if (active === 'Tài khoản') {
      return (
        <button className="btn btn-primary" onClick={() => setStaffModal(true)}>
          <Plus size={16} /> Tạo tài khoản nhân viên
        </button>
      );
    }
    if (active === 'Bệnh viện') {
      return (
        <button className="btn btn-primary" onClick={openHospitalCreate}>
          <Plus size={16} /> Thêm bệnh viện
        </button>
      );
    }
    return (
      <button className="btn btn-outline" onClick={loadAll}>
        <RefreshCw size={15} /> Làm mới dữ liệu
      </button>
    );
  };

  return (
    <div className="dashboard-shell">
      <aside className={'sidebar ' + (mobile ? 'sidebar-open' : '')}>
        <div className="side-brand"><Logo /><button className="side-close" onClick={() => setMobile(false)}><X /></button></div>
        <div className="side-unit">
          <span className="unit-avatar"><ShieldCheck size={17} /></span>
          <span><b>Quản trị MedLink</b><small>Bảng điều hành hệ thống</small></span>
        </div>
        <div className="side-label">QUẢN TRỊ HỆ THỐNG</div>
        <nav className="side-nav">
          {adminNav.map(([label, Icon]) => {
            const badge =
              label === 'Tài khoản' && pendingStaffCount > 0
                ? pendingStaffCount
                : label === 'Bệnh viện'
                  ? hospitalApplications.length + approvedHospitalsMissingFacility.length
                  : label === 'Nhà thuốc'
                    ? pharmacyApplications.length
                  : label === 'Cấp cứu' && summary.openEmergencies > 0
                    ? summary.openEmergencies
                    : 0;
            return (
              <button
                key={label}
                className={active === label ? 'active' : ''}
                onClick={() => { setActive(label); setSearch(''); setMobile(false); }}
              >
                <Icon size={17} />{label}{badge > 0 && <span className="nav-count">{badge}</span>}
              </button>
            );
          })}
        </nav>
        <div className="side-label side-bottom-label">TÀI KHOẢN</div>
        <button className="side-link side-logout" onClick={() => onLogout?.()}>
          <LogOut size={17} /> Đăng xuất
        </button>
      </aside>

      <main className="dashboard-main">
        <header className="dash-top">
          <button className="mobile-menu dash-menu" onClick={() => setMobile(true)}><Menu /></button>
          <div className="breadcrumb">Quản trị viên <ChevronRight size={13} /><b>{active}</b></div>
          <div className="top-actions">
            <span className="online-pill"><i /> Admin Console</span>
            <button className="icon-button" onClick={loadAll} title="Làm mới"><RefreshCw size={16} /></button>
            <div className="profile-mini">
              <div className="user-avatar">{user.name?.split(' ').slice(-1)[0]?.[0] || 'A'}</div>
              <span><b>{user.name}</b><small>{user.email || user.username}</small></span>
            </div>
          </div>
        </header>

        <div className="dash-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">QUẢN LÝ TOÀN HỆ THỐNG</div>
              <h1>{active === 'Tổng quan' ? 'Tổng quan quản trị' : active}</h1>
              <p>Quản lý tài khoản chuyên môn, kho thuốc, yêu cầu chia sẻ, ca cấp cứu và cơ sở y tế.</p>
            </div>
            {renderHeaderAction()}
          </div>

          <div className="dash-tab-stage" key={active}>
            {active === 'Tổng quan' && (
              <>
                <div className="welcome-banner">
                  <div className="welcome-symbol"><ShieldCheck /></div>
                  <div>
                    <b>Xin chào {user.name}!</b>
                    <p>
                      {pendingStaffCount > 0
                        ? `Có ${pendingStaffCount} hồ sơ nhân viên y tế đang chờ bạn phê duyệt.`
                        : 'Không có hồ sơ nhân viên nào đang chờ duyệt.'}
                    </p>
                  </div>
                  <span className="banner-date">{loading ? 'Đang tải...' : 'Đã đồng bộ'}</span>
                </div>

                <div className="stat-grid">
                  {([
                    [summary.users, 'Tổng tài khoản', Users, 'blue'],
                    [summary.medicines, 'Danh mục thuốc', Pill, 'mint'],
                    [summary.openRequests, 'Yêu cầu chờ duyệt', ClipboardList, 'gold'],
                    [summary.openEmergencies, 'Ca cấp cứu đang mở', HeartHandshake, 'peach']
                  ] as [number, string, LucideIcon, string][]).map(([val, label, Icon, tone]) => (
                    <div className="stat-card" key={label}>
                      <div className={'stat-symbol ' + tone}><Icon /></div>
                      <div><b>{String(val).padStart(2, '0')}</b><span>{label}</span></div>
                      <ArrowUpRight className="stat-arrow" />
                    </div>
                  ))}
                </div>

                <div className="dash-grid">
                  <section className="panel">
                    <div className="panel-title">
                      <div><h3>Hồ sơ chuyên môn chờ duyệt</h3><p>Các đơn vị vừa gửi yêu cầu qua trang liên hệ quản trị</p></div>
                      <button className="text-link" onClick={() => setActive('Tài khoản')}>Xem tất cả <ArrowRight size={13} /></button>
                    </div>
                    <div className="activity-list">
                      {users.filter(u => u.status === 'pending').slice(0, 4).map(u => (
                        <div className="activity-row" key={u.id}>
                          <span className="activity-dot dot-0" />
                          <div><b>{u.name}</b><small>{u.hospital || 'Chưa rõ đơn vị'} · {u.email}</small></div>
                          <button type="button" className="btn btn-primary btn-small" onClick={() => handleUserStatus(u.id, 'active')}>
                            Duyệt
                          </button>
                        </div>
                      ))}
                      {!users.some(u => u.status === 'pending') && (
                        <div className="empty-state">Chưa có hồ sơ nào đang chờ duyệt.</div>
                      )}
                    </div>
                  </section>

                  <section className="panel quick-panel">
                    <div className="panel-title"><div><h3>Tác vụ quản trị nhanh</h3><p>Truy cập các khu vực quản lý</p></div></div>
                    <div className="quick-grid">
                      {adminNav.slice(1).map(([label, Icon]) => (
                        <button key={label} onClick={() => setActive(label)}>
                          <Icon /><span>{label}</span><ArrowUpRight size={13} />
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              </>
            )}

            {active === 'Tài khoản' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div><h3>Quản lý tài khoản</h3><p>Duyệt hồ sơ chuyên môn, khóa/mở tài khoản và tạo tài khoản nhân viên</p></div>
                  <button className="btn btn-primary btn-small" onClick={() => setStaffModal(true)}><Plus size={15} /> Tạo nhân viên</button>
                </div>
                <div className="filter-row">
                  <div className="search-box">
                    <Search size={15} />
                    <input placeholder="Tìm tên, username, email, bệnh viện..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                  <select value={userFilter} onChange={e => setUserFilter(e.target.value)}>
                    <option value="all">Tất cả tài khoản</option>
                    <option value="pending">Chờ duyệt</option>
                    <option value="active">Đang hoạt động</option>
                    <option value="suspended">Tạm khóa</option>
                    <option value="staff">Nhân viên y tế</option>
                    <option value="patient">Người bệnh</option>
                  </select>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Họ tên / Username</th>
                        <th>Vai trò</th>
                        <th>Đơn vị / SĐT</th>
                        <th>Trạng thái</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map(u => {
                        const [label, tone] = userStatusTone[u.status] || [u.status, 'blue'];
                        return (
                          <tr key={u.id}>
                            <td>
                              <b>{u.name}</b>
                              <small className="med-sub">@{u.username} · {u.email || 'Chưa có email'}</small>
                            </td>
                            <td>{userRoleLabel[u.role] || u.role}</td>
                            <td>
                              {u.hospital || '—'}
                              <small className="med-sub">{u.phone || '—'} {u.license ? `· ${u.license}` : ''}</small>
                            </td>
                            <td><span className={'status status-' + tone}>{label}</span></td>
                            <td>
                              {u.id !== user.id ? (
                                <div className="btn-row">
                                  {u.status !== 'active' && (
                                    <button type="button" className="btn btn-primary btn-small" onClick={() => handleUserStatus(u.id, 'active')}>
                                      <Check size={13} /> Duyệt / Mở
                                    </button>
                                  )}
                                  {u.status !== 'suspended' && (
                                    <button type="button" className="btn btn-outline btn-small" onClick={() => handleUserStatus(u.id, 'suspended')}>
                                      Tạm khóa
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <small>Đang đăng nhập</small>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!filteredUsers.length && <div className="empty-state">Không có tài khoản phù hợp.</div>}
                </div>
              </section>
            )}

            {active === 'Thuốc' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div><h3>Kho thuốc toàn mạng lưới</h3><p>Chỉnh sửa số lượng, trạng thái hoặc gỡ bỏ thuốc không hợp lệ</p></div>
                </div>
                <div className="filter-row">
                  <div className="search-box">
                    <Search size={15} />
                    <input placeholder="Tìm tên thuốc, đơn vị..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Thuốc</th>
                        <th>Đơn vị sở hữu</th>
                        <th>Số lượng</th>
                        <th>Trạng thái</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {medicines
                        .filter(m => m.name.toLowerCase().includes(search.toLowerCase()) || (m.hospital || '').toLowerCase().includes(search.toLowerCase()))
                        .map(m => {
                          const draft = medDrafts[m.id] || { quantity: String(m.quantity), status: m.status };
                          return (
                            <tr key={m.id}>
                              <td>
                                <b>{m.name}</b>
                                <small className="med-sub">{m.form || '—'} · HSD: {formatDateVi(m.expiry)}</small>
                              </td>
                              <td>{m.hospital || m.owner_name}</td>
                              <td>
                                <input
                                  className="inline-input"
                                  type="number"
                                  min="0"
                                  value={draft.quantity}
                                  onChange={e => setMedDrafts(p => ({ ...p, [m.id]: { ...draft, quantity: e.target.value } }))}
                                />
                              </td>
                              <td>
                                <select
                                  className="inline-select"
                                  value={draft.status}
                                  onChange={e => {
                                    const status = e.target.value;
                                    if (isMedicineStatus(status)) {
                                      setMedDrafts(p => ({
                                        ...p,
                                        [m.id]: { ...draft, status },
                                      }));
                                    }
                                  }}
                                >
                                  <option value="available">Còn hàng</option>
                                  <option value="pending">Chờ xác minh</option>
                                  <option value="reserved">Đã giữ chỗ</option>
                                </select>
                              </td>
                              <td>
                                <div className="btn-row">
                                  <button type="button" className="btn btn-primary btn-small" onClick={() => handleSaveMedicine(m.id)}>Lưu</button>
                                  <button type="button" className="btn btn-outline btn-small danger-btn" onClick={() => handleDeleteMedicine(m.id)}>
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  {!medicines.length && <div className="empty-state">Chưa có thuốc nào.</div>}
                </div>
              </section>
            )}

            {active === 'Yêu cầu chia sẻ' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div><h3>Tất cả yêu cầu chia sẻ</h3><p>Theo dõi và điều chỉnh trạng thái yêu cầu giữa các đơn vị</p></div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Mã</th>
                        <th>Thuốc & Số lượng</th>
                        <th>Người yêu cầu</th>
                        <th>Kho giữ thuốc</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map(r => (
                        <tr key={r.id}>
                          <td><b>YC-{String(r.id).padStart(3, '0')}</b></td>
                          <td><b>{r.medicine_name}</b> · {r.quantity}</td>
                          <td>{r.requester_name}</td>
                          <td>{r.owner_hospital || '—'}</td>
                          <td>
                            <select
                              className="inline-select"
                              value={r.status}
                              onChange={e => {
                                if (isRequestStatus(e.target.value)) {
                                  handleRequestStatus(r.id, e.target.value);
                                }
                              }}
                            >
                              <option value="pending">Chờ duyệt</option>
                              <option value="accepted">Đã chấp nhận</option>
                              <option value="declined">Đã từ chối</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!requests.length && <div className="empty-state">Chưa có yêu cầu chia sẻ nào.</div>}
                </div>
              </section>
            )}

            {active === 'Cấp cứu' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div><h3>Quản lý ca cấp cứu</h3><p>Bao gồm cả các ca đang mở, đang xử lý và đã hoàn thành</p></div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Mã SOS</th>
                        <th>Bệnh nhân & Ghi chú</th>
                        <th>Tọa độ</th>
                        <th>Trạng thái</th>
                        <th>Bệnh viện tiếp nhận</th>
                      </tr>
                    </thead>
                    <tbody>
                      {emergencies.map(e => (
                        <tr key={e.id}>
                          <td><b>#{e.id}</b></td>
                          <td>
                            <b>{e.patient_name || 'Bệnh nhân'}</b> ({e.patient_phone || '—'})
                            <small className="med-sub">{e.note || 'Không có ghi chú'}</small>
                          </td>
                          <td>{Number(e.lat).toFixed(4)}, {Number(e.lng).toFixed(4)}</td>
                          <td>
                            <select
                              className="inline-select"
                              value={e.status}
                              onChange={ev => handleEmergencyChange(e.id, { status: ev.target.value })}
                            >
                              <option value="open">Mới tiếp nhận</option>
                              <option value="pending">Đang xử lý</option>
                              <option value="completed">Hoàn thành</option>
                            </select>
                          </td>
                          <td>
                            <select
                              className="inline-select"
                              value={e.hospital_id || ''}
                              onChange={ev => handleEmergencyChange(e.id, { hospitalId: ev.target.value || null })}
                            >
                              <option value="">Chưa chọn</option>
                              {hospitals.map(h => (
                                <option key={h.id} value={h.id}>{h.name}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!emergencies.length && <div className="empty-state">Chưa có ca cấp cứu nào.</div>}
                </div>
              </section>
            )}

            {active === 'Bệnh viện' && (
              <>
                <section className="panel page-panel">
                  <div className="panel-title">
                    <div><h3>Yêu cầu đăng ký bệnh viện</h3><p>Các hồ sơ mới gửi đến quản trị hệ thống đang chờ phê duyệt</p></div>
                    <button className="btn btn-outline btn-small" onClick={loadAll}><RefreshCw size={14} /> Làm mới</button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Bệnh viện / giấy phép</th>
                          <th>Người đại diện</th>
                          <th>Liên hệ</th>
                          <th>Tên đăng nhập</th>
                          <th>Ngày gửi</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hospitalApplications.map(application => (
                          <tr key={application.id}>
                            <td>
                              <b>{application.hospital_name}</b>
                              <small>{application.license_no || 'Chưa cung cấp giấy phép'}</small>
                            </td>
                            <td>{application.representative_name}</td>
                            <td>
                              <span>{application.contact_email}</span>
                              <small>{application.phone || application.representative_phone || '—'}</small>
                            </td>
                            <td>{application.requested_username}</td>
                            <td>{formatDateVi(application.created_at)}</td>
                            <td>
                              <div className="btn-row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-small"
                                  onClick={() => void handleApproveHospitalApplication(application)}
                                >
                                  <Check size={13} /> Duyệt
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-small danger-btn"
                                  onClick={() => {
                                    setRejectingApplication(application);
                                    setRejectionReason('');
                                  }}
                                >
                                  Từ chối
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!hospitalApplications.length && <div className="empty-state">Chưa có yêu cầu đăng ký bệnh viện đang chờ duyệt.</div>}
                  </div>
                </section>

                {approvedHospitalsMissingFacility.length > 0 && (
                  <section className="panel page-panel">
                    <div className="panel-title">
                      <div>
                        <h3>Bệnh viện đã duyệt chưa có trong danh sách hoạt động</h3>
                        <p>Đồng bộ tọa độ từ địa chỉ để đưa các hồ sơ cũ vào danh sách và bản đồ.</p>
                      </div>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Bệnh viện</th>
                            <th>Địa chỉ</th>
                            <th>Ngày duyệt</th>
                            <th>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {approvedHospitalsMissingFacility.map(application => (
                            <tr key={application.id}>
                              <td><b>{application.hospital_name}</b></td>
                              <td>{application.address_text || '—'}</td>
                              <td>{formatDateVi(application.reviewed_at)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-small"
                                  onClick={() => void handleSyncApprovedHospital(application)}
                                >
                                  <Plus size={13} /> Đưa vào danh sách
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                <section className="panel page-panel">
                  <div className="panel-title">
                    <div><h3>Danh sách bệnh viện / cơ sở y tế</h3><p>Dữ liệu tọa độ PostGIS dùng cho tìm kiếm bệnh viện gần nhất</p></div>
                    <button className="btn btn-primary btn-small" onClick={openHospitalCreate}><Plus size={15} /> Thêm bệnh viện</button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Tên bệnh viện</th>
                          <th>Số điện thoại</th>
                          <th>Vĩ độ (Lat)</th>
                          <th>Kinh độ (Lng)</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hospitals.map(h => (
                          <tr key={h.id}>
                            <td><b>{h.name}</b></td>
                            <td>{h.phone || '—'}</td>
                            <td>{Number(h.lat).toFixed(5)}</td>
                            <td>{Number(h.lng).toFixed(5)}</td>
                            <td>
                              <div className="btn-row">
                                <button type="button" className="btn btn-outline btn-small" onClick={() => openHospitalEdit(h)}>
                                  <Pencil size={13} /> Sửa
                                </button>
                                <button type="button" className="btn btn-outline btn-small danger-btn" onClick={() => handleDeleteHospital(h.id)}>
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!hospitals.length && <div className="empty-state">Chưa có cơ sở y tế nào.</div>}
                  </div>
                </section>
              </>
            )}

            {active === 'Nhà thuốc' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div><h3>Yêu cầu đăng ký nhà thuốc</h3><p>Hồ sơ được xác minh trước khi tạo tài khoản quản lý</p></div>
                  <button className="btn btn-outline btn-small" onClick={loadAll}><RefreshCw size={14} /> Làm mới</button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Nhà thuốc / giấy phép</th>
                        <th>Địa chỉ</th>
                        <th>Người phụ trách</th>
                        <th>Liên hệ</th>
                        <th>Tên đăng nhập</th>
                        <th>Ngày gửi</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pharmacyApplications.map(application => (
                        <tr key={application.id}>
                          <td>
                            <b>{application.pharmacy_name}</b>
                            <small>{application.license_no}</small>
                            <small>CC hành nghề: {application.responsible_license_no}</small>
                          </td>
                          <td>{application.address_text}</td>
                          <td>{application.representative_name}</td>
                          <td>
                            <span>{application.contact_email}</span>
                            <small>{application.phone || application.representative_phone || '—'}</small>
                          </td>
                          <td>{application.requested_username}</td>
                          <td>{formatDateVi(application.created_at)}</td>
                          <td>
                            <div className="btn-row">
                              <button
                                type="button"
                                className="btn btn-primary btn-small"
                                onClick={() => void handleApprovePharmacyApplication(application)}
                              >
                                <Check size={13} /> Duyệt
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-small danger-btn"
                                onClick={() => {
                                  setRejectingPharmacyApplication(application);
                                  setPharmacyRejectionReason('');
                                }}
                              >
                                Từ chối
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!pharmacyApplications.length && <div className="empty-state">Chưa có yêu cầu đăng ký nhà thuốc đang chờ duyệt.</div>}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>

      {staffModal && (
        <div className="modal-backdrop" onClick={() => setStaffModal(false)}>
          <div className="profile-modal wide-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">TÀI KHOẢN CHUYÊN MÔN</div><h2>Tạo tài khoản nhân viên</h2></div>
              <button className="icon-button" onClick={() => setStaffModal(false)}><X /></button>
            </div>
            <form onSubmit={handleCreateStaff}>
              <div className="form-two">
                <Field label="Họ và tên" value={staffForm.name} onChange={v => setStaffForm(p => ({ ...p, name: v }))} required placeholder="BS. Nguyễn Văn A" />
                <Field label="Tên đăng nhập" value={staffForm.username} onChange={v => setStaffForm(p => ({ ...p, username: v }))} required placeholder="nguyenvana.bs" />
              </div>
              <div className="form-two">
                <Field label="Email" type="email" value={staffForm.email} onChange={v => setStaffForm(p => ({ ...p, email: v }))} required placeholder="bacsi@benhvien.vn" />
                <Field label="Số điện thoại" value={staffForm.phone} onChange={v => setStaffForm(p => ({ ...p, phone: v }))} placeholder="09xx xxx xxx" />
              </div>
              <div className="form-two">
                <Field label="Bệnh viện / Đơn vị" value={staffForm.hospital} onChange={v => setStaffForm(p => ({ ...p, hospital: v }))} required placeholder="Bệnh viện Đa khoa..." suggestionType="organization" />
                <Field label="Mã chứng chỉ hành nghề" value={staffForm.license} onChange={v => setStaffForm(p => ({ ...p, license: v }))} placeholder="HN-BS-00123" />
              </div>
              <Field label="Mật khẩu khởi tạo" type="password" value={staffForm.password} onChange={v => setStaffForm(p => ({ ...p, password: v }))} required placeholder="Tối thiểu 8 ký tự" hint="Mật khẩu không gửi qua email; bạn cấp trực tiếp cho nhân viên." />
              <button className="btn btn-primary auth-submit" type="submit">Tạo tài khoản nhân viên <BadgeCheck size={15} /></button>
            </form>
          </div>
        </div>
      )}

      {hospitalModal && (
        <div className="modal-backdrop" onClick={() => setHospitalModal(false)}>
          <div className="profile-modal add-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">CƠ SỞ Y TẾ POSTGIS</div><h2>{editingHospital ? 'Cập nhật bệnh viện' : 'Thêm bệnh viện'}</h2></div>
              <button className="icon-button" onClick={() => setHospitalModal(false)}><X /></button>
            </div>
            <form onSubmit={handleSaveHospital}>
              <Field label="Tên bệnh viện" value={hospitalForm.name} onChange={v => setHospitalForm(p => ({ ...p, name: v }))} required placeholder="Bệnh viện Đa khoa..." suggestionType="organization" />
              <Field label="Số điện thoại" value={hospitalForm.phone} onChange={v => setHospitalForm(p => ({ ...p, phone: v }))} placeholder="024 xxxx xxxx" />
              <div className="form-two">
                <Field label="Vĩ độ (Lat)" type="number" value={hospitalForm.lat} onChange={v => setHospitalForm(p => ({ ...p, lat: v }))} required />
                <Field label="Kinh độ (Lng)" type="number" value={hospitalForm.lng} onChange={v => setHospitalForm(p => ({ ...p, lng: v }))} required />
              </div>
              <button className="btn btn-primary auth-submit" type="submit">Lưu bệnh viện <Check size={15} /></button>
            </form>
          </div>
        </div>
      )}

      {rejectingApplication && (
        <div className="modal-backdrop" onClick={() => setRejectingApplication(null)}>
          <div className="profile-modal add-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">YÊU CẦU ĐĂNG KÝ</div><h2>Từ chối hồ sơ bệnh viện</h2></div>
              <button className="icon-button" onClick={() => setRejectingApplication(null)}><X /></button>
            </div>
            <form onSubmit={handleRejectHospitalApplication}>
              <p>{rejectingApplication.hospital_name}</p>
              <Field
                label="Lý do từ chối"
                value={rejectionReason}
                onChange={setRejectionReason}
                required
                placeholder="Nhập lý do để bệnh viện biết cần bổ sung gì"
              />
              <button className="btn btn-primary auth-submit" type="submit" disabled={!rejectionReason.trim()}>
                Xác nhận từ chối
              </button>
            </form>
          </div>
        </div>
      )}

      {rejectingPharmacyApplication && (
        <div className="modal-backdrop" onClick={() => setRejectingPharmacyApplication(null)}>
          <div className="profile-modal add-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">YÊU CẦU ĐĂNG KÝ</div><h2>Từ chối hồ sơ nhà thuốc</h2></div>
              <button className="icon-button" onClick={() => setRejectingPharmacyApplication(null)}><X /></button>
            </div>
            <form onSubmit={handleRejectPharmacyApplication}>
              <p>{rejectingPharmacyApplication.pharmacy_name}</p>
              <Field
                label="Lý do từ chối"
                value={pharmacyRejectionReason}
                onChange={setPharmacyRejectionReason}
                required
                placeholder="Nhập lý do để nhà thuốc biết cần bổ sung gì"
              />
              <button className="btn btn-primary auth-submit" type="submit" disabled={!pharmacyRejectionReason.trim()}>
                Xác nhận từ chối
              </button>
            </form>
          </div>
        </div>
      )}

      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}
