'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown,
  CircleHelp, Clock3, Cross, FilePlus2, Filter, HeartPulse, Map, MapPin,
  LogOut, MessageCircle, Navigation, Package, Plus, Search, Settings, ShieldCheck,
  Siren, Store, Truck, UserRound, X,
} from 'lucide-react'

type Section = 'search' | 'share'

const pharmacies = [
  { name: 'Nhà thuốc Minh Châu', address: '45 Tràng Tiền, Hoàn Kiếm', distance: '350 m', hours: 'Đang mở · đến 22:00', stock: 'Đủ 3/3 thuốc', price: '96.000đ', color: 'mint' },
  { name: 'Nhà thuốc An Khang', address: '18 Hàng Bông, Hoàn Kiếm', distance: '800 m', hours: 'Mở 24/7', stock: 'Đủ 3/3 thuốc', price: '102.000đ', color: 'blue' },
  { name: 'Nhà thuốc Phúc Lâm', address: '102 Phùng Hưng, Hoàn Kiếm', distance: '1,2 km', hours: 'Sắp đóng · đến 21:00', stock: 'Thiếu Amoxicillin', price: '41.000đ', color: 'amber' },
  { name: 'Nhà thuốc Hồng Lan', address: '27 Lý Thường Kiệt, Hoàn Kiếm', distance: '1,8 km', hours: 'Đang mở · đến 23:00', stock: 'Đủ 2/3 thuốc', price: '78.000đ', color: 'rose' },
]

const sharedMeds = [
  { name: 'Panadol Extra', detail: '2 vỉ (20 viên) · HSD 09/2027', distance: 'khoảng 400 m', status: 'Dược sĩ đã kiểm tra tại NT Minh Châu', tone: 'verified' },
  { name: 'Berberin 100mg', detail: '1 lọ (100 viên) · HSD 03/2027', distance: 'khoảng 700 m', status: 'AI đã xác minh số đăng ký', tone: 'ai' },
  { name: 'Oresol 245', detail: '6 gói · HSD 11/2027', distance: 'khoảng 1 km', status: 'Dược sĩ đã kiểm tra tại NT An Khang', tone: 'verified' },
]

const navItems: { id: Section; label: string; icon: typeof Search }[] = [
  { id: 'search', label: 'Tìm thuốc', icon: Search },
  { id: 'share', label: 'Chia sẻ thuốc', icon: HeartPulse },
]

function MapCanvas({ section, emergency }: { section: Section; emergency: boolean }) {
  return (
    <section className={`map-canvas ${emergency ? 'emergency-map' : ''}`} aria-label={emergency ? 'Bản đồ cấp cứu' : 'Bản đồ MedLink'}>
      {emergency ? (
        <div className="emergency-map-message">
          <MapPin size={24} />
          <h2>Cơ sở cấp cứu và máy AED</h2>
          <p>Dữ liệu địa phương chưa được kết nối. Bản đồ không hiển thị điểm chưa xác thực.</p>
        </div>
      ) : <>
        <div className="map-topline"><div className="map-location"><MapPin size={15} /><span>Vị trí gần đây</span></div><button className="map-control" aria-label="Vị trí của tôi"><Navigation size={16} /></button></div>
        <div className="map-art" aria-hidden="true">
          <div className="map-block block-a" /><div className="map-block block-b" /><div className="map-block block-c" /><div className="map-block block-d" />
          <div className="map-park"><span>VƯỜN HOA</span><b>Lý Thái Tổ</b></div>
          <div className="map-lake"><span>HỒ GƯƠM</span></div>
          <div className="map-road road-one" /><div className="map-road road-two" /><div className="map-road road-three" /><div className="map-road road-four" />
          <span className="street street-a">PHỐ TRÀNG TIỀN</span><span className="street street-b">HÀNG BÔNG</span><span className="street street-c">LÝ THƯỜNG KIỆT</span>
          {(section === 'share' ? ['32%', '51%', '69%'] : ['38%', '56%', '73%']).map((left, i) => <span key={left} className={`map-pin pin-${i + 1} ${section === 'share' ? 'share-pin' : ''}`} style={{ left, top: `${i % 2 ? 63 : 39}%` }}><span>{section === 'share' ? <HeartPulse size={13} /> : <Plus size={15} />}</span></span>)}
          <span className="user-location"><i /></span>
        </div>
        <div className="map-legend"><span><i className={`legend-dot ${section === 'share' ? 'share-dot' : 'pharmacy-dot'}`} />{section === 'share' ? 'Điểm chia sẻ' : 'Nhà thuốc'}</span><span><i className="legend-dot user-dot" />Vị trí của bạn</span></div>
        <button className="map-expand" aria-label="Mở rộng bản đồ"><Map size={17} /></button>
        <div className="map-attribution">© OpenStreetMap contributors</div>
      </>}
    </section>
  )
}

function SearchPanel({ onEmergency }: { onEmergency: () => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('Gần nhất')
  const [reserved, setReserved] = useState<string | null>(null)
  const filteredPharmacies = useMemo(() => pharmacies.filter((pharmacy) => `${pharmacy.name} ${pharmacy.stock}`.toLowerCase().includes(query.toLowerCase())), [query])
  return <>
    <header className="panel-heading"><div><p className="eyebrow">MEDLINK · CỘNG ĐỒNG SỨC KHỎE</p><h1>Tìm thuốc</h1></div><button className="emergency-button" onClick={onEmergency}><Siren size={15} /> Cấp cứu</button></header>
    <div className="panel-scroll">
      <label className="searchbox"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nhập tên thuốc" aria-label="Nhập tên thuốc" /><button aria-label="Bộ lọc"><Filter size={15} /></button></label>
      <div className="prescription-card"><div className="prescription-head"><span><FilePlus2 size={14} /> Thuốc từ đơn thuốc</span><button>Sửa</button></div><div className="prescription-row"><span>Paracetamol 500mg</span><span>10 viên</span></div><div className="prescription-row"><span>Amoxicillin 500mg <em>Kê đơn</em></span><span>14 viên</span></div><div className="prescription-row"><span>Vitamin C 500mg</span><span>10 viên</span></div><p>Kiểm tra lại tên và số lượng, chỉ chia sẻ toa có thể bị đọc sai.</p></div>
      <div className="filter-row">{['Gần nhất', 'Giá thấp', 'Đang mở'].map((item) => <button key={item} className={filter === item ? 'filter-chip active' : 'filter-chip'} onClick={() => setFilter(item)}>{item}</button>)}</div>
      <div className="result-count">{filteredPharmacies.length} nhà thuốc có thuốc trong đơn</div>
      <div className="pharmacy-list">{filteredPharmacies.map((pharmacy, index) => <article className={`pharmacy-card ${index === 0 ? 'selected' : ''}`} key={pharmacy.name}><div className="pharmacy-title"><div><h2>{pharmacy.name}</h2><p>{pharmacy.address}</p></div><span className="distance">{pharmacy.distance}</span></div><p className="open-hours">{pharmacy.hours}</p><div className="pharmacy-bottom"><span className={pharmacy.color === 'amber' ? 'stock-warning' : 'stock-ok'}><Check size={13} /> {pharmacy.stock}</span><span className="price">~ {pharmacy.price}</span></div><p className="updated">Tồn kho cập nhật 5 phút trước</p><div className="card-actions"><button className="primary-action" onClick={() => setReserved(pharmacy.name)}>{reserved === pharmacy.name ? <><Check size={14} /> Đã gửi yêu cầu</> : 'Đặt giữ thuốc'}</button><button className="secondary-action" aria-label={`Chỉ đường đến ${pharmacy.name}`}><Navigation size={14} /> Chỉ đường</button><button className="save-action" aria-label={`Lưu ${pharmacy.name}`}><Bookmark size={15} /></button></div></article>)}</div>
    </div>
  </>
}

function SharePanel() {
  const [tab, setTab] = useState<'find' | 'give'>('find')
  const [requested, setRequested] = useState<string | null>(null)
  return <>
    <header className="panel-heading share-heading"><div><p className="eyebrow">KẾT NỐI CỘNG ĐỒNG</p><h1>Chia sẻ thuốc</h1></div><span className="free-pill">Tặng miễn phí</span></header>
    <div className="panel-scroll"><div className="segmented"><button className={tab === 'find' ? 'segment active' : 'segment'} onClick={() => setTab('find')}>Tìm thuốc được tặng</button><button className={tab === 'give' ? 'segment active' : 'segment'} onClick={() => setTab('give')}>Tặng thuốc dư</button></div>
      {tab === 'find' ? <><label className="searchbox share-search"><Search size={16} /><input placeholder="Tìm thuốc đang được chia sẻ" aria-label="Tìm thuốc đang được chia sẻ" /></label><p className="safety-note">Chỉ thuốc không kê đơn, còn nguyên bao bì, hạn dùng ít nhất 3 tháng.</p><div className="shared-list">{sharedMeds.map((med, index) => <article className={`shared-card ${index === 0 ? 'selected' : ''}`} key={med.name}><div className="shared-card-top"><h2>{med.name}</h2><span>{med.distance}</span></div><p className="shared-detail">{med.detail}</p><p className={`verification ${med.tone}`}><ShieldCheck size={14} />{med.status}</p><div className="share-actions"><button className="primary-action" onClick={() => setRequested(med.name)}>{requested === med.name ? 'Đã gửi xin nhận' : 'Xin nhận'}</button><button className="secondary-action"><MessageCircle size={14} /> Nhắn tin</button></div></article>)}</div><p className="privacy-note"><span>▣</span> Bản đồ chỉ hiện vị trí gần đúng. Địa chỉ chính xác chỉ hiện khi cả hai bên đồng ý.</p></> : <div className="give-form"><div className="form-icon"><HeartPulse size={21} /></div><h2>Chia sẻ thuốc an toàn</h2><p>Giúp thuốc còn tốt đến đúng người cần. Thuốc kê đơn không được đăng chia sẻ.</p><label>Tên thuốc<input placeholder="Ví dụ: Paracetamol 500mg" /></label><div className="form-two"><label>Số lượng<input placeholder="Ví dụ: 1 vỉ" /></label><label>Hạn sử dụng<input type="month" /></label></div><label>Ghi chú<textarea placeholder="Tình trạng bao bì, cách nhận thuốc..." /></label><div className="safety-check"><ShieldCheck size={16} /><span>Tôi xác nhận thuốc không kê đơn, còn nguyên bao bì và hạn dùng trên 3 tháng.</span></div><button className="primary-action wide-action">Đăng thuốc tặng <ArrowRight size={15} /></button></div>}</div>
  </>
}

export function InventoryPanel() {
  const [active, setActive] = useState('Tổng quan')
  return <><header className="panel-heading"><div><p className="eyebrow">CÔNG CỤ ĐỐI TÁC</p><h1>Quản lý thuốc</h1></div><button className="add-button"><Plus size={16} /> Nhập thuốc</button></header><div className="panel-scroll inventory-scroll"><div className="inventory-tabs">{['Tổng quan', 'Tồn kho', 'Lô & hạn dùng'].map((tab) => <button key={tab} className={active === tab ? 'inventory-tab active' : 'inventory-tab'} onClick={() => setActive(tab)}>{tab}</button>)}</div><div className="inventory-welcome"><span className="store-avatar"><Store size={19} /></span><div><h2>Nhà thuốc Minh Châu</h2><p>45 Tràng Tiền, Hoàn Kiếm</p></div><button aria-label="Tùy chọn"><ChevronDown size={16} /></button></div><div className="stats-grid"><article className="stat-card"><span>Tổng mặt hàng</span><strong>1,284</strong><small><Package size={13} /> đang kinh doanh</small></article><article className="stat-card"><span>Sắp hết hàng</span><strong className="stat-amber">18</strong><small>cần nhập bổ sung</small></article><article className="stat-card"><span>Sắp hết hạn</span><strong className="stat-red">07</strong><small>trong 90 ngày</small></article><article className="stat-card"><span>Doanh thu hôm nay</span><strong>4,82tr</strong><small className="stat-green">↑ 12,4% tuần này</small></article></div><div className="section-heading"><div><h2>{active === 'Lô & hạn dùng' ? 'Theo dõi hạn dùng' : 'Cần chú ý'}</h2><p>Kiểm tra nhanh để luôn sẵn thuốc cần thiết</p></div><button>Xem tất cả <ArrowRight size={13} /></button></div><div className="inventory-list">{[{name:'Amoxicillin 500mg', detail:'Lô AMX-2408 · HSD 15/08/2026', count:'Còn 8 hộp', status:'Sắp hết', cls:'warning'}, {name:'Vitamin D3 1000IU', detail:'Lô VD3-1032 · HSD 28/08/2026', count:'Còn 12 lọ', status:'Gần hết hạn', cls:'danger'}, {name:'Paracetamol 500mg', detail:'Lô PCM-3190 · HSD 12/2027', count:'Còn 42 hộp', status:'Ổn định', cls:'good'}].map((item) => <article className="inventory-row" key={item.name}><span className="medicine-icon"><Cross size={16} /></span><div className="inventory-med"><h3>{item.name}</h3><p>{item.detail}</p></div><span className="inventory-quantity">{item.count}</span><span className={`status-pill ${item.cls}`}>{item.status}</span></article>)}</div><div className="sales-card"><div className="sales-icon"><ArrowDownUp size={16} /></div><div><h3>Bán linh hoạt theo đơn vị</h3><p>Quản lý số lượng theo hộp, vỉ và từng viên.</p></div><button aria-label="Xem chi tiết"><ArrowRight size={15} /></button></div><div className="qr-callout"><div className="qr-art"><span /><span /><span /><span /></div><div><h3>Thanh toán QR</h3><p>Đối soát giao dịch ngay trong hệ thống.</p></div><ArrowRight size={15} /></div></div></>
}

const core = {
  region: {
    code: 'VN',
    emergency_numbers: [{ number: '113', label: 'Đầu mối tiếp nhận yêu cầu cấp cứu y tế' }],
  },
}

type CurrentLocation = {
  status: 'loading' | 'ready' | 'unavailable'
  latitude?: number
  longitude?: number
  accuracy?: number
}

function EmergencyPanel({ onClose }: { onClose: () => void }) {
  const [stage, setStage] = useState<'home' | 'contacts' | 'firstaid' | 'triage'>('home')
  const [location, setLocation] = useState<CurrentLocation>({ status: 'loading' })
  const [manualAddress, setManualAddress] = useState('')
  const [holding, setHolding] = useState(false)
  const holdTimer = useRef<number | null>(null)
  const emergencyNumber = core.region.emergency_numbers[0].number

  useEffect(() => {
    if (!navigator.geolocation) {
      setLocation({ status: 'unavailable' })
      return
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setLocation({ status: 'ready', latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
      () => setLocation({ status: 'unavailable' }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    )
  }, [])

  const startCallHold = () => {
    if (holdTimer.current !== null) return
    setHolding(true)
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null
      setHolding(false)
      window.location.href = `tel:${emergencyNumber}`
    }, 2000)
  }

  const cancelCallHold = () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current)
    holdTimer.current = null
    setHolding(false)
  }

  const locationText = location.status === 'ready'
    ? `${location.latitude?.toFixed(5)}, ${location.longitude?.toFixed(5)}`
    : location.status === 'loading' ? 'Đang xác định vị trí…' : 'GPS chưa khả dụng'

  return <>
    <header className="panel-heading emergency-heading">
      <button className="back-button" aria-label="Quay lại" onClick={stage === 'home' ? onClose : () => setStage('home')}><ArrowLeft size={17} /></button>
      <div><p className="eyebrow">HỖ TRỢ KHẨN CẤP</p><h1>Cấp cứu y tế</h1></div>
    </header>
    <div className="panel-scroll emergency-scroll">
      {stage === 'home' ? <>
        <p className="emergency-prompt">Nguy hiểm tính mạng? Gọi ngay.</p>
        <button
          className={`sos-button ${holding ? 'holding' : ''}`}
          aria-label={`Giữ 2 giây để gọi ${emergencyNumber}`}
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); startCallHold() }}
          onPointerUp={cancelCallHold}
          onPointerCancel={cancelCallHold}
          onPointerLeave={cancelCallHold}
          onKeyDown={(event) => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); startCallHold() } }}
          onKeyUp={(event) => { if (event.key === ' ' || event.key === 'Enter') cancelCallHold() }}
        >
          <span className="sos-progress" aria-hidden="true" />
          <Siren size={27} />
          <span className="sos-copy"><strong>{holding ? 'Tiếp tục giữ để gọi' : 'GỌI CẤP CỨU'}</strong><b>{emergencyNumber}</b><small>Giữ nút 2 giây để xác nhận</small></span>
        </button>
        <p className="desktop-call-note">Trên máy tính, dùng điện thoại để gọi số <strong>{emergencyNumber}</strong>.</p>

        <section className="location-card" aria-label="Thông tin vị trí hiện tại">
          <div className="location-card-heading"><MapPin size={19} /><div><h2>Vị trí hiện tại</h2><span className={`location-status ${location.status}`}>{location.status === 'ready' ? `Đã xác định · sai số ±${Math.round(location.accuracy ?? 0)} m` : location.status === 'loading' ? 'Đang lấy vị trí GPS' : 'Không lấy được vị trí GPS'}</span></div></div>
          {location.status === 'ready' ? <><strong className="location-coordinates">{locationText}</strong><p className="location-address-note">Chưa có địa chỉ đường phố; đọc tọa độ GPS này cho tổng đài viên.</p></> : location.status === 'unavailable' ? <label className="manual-location">GPS lỗi — nhập địa chỉ để đọc cho tổng đài<input value={manualAddress} onChange={(event) => setManualAddress(event.target.value)} placeholder="Số nhà, đường, phường/xã" /></label> : <p className="location-address-note">Hãy cho phép truy cập vị trí để lấy tọa độ và sai số GPS.</p>}
        </section>

        <div className="contacts-status"><UserRound size={18} /><span><b>Người thân</b><small>Chưa có danh bạ được kết nối</small></span><span className="contact-count">Chưa xác định</span></div>
        <p className="contacts-note">Thông báo người thân chưa được bật; không có tin nhắn nào được gửi từ ứng dụng.</p>
        <div className="next-steps-label">Các bước tiếp theo</div>
        <button className="help-option urgent-option" onClick={() => setStage('contacts')}><span className="help-icon red"><Siren size={20} /></span><div><b>Thông báo người thân kèm vị trí của bạn</b><small>Chưa khả dụng khi chưa kết nối danh bạ</small></div><ArrowRight size={16} /></button>
        <button className="help-option" onClick={() => setStage('firstaid')}><span className="help-icon green"><Activity size={20} /></span><div><b>Hướng dẫn sơ cứu</b><small>Các bước sơ cứu cơ bản</small></div><ArrowRight size={16} /></button>
        <button className="help-option" onClick={() => setStage('triage')}><span className="help-icon blue"><Truck size={20} /></span><div><b>Cơ sở cấp cứu và máy AED</b><small>Dữ liệu gần bạn chưa được kết nối</small></div><ArrowRight size={16} /></button>
        <p className="emergency-disclaimer"><ShieldCheck size={16} /> Hướng dẫn sơ cứu chỉ mang tính tham khảo, không thay thế nhân viên y tế.</p>
      </> : stage === 'contacts' ? <div className="firstaid-content"><div className="firstaid-label"><UserRound size={16} /> DANH BẠ KHẨN CẤP</div><h2>Chưa kết nối người thân</h2><p>Ứng dụng hiện chưa lưu danh bạ hoặc gửi SMS. Đừng chờ thông báo qua ứng dụng trong tình huống khẩn cấp; hãy gọi số cấp cứu hiển thị phía trên.</p><button className="secondary-action wide-action" onClick={() => setStage('home')}>Quay lại</button></div> : stage === 'firstaid' ? <div className="firstaid-content"><div className="firstaid-label"><Activity size={16} /> HƯỚNG DẪN CƠ BẢN</div><h2>Đánh giá tình trạng an toàn</h2><p>Trước tiên, hãy kiểm tra an toàn cho bản thân và gọi cấp cứu nếu người bệnh bất tỉnh hoặc khó thở.</p><ol><li><span>1</span><div><b>Đảm bảo an toàn</b><p>Kiểm tra môi trường xung quanh trước khi tiếp cận.</p></div></li><li><span>2</span><div><b>Kiểm tra phản ứng</b><p>Gọi lớn, chạm nhẹ vào vai người bệnh.</p></div></li><li><span>3</span><div><b>Gọi trợ giúp</b><p>Giữ nút gọi cấp cứu phía trên để kết nối tổng đài.</p></div></li></ol><p className="emergency-disclaimer"><ShieldCheck size={16} /> Nội dung tham khảo, không thay thế hướng dẫn của nhân viên cấp cứu.</p></div> : <div className="firstaid-content"><div className="firstaid-label"><MapPin size={16} /> CƠ SỞ CẤP CỨU & AED</div><h2>Chưa có dữ liệu địa phương</h2><p>MedLink chưa kết nối nguồn dữ liệu đã xác thực về cơ sở cấp cứu và máy AED. Bản đồ không hiển thị địa điểm giả định.</p><button className="secondary-action wide-action" onClick={() => setStage('home')}>Quay lại</button></div>}
    </div>
  </>
}

function UserAccountMenu() {
  const router = useRouter()
  const { data: session, isPending } = authClient.useSession()
  const user = session?.user
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountPanel, setAccountPanel] = useState<"profile" | "settings" | "logout" | null>(null)
  const [reservationUpdates, setReservationUpdates] = useState(true)
  const [approximateLocationSharing, setApproximateLocationSharing] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [isSigningOut, setIsSigningOut] = useState(false)

  const handleSignOut = async () => {
    setLogoutError(null)
    setIsSigningOut(true)

    try {
      const result = await authClient.signOut()
      if (result.error) {
        setLogoutError("Chưa thể đăng xuất. Vui lòng thử lại.")
        return
      }

      setAccountPanel(null)
      setMenuOpen(false)
      router.refresh()
    } catch {
      setLogoutError("Chưa thể kết nối đến MedLink. Vui lòng thử lại.")
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <div
      className="user-account-wrap"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setMenuOpen(false)
          setAccountPanel(null)
        }
      }}
    >
      <button
        className="user-avatar"
        aria-label={user ? `Tài khoản ${user.name}` : "Tài khoản khách"}
        aria-expanded={menuOpen}
        aria-haspopup="true"
        aria-controls="user-account-menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        {user ? user.name.trim().slice(0, 2).toLocaleUpperCase() : <UserRound size={17} />}
      </button>
      {menuOpen && (
        <div className="user-account-menu" id="user-account-menu">
          <div className="user-account-menu-heading">
            <span className="user-account-initials">
              {user ? user.name.trim().slice(0, 2).toLocaleUpperCase() : <UserRound size={17} />}
            </span>
            <span>
              <strong>{isPending ? "Đang kiểm tra…" : user?.name ?? "Khách"}</strong>
              <small>{user ? "Thành viên MedLink" : "Bạn đang xem với tư cách khách"}</small>
              {user && <small>{user.email}</small>}
            </span>
          </div>
          <div className="user-account-divider" />
          {user ? (
            <>
              <Link href="/quan-ly" className="user-account-item">
                <Store size={16} />
                <span>Trang nhà thuốc</span>
              </Link>
              <button
                className="user-account-item"
                onClick={() => {
                  setMenuOpen(false)
                  setAccountPanel("profile")
                }}
              >
                <UserRound size={16} />
                <span>Thông tin tài khoản</span>
              </button>
              <button
                className="user-account-item"
                onClick={() => {
                  setMenuOpen(false)
                  setAccountPanel("settings")
                }}
              >
                <Settings size={16} />
                <span>Cài đặt</span>
              </button>
              <button
                className="user-account-item user-account-logout"
                onClick={() => {
                  setLogoutError(null)
                  setMenuOpen(false)
                  setAccountPanel("logout")
                }}
              >
                <LogOut size={16} />
                <span>Đăng xuất</span>
              </button>
            </>
          ) : (
            <>
              <Link href="/tai-khoan/dang-nhap" className="user-account-item">
                <UserRound size={16} />
                <span>Đăng nhập</span>
              </Link>
              <Link href="/tai-khoan/dang-ky" className="user-account-item">
                <Store size={16} />
                <span>Tạo tài khoản MedLink</span>
              </Link>
            </>
          )}
        </div>
      )}
      {accountPanel && (
        <div
          className="user-account-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAccountPanel(null)
          }}
        >
          <section
            className="user-account-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-account-title"
          >
            <header className="user-account-dialog-header">
              <div>
                <p className="eyebrow">TÀI KHOẢN MEDLINK</p>
                <h2 id="user-account-title">
                  {accountPanel === "profile"
                    ? "Thông tin tài khoản"
                    : accountPanel === "settings"
                      ? "Cài đặt tài khoản"
                      : "Đăng xuất"}
                </h2>
              </div>
              <button
                className="user-account-close"
                aria-label="Đóng"
                onClick={() => setAccountPanel(null)}
              >
                <X size={17} />
              </button>
            </header>
            {accountPanel === "profile" ? (
              <div className="user-account-details">
                <div><span>Họ và tên</span><strong>{user?.name}</strong></div>
                <div><span>Email</span><strong>{user?.email}</strong></div>
                <div><span>Loại tài khoản</span><strong>Thành viên cộng đồng</strong></div>
                <div><span>Trạng thái</span><strong>Đã đăng nhập</strong></div>
              </div>
            ) : accountPanel === "settings" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  setAccountPanel(null)
                }}
              >
                <p className="user-account-settings-intro">
                  Tùy chỉnh thông báo và quyền riêng tư cho phiên này.
                </p>
                <label className="user-account-setting">
                  <span>
                    <strong>Cập nhật yêu cầu giữ thuốc</strong>
                    <small>Nhắc khi nhà thuốc phản hồi yêu cầu của bạn.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={reservationUpdates}
                    onChange={(event) => setReservationUpdates(event.target.checked)}
                  />
                </label>
                <label className="user-account-setting">
                  <span>
                    <strong>Chia sẻ vị trí gần đúng</strong>
                    <small>Mặc định tắt; chỉ dùng khi bạn chủ động bật.</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={approximateLocationSharing}
                    onChange={(event) => setApproximateLocationSharing(event.target.checked)}
                  />
                </label>
                <p className="user-account-session-note">
                  Cài đặt chỉ lưu trong phiên trải nghiệm, chưa đồng bộ lên tài khoản.
                </p>
                <button className="user-account-save" type="submit">Lưu cài đặt</button>
              </form>
            ) : (
              <div className="user-account-logout-info">
                <p>Bạn có chắc muốn đăng xuất khỏi tài khoản MedLink?</p>
                {logoutError && <p role="alert">{logoutError}</p>}
                <button
                  className="user-account-save"
                  disabled={isSigningOut}
                  onClick={handleSignOut}
                >
                  {isSigningOut ? "Đang đăng xuất…" : "Đăng xuất"}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default function MedlinkWorkspace() {
  const [section, setSection] = useState<Section>('search')
  const [emergency, setEmergency] = useState(false)
  const [mobileMap, setMobileMap] = useState(false)
  return <main className="medlink-shell"><aside className="rail"><button className="brand-mark" aria-label="MedLink trang chủ" onClick={() => {setSection('search'); setEmergency(false)}}><Plus size={22} /></button><nav className="rail-nav" aria-label="Điều hướng chính">{navItems.map(({id,label,icon:Icon}) => <button key={id} title={label} aria-label={label} className={`rail-item ${section === id && !emergency ? 'active' : ''}`} onClick={() => {setSection(id); setEmergency(false)}}><Icon size={18} /><span className="rail-label">{label}</span></button>)}<span className="rail-divider" /><button title="Cấp cứu" aria-label="Cấp cứu" className={`rail-item emergency-rail ${emergency ? 'active' : ''}`} onClick={() => setEmergency(true)}><Siren size={18} /><span className="rail-label">Cấp cứu</span></button></nav><div className="rail-bottom"><button className="rail-item" title="Trợ giúp" aria-label="Trợ giúp"><CircleHelp size={18} /><span className="rail-label">Trợ giúp</span></button><UserAccountMenu /></div></aside><section className={`side-panel ${mobileMap ? 'mobile-map-open' : ''}`}>{emergency ? <EmergencyPanel onClose={() => setEmergency(false)} /> : section === 'search' ? <SearchPanel onEmergency={() => setEmergency(true)} /> : <SharePanel />}</section><MapCanvas section={section} emergency={emergency} /><button className="mobile-map-toggle" onClick={() => setMobileMap(!mobileMap)}>{mobileMap ? <><ArrowLeft size={15} /> Danh sách</> : <><Map size={15} /> Bản đồ</>}</button></main>
}
