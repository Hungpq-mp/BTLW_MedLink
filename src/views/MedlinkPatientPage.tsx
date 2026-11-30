'use client';

import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown,
  CircleHelp, Clock3, Cross, FilePlus2, Filter, HeartPulse, Map as MapIcon, MapPin,
  LogOut, MessageCircle, Navigation, Package, Plus, Search, Settings, ShieldCheck,
  Siren, Store, Truck, UserRound, X,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import HealthChatbot from '@/components/HealthChatbot'
import { loadVietmap, vietmapStyleUrl } from '@/components/vietmap'
import type * as VietmapGL from '@vietmap/vietmap-gl-js/dist/vietmap-gl'
import type { Medicine, RequestStatus, ShareRequest, User } from '@/types'

type Section = 'search' | 'share'

const navItems: { id: Section; label: string; icon: typeof Search }[] = [
  { id: 'search', label: 'Tìm thuốc', icon: Search },
  { id: 'share', label: 'Chia sẻ thuốc', icon: HeartPulse },
]

interface PharmacyMapPoint {
  name: string
  lat: number
  lng: number
  medicines: string[]
}

function MapCanvas({
  section,
  emergency,
  medicines,
  mobileVisible,
}: {
  section: Section
  emergency: boolean
  medicines: Medicine[]
  mobileVisible: boolean
}) {
  const apiKey = (process.env.NEXT_PUBLIC_VIETMAP_TILEMAP_API_KEY || '').trim()
  const mapElement = useRef<HTMLDivElement | null>(null)
  const mapInstance = useRef<VietmapGL.Map | null>(null)
  const locationMarker = useRef<VietmapGL.Marker | null>(null)
  const [mapError, setMapError] = useState('')
  const [mapReady, setMapReady] = useState(false)
  const [locationError, setLocationError] = useState('')
  const points = useMemo(() => {
    const grouped = new Map<string, PharmacyMapPoint>()
    medicines.forEach((medicine) => {
      if (medicine.owner_role === 'patient' || medicine.lat == null || medicine.lng == null) return
      const lat = Number(medicine.lat)
      const lng = Number(medicine.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return
      const name = medicine.hospital || medicine.owner_name || 'Nhà thuốc đối tác'
      const key = `${name}:${lat}:${lng}`
      const point = grouped.get(key) || { name, lat, lng, medicines: [] }
      point.medicines.push(medicine.name)
      grouped.set(key, point)
    })
    return Array.from(grouped.values())
  }, [medicines])

  useEffect(() => {
    if (emergency || !apiKey || !mapElement.current) {
      setMapReady(false)
      return undefined
    }

    let cancelled = false
    let markers: VietmapGL.Marker[] = []
    let popup: VietmapGL.Popup | null = null
    setMapError('')
    setMapReady(false)

    loadVietmap()
      .then((maps) => {
        if (cancelled || !mapElement.current) return
        const map = new maps.Map({
          container: mapElement.current,
          style: vietmapStyleUrl(apiKey),
          center: points.length ? [points[0].lng, points[0].lat] : [106, 16],
          zoom: points.length ? 13 : 5,
        })
        mapInstance.current = map
        const handleMapError = (event: { error: Error }) => {
          if (!cancelled) setMapError(event.error.message)
        }
        map.style.on('error', handleMapError)
        map.addControl(new maps.NavigationControl(), 'top-right')
        map.on('load', () => {
          if (cancelled) return
          map.style.off('error', handleMapError)
          markers = points.map((point, index) => {
            const element = document.createElement('button')
            element.type = 'button'
            element.className = 'vietmap-map-marker vietmap-map-marker--pharmacy'
            element.textContent = String(index + 1)
            element.setAttribute('aria-label', point.name)
            const position: [number, number] = [point.lng, point.lat]
            const marker = new maps.Marker({ element, anchor: 'bottom' })
              .setLngLat(position)
              .addTo(map)
            element.addEventListener('click', () => {
              const content = document.createElement('div')
              const heading = document.createElement('strong')
              heading.textContent = point.name
              content.appendChild(heading)
              const list = document.createElement('ul')
              point.medicines.slice(0, 8).forEach((medicineName) => {
                const item = document.createElement('li')
                item.textContent = medicineName
                list.appendChild(item)
              })
              content.appendChild(list)
              popup?.remove()
              popup = new maps.Popup({ offset: 25 }).setLngLat(position).setDOMContent(content).addTo(map)
            })
            return marker
          })
          if (points.length > 1) {
            const longitudes = points.map((point) => point.lng)
            const latitudes = points.map((point) => point.lat)
            map.fitBounds(
              [
                [Math.min(...longitudes), Math.min(...latitudes)],
                [Math.max(...longitudes), Math.max(...latitudes)],
              ],
              { padding: 45, maxZoom: 13 },
            )
          }
          setMapReady(true)
        })
        map.on('error', handleMapError)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setMapError(getErrorMessage(failure))
      })

    return () => {
      cancelled = true
      markers.forEach((marker) => marker.remove())
      locationMarker.current?.remove()
      locationMarker.current = null
      popup?.remove()
      mapInstance.current?.remove()
      mapInstance.current = null
    }
  }, [apiKey, emergency, points])

  useEffect(() => {
    if (!mobileVisible || !mapReady || !mapInstance.current) return undefined
    const timer = window.setTimeout(() => {
      const map = mapInstance.current
      if (!map) return
      map.resize()
      if (points.length > 1) {
        const longitudes = points.map((point) => point.lng)
        const latitudes = points.map((point) => point.lat)
        map.fitBounds(
          [
            [Math.min(...longitudes), Math.min(...latitudes)],
            [Math.max(...longitudes), Math.max(...latitudes)],
          ],
          { padding: 45, maxZoom: 13 },
        )
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [mapReady, mobileVisible, points])

  const locateUser = () => {
    setLocationError('')
    if (!navigator.geolocation) {
      setLocationError('Trình duyệt không hỗ trợ xác định vị trí.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const map = mapInstance.current
        const maps = window.vietmapgl
        if (!map || !maps) return
        const position: [number, number] = [coords.longitude, coords.latitude]
        map.flyTo({ center: position, zoom: 15 })
        locationMarker.current?.remove()
        const element = document.createElement('div')
        element.className = 'vietmap-map-marker vietmap-map-marker--user'
        element.setAttribute('aria-label', 'Vị trí của bạn')
        locationMarker.current = new maps.Marker({ element, anchor: 'center' }).setLngLat(position).addTo(map)
      },
      () => setLocationError('Không lấy được vị trí. Hãy kiểm tra quyền truy cập vị trí của trình duyệt.'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  return (
    <section className={`map-canvas ${emergency ? 'emergency-map' : ''}`} aria-label={emergency ? 'Bản đồ cấp cứu' : 'Bản đồ MedLink'}>
      {emergency ? (
        <div className="emergency-map-message">
          <MapPin size={24} />
          <h2>Cơ sở cấp cứu và máy AED</h2>
          <p>Dữ liệu địa phương chưa được kết nối. Bản đồ không hiển thị điểm chưa xác thực.</p>
        </div>
      ) : <>
        <div className="medlink-vietmap" ref={mapElement} />
        {(!apiKey || mapError || !mapReady) && (
          <div className="map-api-overlay" role={mapError ? 'alert' : undefined}>
            <MapPin size={23} />
            <b>{mapError || (!apiKey ? 'Chưa cấu hình Vietmap' : 'Đang tải bản đồ…')}</b>
            <p>{mapError
              ? 'Kiểm tra Vietmap GL JS và quyền sử dụng khóa Tilemap.'
              : !apiKey
                ? 'Thêm VITE_VIETMAP_TILEMAP_API_KEY vào frontend/.env rồi khởi động lại Vite.'
                : 'Bản đồ sẽ đánh dấu các cơ sở có tọa độ trong kho thuốc.'}</p>
          </div>
        )}
        <div className="map-topline">
          <div className="map-location"><MapPin size={15} /><span>{points.length} cơ sở có vị trí</span></div>
          <button className="map-control" aria-label="Định vị tôi trên bản đồ" onClick={locateUser}><Navigation size={16} /></button>
        </div>
        <div className="map-legend"><span><i className="legend-dot pharmacy-dot" />{section === 'share' ? 'Cơ sở đối tác' : 'Nhà thuốc / cơ sở'}</span></div>
        {locationError && <p className="map-location-error" role="alert">{locationError}</p>}
      </>}
    </section>
  )
}

function SearchPanel({
  onEmergency,
  medicines,
  loading,
  error,
  onRequest,
}: {
  onEmergency: () => void
  medicines: Medicine[]
  loading: boolean
  error: string | null
  onRequest: (medicineId: number) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('Tất cả')
  const [requested, setRequested] = useState<number[]>([])
  const [submitting, setSubmitting] = useState<number | null>(null)
  const [requestError, setRequestError] = useState<string | null>(null)
  const filteredMedicines = useMemo(() => {
    const matches = medicines.filter((medicine) =>
      `${medicine.name} ${medicine.form || ''} ${medicine.hospital || ''} ${medicine.owner_name || ''}`
        .toLowerCase().includes(query.trim().toLowerCase()),
    )
    return filter === 'Còn nhiều'
      ? matches.filter((medicine) => medicine.quantity >= 10)
      : matches
  }, [filter, medicines, query])

  const requestMedicine = async (medicineId: number) => {
    setSubmitting(medicineId)
    setRequestError(null)
    try {
      await onRequest(medicineId)
      setRequested((ids) => [...ids, medicineId])
    } catch (requestFailure) {
      setRequestError(getErrorMessage(requestFailure))
    } finally {
      setSubmitting(null)
    }
  }

  return <>
    <header className="panel-heading"><div><p className="eyebrow">MEDLINK · CỘNG ĐỒNG SỨC KHỎE</p><h1>Tìm thuốc</h1></div><button className="emergency-button" onClick={onEmergency}><Siren size={15} /> Cấp cứu</button></header>
    <div className="panel-scroll">
      <label className="searchbox"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nhập tên thuốc" aria-label="Nhập tên thuốc" /><button aria-label="Bộ lọc"><Filter size={15} /></button></label>
      <p className="safety-note">Nguồn hàng được đồng bộ từ đối tác. Đây không phải đơn thuốc hay xác nhận mua bán.</p>
      <div className="filter-row">{['Tất cả', 'Còn nhiều'].map((item) => <button key={item} className={filter === item ? 'filter-chip active' : 'filter-chip'} onClick={() => setFilter(item)}>{item}</button>)}</div>
      {requestError && <p className="api-error" role="alert">{requestError}</p>}
      {error && <p className="api-error" role="alert">{error}</p>}
      <div className="result-count">{loading ? 'Đang tải thuốc…' : `${filteredMedicines.length} mặt hàng có sẵn`}</div>
      {!loading && !error && filteredMedicines.length === 0 && <p className="empty-results">{query ? 'Không tìm thấy thuốc phù hợp.' : 'Chưa có mặt hàng nào trong hệ thống.'}</p>}
      <div className="pharmacy-list">{filteredMedicines.map((medicine, index) => <article className={`pharmacy-card ${index === 0 ? 'selected' : ''}`} key={medicine.id}>
        <div className="pharmacy-title"><div><h2>{medicine.name}</h2><p>{medicine.form || 'Dạng thuốc chưa cập nhật'}</p></div><span className="distance">Còn {medicine.quantity}</span></div>
        <p className="open-hours">{medicine.hospital || medicine.owner_name || 'Đối tác MedLink'}</p>
        <div className="pharmacy-bottom"><span className="stock-ok"><Check size={13} /> Đang có hàng</span><span className="price">{medicine.expiry ? `HSD ${medicine.expiry.slice(0, 10)}` : 'Hạn dùng chưa cập nhật'}</span></div>
        <p className="updated">{medicine.ingredient || 'Thông tin hoạt chất chưa cập nhật'}</p>
        <div className="card-actions"><button className="primary-action" disabled={submitting === medicine.id || requested.includes(medicine.id)} onClick={() => void requestMedicine(medicine.id)}>{requested.includes(medicine.id) ? <><Check size={14} /> Đã gửi yêu cầu</> : submitting === medicine.id ? 'Đang gửi…' : 'Gửi yêu cầu nhận thuốc'}</button></div>
      </article>)}</div>
    </div>
  </>
}

function SharePanel({
  medicines,
  loading,
  error,
  onRequest,
  onDonate,
  requests,
  userId,
  onUpdateRequest,
}: {
  medicines: Medicine[]
  loading: boolean
  error: string | null
  onRequest: (medicineId: number) => Promise<void>
  onDonate: (payload: { name: string; quantity: number; expiry: string; notes: string }) => Promise<void>
  requests: ShareRequest[]
  userId: number
  onUpdateRequest: (requestId: number, status: RequestStatus) => Promise<void>
}) {
  const [tab, setTab] = useState<'find' | 'give'>('find')
  const [query, setQuery] = useState('')
  const [requested, setRequested] = useState<number[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [updatingRequest, setUpdatingRequest] = useState<number | null>(null)
  const [donation, setDonation] = useState({ name: '', quantity: '1', expiry: '', notes: '', safetyConfirmed: false })
  const [formError, setFormError] = useState<string | null>(null)
  const donations = useMemo(() => medicines.filter((medicine) =>
    medicine.owner_role === 'patient'
    && medicine.owner_id !== userId
    && `${medicine.name} ${medicine.form || ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [medicines, query, userId])
  const myRequests = requests.filter((request) => request.requester_id === userId)
  const incomingRequests = requests.filter((request) => request.owner_id === userId && request.requester_id !== userId)

  const updateRequest = async (requestId: number, status: RequestStatus) => {
    setUpdatingRequest(requestId)
    setFormError(null)
    try {
      await onUpdateRequest(requestId, status)
    } catch (requestFailure) {
      setFormError(getErrorMessage(requestFailure))
    } finally {
      setUpdatingRequest(null)
    }
  }

  const requestDonation = async (medicineId: number) => {
    setSubmitting(true)
    setFormError(null)
    try {
      await onRequest(medicineId)
      setRequested((ids) => [...ids, medicineId])
    } catch (requestFailure) {
      setFormError(getErrorMessage(requestFailure))
    } finally {
      setSubmitting(false)
    }
  }

  const submitDonation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    try {
      await onDonate({
        name: donation.name,
        quantity: Number(donation.quantity),
        expiry: donation.expiry,
        notes: donation.notes,
      })
      setDonation({ name: '', quantity: '1', expiry: '', notes: '', safetyConfirmed: false })
      setTab('find')
    } catch (submissionFailure) {
      setFormError(getErrorMessage(submissionFailure))
    }
  }

  return <>
    <header className="panel-heading share-heading"><div><p className="eyebrow">KẾT NỐI CỘNG ĐỒNG</p><h1>Chia sẻ thuốc</h1></div><span className="free-pill">Tặng miễn phí</span></header>
    <div className="panel-scroll"><div className="segmented"><button className={tab === 'find' ? 'segment active' : 'segment'} onClick={() => setTab('find')}>Tìm thuốc được tặng</button><button className={tab === 'give' ? 'segment active' : 'segment'} onClick={() => setTab('give')}>Tặng thuốc dư</button></div>
      {formError && <p className="api-error" role="alert">{formError}</p>}
      {error && <p className="api-error" role="alert">{error}</p>}
      {tab === 'find' ? <><label className="searchbox share-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm thuốc đang được chia sẻ" aria-label="Tìm thuốc đang được chia sẻ" /></label><p className="safety-note">Chỉ thuốc không kê đơn, còn nguyên bao bì, hạn dùng ít nhất 3 tháng.</p>
        {loading && <p className="empty-results">Đang tải thuốc được chia sẻ…</p>}
        {!loading && donations.length === 0 && <p className="empty-results">{query ? 'Không tìm thấy thuốc phù hợp.' : 'Chưa có thuốc nào được chia sẻ.'}</p>}
        <div className="shared-list">{donations.map((medicine, index) => <article className={`shared-card ${index === 0 ? 'selected' : ''}`} key={medicine.id}>
          <div className="shared-card-top"><h2>{medicine.name}</h2><span>Còn {medicine.quantity}</span></div>
          <p className="shared-detail">{medicine.form || 'Dạng thuốc chưa cập nhật'} · HSD {medicine.expiry?.slice(0, 10) || 'chưa cập nhật'}</p>
          <p className="verification verified"><ShieldCheck size={14} />Người chia sẻ đã xác nhận điều kiện an toàn</p>
          <div className="share-actions"><button className="primary-action" disabled={submitting || requested.includes(medicine.id)} onClick={() => void requestDonation(medicine.id)}>{requested.includes(medicine.id) ? 'Đã gửi xin nhận' : submitting ? 'Đang gửi…' : 'Xin nhận'}</button></div>
        </article>)}</div>
        <p className="privacy-note"><span>▣</span> Thông tin vị trí cá nhân không được hiển thị trong danh sách.</p>
      </> : <form className="give-form" onSubmit={(event) => void submitDonation(event)}>
        <div className="form-icon"><HeartPulse size={21} /></div><h2>Chia sẻ thuốc an toàn</h2><p>Chỉ chia sẻ thuốc không kê đơn, còn nguyên bao bì và hạn dùng ít nhất 3 tháng.</p>
        <label>Tên thuốc<input required maxLength={120} value={donation.name} onChange={(event) => setDonation((value) => ({ ...value, name: event.target.value }))} placeholder="Ví dụ: Paracetamol 500mg" /></label>
        <div className="form-two"><label>Số lượng<input required type="number" min="1" step="1" value={donation.quantity} onChange={(event) => setDonation((value) => ({ ...value, quantity: event.target.value }))} /></label><label>Hạn sử dụng<input required type="date" value={donation.expiry} onChange={(event) => setDonation((value) => ({ ...value, expiry: event.target.value }))} /></label></div>
        <label>Ghi chú<textarea maxLength={500} value={donation.notes} onChange={(event) => setDonation((value) => ({ ...value, notes: event.target.value }))} placeholder="Tình trạng bao bì, cách nhận thuốc..." /></label>
        <label className="safety-check"><input required type="checkbox" checked={donation.safetyConfirmed} onChange={(event) => setDonation((value) => ({ ...value, safetyConfirmed: event.target.checked }))} /><span>Tôi xác nhận thuốc không kê đơn, còn nguyên bao bì và hạn dùng trên 3 tháng.</span></label>
        <button className="primary-action wide-action" type="submit">Đăng thuốc tặng <ArrowRight size={15} /></button>
      </form>}
      <section className="patient-request-list">
        <h2>Yêu cầu của tôi</h2>
        {myRequests.length === 0 ? <p className="empty-results">Bạn chưa gửi yêu cầu nhận thuốc nào.</p> : myRequests.map((request) => <article className="patient-request-row" key={`mine-${request.id}`}>
          <strong>{request.medicine_name || 'Thuốc'}</strong>
          <span>{request.status === 'accepted' ? 'Đã chấp nhận' : request.status === 'declined' ? 'Đã từ chối' : 'Đang chờ phản hồi'}</span>
        </article>)}
        {incomingRequests.length > 0 && <>
          <h2>Yêu cầu nhận thuốc bạn chia sẻ</h2>
          {incomingRequests.map((request) => <article className="patient-request-row incoming" key={`incoming-${request.id}`}>
            <strong>{request.medicine_name || 'Thuốc'} · {request.requester_name || 'Người nhận'}</strong>
            <span>{request.status === 'accepted' ? 'Đã chấp nhận' : request.status === 'declined' ? 'Đã từ chối' : `Đang chờ · ${request.quantity} đơn vị`}</span>
            {request.status === 'pending' && <div className="request-review-actions">
              <button disabled={updatingRequest === request.id} onClick={() => void updateRequest(request.id, 'accepted')}>Chấp nhận</button>
              <button disabled={updatingRequest === request.id} onClick={() => void updateRequest(request.id, 'declined')}>Từ chối</button>
            </div>}
          </article>)}
        </>}
      </section>
    </div>
  </>
}

export function InventoryPanel() {
  const [active, setActive] = useState('Tổng quan')
  return <><header className="panel-heading"><div><p className="eyebrow">CÔNG CỤ ĐỐI TÁC</p><h1>Quản lý thuốc</h1></div><button className="add-button"><Plus size={16} /> Nhập thuốc</button></header><div className="panel-scroll inventory-scroll"><div className="inventory-tabs">{['Tổng quan', 'Tồn kho', 'Lô & hạn dùng'].map((tab) => <button key={tab} className={active === tab ? 'inventory-tab active' : 'inventory-tab'} onClick={() => setActive(tab)}>{tab}</button>)}</div><div className="inventory-welcome"><span className="store-avatar"><Store size={19} /></span><div><h2>Nhà thuốc Minh Châu</h2><p>45 Tràng Tiền, Hoàn Kiếm</p></div><button aria-label="Tùy chọn"><ChevronDown size={16} /></button></div><div className="stats-grid"><article className="stat-card"><span>Tổng mặt hàng</span><strong>1,284</strong><small><Package size={13} /> đang kinh doanh</small></article><article className="stat-card"><span>Sắp hết hàng</span><strong className="stat-amber">18</strong><small>cần nhập bổ sung</small></article><article className="stat-card"><span>Sắp hết hạn</span><strong className="stat-red">07</strong><small>trong 90 ngày</small></article><article className="stat-card"><span>Doanh thu hôm nay</span><strong>4,82tr</strong><small className="stat-green">↑ 12,4% tuần này</small></article></div><div className="section-heading"><div><h2>{active === 'Lô & hạn dùng' ? 'Theo dõi hạn dùng' : 'Cần chú ý'}</h2><p>Kiểm tra nhanh để luôn sẵn thuốc cần thiết</p></div><button>Xem tất cả <ArrowRight size={13} /></button></div><div className="inventory-list">{[{name:'Amoxicillin 500mg', detail:'Lô AMX-2408 · HSD 15/08/2026', count:'Còn 8 hộp', status:'Sắp hết', cls:'warning'}, {name:'Vitamin D3 1000IU', detail:'Lô VD3-1032 · HSD 28/08/2026', count:'Còn 12 lọ', status:'Gần hết hạn', cls:'danger'}, {name:'Paracetamol 500mg', detail:'Lô PCM-3190 · HSD 12/2027', count:'Còn 42 hộp', status:'Ổn định', cls:'good'}].map((item) => <article className="inventory-row" key={item.name}><span className="medicine-icon"><Cross size={16} /></span><div className="inventory-med"><h3>{item.name}</h3><p>{item.detail}</p></div><span className="inventory-quantity">{item.count}</span><span className={`status-pill ${item.cls}`}>{item.status}</span></article>)}</div><div className="sales-card"><div className="sales-icon"><ArrowDownUp size={16} /></div><div><h3>Bán linh hoạt theo đơn vị</h3><p>Quản lý số lượng theo hộp, vỉ và từng viên.</p></div><button aria-label="Xem chi tiết"><ArrowRight size={15} /></button></div><div className="qr-callout"><div className="qr-art"><span /><span /><span /><span /></div><div><h3>Thanh toán QR</h3><p>Đối soát giao dịch ngay trong hệ thống.</p></div><ArrowRight size={15} /></div></div></>
}

const core = {
  region: {
    code: 'VN',
    emergency_numbers: [{ number: '115', label: 'Cấp cứu y tế' }],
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

function UserAccountMenu({ user, onLogout }: { user: User; onLogout: () => Promise<void> }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountPanel, setAccountPanel] = useState<"profile" | "settings" | "logout" | null>(null)
  const [reservationUpdates, setReservationUpdates] = useState(true)
  const [approximateLocationSharing, setApproximateLocationSharing] = useState(false)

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
        aria-label={`Tài khoản ${user.name}`}
        aria-expanded={menuOpen}
        aria-haspopup="true"
        aria-controls="user-account-menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <UserRound size={17} />
      </button>
      {menuOpen && (
        <div className="user-account-menu" id="user-account-menu">
          <div className="user-account-menu-heading">
            <span className="user-account-initials">{user.name.split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase()}</span>
            <span>
              <strong>{user.name}</strong>
              <small>Tài khoản bệnh nhân</small>
              <small>{user.email || user.username}</small>
            </span>
          </div>
          <div className="user-account-divider" />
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
              setMenuOpen(false)
              setAccountPanel("logout")
            }}
          >
            <LogOut size={16} />
            <span>Đăng xuất</span>
          </button>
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
                <div><span>Họ và tên</span><strong>{user.name}</strong></div>
                <div><span>Email</span><strong>{user.email || 'Chưa cập nhật'}</strong></div>
                <div><span>Loại tài khoản</span><strong>Bệnh nhân</strong></div>
                <div><span>Trạng thái</span><strong>{user.status === 'active' ? 'Đang hoạt động' : user.status}</strong></div>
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
                <button className="user-account-save" onClick={() => void onLogout()}>Đăng xuất</button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default function MedlinkWorkspace({ user, onLogout }: { user: User; onLogout: () => Promise<void> }) {
  const [section, setSection] = useState<Section>('search')
  const [emergency, setEmergency] = useState(false)
  const [mobileMap, setMobileMap] = useState(false)
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [requests, setRequests] = useState<ShareRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([api.medicines.list('network'), api.requests.list()])
      .then(([items, patientRequests]) => {
        if (active) {
          setMedicines(items)
          setRequests(patientRequests)
        }
      })
      .catch((failure: unknown) => {
        if (active) setLoadError(getErrorMessage(failure))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const requestMedicine = async (medicineId: number) => {
    const request = await api.requests.create({ medicineId, quantity: 1 })
    setRequests((current) => [request, ...current])
  }

  const updateRequest = async (requestId: number, status: RequestStatus) => {
    const updated = await api.requests.update(requestId, status)
    setRequests((current) => current.map((request) => request.id === updated.id ? updated : request))
    setMedicines((current) => current.map((medicine) => medicine.id === updated.medicine_id
      ? { ...medicine, quantity: updated.medicine_quantity ?? medicine.quantity }
      : medicine))
  }

  const donateMedicine = async (donation: { name: string; quantity: number; expiry: string; notes: string }) => {
    const created = await api.medicines.create({
      ...donation,
      communityDonation: true,
      safetyConfirmed: true,
    })
    setMedicines((items) => [created, ...items])
  }

  return (
    <>
      <main className="medlink-shell"><aside className="rail"><button className="brand-mark" aria-label="MedLink trang chủ" onClick={() => {setSection('search'); setEmergency(false)}}><Plus size={22} /></button><nav className="rail-nav" aria-label="Điều hướng chính">{navItems.map(({id,label,icon:Icon}) => <button key={id} title={label} aria-label={label} className={`rail-item ${section === id && !emergency ? 'active' : ''}`} onClick={() => {setSection(id); setEmergency(false)}}><Icon size={18} /><span className="rail-label">{label}</span></button>)}<span className="rail-divider" /><button title="Cấp cứu" aria-label="Cấp cứu" className={`rail-item emergency-rail ${emergency ? 'active' : ''}`} onClick={() => setEmergency(true)}><Siren size={18} /><span className="rail-label">Cấp cứu</span></button></nav><div className="rail-bottom"><button className="rail-item" title="Trợ giúp" aria-label="Trợ giúp"><CircleHelp size={18} /><span className="rail-label">Trợ giúp</span></button><UserAccountMenu user={user} onLogout={onLogout} /></div></aside><section className={`side-panel ${mobileMap ? 'mobile-map-open' : ''}`}>{emergency ? <EmergencyPanel onClose={() => setEmergency(false)} /> : section === 'search' ? <SearchPanel onEmergency={() => setEmergency(true)} medicines={medicines.filter((medicine) => medicine.owner_role !== 'patient' && medicine.quantity > 0)} loading={loading} error={loadError} onRequest={requestMedicine} /> : <SharePanel medicines={medicines.filter((medicine) => medicine.quantity > 0)} loading={loading} error={loadError} onRequest={requestMedicine} onDonate={donateMedicine} requests={requests} userId={user.id} onUpdateRequest={updateRequest} />}</section><MapCanvas section={section} emergency={emergency} medicines={medicines} mobileVisible={mobileMap} /><button className="mobile-map-toggle" onClick={() => setMobileMap(!mobileMap)}>{mobileMap ? <><ArrowLeft size={15} /> Danh sách</> : <><MapIcon size={15} /> Bản đồ</>}</button></main>
      <HealthChatbot audience="patient" />
    </>
  )
}
