'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { parsePrescriptionMedicines, type PrescriptionMedicine } from '@/lib/prescription'
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, Bookmark, Camera, Check, ChevronDown,
  CircleHelp, Clock3, Cross, FilePlus2, Filter, HeartPulse, Map, MapPin,
  ImagePlus, LogOut, MessageCircle, Navigation, Package, Plus, Search, Settings, ShieldCheck,
  Siren, Store, Truck, UserRound, X,
} from 'lucide-react'

type Section = 'search' | 'share'

const pharmacies = [
  { name: 'Nhà thuốc Minh Châu', address: '45 Tràng Tiền, Hoàn Kiếm', distance: '350 m', hours: 'Đang mở · đến 22:00', price: '96.000đ', color: 'mint', medicines: ['Paracetamol 500mg', 'Amoxicillin 500mg', 'Vitamin C 500mg'] },
  { name: 'Nhà thuốc An Khang', address: '18 Hàng Bông, Hoàn Kiếm', distance: '800 m', hours: 'Mở 24/7', price: '102.000đ', color: 'blue', medicines: ['Paracetamol 500mg', 'Amoxicillin 500mg', 'Vitamin C 500mg'] },
  { name: 'Nhà thuốc Phúc Lâm', address: '102 Phùng Hưng, Hoàn Kiếm', distance: '1,2 km', hours: 'Sắp đóng · đến 21:00', price: '41.000đ', color: 'amber', medicines: ['Paracetamol 500mg', 'Vitamin C 500mg'] },
  { name: 'Nhà thuốc Hồng Lan', address: '27 Lý Thường Kiệt, Hoàn Kiếm', distance: '1,8 km', hours: 'Đang mở · đến 23:00', price: '78.000đ', color: 'rose', medicines: ['Paracetamol 500mg', 'Amoxicillin 500mg'] },
]

const initialPrescription: PrescriptionMedicine[] = []

function createPrescriptionMedicine(): PrescriptionMedicine {
  return { id: crypto.randomUUID(), name: '', quantity: '', requiresPrescription: false }
}

function getPrescriptionResponse(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload) || !('medicines' in payload)) {
    return null
  }
  return parsePrescriptionMedicines(payload.medicines)
}

function getApiErrorMessage(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload) || !('error' in payload)) {
    return null
  }
  return typeof payload.error === 'string' ? payload.error : null
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi')
    .replace(/đ/g, 'd')
}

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
  const { data: session, isPending: sessionPending } = authClient.useSession()
  const accountId = session?.user.id
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('Gần nhất')
  const [reserved, setReserved] = useState<string | null>(null)
  const [prescription, setPrescription] = useState(initialPrescription)
  const [draftPrescription, setDraftPrescription] = useState(initialPrescription)
  const [isEditingPrescription, setIsEditingPrescription] = useState(false)
  const [prescriptionError, setPrescriptionError] = useState('')
  const [prescriptionLoadError, setPrescriptionLoadError] = useState('')
  const [prescriptionLoadAttempt, setPrescriptionLoadAttempt] = useState(0)
  const [prescriptionStatus, setPrescriptionStatus] = useState<'loading' | 'ready' | 'guest' | 'error'>('loading')
  const [isSavingPrescription, setIsSavingPrescription] = useState(false)
  const [prescriptionImage, setPrescriptionImage] = useState<{ file: File; previewUrl: string } | null>(null)
  const [prescriptionImageError, setPrescriptionImageError] = useState('')
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [isCameraOpen, setIsCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [cameraSupported, setCameraSupported] = useState(true)
  const cameraRequestIdRef = useRef(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!prescriptionImage) return
    return () => URL.revokeObjectURL(prescriptionImage.previewUrl)
  }, [prescriptionImage])

  useEffect(() => {
    if (!cameraStream) return
    const video = videoRef.current
    if (video) video.srcObject = cameraStream
    return () => {
      if (video) video.srcObject = null
      cameraStream.getTracks().forEach((track) => track.stop())
    }
  }, [cameraStream])

  useEffect(() => () => {
    cameraRequestIdRef.current += 1
  }, [])

  useEffect(() => {
    if (sessionPending) return

    setPrescription([])
    setDraftPrescription([])
    setIsEditingPrescription(false)
    setPrescriptionError('')
    setPrescriptionLoadError('')
    setPrescriptionImage(null)
    setIsCameraOpen(false)
    setCameraStream(null)

    if (!accountId) {
      setPrescriptionStatus('guest')
      return
    }

    const controller = new AbortController()
    setPrescriptionStatus('loading')

    const loadPrescription = async () => {
      try {
        const response = await fetch('/api/prescription', {
          cache: 'no-store',
          signal: controller.signal,
        })
        const payload: unknown = await response.json()
        if (!response.ok) {
          throw new Error(getApiErrorMessage(payload) ?? 'Không thể tải đơn thuốc. Vui lòng thử lại.')
        }

        const medicines = getPrescriptionResponse(payload)
        if (!medicines) throw new Error('Dữ liệu đơn thuốc không hợp lệ.')
        setPrescription(medicines)
        setPrescriptionStatus('ready')
      } catch (error) {
        if (controller.signal.aborted) return
        setPrescriptionLoadError(error instanceof Error ? error.message : 'Không thể tải đơn thuốc. Vui lòng thử lại.')
        setPrescriptionStatus('error')
      }
    }

    void loadPrescription()
    return () => controller.abort()
  }, [accountId, prescriptionLoadAttempt, sessionPending])

  const filteredPharmacies = useMemo(() => {
    const normalizedQuery = normalizeSearch(query.trim())
    return pharmacies
      .map((pharmacy) => {
        const missingMedicines = prescription.filter((medicine) =>
          !pharmacy.medicines.some((availableMedicine) =>
            normalizeSearch(availableMedicine) === normalizeSearch(medicine.name),
          ),
        )
        const availableCount = prescription.length - missingMedicines.length
        return {
          ...pharmacy,
          availableCount,
          stock: missingMedicines.length === 0
            ? `Đủ ${availableCount}/${prescription.length} thuốc`
            : missingMedicines.length === 1
              ? `Thiếu ${missingMedicines[0].name}`
              : `Thiếu ${missingMedicines.length} thuốc`,
        }
      })
      .filter((pharmacy) => pharmacy.availableCount > 0)
      .filter((pharmacy) =>
        normalizeSearch(`${pharmacy.name} ${pharmacy.medicines.join(' ')}`).includes(normalizedQuery),
      )
  }, [prescription, query])

  const startEditingPrescription = () => {
    setDraftPrescription(prescription.length
      ? prescription.map((medicine) => ({ ...medicine }))
      : [createPrescriptionMedicine()])
    setPrescriptionError('')
    setIsEditingPrescription(true)
  }

  const cancelEditingPrescription = () => {
    setIsEditingPrescription(false)
    setPrescriptionError('')
  }

  const savePrescription = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (draftPrescription.some((medicine) => !medicine.name.trim() || !medicine.quantity.trim())) {
      setPrescriptionError('Nhập tên thuốc và số lượng, hoặc xóa dòng chưa dùng.')
      return
    }

    if (!accountId) {
      setPrescriptionError('Đăng nhập để lưu đơn thuốc theo tài khoản.')
      return
    }

    const medicinesToSave = draftPrescription.map((medicine) => ({
      ...medicine,
      name: medicine.name.trim(),
      quantity: medicine.quantity.trim(),
    }))

    setIsSavingPrescription(true)
    setPrescriptionError('')
    try {
      const response = await fetch('/api/prescription', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ medicines: medicinesToSave }),
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        setPrescriptionError(getApiErrorMessage(payload) ?? 'Không thể lưu đơn thuốc. Vui lòng thử lại.')
        return
      }

      const savedMedicines = getPrescriptionResponse(payload)
      if (!savedMedicines) {
        setPrescriptionError('Không thể xác nhận đơn thuốc đã lưu. Vui lòng tải lại trang.')
        return
      }

      setPrescription(savedMedicines)
      setPrescriptionStatus('ready')
      setIsEditingPrescription(false)
    } catch {
      setPrescriptionError('Không thể kết nối để lưu đơn thuốc. Vui lòng thử lại.')
    } finally {
      setIsSavingPrescription(false)
    }
  }

  const handlePrescriptionImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const image = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!image) return

    if (!image.type.startsWith('image/')) {
      setPrescriptionImageError('Vui lòng chọn tệp hình ảnh.')
      return
    }

    setPrescriptionImage({ file: image, previewUrl: URL.createObjectURL(image) })
    setPrescriptionImageError('')
  }

  const openCamera = async () => {
    const requestId = ++cameraRequestIdRef.current
    setIsCameraOpen(true)
    setCameraError('')
    setCameraStream(null)

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraSupported(false)
      setCameraError('Trình duyệt không hỗ trợ camera. Hãy dùng Tải ảnh lên hoặc mở trang qua HTTPS.')
      return
    }

    setCameraSupported(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      })
      if (requestId !== cameraRequestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setCameraStream(stream)
    } catch (error) {
      if (requestId !== cameraRequestIdRef.current) return
      setCameraError(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Bạn cần cho phép truy cập camera trong trình duyệt để chụp ảnh.'
          : 'Không thể mở camera. Hãy kiểm tra thiết bị hoặc dùng Tải ảnh lên.',
      )
    }
  }

  const closeCamera = () => {
    cameraRequestIdRef.current += 1
    cameraStream?.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    setIsCameraOpen(false)
    setCameraError('')
  }

  const capturePrescriptionPhoto = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera chưa sẵn sàng. Vui lòng đợi rồi thử lại.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('Không thể chụp ảnh trên thiết bị này.')
      return
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Không thể tạo ảnh. Vui lòng thử lại.')
        return
      }

      const file = new File([blob], `don-thuoc-${Date.now()}.jpg`, { type: 'image/jpeg' })
      setPrescriptionImage({ file, previewUrl: URL.createObjectURL(file) })
      setPrescriptionImageError('')
      closeCamera()
    }, 'image/jpeg', 0.92)
  }

  return <>
    <header className="panel-heading"><div><p className="eyebrow">MEDLINK · CỘNG ĐỒNG SỨC KHỎE</p><h1>Tìm thuốc</h1></div><button className="emergency-button" onClick={onEmergency}><Siren size={15} /> Cấp cứu</button></header>
    <div className="panel-scroll">
      <label className="searchbox"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nhập tên thuốc" aria-label="Nhập tên thuốc" /><button aria-label="Bộ lọc"><Filter size={15} /></button></label>
      <div className="prescription-card">
        <div className="prescription-head">
          <span><FilePlus2 size={14} /> Thuốc từ đơn thuốc</span>
          {!isEditingPrescription && (
            <button
              type="button"
              className="prescription-edit-trigger"
              onClick={startEditingPrescription}
              disabled={prescriptionStatus === 'loading' || prescriptionStatus === 'error'}
              aria-label={prescription.length ? 'Chỉnh sửa thuốc trong đơn' : 'Thêm thuốc vào đơn'}
              title={prescription.length ? 'Chỉnh sửa thuốc trong đơn' : 'Thêm thuốc vào đơn'}
            >
              <Plus size={16} />
            </button>
          )}
        </div>
        <div className="prescription-image-actions">
          <button type="button" onClick={() => void openCamera()}>
            <Camera size={14} /> Chụp ảnh
          </button>
          <button type="button" onClick={() => uploadInputRef.current?.click()}>
            <ImagePlus size={14} /> Tải ảnh lên
          </button>
          <input
            ref={uploadInputRef}
            className="prescription-file-input"
            type="file"
            accept="image/*"
            onChange={handlePrescriptionImageChange}
            aria-label="Tải ảnh đơn thuốc lên"
          />
        </div>
        {prescriptionImageError && <p className="prescription-error" role="alert">{prescriptionImageError}</p>}
        {prescriptionImage && (
          <div className="prescription-image-preview" role="status">
            <img src={prescriptionImage.previewUrl} alt="Xem trước ảnh đơn thuốc" />
            <div>
              <strong>{prescriptionImage.file.name}</strong>
              <span>Đã chọn ảnh · vui lòng kiểm tra danh sách thuốc</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPrescriptionImage(null)
                setPrescriptionImageError('')
              }}
              aria-label="Xóa ảnh đơn thuốc"
            >
              <X size={14} />
            </button>
          </div>
        )}
        {prescriptionStatus === 'loading' ? (
          <p className="prescription-empty">Đang tải đơn thuốc của tài khoản...</p>
        ) : prescriptionStatus === 'error' ? (
          <div className="prescription-load-error">
            <p role="alert">{prescriptionLoadError}</p>
            <button type="button" onClick={() => setPrescriptionLoadAttempt((attempt) => attempt + 1)}>
              Thử tải lại
            </button>
          </div>
        ) : isEditingPrescription ? (
          <form className="prescription-editor" onSubmit={savePrescription}>
            {draftPrescription.map((medicine, index) => (
              <div className="prescription-edit-row" key={medicine.id}>
                <label className="prescription-edit-name">
                  <span>Tên thuốc</span>
                  <input
                    value={medicine.name}
                    disabled={isSavingPrescription}
                    onChange={(event) => setDraftPrescription((current) => current.map((item) =>
                      item.id === medicine.id ? { ...item, name: event.target.value } : item,
                    ))}
                    placeholder="Nhập tên thuốc"
                    aria-label={`Tên thuốc ${index + 1}`}
                  />
                </label>
                <label className="prescription-edit-quantity">
                  <span>Số lượng</span>
                  <input
                    value={medicine.quantity}
                    disabled={isSavingPrescription}
                    onChange={(event) => setDraftPrescription((current) => current.map((item) =>
                      item.id === medicine.id ? { ...item, quantity: event.target.value } : item,
                    ))}
                    placeholder="Ví dụ: 10 viên"
                    aria-label={`Số lượng thuốc ${index + 1}`}
                  />
                </label>
                <button
                  type="button"
                  className="prescription-remove"
                  disabled={isSavingPrescription}
                  onClick={() => setDraftPrescription((current) => current.filter((item) => item.id !== medicine.id))}
                  aria-label={`Xóa ${medicine.name || `thuốc ${index + 1}`}`}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            {draftPrescription.length === 0 && <p className="prescription-empty">Đơn thuốc chưa có thuốc.</p>}
            {prescriptionError && <p className="prescription-error" role="alert">{prescriptionError}</p>}
            <button
              type="button"
              className="prescription-add"
              disabled={isSavingPrescription}
              onClick={() => setDraftPrescription((current) => [...current, createPrescriptionMedicine()])}
            >
              <Plus size={13} /> Thêm thuốc
            </button>
            <div className="prescription-edit-actions">
              <button type="button" className="prescription-cancel" disabled={isSavingPrescription} onClick={cancelEditingPrescription}>Hủy</button>
              <button type="submit" className="prescription-save" disabled={isSavingPrescription}>
                {isSavingPrescription ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
            <p className="prescription-editor-note">Kiểm tra lại tên và số lượng trước khi lưu.</p>
          </form>
        ) : (
          <>
            {prescription.map((medicine) => (
              <div className="prescription-row" key={medicine.id}>
                <span>{medicine.name} {medicine.requiresPrescription && <em>Kê đơn</em>}</span>
                <span>{medicine.quantity}</span>
              </div>
            ))}
            {prescription.length === 0 ? (
              <p className="prescription-empty">
                Chưa có đơn thuốc. Chụp ảnh, tải ảnh lên hoặc nhấn + để thêm thuốc.
                {prescriptionStatus === 'guest' && ' Đăng nhập để lưu đơn theo tài khoản.'}
              </p>
            ) : (
              <p>Kiểm tra lại tên và số lượng, chỉ chia sẻ toa có thể bị đọc sai.</p>
            )}
          </>
        )}
      </div>
      {isCameraOpen && (
        <div className="camera-backdrop">
          <section className="camera-dialog" role="dialog" aria-modal="true" aria-labelledby="camera-dialog-title">
            <header>
              <h2 id="camera-dialog-title">Chụp ảnh đơn thuốc</h2>
              <button type="button" onClick={closeCamera} aria-label="Đóng camera">
                <X size={17} />
              </button>
            </header>
            <div className="camera-preview">
              {cameraStream ? (
                <video ref={videoRef} autoPlay playsInline muted />
              ) : cameraError ? (
                <div className="camera-error">
                  <Camera size={22} />
                  <p>{cameraError}</p>
                  {cameraSupported && <button type="button" onClick={() => void openCamera()}>Thử lại</button>}
                </div>
              ) : (
                <p className="camera-loading">Đang kết nối camera...</p>
              )}
            </div>
            <div className="camera-actions">
              <button type="button" className="prescription-cancel" onClick={closeCamera}>Hủy</button>
              <button
                type="button"
                className="prescription-save"
                disabled={!cameraStream}
                onClick={capturePrescriptionPhoto}
              >
                <Camera size={14} /> Chụp ảnh
              </button>
            </div>
          </section>
        </div>
      )}
      <div className="filter-row">{['Gần nhất', 'Giá thấp', 'Đang mở'].map((item) => <button key={item} className={filter === item ? 'filter-chip active' : 'filter-chip'} onClick={() => setFilter(item)}>{item}</button>)}</div>
      <div className="result-count">
        {prescriptionStatus === 'loading'
          ? 'Đang tải đơn thuốc...'
          : prescriptionStatus === 'error'
            ? 'Không thể tải đơn thuốc'
            : prescription.length
              ? `${filteredPharmacies.length} nhà thuốc có thuốc trong đơn`
              : 'Thêm thuốc vào đơn để tìm nhà thuốc phù hợp'}
      </div>
      <div className="pharmacy-list">{filteredPharmacies.map((pharmacy, index) => <article className={`pharmacy-card ${index === 0 ? 'selected' : ''}`} key={pharmacy.name}><div className="pharmacy-title"><div><h2>{pharmacy.name}</h2><p>{pharmacy.address}</p></div><span className="distance">{pharmacy.distance}</span></div><p className="open-hours">{pharmacy.hours}</p><div className="pharmacy-bottom"><span className={pharmacy.availableCount === prescription.length ? 'stock-ok' : 'stock-warning'}><Check size={13} /> {pharmacy.stock}</span><span className="price">~ {pharmacy.price}</span></div><p className="updated">Tồn kho cập nhật 5 phút trước</p><div className="card-actions"><button className="primary-action" onClick={() => setReserved(pharmacy.name)}>{reserved === pharmacy.name ? <><Check size={14} /> Đã gửi yêu cầu</> : 'Đặt giữ thuốc'}</button><button className="secondary-action" aria-label={`Chỉ đường đến ${pharmacy.name}`}><Navigation size={14} /> Chỉ đường</button><button className="save-action" aria-label={`Lưu ${pharmacy.name}`}><Bookmark size={15} /></button></div></article>)}</div>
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
