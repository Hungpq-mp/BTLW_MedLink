'use client';

import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, BadgeCheck, Bell, Building2, CalendarDays,
  Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, ClipboardList,
  HeartHandshake, Hospital, LayoutDashboard, LogOut, MapPin, Menu, Package, ReceiptText,
  Phone, Pill, Plus, RefreshCw, Search, Settings, ShieldCheck, Stethoscope, Trash2, Truck,
  UserRound, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { api, getErrorMessage } from '@/lib/api';
import { Field, Logo } from '@/components/CommonUI';
import HealthChatbot from '@/components/HealthChatbot';
import { formatDateVi, MedTable, navItems, ProfilePanel } from '@/components/DashboardParts';
import EmergencyMap, { formatDistance } from '@/components/EmergencyMap';
import type {
  ApiPayload,
  Emergency,
  Hospital as HospitalData,
  Medicine,
  MedicineStatus,
  RequestStatus,
  SaleInvoice,
  SaleProduct,
  ShareRequest,
  User,
} from '@/types';

const iconMap: Record<string, LucideIcon> = {
  LayoutDashboard,
  Pill,
  HeartHandshake,
  Truck,
  ClipboardList,
  Package,
  ReceiptText
};

const quickActions: [string, LucideIcon][] = [
  ['Chia sẻ thuốc', Pill],
  ['Tạo đề nghị', HeartHandshake],
  ['Điều phối hỗ trợ', Truck],
  ['Kho thuốc', Package],
];

const emergencyStatusMeta = {
  open: { label: 'Mới tiếp nhận', tone: 'rose' },
  pending: { label: 'Đang xử lý', tone: 'gold' },
  completed: { label: 'Hoàn thành', tone: 'mint' }
};

const emergencyReasonLabels: Record<string, string> = {
  chest_pain: 'Đau ngực',
  breathing_difficulty: 'Khó thở',
  unconscious: 'Bất tỉnh',
  fall_injury: 'Ngã / chấn thương',
  heavy_bleeding: 'Chảy máu nặng',
  seizure: 'Co giật',
  drowning: 'Đuối nước / ngạt nước',
};

const requestStatusMeta = {
  pending: { label: 'Chờ duyệt', tone: 'gold' },
  accepted: { label: 'Đã chấp nhận', tone: 'mint' },
  declined: { label: 'Đã từ chối', tone: 'rose' },
  picked_up: { label: 'Đã nhận thuốc', tone: 'mint' },
  expired: { label: 'Đã hết hạn', tone: 'rose' },
  cancelled: { label: 'Đã hủy', tone: 'rose' }
};

interface DashboardPageProps {
  profile: User;
  setProfile: (profile: User) => void;
  onLogout: () => void;
}

interface MedicineEditForm {
  quantity: string;
  status: MedicineStatus;
}

interface RequestForm {
  quantity: string;
  note: string;
}

interface NewMedicineForm {
  name: string;
  type: string;
  qty: string;
  ingredient: string;
}

interface DonateForm {
  name: string;
  form: string;
  quantity: string;
  expiry: string;
  notes: string;
}

interface PatientForm {
  name: string;
  phone: string;
  note: string;
  lat: string;
  lng: string;
}

interface StockForm {
  name: string;
  ingredient: string;
  supplier: string;
  expiry: string;
  unit: string;
  packSpec: string;
  qty: string;
  totalCost: string;
}

interface InvoiceLine {
  medicineId: string;
  unitId: string;
  quantity: string;
}

interface InvoiceForm {
  customerName: string;
  discount: string;
  paymentMethod: 'cash' | 'vietqr';
  lines: InvoiceLine[];
}

export default function DashboardPage({ profile, setProfile, onLogout }: DashboardPageProps) {
  const [active, setActive] = useState('Tổng quan');
  const [tour, setTour] = useState(() => typeof window !== 'undefined' && !localStorage.getItem('anmach-tour'));
  const [tourStep, setTourStep] = useState(0);
  const [search, setSearch] = useState('');
  const [mobile, setMobile] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);

  const [meds, setMeds] = useState<Medicine[]>([]);
  const [networkMeds, setNetworkMeds] = useState<Medicine[]>([]);
  const [medView, setMedView] = useState('own');
  const [filter, setFilter] = useState('Tất cả');
  const [selectedMed, setSelectedMed] = useState<Medicine | null>(null);
  const [medEdit, setMedEdit] = useState<MedicineEditForm>({ quantity: '', status: 'available' });

  const [requests, setRequests] = useState<ShareRequest[]>([]);
  const [requestFilter, setRequestFilter] = useState('Tất cả');
  const [requestTargetMed, setRequestTargetMed] = useState<Medicine | null>(null);
  const [requestForm, setRequestForm] = useState<RequestForm>({ quantity: '10', note: '' });

  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [callPhone, setCallPhone] = useState('');
  const [selectedEmergencyId, setSelectedEmergencyId] = useState<string | null>(null);
  const [nearbyHospitals, setNearbyHospitals] = useState<HospitalData[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState('');

  const [modal, setModal] = useState(false);
  const [newMed, setNewMed] = useState<NewMedicineForm>({
    name: '',
    type: 'Viên nén',
    qty: '',
    ingredient: '',
  });
  const [donateForm, setDonateForm] = useState<DonateForm>({
    name: '',
    form: 'Viên nén',
    quantity: '',
    expiry: '',
    notes: '',
  });

  const [dispatchModal, setDispatchModal] = useState(false);
  const [patientForm, setPatientForm] = useState<PatientForm>({
    name: '',
    phone: '',
    note: '',
    lat: '21.0362',
    lng: '105.7905'
  });

  const [stockModal, setStockModal] = useState(false);
  const [stockForm, setStockForm] = useState<StockForm>({
    name: '',
    ingredient: '',
    supplier: '',
    expiry: '',
    unit: 'Thùng',
    packSpec: '1000',
    qty: '',
    totalCost: ''
  });
  const [saleProducts, setSaleProducts] = useState<SaleProduct[]>([]);
  const [invoiceForm, setInvoiceForm] = useState<InvoiceForm>({
    customerName: '',
    discount: '',
    paymentMethod: 'vietqr',
    lines: [{ medicineId: '', unitId: '', quantity: '1' }],
  });
  const [createdInvoice, setCreatedInvoice] = useState<SaleInvoice | null>(null);

  const notify = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(prev => (prev === t ? '' : prev)), 3000);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [ownMeds, netMeds, reqRows, emgData] = await Promise.all([
        api.medicines.list(),
        api.medicines.list('network'),
        api.requests.list(),
        api.emergencies.list()
      ]);
      setMeds(ownMeds);
      setNetworkMeds(netMeds.filter(m => m.owner_id !== profile.id));
      setRequests(reqRows);
      setEmergencies(emgData.emergencies || []);
      setCallPhone(emgData.callPhone || '');
    } catch (err) {
      if (!silent) notify(getErrorMessage(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [profile.id, notify]);

  const pollEmergencies = useCallback(async () => {
    try {
      const data = await api.emergencies.list();
      setEmergencies(data.emergencies || []);
      setCallPhone(data.callPhone || '');
    } catch {
      // Keep polling silently when network is temporarily interrupted
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (active !== 'Tạo hóa đơn') return;
    let cancelled = false;
    api.sales.products()
      .then(products => {
        if (!cancelled) setSaleProducts(products);
      })
      .catch(error => {
        if (!cancelled) notify(getErrorMessage(error));
      });
    return () => { cancelled = true; };
  }, [active, notify]);

  useEffect(() => {
    const timer = setInterval(pollEmergencies, 5000);
    return () => clearInterval(timer);
  }, [pollEmergencies]);

  const selectedEmergency = useMemo(() => {
    if (!emergencies.length) return null;
    return (
      emergencies.find(e => e.id === selectedEmergencyId) ||
      emergencies.find(e => e.status !== 'completed') ||
      emergencies[0]
    );
  }, [emergencies, selectedEmergencyId]);

  useEffect(() => {
    if (!selectedEmergency) {
      setNearbyHospitals([]);
      return;
    }
    let cancelled = false;
    api.hospitals.list(Number(selectedEmergency.lat), Number(selectedEmergency.lng))
      .then(rows => {
        if (cancelled) return;
        setNearbyHospitals(rows);
        setSelectedHospitalId(prev => {
          if (selectedEmergency.hospital_id) return String(selectedEmergency.hospital_id);
          if (prev && rows.some(h => String(h.id) === String(prev))) return prev;
          return rows[0] ? String(rows[0].id) : '';
        });
      })
      .catch(() => {
        if (!cancelled) setNearbyHospitals([]);
      });
    return () => { cancelled = true; };
  }, [selectedEmergency?.id, selectedEmergency?.lat, selectedEmergency?.lng, selectedEmergency?.hospital_id]);

  const convertedPills = useMemo(() => {
    const q = parseFloat(stockForm.qty) || 0;
    const spec = parseFloat(stockForm.packSpec) || 0;
    if (q <= 0 || spec <= 0) return 0;
    return Math.round(q * spec);
  }, [stockForm.qty, stockForm.packSpec]);

  const invoiceSubtotal = useMemo(() => (
    invoiceForm.lines.reduce((sum, line) => {
      const product = saleProducts.find(item => item.id === line.medicineId);
      const unit = product?.units.find(item => item.id === line.unitId);
      const quantity = Number(line.quantity) || 0;
      return sum + (Number(unit?.unitPrice || 0) * quantity);
    }, 0)
  ), [invoiceForm.lines, saleProducts]);

  const handleUnitChange = (nextUnit: string) => {
    setStockForm(p => ({
      ...p,
      unit: nextUnit,
      packSpec: nextUnit === 'Thùng' ? '1000' : '10'
    }));
  };

  const pendingReqCount = requests.filter(r => r.status === 'pending').length;
  const openEmgCount = emergencies.filter(e => e.status !== 'completed').length;
  const availableMedsCount = meds.filter(m => m.status === 'available' && m.quantity > 0).length;
  const acceptedReqCount = requests.filter(r => r.status === 'accepted').length;

  const totalUnits = meds.reduce((acc, m) => acc + Number(m.quantity || 0), 0);
  const lowStockCount = meds.filter(m => Number(m.quantity || 0) <= 100).length;
  const expiringSoonCount = meds.filter(m => {
    if (!m.expiry) return false;
    const diff = new Date(m.expiry).getTime() - Date.now();
    return diff > 0 && diff < 60 * 24 * 60 * 60 * 1000;
  }).length;

  const totalTasks = requests.length + emergencies.length;
  const doneTasks = acceptedReqCount + emergencies.filter(e => e.status === 'completed').length;
  const activeTasks = requests.filter(r => r.status === 'pending').length + emergencies.filter(e => e.status === 'pending').length;
  const waitingTasks = emergencies.filter(e => e.status === 'open').length;
  const progressPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const pageTitle = active === 'Tổng quan' ? 'Tổng quan điều phối' : active;
  const steps = [
    ['Chào mừng đến MedLink', 'Đây là không gian làm việc dành cho bác sĩ, dược sĩ và đơn vị y tế được kết nối trực tiếp với cơ sở dữ liệu.'],
    ['Theo dõi tổng quan', 'Xem nhanh nguồn thuốc, yêu cầu chia sẻ và các ca cấp cứu đang mở tại đơn vị.'],
    ['Quản lý nguồn thuốc', 'Thêm thuốc vào kho, tạo đề nghị trao tặng hoặc gửi yêu cầu nhận thuốc từ đơn vị khác.'],
    ['Điều phối & cấp cứu', 'Theo dõi vị trí SOS trên bản đồ PostGIS/Vietmap, gọi hỗ trợ y tế và bàn giao bệnh viện.']
  ];
  const closeTour = () => { setTour(false); localStorage.setItem('anmach-tour', 'done'); };
  const openProfile = () => setShowProfile(true);

  const statCards: [string, string, string, string][] = [
    [String(pendingReqCount).padStart(2, '0'), 'Yêu cầu chờ duyệt', 'ClipboardList', 'blue'],
    [String(openEmgCount).padStart(2, '0'), 'Ca cấp cứu đang mở', 'HeartHandshake', 'peach'],
    [String(availableMedsCount).padStart(2, '0'), 'Nguồn thuốc sẵn sàng', 'Pill', 'mint'],
    [String(acceptedReqCount).padStart(2, '0'), 'Chia sẻ hoàn tất', 'Activity', 'gold']
  ];

  const todayStr = new Date().toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).toUpperCase();

  const handleCreateMed = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await api.medicines.create({
        name: newMed.name,
        form: newMed.type || 'Viên nén',
        quantity: Number(newMed.qty),
        ingredient: newMed.ingredient || null,
        status: 'available'
      });
      setModal(false);
      setNewMed({ name: '', type: 'Viên nén', qty: '', ingredient: '' });
      await loadAll(true);
      notify('Đã thêm nguồn thuốc chia sẻ.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleDonateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await api.medicines.create({
        name: donateForm.name,
        form: donateForm.form || 'Viên nén',
        quantity: Number(donateForm.quantity),
        expiry: donateForm.expiry || null,
        notes: donateForm.notes || null,
        status: 'available'
      });
      setDonateForm({ name: '', form: 'Viên nén', quantity: '', expiry: '', notes: '' });
      await loadAll(true);
      notify('Đã đăng đề nghị trao tặng thuốc lên mạng lưới.');
      setActive('Chia sẻ thuốc');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleStockImport = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await api.medicines.create({
        name: stockForm.name,
        ingredient: stockForm.ingredient,
        supplier: stockForm.supplier,
        expiry: stockForm.expiry || null,
        form: 'Viên nén',
        quantity: convertedPills,
        notes: stockForm.totalCost ? `Nhập ${stockForm.qty} ${stockForm.unit.toLowerCase()} · Giá trị ${Number(stockForm.totalCost).toLocaleString('vi-VN')} đ` : null,
        status: 'available'
      });
      setStockModal(false);
      const countText = convertedPills.toLocaleString('vi-VN');
      setStockForm({ name: '', ingredient: '', supplier: '', expiry: '', unit: 'Thùng', packSpec: '1000', qty: '', totalCost: '' });
      await loadAll(true);
      notify(`Đã nhập kho ${countText} viên.`);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleCreateInvoice = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      const validLines = invoiceForm.lines.filter(line => line.medicineId && line.unitId && Number(line.quantity) > 0);
      if (!validLines.length) {
        notify('Chọn ít nhất một thuốc và nhập số lượng.');
        return;
      }
      const invoice = await api.sales.create({
        customerName: invoiceForm.customerName,
        discount: Number(invoiceForm.discount || 0),
        paymentMethod: invoiceForm.paymentMethod,
        items: validLines.map(line => ({
          medicineId: line.medicineId,
          unitId: line.unitId,
          quantity: Number(line.quantity),
        })),
      });
      setCreatedInvoice(invoice);
      await loadAll(true);
      notify(invoice.paymentMethod === 'cash' ? 'Đã tạo hóa đơn và ghi nhận thanh toán tiền mặt.' : 'Đã tạo hóa đơn. Quét VietQR để thanh toán.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleConfirmVietQR = async () => {
    if (!createdInvoice) return;
    try {
      await api.sales.confirmPayment(createdInvoice.id);
      setCreatedInvoice(previous => previous ? { ...previous, status: 'paid', paymentStatus: 'succeeded' } : previous);
      await loadAll(true);
      notify('Đã xác nhận thanh toán VietQR thành công.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleSaveMedEdit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedMed) return;
    try {
      await api.medicines.update(selectedMed.id, {
        quantity: Number(medEdit.quantity),
        status: medEdit.status
      });
      setSelectedMed(null);
      await loadAll(true);
      notify('Đã cập nhật thông tin thuốc.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleDeleteMed = async () => {
    if (!selectedMed) return;
    try {
      await api.medicines.remove(selectedMed.id);
      setSelectedMed(null);
      await loadAll(true);
      notify('Đã xóa thuốc khỏi danh sách.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleCreateRequest = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!requestTargetMed) return;
    try {
      await api.requests.create({
        medicineId: requestTargetMed.id,
        quantity: Number(requestForm.quantity),
        note: requestForm.note || null
      });
      setRequestTargetMed(null);
      setRequestForm({ quantity: '10', note: '' });
      await loadAll(true);
      notify('Đã gửi yêu cầu nhận thuốc tới đơn vị cung cấp.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleRequestAction = async (id: string, status: RequestStatus) => {
    try {
      await api.requests.update(id, status);
      await loadAll(true);
      notify(status === 'accepted' ? 'Đã chấp nhận yêu cầu và cập nhật tồn kho.' : 'Đã từ chối yêu cầu.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleEmergencyPatch = async (id: string, payload: ApiPayload, message?: string) => {
    try {
      const updated = await api.emergencies.update(id, payload);
      setEmergencies(prev => prev.map(item => (item.id === id ? updated : item)));
      if (message) notify(message);
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const handleCallSupport = async (emg: Emergency, roleKey: 'doctor' | 'ambulance') => {
    if (!callPhone) {
      notify('Chưa cấu hình EMERGENCY_PHONE trong backend/.env.');
      return;
    }
    const payload = roleKey === 'doctor' ? { calledDoctor: true } : { calledAmbulance: true };
    await handleEmergencyPatch(
      emg.id,
      payload,
      roleKey === 'doctor' ? 'Đã ghi nhận cuộc gọi bác sĩ.' : 'Đã ghi nhận cuộc gọi xe cứu thương.'
    );
  };

  const handleCreateEmergency = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      const created = await api.emergencies.create({
        patientName: patientForm.name,
        patientPhone: patientForm.phone,
        note: patientForm.note,
        lat: Number(patientForm.lat),
        lng: Number(patientForm.lng)
      });
      setDispatchModal(false);
      setPatientForm({ name: '', phone: '', note: '', lat: '21.0362', lng: '105.7905' });
      setSelectedEmergencyId(created.id);
      await loadAll(true);
      notify('Đã tạo ca điều phối cấp cứu mới.');
    } catch (err) {
      notify(getErrorMessage(err));
    }
  };

  const useBrowserLocation = () => {
    if (!navigator.geolocation) {
      notify('Trình duyệt không hỗ trợ định vị.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        setPatientForm(p => ({
          ...p,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6)
        }));
      },
      () => notify('Không lấy được vị trí hiện tại.')
    );
  };

  const renderHeaderAction = () => {
    if (active === 'Tạo đề nghị trao tặng') return null;
    if (active === 'Tạo hóa đơn') return null;
    if (active === 'Điều phối hỗ trợ') {
      return (
        <button className="btn btn-primary" onClick={() => setDispatchModal(true)}>
          <Plus size={16} /> Tạo điều phối hỗ trợ mới
        </button>
      );
    }
    if (active === 'Kho thuốc bệnh viện') {
      return (
        <button className="btn btn-primary" onClick={() => setStockModal(true)}>
          <Plus size={16} /> Tạo phiếu nhập thuốc mới
        </button>
      );
    }
    return null;
  };

  const visibleMeds = (medView === 'own' ? meds : networkMeds).filter(m => {
    const q = search.toLowerCase();
    const matchText =
      m.name.toLowerCase().includes(q) ||
      (m.ingredient || '').toLowerCase().includes(q) ||
      (m.hospital || '').toLowerCase().includes(q);
    const matchFilter = filter === 'Tất cả' || m.status === filter;
    return matchText && matchFilter;
  });

  const visibleRequests = requests.filter(r => {
    const q = search.toLowerCase();
    const matchText =
      String(r.id).includes(q) ||
      (r.medicine_name || '').toLowerCase().includes(q) ||
      (r.requester_name || '').toLowerCase().includes(q) ||
      (r.owner_hospital || '').toLowerCase().includes(q);
    const matchStatus = requestFilter === 'Tất cả' || r.status === requestFilter;
    return matchText && matchStatus;
  });

  return (
    <div className="dashboard-shell">
      <aside className={'sidebar ' + (mobile ? 'sidebar-open' : '')}>
        <div className="side-brand"><Logo /><button className="side-close" onClick={() => setMobile(false)}><X /></button></div>
        <div className="side-unit">
          <span className="unit-avatar"><Hospital size={17} /></span>
          <span><b>{profile.hospital || 'Đơn vị y tế'}</b><small>Không gian chuyên môn</small></span>
          <ChevronDown size={14} />
        </div>
        <div className="side-label">KHÔNG GIAN LÀM VIỆC</div>
        <nav className="side-nav">
          {navItems.map(([n, iconName]) => {
            const IconComp = iconMap[iconName] || LayoutDashboard;
            const badge =
              n === 'Yêu cầu hỗ trợ' && pendingReqCount > 0
                ? pendingReqCount
                : n === 'Điều phối hỗ trợ' && openEmgCount > 0
                  ? openEmgCount
                  : 0;
            return (
              <button key={n} className={active === n ? 'active' : ''} onClick={() => { setActive(n); setMobile(false); }}>
                <IconComp size={17} />{n}{badge > 0 && <span className="nav-count">{badge}</span>}
              </button>
            );
          })}
        </nav>
        <div className="side-label side-bottom-label">TÀI KHOẢN</div>
        <button className="side-link" onClick={openProfile}><UserRound size={17} /> Hồ sơ cá nhân</button>
        <button className="side-link" onClick={() => setTour(true)}><Settings size={17} /> Xem lại hướng dẫn</button>
        <button className="side-link side-logout" onClick={() => onLogout?.()}>
          <LogOut size={17} /> Đăng xuất
        </button>
        <div className="side-help">
          <div className="help-icon"><CircleHelp size={17} /></div>
          <b>Cần hỗ trợ?</b>
          <p>Đồng bộ dữ liệu trực tiếp với hệ thống MedLink.</p>
          <button onClick={() => loadAll(false)}>Làm mới dữ liệu <ArrowRight size={13} /></button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dash-top">
          <button className="mobile-menu dash-menu" onClick={() => setMobile(true)}><Menu /></button>
          <div className="breadcrumb">Không gian làm việc <ChevronRight size={13} /><b>{active}</b></div>
          <div className="top-actions">
            <span className="online-pill"><i /> Hệ thống hoạt động</span>
            <button className="icon-button" title="Làm mới" onClick={() => loadAll(false)}>
              <RefreshCw size={16} />
            </button>
            <button className="icon-button" onClick={() => setActive('Điều phối hỗ trợ')}>
              <Bell size={17} />{openEmgCount > 0 && <i />}
            </button>
            <button className="profile-mini" onClick={openProfile}>
              <div className="user-avatar">{profile.name?.split(' ').slice(-1)[0]?.[0] || 'A'}</div>
              <span><b>{profile.name}</b><small>{profile.hospital || 'Nhân viên y tế'}</small></span>
              <ChevronDown size={14} />
            </button>
          </div>
        </header>

        <div className="dash-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">{todayStr}</div>
              <h1>{pageTitle}</h1>
              <p>Chào {profile.name?.split(' ').slice(-1)[0] || 'bạn'}, chúc bạn một ngày làm việc hiệu quả.</p>
            </div>
            {renderHeaderAction()}
          </div>

          <div className="dash-tab-stage" key={active}>
            {active === 'Tổng quan' && (
              <>
                <div className="welcome-banner">
                  <div className="welcome-symbol"><Activity /></div>
                  <div>
                    <b>Chào {profile.name}, {profile.hospital || 'Đơn vị y tế'}!</b>
                    <p>{openEmgCount > 0 ? `Hiện có ${openEmgCount} ca cấp cứu đang cần theo dõi điều phối.` : 'Tất cả ca cấp cứu hiện đã được xử lý.'}</p>
                  </div>
                  <span className="banner-date"><CalendarDays size={14} /> {loading ? 'Đang tải...' : 'Đã đồng bộ'}</span>
                </div>
                <div className="stat-grid">
                  {statCards.map(([v, l, ic, t]) => (
                    <div className="stat-card" key={l}>
                      <div className={'stat-symbol ' + t}>
                        {ic === 'Pill' ? <Pill /> : ic === 'Activity' ? <Activity /> : ic === 'ClipboardList' ? <ClipboardList /> : <HeartHandshake />}
                      </div>
                      <div><b>{v}</b><span>{l}</span></div>
                      <ArrowUpRight className="stat-arrow" />
                    </div>
                  ))}
                </div>
                <div className="dash-grid">
                  <section className="panel activity-panel">
                    <div className="panel-title">
                      <div><h3>Tồn kho theo thuốc</h3><p>Top mặt hàng trong kho của đơn vị</p></div>
                      <button className="subtle-select" onClick={() => setActive('Kho thuốc bệnh viện')}>
                        Xem kho <ArrowRight size={13} />
                      </button>
                    </div>
                    <div className="chart-area">
                      <div className="chart-y"><span>Cao</span><span>Trung</span><span>Thấp</span><span>0</span></div>
                      <div className="chart-bars">
                        {(meds.length ? meds.slice(0, 6) : [{ id: 0, name: 'Trống', quantity: 0 }]).map((m, i) => {
                          const maxQ = Math.max(1, ...meds.slice(0, 6).map(x => Number(x.quantity || 0)));
                          const pct = Math.max(8, Math.round((Number(m.quantity || 0) / maxQ) * 100));
                          return (
                            <div className="bar-col" key={m.id || i} title={`${m.name}: ${m.quantity}`}>
                              <div className="bar" style={{ height: pct + '%' }} />
                              <small>{m.name.slice(0, 8)}</small>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                  <section className="panel progress-panel">
                    <div className="panel-title">
                      <div><h3>Trạng thái xử lý</h3><p>Tổng hợp yêu cầu & cấp cứu</p></div>
                      <button className="dots" onClick={() => loadAll(false)}>•••</button>
                    </div>
                    <div className="donut-wrap">
                      <div className="donut"><div><b>{String(totalTasks).padStart(2, '0')}</b><small>Tổng đầu việc</small></div></div>
                      <div className="donut-legend">
                        <span><i className="mint-dot" /> Hoàn thành <b>{String(doneTasks).padStart(2, '0')}</b></span>
                        <span><i className="gold-dot" /> Đang xử lý <b>{String(activeTasks).padStart(2, '0')}</b></span>
                        <span><i className="rose-dot" /> SOS mới mở <b>{String(waitingTasks).padStart(2, '0')}</b></span>
                      </div>
                    </div>
                    <div className="progress-foot">
                      Tiến độ hoàn thành <b>{progressPct}%</b>
                      <div className="progress-track"><i style={{ width: `${progressPct}%` }} /></div>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="panel-title">
                      <div><h3>Hoạt động gần đây</h3><p>Yêu cầu chia sẻ và ca cấp cứu mới nhất</p></div>
                      <button className="text-link" onClick={() => setActive('Yêu cầu hỗ trợ')}>Xem tất cả <ArrowRight size={13} /></button>
                    </div>
                    <div className="activity-list">
                      {emergencies.slice(0, 2).map((e, i) => (
                        <div className="activity-row" key={'e-' + e.id}>
                          <span className={'activity-dot dot-' + i} />
                          <div><b>SOS: {e.patient_name || 'Bệnh nhân'}</b><small>{e.note || 'Cần hỗ trợ khẩn cấp'}</small></div>
                          <span className={'status status-' + (emergencyStatusMeta[e.status]?.tone || 'gold')}>
                            {emergencyStatusMeta[e.status]?.label || e.status}
                          </span>
                        </div>
                      ))}
                      {requests.slice(0, 2).map(r => (
                        <div className="activity-row" key={'r-' + r.id}>
                          <span className="activity-dot dot-2" />
                          <div><b>Yêu cầu: {r.medicine_name}</b><small>{r.requester_name} · SL {r.quantity}</small></div>
                          <span className={'status status-' + (requestStatusMeta[r.status]?.tone || 'gold')}>
                            {requestStatusMeta[r.status]?.label || r.status}
                          </span>
                        </div>
                      ))}
                      {!emergencies.length && !requests.length && (
                        <div className="empty-state">Chưa có hoạt động mới.</div>
                      )}
                    </div>
                  </section>
                  <section className="panel quick-panel">
                    <div className="panel-title"><div><h3>Truy cập nhanh</h3><p>Các chức năng thường dùng</p></div></div>
                    <div className="quick-grid">
                      {quickActions.map(([n, I]) => (
                        <button onClick={() => setActive(n === 'Tạo đề nghị' ? 'Tạo đề nghị trao tặng' : n === 'Kho thuốc' ? 'Kho thuốc bệnh viện' : n)} key={n}>
                          <I /><span>{n}</span><ArrowUpRight size={13} />
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              </>
            )}

            {active === 'Chia sẻ thuốc' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div>
                    <h3>{medView === 'own' ? 'Nguồn thuốc của đơn vị' : 'Nguồn thuốc từ các đơn vị khác'}</h3>
                    <p>{medView === 'own' ? 'Quản lý các loại thuốc đơn vị đang chia sẻ' : 'Tìm và gửi yêu cầu nhận thuốc từ cơ sở y tế khác'}</p>
                  </div>
                  <div className="btn-row">
                    <div className="segmented">
                      <button type="button" className={medView === 'own' ? 'active' : ''} onClick={() => setMedView('own')}>Đơn vị mình</button>
                      <button type="button" className={medView === 'network' ? 'active' : ''} onClick={() => setMedView('network')}>Mạng lưới ({networkMeds.length})</button>
                    </div>
                  </div>
                </div>
                <div className="filter-row">
                  <div className="search-box">
                    <Search size={15} />
                    <input placeholder="Tìm tên thuốc, hoạt chất, đơn vị..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                  <select value={filter} onChange={e => setFilter(e.target.value)}>
                    <option value="Tất cả">Tất cả trạng thái</option>
                    <option value="available">Còn hàng</option>
                    <option value="pending">Chờ xác minh</option>
                    <option value="reserved">Đã giữ chỗ</option>
                  </select>
                </div>
                <MedTable
                  meds={visibleMeds}
                  showFacility={medView === 'network'}
                  actionLabel={medView === 'network' ? 'Yêu cầu nhận' : 'Cập nhật'}
                  onSelect={med => {
                    if (medView === 'network') {
                      setRequestTargetMed(med);
                      setRequestForm({ quantity: String(Math.min(10, med.quantity || 1)), note: '' });
                    } else {
                      setSelectedMed(med);
                      setMedEdit({ quantity: String(med.quantity), status: med.status });
                    }
                  }}
                />
              </section>
            )}

            {active === 'Kho thuốc bệnh viện' && (
              <>
                <div className="stat-grid compact-stats">
                  {[
                    [String(meds.length).padStart(2, '0'), 'Danh mục thuốc'],
                    [totalUnits.toLocaleString('vi-VN'), 'Tổng đơn vị tồn'],
                    [String(expiringSoonCount).padStart(2, '0'), 'Sắp hết hạn (<60 ngày)'],
                    [String(lowStockCount).padStart(2, '0'), 'Cần bổ sung (≤100)']
                  ].map(([v, l], i) => (
                    <div className="stat-card" key={l}>
                      <div className={'stat-symbol ' + ['mint', 'blue', 'peach', 'gold'][i]}><Package /></div>
                      <div><b>{v}</b><span>{l}</span></div>
                    </div>
                  ))}
                </div>
                <section className="panel page-panel">
                  <div className="panel-title">
                    <div><h3>Danh mục thuốc trong kho</h3><p>Cập nhật tồn kho và trạng thái sử dụng</p></div>
                    <div className="btn-row">
                      <button className="btn btn-outline btn-small" onClick={() => setModal(true)}><Plus size={15} /> Thêm nguồn thuốc</button>
                      <button className="btn btn-primary btn-small" onClick={() => setStockModal(true)}><Plus size={15} /> Tạo phiếu nhập thuốc mới</button>
                    </div>
                  </div>
                  <div className="filter-row">
                    <div className="search-box">
                      <Search size={15} />
                      <input placeholder="Tìm kiếm thuốc, hoạt chất..." value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                  </div>
                  <MedTable
                    meds={meds.filter(m => m.name.toLowerCase().includes(search.toLowerCase()) || (m.ingredient || '').toLowerCase().includes(search.toLowerCase()))}
                    actionLabel="Chỉnh sửa"
                    onSelect={med => {
                      setSelectedMed(med);
                      setMedEdit({ quantity: String(med.quantity), status: med.status });
                    }}
                  />
                </section>
              </>
            )}

            {active === 'Tạo hóa đơn' && (
              <div className="invoice-layout">
                <section className="panel invoice-form-panel">
                  <div className="panel-title">
                    <div><h3>Phiếu bán hàng & hóa đơn</h3><p>Chọn thuốc, số lượng và phương thức thanh toán</p></div>
                    <span className="status status-mint">Đang lập hóa đơn</span>
                  </div>
                  <form onSubmit={handleCreateInvoice} className="invoice-form">
                    <Field
                      label="Tên khách hàng"
                      value={invoiceForm.customerName}
                      onChange={value => setInvoiceForm(previous => ({ ...previous, customerName: value }))}
                      placeholder="Khách mua lẻ"
                    />
                    <div className="invoice-lines">
                      <div className="invoice-lines-head">
                        <b>Thuốc / sản phẩm</b>
                        <b>Đơn vị</b>
                        <b>Số lượng</b>
                        <b>Thành tiền</b>
                        <span />
                      </div>
                      {invoiceForm.lines.map((line, index) => {
                        const product = saleProducts.find(item => item.id === line.medicineId);
                        const unit = product?.units.find(item => item.id === line.unitId);
                        const lineTotal = (unit?.unitPrice || 0) * (Number(line.quantity) || 0);
                        return (
                        <div className="invoice-line" key={index}>
                          <select
                            value={line.medicineId}
                            onChange={event => setInvoiceForm(previous => ({
                              ...previous,
                              lines: previous.lines.map((item, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...item,
                                      medicineId: event.target.value,
                                      unitId: saleProducts.find(productItem => productItem.id === event.target.value)?.units[0]?.id || '',
                                    }
                                  : item
                              ),
                            }))}
                            required
                          >
                            <option value="">Chọn thuốc có giá bán...</option>
                            {saleProducts.map(medicine => (
                              <option key={medicine.id} value={medicine.id}>
                                {medicine.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={line.unitId}
                            disabled={!product}
                            onChange={event => setInvoiceForm(previous => ({
                              ...previous,
                              lines: previous.lines.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, unitId: event.target.value } : item
                              ),
                            }))}
                            required
                          >
                            <option value="">Đơn vị...</option>
                            {product?.units.map(item => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                                {item.toBaseQty > 1
                                  ? ` · 1 = ${item.toBaseQty} ${product.units.find(base => base.toBaseQty === 1)?.name || product.baseUnit}`
                                  : ''}
                                {` · còn ${item.availableQuantity}`}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="1"
                            max={unit?.availableQuantity}
                            value={line.quantity}
                            onChange={event => setInvoiceForm(previous => ({
                              ...previous,
                              lines: previous.lines.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, quantity: event.target.value } : item
                              ),
                            }))}
                            required
                          />
                          <strong className="invoice-line-price">{lineTotal.toLocaleString('vi-VN')} đ</strong>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={invoiceForm.lines.length === 1}
                            onClick={() => setInvoiceForm(previous => ({
                              ...previous,
                              lines: previous.lines.filter((_, itemIndex) => itemIndex !== index),
                            }))}
                            aria-label="Xóa dòng"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )})}
                      <button
                        type="button"
                        className="text-link invoice-add-line"
                        onClick={() => setInvoiceForm(previous => ({
                          ...previous,
                          lines: [...previous.lines, { medicineId: '', unitId: '', quantity: '1' }],
                        }))}
                      >
                        <Plus size={14} /> Thêm thuốc
                      </button>
                    </div>
                    <div className="form-two">
                      <Field
                        label="Giảm giá (VNĐ)"
                        type="number"
                        value={invoiceForm.discount}
                        onChange={value => setInvoiceForm(previous => ({ ...previous, discount: value }))}
                        placeholder="0"
                      />
                      <div className="field">
                        <label>Phương thức thanh toán</label>
                        <select
                          value={invoiceForm.paymentMethod}
                          onChange={event => setInvoiceForm(previous => ({
                            ...previous,
                            paymentMethod: event.target.value as 'cash' | 'vietqr',
                          }))}
                        >
                          <option value="vietqr">VietQR</option>
                          <option value="cash">Tiền mặt</option>
                        </select>
                      </div>
                    </div>
                    <div className="invoice-total">
                      <span>Tạm tính</span><b>{invoiceSubtotal.toLocaleString('vi-VN')} đ</b>
                      <span>Giảm giá</span><b>{(Number(invoiceForm.discount) || 0).toLocaleString('vi-VN')} đ</b>
                      <span className="invoice-grand-total">Tổng thanh toán</span>
                      <strong>{Math.max(0, invoiceSubtotal - (Number(invoiceForm.discount) || 0)).toLocaleString('vi-VN')} đ</strong>
                    </div>
                    <button className="btn btn-primary auth-submit" type="submit">
                      <ReceiptText size={15} /> Tạo hóa đơn
                    </button>
                  </form>
                </section>

                <aside className="panel invoice-preview">
                  {createdInvoice ? (
                    <>
                      <div className="invoice-preview-head">
                        <div><div className="eyebrow">HÓA ĐƠN BÁN HÀNG</div><h3>{createdInvoice.saleNo}</h3></div>
                        <span className={'status ' + (createdInvoice.status === 'paid' ? 'status-mint' : 'status-gold')}>
                          {createdInvoice.status === 'paid' ? 'Đã thanh toán' : 'Chờ thanh toán'}
                        </span>
                      </div>
                      <p className="invoice-customer">Khách hàng: <b>{createdInvoice.customerName || 'Khách mua lẻ'}</b></p>
                      <div className="invoice-preview-items">
                        {createdInvoice.items.map(item => (
                          <div key={`${item.medicineId}-${item.unitId}`}><span>{item.name} × {item.quantity} {item.unitName} <small>({item.unitPrice.toLocaleString('vi-VN')} đ/{item.unitName})</small></span><b>{item.lineTotal.toLocaleString('vi-VN')} đ</b></div>
                        ))}
                      </div>
                      <div className="invoice-preview-total">
                        <span>Tổng thanh toán</span>
                        <strong>{createdInvoice.total.toLocaleString('vi-VN')} đ</strong>
                      </div>
                      {createdInvoice.paymentMethod === 'vietqr' && createdInvoice.status !== 'paid' ? (
                        <div className="vietqr-preview">
                          {createdInvoice.qrImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={createdInvoice.qrImageUrl} alt="Mã VietQR thanh toán" />
                          ) : (
                            <div className="qr-fallback"><b>VIETQR</b><span>{createdInvoice.qrPayload}</span></div>
                          )}
                          <p>Quét mã bằng ứng dụng ngân hàng để thanh toán</p>
                          <button type="button" className="btn btn-primary" onClick={handleConfirmVietQR}>
                            <CheckCircle2 size={15} /> Xác nhận đã thanh toán
                          </button>
                        </div>
                      ) : (
                        <div className="payment-success"><CheckCircle2 /><b>Thanh toán thành công</b></div>
                      )}
                    </>
                  ) : (
                    <div className="invoice-empty-preview">
                      <ReceiptText />
                      <h3>Chưa có hóa đơn</h3>
                      <p>Thông tin và mã VietQR sẽ hiển thị tại đây sau khi tạo hóa đơn.</p>
                    </div>
                  )}
                </aside>
              </div>
            )}

            {active === 'Tạo đề nghị trao tặng' && (
              <section className="panel page-panel form-page">
                <div className="panel-title">
                  <div><h3>Tạo đề nghị trao tặng</h3><p>Chia sẻ nguồn thuốc đến các đơn vị có nhu cầu phù hợp</p></div>
                  <span className="status status-mint">● Lưu trực tiếp vào hệ thống</span>
                </div>
                <div className="form-notice"><ShieldCheck size={17} /> Thuốc sau khi tạo sẽ hiển thị trong kho chia sẻ để các đơn vị khác gửi yêu cầu tiếp nhận.</div>
                <form className="form-layout" onSubmit={handleDonateSubmit}>
                  <div className="form-fields">
                    <Field label="Tên thuốc / hoạt chất" value={donateForm.name} onChange={v => setDonateForm(p => ({ ...p, name: v }))} required placeholder="Nhập tên thuốc" hint="Gợi ý từ danh mục thuốc và hoạt chất." suggestionType="drug" />
                    <div className="form-two">
                      <Field label="Dạng bào chế" as="select" options={['Viên nén', 'Viên nang', 'Dung dịch', 'Thuốc bột', 'Dạng khác']} value={donateForm.form} onChange={v => setDonateForm(p => ({ ...p, form: v }))} required hint="Chọn dạng bào chế tương ứng." />
                      <Field label="Số lượng có thể trao tặng" type="number" value={donateForm.quantity} onChange={v => setDonateForm(p => ({ ...p, quantity: v }))} required placeholder="Ví dụ: 200" hint="Nhập số lượng đơn vị tính." />
                    </div>
                    <Field label="Hạn sử dụng" type="date" value={donateForm.expiry} onChange={v => setDonateForm(p => ({ ...p, expiry: v }))} hint="Đảm bảo thuốc còn hạn sử dụng tại thời điểm trao tặng." />
                    <Field label="Điều kiện bảo quản / ghi chú" as="textarea" value={donateForm.notes} onChange={v => setDonateForm(p => ({ ...p, notes: v }))} placeholder="Nhập điều kiện bảo quản hoặc lưu ý..." hint="Mô tả tình trạng bao bì, điều kiện bảo quản và thông tin liên quan." />
                    <button className="btn btn-primary" type="submit">
                      Đăng đề nghị trao tặng <ArrowRight size={15} />
                    </button>
                  </div>
                  <aside className="form-aside">
                    <div className="aside-info"><ShieldCheck /><b>Nguyên tắc trao tặng</b><p>Thuốc cần có nguồn gốc rõ ràng, còn hạn sử dụng và đáp ứng điều kiện bảo quản.</p></div>
                    <div className="aside-info"><ClipboardList /><b>Quy trình xác minh</b><p>Đơn vị nhận gửi yêu cầu và tồn kho chỉ trừ khi bạn bấm Chấp nhận.</p></div>
                    <div className="dark-tip">Mỗi nguồn thuốc phù hợp là một cơ hội chăm sóc sức khỏe được tiếp nối.</div>
                  </aside>
                </form>
              </section>
            )}

            {active === 'Điều phối hỗ trợ' && (
              <div className="dash-grid dispatch-grid">
                <section className="panel">
                  <div className="panel-title">
                    <div><h3>Ca cấp cứu cần điều phối</h3><p>Tự động cập nhật mỗi 5 giây</p></div>
                    <span className="status status-rose">{String(openEmgCount).padStart(2, '0')} đang mở</span>
                  </div>
                  {emergencies.length ? emergencies.map(r => {
                    const meta = emergencyStatusMeta[r.status] || { label: r.status, tone: 'blue' };
                    const isSelected = selectedEmergency?.id === r.id;
                    return (
                      <div
                        className={'dispatch-card selectable-card ' + (isSelected ? 'is-selected' : '')}
                        key={r.id}
                        onClick={() => setSelectedEmergencyId(r.id)}
                      >
                        <div className="dispatch-top">
                          <b>#{r.id} · {r.patient_name || 'Bệnh nhân SOS'}</b>
                          <span className={'status status-' + meta.tone}>{meta.label}</span>
                        </div>
                        <p><Phone size={13} />{r.patient_phone || 'Chưa có SĐT'} · {formatDateVi(r.created_at)}</p>
                        {r.note && <p className="dispatch-patient"><AlertTriangle size={13} />{r.note}</p>}
                        {r.hospital_name && <p><Hospital size={13} />Đã bàn giao: {r.hospital_name}</p>}
                        <div className="dispatch-foot">
                          <span><MapPin size={13} />{Number(r.lat).toFixed(4)}, {Number(r.lng).toFixed(4)}</span>
                          <span className="call-badges">
                            {r.called_doctor && <em className="mini-tag">Đã gọi BS</em>}
                            {r.called_ambulance && <em className="mini-tag">Đã gọi xe</em>}
                          </span>
                        </div>
                      </div>
                    );
                  }) : (
                    <div className="empty-state">Chưa có ca cấp cứu nào trong hệ thống.</div>
                  )}
                </section>

                <section className="panel map-panel">
                  <div className="panel-title">
                    <div>
                      <h3>Bản đồ & điều phối cấp cứu</h3>
                      <p>
                        {selectedEmergency
                          ? `Ca #${selectedEmergency.id} · ${selectedEmergency.patient_name || 'Bệnh nhân'}`
                          : 'Chọn ca cấp cứu để xem tuyến đường'}
                      </p>
                    </div>
                    {selectedEmergency && (
                      <span className={'status status-' + (emergencyStatusMeta[selectedEmergency.status]?.tone || 'blue')}>
                        {emergencyStatusMeta[selectedEmergency.status]?.label}
                      </span>
                    )}
                  </div>

                  {selectedEmergency && (
                    <div className="emergency-actions-bar">
                      {(selectedEmergency.reason_code || selectedEmergency.risk_level || selectedEmergency.blood_type ||
                        selectedEmergency.medical_conditions?.length || selectedEmergency.allergies?.length ||
                        selectedEmergency.carried_medications || selectedEmergency.medical_notes) && (
                        <div className="status-step-box">
                          <b>Thông tin khẩn cấp</b>
                          {selectedEmergency.reason_code && <small>Lý do: {emergencyReasonLabels[selectedEmergency.reason_code] || selectedEmergency.reason_code}</small>}
                          {selectedEmergency.risk_level && <small>Mức nguy cơ: {selectedEmergency.risk_level}</small>}
                          {selectedEmergency.conscious && <small>Tỉnh táo: {selectedEmergency.conscious}</small>}
                          {selectedEmergency.breathing && <small>Nhịp thở: {selectedEmergency.breathing}</small>}
                          {selectedEmergency.heavy_bleeding && <small>Chảy máu nặng: {selectedEmergency.heavy_bleeding}</small>}
                          {selectedEmergency.blood_type && <small>Nhóm máu: {selectedEmergency.blood_type}</small>}
                          {selectedEmergency.medical_conditions?.length && <small>Bệnh nền: {selectedEmergency.medical_conditions.join(', ')}</small>}
                          {selectedEmergency.allergies?.length && <small>Dị ứng: {selectedEmergency.allergies.join(', ')}</small>}
                          {selectedEmergency.carried_medications && <small>Thuốc đang dùng: {selectedEmergency.carried_medications}</small>}
                          {selectedEmergency.medical_notes && <small>Ghi chú y tế: {selectedEmergency.medical_notes}</small>}
                        </div>
                      )}
                      <div className="call-action-row">
                        {callPhone ? (
                          <>
                            <a
                              className={'btn btn-small ' + (selectedEmergency.called_doctor ? 'btn-outline' : 'btn-primary')}
                              href={`tel:${callPhone}`}
                              onClick={() => handleCallSupport(selectedEmergency, 'doctor')}
                            >
                              <Stethoscope size={14} /> Gọi bác sĩ ({callPhone})
                            </a>
                            <a
                              className={'btn btn-small ' + (selectedEmergency.called_ambulance ? 'btn-outline' : 'btn-primary')}
                              href={`tel:${callPhone}`}
                              onClick={() => handleCallSupport(selectedEmergency, 'ambulance')}
                            >
                              <Phone size={14} /> Gọi xe cứu thương ({callPhone})
                            </a>
                          </>
                        ) : (
                          <>
                            <button type="button" className="btn btn-outline btn-small" disabled>
                              <Stethoscope size={14} /> Gọi bác sĩ
                            </button>
                            <button type="button" className="btn btn-outline btn-small" disabled>
                              <Phone size={14} /> Gọi xe cứu thương
                            </button>
                            <small className="phone-missing-note">Chưa cấu hình số khẩn cấp (`EMERGENCY_PHONE` trong `backend/.env`).</small>
                          </>
                        )}
                      </div>

                      {selectedEmergency.status === 'open' && (
                        <div className="status-step-box">
                          <button
                            type="button"
                            className="btn btn-primary btn-small"
                            disabled={!selectedEmergency.called_doctor || !selectedEmergency.called_ambulance}
                            onClick={() => handleEmergencyPatch(selectedEmergency.id, { status: 'pending' }, 'Đã chuyển ca cấp cứu sang trạng thái đang xử lý.')}
                          >
                            Chuyển sang đang xử lý <ArrowRight size={14} />
                          </button>
                          {(!selectedEmergency.called_doctor || !selectedEmergency.called_ambulance) && (
                            <small>Cần gọi cả bác sĩ và xe cứu thương trước khi chuyển trạng thái.</small>
                          )}
                        </div>
                      )}

                      {selectedEmergency.status === 'pending' && (
                        <div className="status-step-box">
                          <select
                            value={selectedHospitalId}
                            onChange={e => setSelectedHospitalId(e.target.value)}
                          >
                            <option value="">Chọn bệnh viện tiếp nhận...</option>
                            {nearbyHospitals.map(h => (
                              <option key={h.id} value={h.id}>
                                {h.name} ({formatDistance(h.distance_m)})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn btn-primary btn-small"
                            disabled={!selectedHospitalId}
                            onClick={() =>
                              handleEmergencyPatch(
                                selectedEmergency.id,
                                { status: 'completed', hospitalId: selectedHospitalId },
                                'Đã hoàn thành ca cấp cứu và bàn giao bệnh viện.'
                              )
                            }
                          >
                            <Check size={14} /> Hoàn thành & bàn giao
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <EmergencyMap
                    emergency={selectedEmergency}
                    hospitals={nearbyHospitals}
                    selectedHospitalId={selectedHospitalId}
                    onSelectHospital={setSelectedHospitalId}
                  />
                </section>
              </div>
            )}

            {active === 'Yêu cầu hỗ trợ' && (
              <section className="panel page-panel">
                <div className="panel-title">
                  <div><h3>Danh sách yêu cầu chia sẻ thuốc</h3><p>Chấp nhận yêu cầu sẽ tự động trừ tồn kho tương ứng</p></div>
                  <button className="subtle-select" onClick={() => loadAll(false)}>Làm mới <RefreshCw size={14} /></button>
                </div>
                <div className="filter-row">
                  <div className="search-box">
                    <Search size={15} />
                    <input placeholder="Tìm mã yêu cầu, tên thuốc, người gửi..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                  <select value={requestFilter} onChange={e => setRequestFilter(e.target.value)}>
                    <option value="Tất cả">Tất cả trạng thái</option>
                    <option value="pending">Chờ duyệt</option>
                    <option value="accepted">Đã chấp nhận</option>
                    <option value="declined">Đã từ chối</option>
                  </select>
                </div>
                <div className="request-list">
                  {visibleRequests.map(r => {
                    const meta = requestStatusMeta[r.status] || { label: r.status, tone: 'blue' };
                    const canDecide = r.status === 'pending'
                      && (r.owner_id === profile.id || r.source === 'pharmacy');
                    return (
                      <div className="request-card" key={r.id}>
                        <div className="request-id">YC-{String(r.id).padStart(3, '0')}</div>
                        <div className="request-info">
                          <b>{r.medicine_name} · SL {Number(r.quantity).toLocaleString('vi-VN')}</b>
                          <small>
                            Người yêu cầu: {r.requester_name} ({r.requester_hospital || 'Cá nhân / Bệnh nhân'}) · Kho giữ: {r.owner_hospital || 'Đơn vị'}
                            {r.note ? ` · "${r.note}"` : ''}
                          </small>
                        </div>
                        <span className={'status status-' + meta.tone}>{meta.label}</span>
                        {canDecide && (
                          <div className="btn-row">
                            <button type="button" className="btn btn-primary btn-small" onClick={() => handleRequestAction(r.id, 'accepted')}>
                              <Check size={13} /> Chấp nhận
                            </button>
                            <button type="button" className="btn btn-outline btn-small" onClick={() => handleRequestAction(r.id, 'declined')}>
                              Từ chối
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!visibleRequests.length && <div className="empty-state">Chưa có yêu cầu chia sẻ thuốc nào.</div>}
                </div>
              </section>
            )}

            {active === 'Hồ sơ cá nhân' && <ProfilePanel profile={profile} setProfile={setProfile} notify={notify} />}
          </div>
        </div>
      </main>

      {tour && (
        <div className="tour-backdrop">
          <div className="tour-card">
            <div className="tour-progress"><span style={{ width: ((tourStep + 1) / steps.length * 100) + '%' }} /></div>
            <div className="tour-icon"><Activity /></div>
            <div className="eyebrow">HƯỚNG DẪN NHANH · {tourStep + 1}/{steps.length}</div>
            <h2>{steps[tourStep][0]}</h2>
            <p>{steps[tourStep][1]}</p>
            <div className="tour-actions">
              <button className="text-link" onClick={closeTour}>Bỏ qua hướng dẫn</button>
              <button className="btn btn-primary" onClick={() => tourStep === steps.length - 1 ? closeTour() : setTourStep(tourStep + 1)}>
                {tourStep === steps.length - 1 ? 'Bắt đầu sử dụng' : 'Tiếp tục'} <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {showProfile && (
        <div className="modal-backdrop" onClick={() => setShowProfile(false)}>
          <div className="profile-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">THÔNG TIN TÀI KHOẢN</div><h2>Hồ sơ cá nhân</h2></div>
              <button className="icon-button" onClick={() => setShowProfile(false)}><X /></button>
            </div>
            <div className="profile-cover">
              <div className="profile-avatar">{profile.name?.split(' ').slice(-1)[0]?.[0] || 'A'}</div>
              <div><h3>{profile.name}</h3><span className="verified"><BadgeCheck size={14} /> Nhân viên y tế</span></div>
            </div>
            <div className="profile-details">
              <div><small>Tuổi</small><b>{profile.age || 'Chưa cập nhật'}</b></div>
              <div><small>Đơn vị công tác</small><b>{profile.hospital || 'Chưa cập nhật'}</b></div>
              <div><small>Địa chỉ</small><b>{profile.address || 'Chưa cập nhật'}</b></div>
              <div><small>Số điện thoại</small><b>{profile.phone || 'Chưa cập nhật'}</b></div>
              <div><small>Email</small><b>{profile.email || 'Chưa cập nhật'}</b></div>
              <div><small>Mã chứng chỉ hành nghề</small><b>{profile.license || 'Chưa cập nhật'}</b></div>
            </div>
            <p className="profile-bio">{profile.bio || 'Chưa có mô tả chuyên môn.'}</p>
            <button className="btn btn-primary full-btn" onClick={() => { setShowProfile(false); setActive('Hồ sơ cá nhân'); }}>
              Chỉnh sửa hồ sơ <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(false)}>
          <div className="profile-modal add-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">QUẢN LÝ NGUỒN THUỐC</div><h2>Thêm nguồn thuốc</h2></div>
              <button className="icon-button" onClick={() => setModal(false)}><X /></button>
            </div>
            <form onSubmit={handleCreateMed}>
              <Field label="Tên thuốc" value={newMed.name} onChange={v => setNewMed(p => ({ ...p, name: v }))} required placeholder="Tên thuốc / hoạt chất" hint="Gợi ý từ danh mục thuốc và hoạt chất." suggestionType="drug" />
              <Field label="Hoạt chất" value={newMed.ingredient} onChange={v => setNewMed(p => ({ ...p, ingredient: v }))} placeholder="Ví dụ: Paracetamol" />
              <Field label="Dạng bào chế" as="select" options={['Viên nén', 'Viên nang', 'Dung dịch', 'Thuốc bột']} value={newMed.type} onChange={v => setNewMed(p => ({ ...p, type: v }))} hint="Chọn dạng thuốc." />
              <Field label="Số lượng" type="number" value={newMed.qty} onChange={v => setNewMed(p => ({ ...p, qty: v }))} required placeholder="Nhập số lượng" hint="Tổng số lượng có thể chia sẻ." />
              <button className="btn btn-primary auth-submit" type="submit">Lưu nguồn thuốc <Check size={15} /></button>
            </form>
          </div>
        </div>
      )}

      {selectedMed && (
        <div className="modal-backdrop" onClick={() => setSelectedMed(null)}>
          <div className="profile-modal add-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">CẬP NHẬT THUỐC</div><h2>{selectedMed.name}</h2></div>
              <button className="icon-button" onClick={() => setSelectedMed(null)}><X /></button>
            </div>
            <form onSubmit={handleSaveMedEdit}>
              <Field label="Số lượng tồn" type="number" value={medEdit.quantity} onChange={v => setMedEdit(p => ({ ...p, quantity: v }))} required />
              <Field
                label="Trạng thái"
                as="select"
                options={['available', 'pending', 'reserved']}
                value={medEdit.status}
                onChange={v => {
                  if (v === 'available' || v === 'pending' || v === 'reserved') {
                    setMedEdit(p => ({ ...p, status: v }));
                  }
                }}
                hint="available = Còn hàng, pending = Chờ xác minh, reserved = Đã giữ chỗ"
              />
              <div className="btn-row">
                <button className="btn btn-primary" type="submit" style={{ flex: 1 }}>Lưu thay đổi <Check size={15} /></button>
                <button className="btn btn-outline danger-btn" type="button" onClick={handleDeleteMed}><Trash2 size={15} /> Xóa</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {requestTargetMed && (
        <div className="modal-backdrop" onClick={() => setRequestTargetMed(null)}>
          <div className="profile-modal add-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">YÊU CẦU CHIA SẺ THUỐC</div><h2>{requestTargetMed.name}</h2></div>
              <button className="icon-button" onClick={() => setRequestTargetMed(null)}><X /></button>
            </div>
            <p className="auth-desc" style={{ marginTop: 0 }}>
              Đơn vị cung cấp: <b>{requestTargetMed.hospital || requestTargetMed.owner_name}</b> · Còn {requestTargetMed.quantity} đơn vị.
            </p>
            <form onSubmit={handleCreateRequest}>
              <Field label="Số lượng cần nhận" type="number" value={requestForm.quantity} onChange={v => setRequestForm(p => ({ ...p, quantity: v }))} required />
              <Field label="Ghi chú" as="textarea" value={requestForm.note} onChange={v => setRequestForm(p => ({ ...p, note: v }))} placeholder="Lý do hoặc thời gian tiếp nhận dự kiến..." />
              <button className="btn btn-primary auth-submit" type="submit">Gửi yêu cầu <ArrowRight size={15} /></button>
            </form>
          </div>
        </div>
      )}

      {dispatchModal && (
        <div className="modal-backdrop" onClick={() => setDispatchModal(false)}>
          <div className="profile-modal wide-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">ĐIỀU PHỐI HỖ TRỢ Y TẾ</div><h2>Tạo điều phối hỗ trợ mới</h2></div>
              <button className="icon-button" onClick={() => setDispatchModal(false)}><X /></button>
            </div>
            <form onSubmit={handleCreateEmergency}>
              <div className="form-two">
                <Field label="Tên bệnh nhân" value={patientForm.name} onChange={v => setPatientForm(p => ({ ...p, name: v }))} required placeholder="Nguyễn Văn A" icon={UserRound} />
                <Field label="Số điện thoại" value={patientForm.phone} onChange={v => setPatientForm(p => ({ ...p, phone: v }))} required placeholder="09xx xxx xxx" icon={Phone} />
              </div>
              <div className="form-two">
                <Field label="Vĩ độ (Lat)" type="number" value={patientForm.lat} onChange={v => setPatientForm(p => ({ ...p, lat: v }))} required />
                <Field label="Kinh độ (Lng)" type="number" value={patientForm.lng} onChange={v => setPatientForm(p => ({ ...p, lng: v }))} required />
              </div>
              <button type="button" className="text-link" onClick={useBrowserLocation}>
                <MapPin size={14} /> Lấy tọa độ vị trí hiện tại
              </button>
              <Field label="Tình trạng / ghi chú lâm sàng" as="textarea" rows={3} value={patientForm.note} onChange={v => setPatientForm(p => ({ ...p, note: v }))} required placeholder="Mô tả triệu chứng lâm sàng hiện tại của bệnh nhân..." />
              <button className="btn btn-primary auth-submit" type="submit">Xác nhận tạo điều phối <Check size={15} /></button>
            </form>
          </div>
        </div>
      )}

      {stockModal && (
        <div className="modal-backdrop" onClick={() => setStockModal(false)}>
          <div className="profile-modal wide-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <div><div className="eyebrow">KHO THUỐC BỆNH VIỆN</div><h2>Tạo phiếu nhập thuốc mới vào kho</h2></div>
              <button className="icon-button" onClick={() => setStockModal(false)}><X /></button>
            </div>
            <form onSubmit={handleStockImport}>
              <div className="form-two">
                <Field label="Tên thuốc" value={stockForm.name} onChange={v => setStockForm(p => ({ ...p, name: v }))} required placeholder="Ví dụ: Paracetamol 500 mg" icon={Pill} suggestionType="drug" />
                <Field label="Hoạt chất" value={stockForm.ingredient} onChange={v => setStockForm(p => ({ ...p, ingredient: v }))} required placeholder="Ví dụ: Paracetamol" />
              </div>
              <div className="form-two">
                <Field label="Nhà cung cấp" value={stockForm.supplier} onChange={v => setStockForm(p => ({ ...p, supplier: v }))} required placeholder="Công ty Dược phẩm..." icon={Building2} />
                <Field label="Hạn sử dụng" type="date" value={stockForm.expiry} onChange={v => setStockForm(p => ({ ...p, expiry: v }))} required />
              </div>
              <div className="form-two">
                <Field label="Đơn vị tính (ĐVT)" as="select" options={['Thùng', 'Vỉ']} value={stockForm.unit} onChange={handleUnitChange} required hint="Mặc định Thùng; chọn Vỉ nếu nhập lẻ theo vỉ." />
                <Field
                  label={`Quy cách quy đổi (số viên / 1 ${stockForm.unit.toLowerCase()})`}
                  type="number"
                  value={stockForm.packSpec}
                  onChange={v => setStockForm(p => ({ ...p, packSpec: v }))}
                  required
                  placeholder={stockForm.unit === 'Thùng' ? '1000' : '10'}
                  hint={stockForm.unit === 'Thùng' ? 'Ví dụ: 1 thùng = 100 vỉ × 10 viên = 1.000 viên' : 'Ví dụ: 1 vỉ = 10 viên'}
                />
              </div>
              <div className="form-two">
                <Field label={`Số lượng nhập (${stockForm.unit.toLowerCase()})`} type="number" value={stockForm.qty} onChange={v => setStockForm(p => ({ ...p, qty: v }))} required placeholder="Ví dụ: 5" />
                <Field label="Thành tiền (VNĐ)" type="number" value={stockForm.totalCost} onChange={v => setStockForm(p => ({ ...p, totalCost: v }))} placeholder="Ví dụ: 4500000" icon={Wallet} />
              </div>
              <div className="conversion-box">
                <div>
                  <small>QUY ĐỔI TỒN KHO TỰ ĐỘNG</small>
                  <b>{stockForm.qty || 0} {stockForm.unit.toLowerCase()} × {stockForm.packSpec || 0} viên/{stockForm.unit.toLowerCase()}</b>
                </div>
                <div className="conversion-result">
                  <span>Tổng nhập kho</span>
                  <strong>{convertedPills.toLocaleString('vi-VN')} viên</strong>
                </div>
              </div>
              <button className="btn btn-primary auth-submit" type="submit">Lưu phiếu nhập kho <Check size={15} /></button>
            </form>
          </div>
        </div>
      )}

      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
      <HealthChatbot audience="staff" />
    </div>
  );
}
