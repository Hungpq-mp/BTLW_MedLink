'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity, ArrowRight, Building2, Check, ChevronRight, ClipboardCheck,
  LayoutDashboard, LogOut, Menu, Plus, RefreshCw, Search, ShieldCheck,
  Stethoscope, Users, X,
} from 'lucide-react';
import { useAuth, useRoleGuard } from '@/context/AuthContext';
import { api, getErrorMessage } from '@/lib/api';
import type { HospitalDepartment, HospitalJoinRequest, HospitalMember } from '@/types';
import styles from './hospital-admin.module.css';

type ViewKey = 'overview' | 'members' | 'departments' | 'requests';

const navigation: { key: ViewKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'members', label: 'Nhân sự', icon: Users },
  { key: 'departments', label: 'Khoa / phòng', icon: Building2 },
  { key: 'requests', label: 'Yêu cầu tham gia', icon: ClipboardCheck },
];

const roleLabels: Record<string, string> = {
  hospital_admin: 'Quản trị bệnh viện',
  department_admin: 'Quản trị khoa/phòng',
  doctor: 'Bác sĩ',
  nurse: 'Điều dưỡng',
  pharmacist: 'Dược sĩ',
  staff: 'Nhân viên',
  hospital_staff: 'Nhân viên y tế',
};

const emptyMemberForm = {
  name: '',
  username: '',
  email: '',
  phone: '',
  role: 'staff',
  position: '',
  departmentId: '',
  license: '',
};

export default function HospitalAdminPage() {
  const user = useRoleGuard('hospital_admin');
  const { logout } = useAuth();
  const [activeView, setActiveView] = useState<ViewKey>('overview');
  const [members, setMembers] = useState<HospitalMember[]>([]);
  const [departments, setDepartments] = useState<HospitalDepartment[]>([]);
  const [requests, setRequests] = useState<HospitalJoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [departmentModalOpen, setDepartmentModalOpen] = useState(false);
  const [memberForm, setMemberForm] = useState(emptyMemberForm);
  const [departmentForm, setDepartmentForm] = useState({ name: '', code: '', description: '' });

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [memberRows, departmentRows, requestRows] = await Promise.all([
        api.hospitalAdmin.members(),
        api.hospitalAdmin.departments(),
        api.hospitalAdmin.joinRequests(),
      ]);
      setMembers(memberRows);
      setDepartments(departmentRows);
      setRequests(requestRows);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const filteredMembers = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('vi');
    if (!term) return members;
    return members.filter((member) => [
      member.name, member.email, member.position, member.department_name, member.role,
    ].some((value) => String(value || '').toLocaleLowerCase('vi').includes(term)));
  }, [members, search]);

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => current === message ? '' : current), 3200);
  };

  const decideRequest = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    setError('');
    try {
      await api.hospitalAdmin.decideJoinRequest(id, action);
      notify(action === 'approve' ? 'Đã duyệt yêu cầu tham gia.' : 'Đã từ chối yêu cầu tham gia.');
      await load(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  const toggleMemberStatus = async (member: HospitalMember) => {
    setBusyId(member.id);
    setError('');
    try {
      const nextStatus = member.status === 'suspended' ? 'active' : 'suspended';
      await api.hospitalAdmin.updateMember(member.id, { status: nextStatus });
      notify(nextStatus === 'active' ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản nhân viên.');
      await load(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  const createMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusyId('new-member');
    setError('');
    try {
      await api.hospitalAdmin.createMember(memberForm);
      setMemberModalOpen(false);
      setMemberForm(emptyMemberForm);
      notify('Đã tạo tài khoản. Nhân viên cần đổi mật khẩu ở lần đăng nhập đầu tiên.');
      await load(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  const createDepartment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusyId('new-department');
    setError('');
    try {
      await api.hospitalAdmin.createDepartment(departmentForm);
      setDepartmentModalOpen(false);
      setDepartmentForm({ name: '', code: '', description: '' });
      notify('Đã thêm khoa/phòng.');
      await load(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  if (!user) return null;

  const activeMembers = members.filter((member) => member.status === 'active' && member.active).length;
  const currentTitle = navigation.find((item) => item.key === activeView)?.label || 'Tổng quan';

  return (
    <div className={styles.shell}>
      {mobileNavOpen && (
        <button
          className={styles.scrim}
          aria-label="Đóng menu"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.brand}>
          <span className={styles.brandMark}><Activity size={19} /></span>
          <span>MedLink <small>HOSPITAL</small></span>
          <button className={styles.closeNav} aria-label="Đóng menu" onClick={() => setMobileNavOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <div className={styles.hospitalBadge}>
          <span className={styles.hospitalIcon}><Building2 size={17} /></span>
          <span className={styles.hospitalName}>
            <strong>{user.hospital || 'Bệnh viện của bạn'}</strong>
            <small>Đơn vị đang hoạt động</small>
          </span>
        </div>
        <span className={styles.navCaption}>KHÔNG GIAN BỆNH VIỆN</span>
        <nav className={styles.navigation} aria-label="Điều hướng quản trị bệnh viện">
          {navigation.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              className={`${styles.navItem} ${activeView === key ? styles.navItemActive : ''}`}
              onClick={() => {
                setActiveView(key);
                setMobileNavOpen(false);
                setSearch('');
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
              {key === 'requests' && requests.length > 0 && (
                <b className={styles.navBadge}>{requests.length}</b>
              )}
            </button>
          ))}
        </nav>
        <div className={styles.sidebarBottom}>
          <div className={styles.helpCard}>
            <ShieldCheck size={18} />
            <strong>Quản trị an toàn</strong>
            <span>Quyền quản lý chỉ áp dụng trong bệnh viện của bạn.</span>
          </div>
          <div className={styles.accountRow}>
            <span className={styles.avatar}>{user.name?.trim().charAt(0).toUpperCase() || 'A'}</span>
            <span className={styles.accountInfo}>
              <strong>{user.name}</strong>
              <small>Hospital Admin</small>
            </span>
            <button className={styles.logoutButton} title="Đăng xuất" onClick={() => void logout()}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.topbar}>
          <button className={styles.mobileMenu} aria-label="Mở menu" onClick={() => setMobileNavOpen(true)}>
            <Menu size={20} />
          </button>
          <div className={styles.breadcrumb}>
            <span>Quản trị bệnh viện</span><ChevronRight size={14} /><strong>{currentTitle}</strong>
          </div>
          <div className={styles.topbarActions}>
            <span className={styles.securePill}><i /> Hệ thống bảo mật</span>
            <button className={styles.iconButton} aria-label="Làm mới dữ liệu" onClick={() => void load()}>
              <RefreshCw size={17} />
            </button>
            <div className={styles.userChip}>
              <span className={styles.avatar}>{user.name?.trim().charAt(0).toUpperCase() || 'A'}</span>
              <span><strong>{user.name}</strong><small>{user.email || user.username}</small></span>
            </div>
          </div>
        </header>

        <div className={styles.content}>
          <div className={styles.pageHeading}>
            <div>
              <span className={styles.eyebrow}>MEDLINK · QUẢN TRỊ TỔ CHỨC</span>
              <h1>{activeView === 'overview' ? 'Tổng quan bệnh viện' : currentTitle}</h1>
              <p>Quản lý nhân sự, khoa/phòng và các yêu cầu tham gia bệnh viện.</p>
            </div>
            <div className={styles.headingActions}>
              {activeView === 'members' && (
                <button className={styles.primaryButton} onClick={() => setMemberModalOpen(true)}>
                  <Plus size={17} /> Thêm nhân viên
                </button>
              )}
              {activeView === 'departments' && (
                <button className={styles.primaryButton} onClick={() => setDepartmentModalOpen(true)}>
                  <Plus size={17} /> Thêm khoa/phòng
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className={styles.errorBanner} role="alert">
              <span>{error}</span>
              <button onClick={() => void load()} aria-label="Thử lại"><RefreshCw size={16} /></button>
            </div>
          )}

          {loading ? (
            <div className={styles.loadingCard}>Đang tải dữ liệu bệnh viện…</div>
          ) : activeView === 'overview' ? (
            <Overview
              name={user.name}
              members={members}
              departments={departments}
              requests={requests}
              onView={setActiveView}
              onDecide={decideRequest}
              busyId={busyId}
            />
          ) : activeView === 'members' ? (
            <MembersView
              members={filteredMembers}
              total={members.length}
              active={activeMembers}
              search={search}
              onSearch={setSearch}
              onToggle={toggleMemberStatus}
              busyId={busyId}
              onAdd={() => setMemberModalOpen(true)}
            />
          ) : activeView === 'departments' ? (
            <DepartmentsView departments={departments} onAdd={() => setDepartmentModalOpen(true)} />
          ) : (
            <RequestsView requests={requests} onDecide={decideRequest} busyId={busyId} />
          )}
        </div>
      </main>

      {toast && <div className={styles.toast}><Check size={17} />{toast}</div>}

      {memberModalOpen && (
        <div className={styles.modalBackdrop} role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setMemberModalOpen(false);
        }}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="member-modal-title">
            <div className={styles.modalHeader}>
              <div><span className={styles.modalIcon}><Stethoscope size={19} /></span><div>
                <h2 id="member-modal-title">Thêm nhân viên</h2>
                <p>Tạo tài khoản thuộc bệnh viện của bạn.</p>
              </div></div>
              <button className={styles.iconButton} aria-label="Đóng" onClick={() => setMemberModalOpen(false)}><X size={18} /></button>
            </div>
            <form className={styles.form} onSubmit={createMember}>
              <label>Họ và tên<input required value={memberForm.name} onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })} /></label>
              <div className={styles.formGrid}>
                <label>Tên đăng nhập<input required minLength={3} value={memberForm.username} onChange={(e) => setMemberForm({ ...memberForm, username: e.target.value })} /></label>
                <label>Email<input required type="email" value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} /></label>
              </div>
              <div className={styles.formGrid}>
                <label>Số điện thoại<input value={memberForm.phone} onChange={(e) => setMemberForm({ ...memberForm, phone: e.target.value })} /></label>
                <label>Vai trò<select value={memberForm.role} onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}>
                  <option value="staff">Nhân viên</option>
                  <option value="doctor">Bác sĩ</option>
                  <option value="nurse">Điều dưỡng</option>
                  <option value="pharmacist">Dược sĩ</option>
                  <option value="department_admin">Quản trị khoa/phòng</option>
                </select></label>
              </div>
              <div className={styles.formGrid}>
                <label>Khoa/phòng<select value={memberForm.departmentId} onChange={(e) => setMemberForm({ ...memberForm, departmentId: e.target.value })}>
                  <option value="">Chưa phân khoa</option>
                  {departments.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}
                </select></label>
                <label>Chức vụ<input value={memberForm.position} onChange={(e) => setMemberForm({ ...memberForm, position: e.target.value })} /></label>
              </div>
              <label>Mã chứng chỉ hành nghề<input value={memberForm.license} onChange={(e) => setMemberForm({ ...memberForm, license: e.target.value })} /></label>
              <p className={styles.formHint}>Tài khoản dùng mật khẩu ban đầu của hệ thống và bắt buộc đổi ở lần đăng nhập đầu tiên.</p>
              <div className={styles.modalActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => setMemberModalOpen(false)}>Hủy</button>
                <button type="submit" className={styles.primaryButton} disabled={busyId === 'new-member'}>
                  {busyId === 'new-member' ? 'Đang tạo…' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {departmentModalOpen && (
        <div className={styles.modalBackdrop} role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDepartmentModalOpen(false);
        }}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="department-modal-title">
            <div className={styles.modalHeader}>
              <div><span className={styles.modalIcon}><Building2 size={19} /></span><div>
                <h2 id="department-modal-title">Thêm khoa/phòng</h2>
                <p>Tạo đơn vị trực thuộc bệnh viện.</p>
              </div></div>
              <button className={styles.iconButton} aria-label="Đóng" onClick={() => setDepartmentModalOpen(false)}><X size={18} /></button>
            </div>
            <form className={styles.form} onSubmit={createDepartment}>
              <label>Tên khoa/phòng<input required list="hospital-department-name-suggestions" value={departmentForm.name} onChange={(e) => setDepartmentForm({ ...departmentForm, name: e.target.value })} />
                <datalist id="hospital-department-name-suggestions">
                  {departments.map((department) => <option value={department.name} key={department.id} />)}
                </datalist>
              </label>
              <label>Mã khoa/phòng<input value={departmentForm.code} onChange={(e) => setDepartmentForm({ ...departmentForm, code: e.target.value })} /></label>
              <label>Mô tả<textarea rows={3} value={departmentForm.description} onChange={(e) => setDepartmentForm({ ...departmentForm, description: e.target.value })} /></label>
              <div className={styles.modalActions}>
                <button type="button" className={styles.secondaryButton} onClick={() => setDepartmentModalOpen(false)}>Hủy</button>
                <button type="submit" className={styles.primaryButton} disabled={busyId === 'new-department'}>
                  {busyId === 'new-department' ? 'Đang lưu…' : 'Thêm khoa/phòng'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function Overview({
  name,
  members,
  departments,
  requests,
  onView,
  onDecide,
  busyId,
}: {
  name: string;
  members: HospitalMember[];
  departments: HospitalDepartment[];
  requests: HospitalJoinRequest[];
  onView: (view: ViewKey) => void;
  onDecide: (id: string, action: 'approve' | 'reject') => Promise<void>;
  busyId: string;
}) {
  const activeCount = members.filter((member) => member.status === 'active' && member.active).length;
  const stats = [
    { label: 'Tổng nhân sự', value: members.length, icon: Users, tone: 'mint' },
    { label: 'Đang hoạt động', value: activeCount, icon: Activity, tone: 'blue' },
    { label: 'Khoa / phòng', value: departments.length, icon: Building2, tone: 'gold' },
    { label: 'Yêu cầu chờ duyệt', value: requests.length, icon: ClipboardCheck, tone: 'rose' },
  ] as const;

  return (
    <>
      <section className={styles.welcomeBanner}>
        <div className={styles.welcomeIcon}><ShieldCheck size={24} /></div>
        <div>
          <span>KHÔNG GIAN QUẢN TRỊ RIÊNG</span>
          <h2>Xin chào, {name}</h2>
          <p>{requests.length
            ? `Có ${requests.length} yêu cầu tham gia đang chờ bệnh viện xét duyệt.`
            : 'Theo dõi nhân sự và hoạt động bệnh viện tại một nơi.'}</p>
        </div>
        <button className={styles.bannerLink} onClick={() => onView('requests')}>
          Xem yêu cầu <ArrowRight size={16} />
        </button>
      </section>

      <section className={styles.statsGrid} aria-label="Thống kê bệnh viện">
        {stats.map(({ label, value, icon: Icon, tone }) => (
          <article className={styles.statCard} key={label}>
            <span className={`${styles.statIcon} ${styles[tone]}`}><Icon size={19} /></span>
            <span className={styles.statValue}>{String(value).padStart(2, '0')}</span>
            <span className={styles.statLabel}>{label}</span>
          </article>
        ))}
      </section>

      <div className={styles.overviewGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2>Yêu cầu tham gia gần đây</h2><p>Xem xét hồ sơ nhân viên muốn tham gia bệnh viện.</p></div>
            <button className={styles.textButton} onClick={() => onView('requests')}>Tất cả <ArrowRight size={15} /></button>
          </div>
          {requests.length ? (
            <div className={styles.requestList}>
              {requests.slice(0, 4).map((request) => (
                <RequestRow key={request.id} request={request} onDecide={onDecide} busyId={busyId} compact />
              ))}
            </div>
          ) : <EmptyState title="Chưa có yêu cầu mới" description="Yêu cầu tham gia bệnh viện sẽ hiển thị tại đây." />}
        </section>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2>Nhân sự bệnh viện</h2><p>Thành viên được quản lý trong tổ chức này.</p></div>
            <button className={styles.textButton} onClick={() => onView('members')}>Danh sách <ArrowRight size={15} /></button>
          </div>
          {members.length ? (
            <div className={styles.miniMemberList}>
              {members.slice(0, 5).map((member) => <MiniMember key={member.id} member={member} />)}
            </div>
          ) : <EmptyState title="Chưa có nhân sự" description="Tạo tài khoản nhân viên hoặc duyệt yêu cầu tham gia." />}
        </section>
      </div>
    </>
  );
}

function MembersView({
  members,
  total,
  active,
  search,
  onSearch,
  onToggle,
  busyId,
  onAdd,
}: {
  members: HospitalMember[];
  total: number;
  active: number;
  search: string;
  onSearch: (value: string) => void;
  onToggle: (member: HospitalMember) => void;
  busyId: string;
  onAdd: () => void;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <div><h2>Danh sách nhân sự</h2><p>{active} đang hoạt động · {total} tài khoản trong bệnh viện</p></div>
        <button className={styles.primaryButton} onClick={onAdd}><Plus size={17} /> Thêm nhân viên</button>
      </div>
      <label className={styles.searchBox}>
        <Search size={17} />
        <input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Tìm theo tên, email, chức vụ hoặc khoa..." />
      </label>
      {members.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr>
              <th>Nhân viên</th><th>Vai trò</th><th>Khoa / phòng</th><th>Trạng thái</th><th />
            </tr></thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td><MiniMember member={member} /></td>
                  <td><span className={styles.roleBadge}>{roleLabels[member.role] || member.role}</span></td>
                  <td><span>{member.department_name || 'Chưa phân khoa'}</span>{member.position && <small className={styles.tableSub}>{member.position}</small>}</td>
                  <td><StatusBadge status={member.status === 'active' && member.active ? 'active' : 'suspended'} /></td>
                  <td className={styles.actionCell}>
                    <button
                      className={member.status === 'suspended' ? styles.activateButton : styles.deactivateButton}
                      disabled={busyId === member.id}
                      onClick={() => onToggle(member)}
                    >
                      {member.status === 'suspended' ? 'Mở khóa' : 'Khóa'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="Không tìm thấy nhân sự" description={search ? 'Thử từ khóa tìm kiếm khác.' : 'Thêm nhân viên đầu tiên cho bệnh viện.'} />}
    </section>
  );
}

function DepartmentsView({
  departments,
  onAdd,
}: {
  departments: HospitalDepartment[];
  onAdd: () => void;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <div><h2>Khoa / phòng</h2><p>Danh mục đơn vị trực thuộc bệnh viện.</p></div>
        <button className={styles.primaryButton} onClick={onAdd}><Plus size={17} /> Thêm khoa/phòng</button>
      </div>
      {departments.length ? (
        <div className={styles.departmentGrid}>
          {departments.map((department) => (
            <article className={styles.departmentCard} key={department.id}>
              <span className={styles.departmentIcon}><Building2 size={19} /></span>
              <div><h3>{department.name}</h3><p>{department.description || 'Chưa có mô tả'}</p></div>
              {department.code && <span className={styles.departmentCode}>{department.code}</span>}
            </article>
          ))}
        </div>
      ) : <EmptyState title="Chưa có khoa/phòng" description="Tạo khoa/phòng để bắt đầu phân công nhân viên." />}
    </section>
  );
}

function RequestsView({
  requests,
  onDecide,
  busyId,
}: {
  requests: HospitalJoinRequest[];
  onDecide: (id: string, action: 'approve' | 'reject') => Promise<void>;
  busyId: string;
}) {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <div><h2>Yêu cầu tham gia bệnh viện</h2><p>Chỉ duyệt người có hồ sơ phù hợp với bệnh viện.</p></div>
        <span className={styles.pendingCount}>{requests.length} đang chờ</span>
      </div>
      {requests.length ? (
        <div className={styles.requestList}>
          {requests.map((request) => <RequestRow key={request.id} request={request} onDecide={onDecide} busyId={busyId} />)}
        </div>
      ) : <EmptyState title="Không có yêu cầu chờ duyệt" description="Khi có nhân viên gửi yêu cầu, hồ sơ sẽ xuất hiện tại đây." />}
    </section>
  );
}

function RequestRow({
  request,
  onDecide,
  busyId,
  compact = false,
}: {
  request: HospitalJoinRequest;
  onDecide: (id: string, action: 'approve' | 'reject') => Promise<void>;
  busyId: string;
  compact?: boolean;
}) {
  return (
    <article className={`${styles.requestRow} ${compact ? styles.requestCompact : ''}`}>
      <span className={styles.avatar}>{request.name?.trim().charAt(0).toUpperCase() || 'N'}</span>
      <div className={styles.requestInfo}>
        <strong>{request.name || 'Nhân viên'}</strong>
        <span>{request.position || 'Chưa cung cấp chức vụ'}{request.departmentName ? ` · ${request.departmentName}` : ''}</span>
        <small>{request.email || request.phone || 'Không có thông tin liên hệ'}{request.licenseNo ? ` · CCHN ${request.licenseNo}` : ''}</small>
        {request.note && <p>{request.note}</p>}
      </div>
      <div className={styles.requestActions}>
        <button
          className={styles.approveButton}
          disabled={busyId === request.id}
          onClick={() => void onDecide(request.id, 'approve')}
        >
          <Check size={15} /> Duyệt
        </button>
        <button
          className={styles.rejectButton}
          disabled={busyId === request.id}
          onClick={() => void onDecide(request.id, 'reject')}
        >
          Từ chối
        </button>
      </div>
    </article>
  );
}

function MiniMember({ member }: { member: HospitalMember }) {
  return (
    <div className={styles.miniMember}>
      <span className={styles.avatar}>{member.name?.trim().charAt(0).toUpperCase() || 'N'}</span>
      <span><strong>{member.name || 'Nhân viên'}</strong><small>{member.email || roleLabels[member.role] || member.role}</small></span>
    </div>
  );
}

function StatusBadge({ status }: { status: 'active' | 'suspended' }) {
  return <span className={`${styles.statusBadge} ${status === 'active' ? styles.statusActive : styles.statusSuspended}`}>
    <i />{status === 'active' ? 'Đang hoạt động' : 'Đã khóa'}
  </span>;
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className={styles.emptyState}><span><Users size={20} /></span><strong>{title}</strong><p>{description}</p></div>;
}
