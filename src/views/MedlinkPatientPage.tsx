'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, Camera, Check, ChevronDown,
  CircleHelp, Clock3, Cross, FilePlus2, Filter, HeartPulse, ImagePlus, Map as MapIcon, MapPin,
  LogOut, MessageCircle, Navigation, Package, Plus, Search, Settings, ShieldCheck,
  Siren, Store, Trash2, Truck, UserRound, X,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import HealthChatbot from '@/components/HealthChatbot'
import { loadVietmap, vietmapStyleUrl } from '@/components/vietmap'
import type * as VietmapGL from '@vietmap/vietmap-gl-js/dist/vietmap-gl'
import type { Medicine, PrescriptionMedicine, RequestStatus, ShareRequest, User } from '@/types'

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

const MAX_PRECISE_LOCATION_ACCURACY_METERS = 250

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
  const [userLocationAccuracy, setUserLocationAccuracy] = useState<number | null>(null)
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

  const locateUser = useCallback(() => {
    setLocationError('')
    setUserLocationAccuracy(null)
    if (!window.isSecureContext) {
      setLocationError('Trình duyệt chỉ cho phép lấy vị trí trên HTTPS hoặc localhost.')
      return
    }
    if (!navigator.geolocation) {
      setLocationError('Trình duyệt không hỗ trợ xác định vị trí; bản đồ đang hiển thị nhà thuốc, không phải vị trí của bạn.')
      return
    }
    const map = mapInstance.current
    if (!map) {
      setLocationError('Bản đồ chưa tải xong; hãy thử định vị lại.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (mapInstance.current !== map) return
        if (coords.accuracy > MAX_PRECISE_LOCATION_ACCURACY_METERS) {
          setLocationError(`GPS chỉ ước tính vị trí với sai số ±${Math.round(coords.accuracy)} m; không thể xác nhận bạn đang ở cửa hàng được đánh dấu. Hãy bật GPS hoặc thử trên điện thoại.`)
          return
        }
        const maps = window.vietmapgl
        if (!maps) {
          setLocationError('Không thể tải công cụ bản đồ để đánh dấu vị trí.')
          return
        }
        const position: [number, number] = [coords.longitude, coords.latitude]
        map.flyTo({ center: position, zoom: 15 })
        locationMarker.current?.remove()
        const element = document.createElement('div')
        element.className = 'vietmap-map-marker vietmap-map-marker--user'
        element.setAttribute('aria-label', `Vị trí của bạn, sai số khoảng ${Math.round(coords.accuracy)} mét`)
        element.title = `Vị trí của bạn · sai số ±${Math.round(coords.accuracy)} m`
        locationMarker.current = new maps.Marker({ element, anchor: 'center' }).setLngLat(position).addTo(map)
        setUserLocationAccuracy(coords.accuracy)
      },
      (error) => {
        if (mapInstance.current !== map) return
        setLocationError(`${getGeolocationError(error)} Bản đồ đang hiển thị nhà thuốc, không phải vị trí của bạn.`)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }, [])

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
          center: [106, 16],
          zoom: 5,
        })
        mapInstance.current = map
        const handleMapError = (event: { error: Error }) => {
          if (!cancelled) setMapError(event.error.message)
        }
        map.style.on('error', handleMapError)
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
          } else if (points.length === 1) {
            map.setCenter([points[0].lng, points[0].lat])
            map.setZoom(13)
          }
          setMapReady(true)
          locateUser()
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
  }, [apiKey, emergency, locateUser, points])

  useEffect(() => {
    if (!mobileVisible || !mapReady || !mapInstance.current) return undefined
    const timer = window.setTimeout(() => {
      const map = mapInstance.current
      if (!map) return
      map.resize()
      if (userLocationAccuracy !== null) return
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
      } else if (points.length === 1) {
        map.setCenter([points[0].lng, points[0].lat])
        map.setZoom(13)
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [mapReady, mobileVisible, points, userLocationAccuracy])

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
          <div className="map-location"><MapPin size={15} /><span>{userLocationAccuracy === null ? `${points.length} cơ sở có vị trí` : `Vị trí của bạn · sai số ±${Math.round(userLocationAccuracy)} m`}</span></div>
          <button className="map-control" aria-label="Định vị tôi trên bản đồ" onClick={locateUser}><Navigation size={16} /></button>
        </div>
        <div className="map-legend"><span><i className="legend-dot pharmacy-dot" />{section === 'share' ? 'Cơ sở đối tác' : 'Nhà thuốc / cơ sở'}</span></div>
        {locationError && <p className="map-location-error" role="alert">{locationError}</p>}
      </>}
    </section>
  )
}

function normalizeMedicineName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function matchesMedicineName(left: string, right: string) {
  const a = normalizeMedicineName(left)
  const b = normalizeMedicineName(right)
  return a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))
}

function distanceBetween(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRadians = (degrees: number) => degrees * Math.PI / 180
  const dLat = toRadians(lat2 - lat1)
  const dLng = toRadians(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function getOpeningStatus(hours?: Record<string, string> | null, now = new Date()) {
  if (!hours) return { isOpen: null, label: 'Giờ hoạt động chưa cập nhật' }
  const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][now.getDay()]
  const range = hours[day] || hours[`${day}_sun`] || hours.mon_sun || hours.daily
  const match = typeof range === 'string' && /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(range)
  if (!match) return { isOpen: null, label: 'Giờ hoạt động chưa cập nhật' }
  const [, openHour, openMinute, closeHour, closeMinute] = match
  const open = Number(openHour) * 60 + Number(openMinute)
  const close = Number(closeHour) * 60 + Number(closeMinute)
  const current = now.getHours() * 60 + now.getMinutes()
  const isOpen = close > open ? current >= open && current < close : current >= open || current < close
  return {
    isOpen,
    label: isOpen ? `Đang mở · đến ${closeHour.padStart(2, '0')}:${closeMinute}` : `Đã đóng · mở ${openHour.padStart(2, '0')}:${openMinute}`,
  }
}

interface PharmacyOffer {
  id: string
  name: string
  address: string
  lat?: number
  lng?: number
  openingHours?: Record<string, string> | null
  medicines: Medicine[]
}

function SearchPanel({
  onEmergency,
  medicines,
  prescription,
  onSavePrescription,
  loading,
  error,
  onReservePharmacy,
}: {
  onEmergency: () => void
  medicines: Medicine[]
  prescription: PrescriptionMedicine[]
  onSavePrescription: (medicines: PrescriptionMedicine[]) => Promise<void>
  loading: boolean
  error: string | null
  onReservePharmacy: (pharmacyId: string, items: Array<{ medicineId: string; quantity: number; unit: string }>) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'nearest' | 'price' | 'open'>('nearest')
  const [editingPrescription, setEditingPrescription] = useState(false)
  const [draftPrescription, setDraftPrescription] = useState<PrescriptionMedicine[]>([])
  const [selectedPrescriptionImage, setSelectedPrescriptionImage] = useState<File | null>(null)
  const [prescriptionOcrStatus, setPrescriptionOcrStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [prescriptionOcrText, setPrescriptionOcrText] = useState('')
  const [recognizingPrescription, setRecognizingPrescription] = useState(false)
  const [savingPrescription, setSavingPrescription] = useState(false)
  const uploadInputRef = useRef<HTMLInputElement | null>(null)
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null)
  const cameraStreamRef = useRef<MediaStream | null>(null)
  const cameraRequestIdRef = useRef(0)
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraLoading, setCameraLoading] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [submittingPharmacy, setSubmittingPharmacy] = useState<string | null>(null)
  const [reservedPharmacies, setReservedPharmacies] = useState<string[]>([])
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [locationMessage, setLocationMessage] = useState('')

  const pharmacies = useMemo(() => {
    const searchTerm = normalizeMedicineName(query.trim())
    const groups = new Map<string, PharmacyOffer>()
    for (const medicine of medicines) {
      if (medicine.owner_role === 'patient' || medicine.quantity <= 0) continue
      const pharmacyId = medicine.pharmacy_id || medicine.id
      const group = groups.get(pharmacyId) || {
        id: pharmacyId,
        name: medicine.pharmacy_name || medicine.hospital || medicine.owner_name || 'Nhà thuốc đối tác',
        address: medicine.owner_address || '',
        lat: medicine.lat == null ? undefined : Number(medicine.lat),
        lng: medicine.lng == null ? undefined : Number(medicine.lng),
        openingHours: medicine.opening_hours,
        medicines: [],
      }
      group.medicines.push(medicine)
      groups.set(pharmacyId, group)
    }

    return Array.from(groups.values()).map((pharmacy) => {
      const matches = prescription.map((item) => {
        const medicine = pharmacy.medicines.find((candidate) => matchesMedicineName(candidate.name, item.name))
        return { item, medicine }
      })
      const required = prescription.length > 0 ? matches : []
      const visibleMedicines = pharmacy.medicines.filter((medicine) =>
        !searchTerm || normalizeMedicineName(medicine.name).includes(searchTerm),
      )
      const hasMatchingUnit = (item: PrescriptionMedicine, medicine?: Medicine) =>
        Boolean(medicine?.base_unit && normalizeMedicineName(medicine.base_unit) === normalizeMedicineName(item.unit))
      const reservable = required.filter(({ item, medicine }) =>
        medicine && hasMatchingUnit(item, medicine) && medicine.quantity >= item.quantity,
      )
      const totalPrice = required.length > 0 && required.every(({ item, medicine }) =>
        hasMatchingUnit(item, medicine) && medicine?.unit_price_vnd != null,
      )
        ? required.reduce((sum, { item, medicine }) => sum + item.quantity * (medicine?.unit_price_vnd ?? 0), 0)
        : required.length === 0
          ? visibleMedicines.reduce<number | null>((lowest, medicine) =>
            medicine.unit_price_vnd == null
              ? lowest
              : lowest === null ? medicine.unit_price_vnd : Math.min(lowest, medicine.unit_price_vnd), null)
          : null
      const opening = getOpeningStatus(pharmacy.openingHours)
      const distance = userLocation && pharmacy.lat != null && pharmacy.lng != null
        ? distanceBetween(userLocation.lat, userLocation.lng, pharmacy.lat, pharmacy.lng)
        : null
      return { ...pharmacy, matches, required, reservable, totalPrice, opening, distance, visibleMedicines }
    }).filter((pharmacy) => !searchTerm
      || pharmacy.visibleMedicines.length > 0
      || pharmacy.matches.some(({ item, medicine }) =>
        Boolean(medicine) && normalizeMedicineName(item.name).includes(searchTerm),
      ))
  }, [medicines, prescription, query, userLocation])

  const sortedPharmacies = useMemo(() => {
    const visible = sort === 'open' ? pharmacies.filter((pharmacy) => pharmacy.opening.isOpen) : pharmacies
    return [...visible].sort((a, b) => {
      if (sort === 'price') {
        const priceA = a.totalPrice ?? Number.POSITIVE_INFINITY
        const priceB = b.totalPrice ?? Number.POSITIVE_INFINITY
        if (priceA !== priceB) return priceA - priceB
      }
      if (sort === 'nearest' && a.distance !== null && b.distance !== null && a.distance !== b.distance) {
        return a.distance - b.distance
      }
      return a.name.localeCompare(b.name, 'vi')
    })
  }, [pharmacies, sort])

  const editPrescription = (addMedicine = false) => {
    const savedMedicines = prescription.map((item) => ({ ...item }))
    setDraftPrescription(prescription.length
      ? addMedicine
        ? [...savedMedicines, { name: '', quantity: 1, unit: 'viên', prescriptionRequired: false }]
        : savedMedicines
      : [{ name: '', quantity: 1, unit: 'viên', prescriptionRequired: true }])
    setEditingPrescription(true)
    setRequestError(null)
  }

  const recognizePrescriptionImage = async (image: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) {
      setRequestError('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.')
      return
    }
    if (image.size > 10 * 1024 * 1024) {
      setRequestError('Ảnh đơn thuốc phải nhỏ hơn 10 MB.')
      return
    }
    if (recognizingPrescription) return

    setRequestError(null)
    setSelectedPrescriptionImage(image)
    setPrescriptionOcrText('')
    setPrescriptionOcrStatus('loading')
    setRecognizingPrescription(true)
    try {
      const result = await api.prescription.recognize(image)
      setPrescriptionOcrText(result.rawText)
      setDraftPrescription(result.items.length
        ? result.items
        : [{ name: '', quantity: 1, unit: 'viên', prescriptionRequired: true }])
      setEditingPrescription(true)
      setPrescriptionOcrStatus('success')
      setRequestError(result.items.length
        ? null
        : 'Chưa tìm thấy tên thuốc rõ ràng. Hãy xem phần văn bản nhận dạng và nhập thuốc thủ công.')
    } catch (failure) {
      setPrescriptionOcrStatus('error')
      setRequestError(getErrorMessage(failure))
    } finally {
      setRecognizingPrescription(false)
    }
  }

  const handlePrescriptionImage = (event: ChangeEvent<HTMLInputElement>) => {
    const image = event.target.files?.[0]
    event.target.value = ''
    if (image) void recognizePrescriptionImage(image)
  }

  const closeCamera = () => {
    cameraRequestIdRef.current += 1
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
    cameraStreamRef.current = null
    setCameraStream(null)
    setCameraOpen(false)
    setCameraLoading(false)
  }

  const openCamera = async () => {
    const requestId = cameraRequestIdRef.current + 1
    cameraRequestIdRef.current = requestId
    setCameraError('')
    setCameraOpen(true)
    setCameraLoading(true)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Trình duyệt không hỗ trợ camera. Hãy dùng HTTPS hoặc localhost và thử lại.')
      setCameraLoading(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      })
      if (cameraRequestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      cameraStreamRef.current = stream
      setCameraStream(stream)
    } catch (failure) {
      if (cameraRequestIdRef.current !== requestId) return
      const name = failure instanceof DOMException ? failure.name : ''
      setCameraError(name === 'NotAllowedError'
        ? 'Bạn cần cấp quyền truy cập camera cho trang web.'
        : name === 'NotFoundError'
          ? 'Không tìm thấy camera trên thiết bị này.'
          : name === 'NotReadableError'
            ? 'Camera đang được ứng dụng khác sử dụng.'
            : getErrorMessage(failure))
    } finally {
      if (cameraRequestIdRef.current === requestId) setCameraLoading(false)
    }
  }

  useEffect(() => () => {
    cameraRequestIdRef.current += 1
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => {
    if (!cameraOpen || !cameraStream || !cameraVideoRef.current) return
    const video = cameraVideoRef.current
    video.srcObject = cameraStream
    void video.play().catch(() => {
      setCameraError('Không thể phát video từ camera. Hãy kiểm tra quyền truy cập camera.')
    })
    return () => { video.srcObject = null }
  }, [cameraOpen, cameraStream])

  const capturePrescriptionImage = () => {
    const video = cameraVideoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera chưa sẵn sàng. Hãy đợi hình ảnh xuất hiện rồi chụp.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('Không thể xử lý ảnh chụp trên thiết bị này.')
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Không thể tạo ảnh. Vui lòng thử chụp lại.')
        return
      }
      closeCamera()
      void recognizePrescriptionImage(new File([blob], `don-thuoc-${Date.now()}.jpg`, { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.9)
  }

  const savePrescription = async () => {
    if (draftPrescription.some((item) =>
      !item.name.trim()
      || !item.unit.trim()
      || !Number.isSafeInteger(item.quantity)
      || item.quantity < 1
      || item.quantity > 10000,
    )) {
      setRequestError('Hãy nhập đầy đủ tên thuốc, số lượng và đơn vị trước khi lưu.')
      return
    }
    setSavingPrescription(true)
    setRequestError(null)
    try {
      await onSavePrescription(draftPrescription.filter((item) => item.name.trim()))
      setReservedPharmacies([])
      setEditingPrescription(false)
    } catch (failure) {
      setRequestError(getErrorMessage(failure))
    } finally {
      setSavingPrescription(false)
    }
  }

  const removeSavedPrescription = async (index: number) => {
    setSavingPrescription(true)
    setRequestError(null)
    try {
      await onSavePrescription(prescription.filter((_, itemIndex) => itemIndex !== index))
      setReservedPharmacies([])
    } catch (failure) {
      setRequestError(getErrorMessage(failure))
    } finally {
      setSavingPrescription(false)
    }
  }

  const requestLocation = () => {
    setSort('nearest')
    setLocationMessage('')
    if (!navigator.geolocation) {
      setLocationMessage('Trình duyệt không hỗ trợ xác định vị trí.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setUserLocation({ lat: coords.latitude, lng: coords.longitude }),
      () => setLocationMessage('Chưa lấy được vị trí; kết quả sẽ sắp xếp theo tên nhà thuốc.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }

  const reservePharmacy = async (pharmacy: typeof pharmacies[number]) => {
    const items = pharmacy.reservable.flatMap(({ item, medicine }) =>
      medicine ? [{ medicineId: medicine.id, quantity: item.quantity, unit: item.unit }] : [],
    )
    if (!items.length) return
    setSubmittingPharmacy(pharmacy.id)
    setRequestError(null)
    try {
      await onReservePharmacy(pharmacy.id, items)
      setReservedPharmacies((current) => [...current, pharmacy.id])
    } catch (failure) {
      setRequestError(getErrorMessage(failure))
    } finally {
      setSubmittingPharmacy(null)
    }
  }

  return <>
    <header className="panel-heading"><div><p className="eyebrow">MEDLINK · CỘNG ĐỒNG SỨC KHỎE</p><h1>Tìm thuốc</h1></div><button className="emergency-button" onClick={onEmergency}><Siren size={15} /> Cấp cứu</button></header>
    <div className="panel-scroll">
      <label className="searchbox"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nhập tên thuốc" aria-label="Nhập tên thuốc" /><button type="button" aria-label="Chỉ xem nhà thuốc đang mở" title="Chỉ xem nhà thuốc đang mở" onClick={() => setSort((current) => current === 'open' ? 'nearest' : 'open')}><Filter size={16} /></button></label>
      <section className="prescription-card" aria-label="Thuốc từ đơn thuốc">
        <div className="prescription-head">
          <span><FilePlus2 size={15} /> Thuốc từ đơn thuốc</span>
          <button
            type="button"
            className="prescription-add-button"
            aria-label={editingPrescription ? 'Đóng trình sửa đơn thuốc' : 'Thêm thuốc vào đơn'}
            onClick={editingPrescription
              ? () => setEditingPrescription(false)
              : () => editPrescription(prescription.length > 0)}
          >{editingPrescription ? <X size={17} /> : <Plus size={18} />}</button>
        </div>
        <input ref={uploadInputRef} className="prescription-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePrescriptionImage} aria-label="Tải ảnh đơn thuốc lên" />
        <div className="prescription-image-actions">
          <button type="button" disabled={recognizingPrescription} onClick={() => void openCamera()}><Camera size={15} /> Chụp ảnh</button>
          <button type="button" disabled={recognizingPrescription} onClick={() => uploadInputRef.current?.click()}><ImagePlus size={15} /> Tải ảnh lên</button>
        </div>
        {selectedPrescriptionImage && <p className="prescription-image-selected">
          {selectedPrescriptionImage.name} · {prescriptionOcrStatus === 'loading'
            ? 'Đang nhận dạng ảnh…'
            : prescriptionOcrStatus === 'success'
              ? 'Đã nhận dạng; vui lòng kiểm tra kết quả.'
              : prescriptionOcrStatus === 'error'
                ? 'Nhận dạng chưa thành công.'
                : 'Đã chọn ảnh.'}
        </p>}
        {prescriptionOcrText && <details className="prescription-ocr-text">
          <summary>Văn bản đọc được từ ảnh</summary>
          <pre>{prescriptionOcrText}</pre>
        </details>}
        {editingPrescription ? <div className="prescription-editor">
          <p className="prescription-ocr-warning">Hãy kiểm tra tên thuốc, số lượng và đơn vị trước khi lưu. OCR có thể nhầm; số lượng không đọc rõ được mặc định là 1.</p>
          {draftPrescription.map((item, index) => <div className="prescription-edit-row" key={`prescription-${index}`}>
            <label>Tên thuốc<input value={item.name} maxLength={120} onChange={(event) => setDraftPrescription((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))} placeholder="Ví dụ: Paracetamol 500 mg" /></label>
            <div className="prescription-edit-quantity">
              <label>Số lượng<input type="number" min="1" max="10000" value={item.quantity} onChange={(event) => setDraftPrescription((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: Number(event.target.value) } : row))} /></label>
              <label>Đơn vị<input value={item.unit} maxLength={24} onChange={(event) => setDraftPrescription((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, unit: event.target.value } : row))} /></label>
              <button type="button" className="remove-prescription" aria-label={`Xóa ${item.name || 'thuốc'}`} onClick={() => setDraftPrescription((current) => current.filter((_, rowIndex) => rowIndex !== index))}><X size={14} /></button>
            </div>
            <label className="prescription-required"><input type="checkbox" checked={item.prescriptionRequired} onChange={(event) => setDraftPrescription((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, prescriptionRequired: event.target.checked } : row))} /> Thuốc kê đơn</label>
          </div>)}
          <div className="prescription-editor-actions">
            <button type="button" className="secondary-action" disabled={draftPrescription.length >= 30} onClick={() => setDraftPrescription((current) => [...current, { name: '', quantity: 1, unit: 'viên', prescriptionRequired: false }])}><Plus size={13} /> Thêm thuốc</button>
            <button type="button" className="primary-action" disabled={savingPrescription || recognizingPrescription} onClick={() => void savePrescription()}>{savingPrescription ? 'Đang lưu…' : recognizingPrescription ? 'Đang nhận dạng…' : 'Lưu danh sách'}</button>
          </div>
        </div> : prescription.length ? prescription.map((item, index) => <div className="prescription-row" key={`${item.name}-${index}`}>
          <span>{item.name} {item.prescriptionRequired && <em>Kê đơn</em>}</span>
          <span>{item.quantity} {item.unit}</span>
          <button
            type="button"
            className="remove-saved-prescription"
            aria-label={`Xóa ${item.name} khỏi danh sách`}
            title={`Xóa ${item.name}`}
            disabled={savingPrescription}
            onClick={() => void removeSavedPrescription(index)}
          ><Trash2 size={13} /></button>
        </div>) : <p>Chưa có đơn thuốc. Tải ảnh để nhận dạng hoặc nhấn + để nhập thuốc. Danh sách chỉ được lưu sau khi bạn xác nhận.</p>}
        {!editingPrescription && prescription.length > 0 && <p>Kiểm tra lại tên và số lượng. Danh sách do bạn nhập, chưa được xác minh từ đơn thuốc.</p>}
      </section>
      {cameraOpen && <div className="prescription-camera-backdrop" role="presentation" onClick={closeCamera}>
        <section className="prescription-camera-dialog" role="dialog" aria-modal="true" aria-labelledby="prescription-camera-title" onClick={(event) => event.stopPropagation()}>
          <div className="prescription-camera-heading">
            <h2 id="prescription-camera-title">Chụp ảnh đơn thuốc</h2>
            <button type="button" aria-label="Đóng camera" onClick={closeCamera}><X size={18} /></button>
          </div>
          {cameraStream
            ? <video ref={cameraVideoRef} className="prescription-camera-video" autoPlay muted playsInline />
            : <div className="prescription-camera-placeholder">{cameraLoading ? 'Đang kết nối camera…' : <Camera size={24} />}</div>}
          {cameraError && <p className="prescription-camera-error" role="alert">{cameraError}</p>}
          <div className="prescription-camera-actions">
            <button type="button" className="secondary-action" onClick={closeCamera}>Hủy</button>
            <button type="button" className="primary-action" disabled={!cameraStream || cameraLoading} onClick={capturePrescriptionImage}><Camera size={15} /> Chụp ảnh</button>
          </div>
        </section>
      </div>}
      <div className="filter-row">
        <button type="button" className={sort === 'nearest' ? 'filter-chip active' : 'filter-chip'} onClick={requestLocation}>Gần nhất</button>
        <button type="button" className={sort === 'price' ? 'filter-chip active' : 'filter-chip'} onClick={() => setSort('price')}>Giá thấp</button>
        <button type="button" className={sort === 'open' ? 'filter-chip active' : 'filter-chip'} onClick={() => setSort((current) => current === 'open' ? 'nearest' : 'open')}>Đang mở</button>
      </div>
      {requestError && <p className="api-error" role="alert">{requestError}</p>}
      {error && <p className="api-error" role="alert">{error}</p>}
      {locationMessage && <p className="location-message">{locationMessage}</p>}
      <div className="result-count">{loading ? 'Đang tìm nhà thuốc…' : prescription.length ? `${sortedPharmacies.length} nhà thuốc có thuốc trong đơn` : `${sortedPharmacies.length} nhà thuốc có thuốc sẵn`}</div>
      {!loading && !error && sortedPharmacies.length === 0 && <p className="empty-results">{sort === 'open' ? 'Không có nhà thuốc nào được xác nhận đang mở.' : query ? 'Không tìm thấy nhà thuốc có thuốc phù hợp.' : 'Chưa có nhà thuốc nào có mặt hàng phù hợp.'}</p>}
      <div className="pharmacy-list">{sortedPharmacies.map((pharmacy, index) => {
        const complete = pharmacy.required.length > 0
          && pharmacy.matches.length === pharmacy.required.length
          && pharmacy.reservable.length === pharmacy.required.length
        const formattedPrice = pharmacy.totalPrice === null
          ? null
          : pharmacy.required.length > 0
            ? `~ ${new Intl.NumberFormat('vi-VN').format(pharmacy.totalPrice)}đ`
            : `Từ ${new Intl.NumberFormat('vi-VN').format(pharmacy.totalPrice)}đ/đơn vị`
        const distanceLabel = pharmacy.distance === null
          ? 'Bật vị trí để xem khoảng cách'
          : pharmacy.distance < 1000
            ? `${Math.round(pharmacy.distance)} m`
            : `${(pharmacy.distance / 1000).toFixed(1)} km`
        const reserveItems = pharmacy.reservable.flatMap(({ item, medicine }) =>
          medicine ? [{ medicineId: medicine.id, quantity: item.quantity, unit: item.unit }] : [],
        )
        return <article className={`pharmacy-card ${index === 0 ? 'selected' : ''}`} key={pharmacy.id}>
          <div className="pharmacy-title"><div><h2>{pharmacy.name}</h2><p>{pharmacy.address || 'Địa chỉ chưa cập nhật'}</p></div><span className="distance">{distanceLabel}</span></div>
          <p className={`open-hours ${pharmacy.opening.isOpen === false ? 'closed' : ''}`}>{pharmacy.opening.label}</p>
          {pharmacy.required.length > 0 ? <div className="pharmacy-coverage">
            {complete ? <Check size={14} /> : <Package size={13} />}
            <span>{complete ? `Đủ ${pharmacy.reservable.length}/${pharmacy.required.length} thuốc` : `Có ${pharmacy.reservable.length}/${pharmacy.required.length} thuốc phù hợp`}</span>
          </div> :           <div className="pharmacy-stock-list">{pharmacy.visibleMedicines.slice(0, 3).map((medicine) => <span key={medicine.id}>{medicine.name} · Còn {medicine.quantity} {medicine.base_unit || ''}</span>)}</div>}
          {pharmacy.required.length > 0 && pharmacy.matches.length > 0 && <div className="matched-medicine-list">{pharmacy.matches.map(({ item, medicine }, matchIndex) => {
            const unitMatches = Boolean(medicine?.base_unit && normalizeMedicineName(medicine.base_unit) === normalizeMedicineName(item.unit))
            const available = Boolean(medicine && unitMatches && medicine.quantity >= item.quantity)
            return <span key={`${item.name}-${matchIndex}`} className={available ? 'match-available' : 'match-unavailable'}>{available ? <Check size={12} /> : <X size={12} />}{item.name}{!medicine ? ' · Chưa có hàng' : !unitMatches ? ` · Đơn vị kho: ${medicine.base_unit || 'chưa cập nhật'}` : medicine.quantity < item.quantity ? ' · Không đủ số lượng' : ''}</span>
          })}</div>}
          <div className="pharmacy-bottom"><span className="stock-ok"><Check size={13} /> {formattedPrice ? pharmacy.required.length > 0 ? 'Giá theo đơn' : 'Giá thấp nhất' : 'Giá chưa cập nhật'}</span><span className="price">{formattedPrice || 'Liên hệ nhà thuốc'}</span></div>
          <p className="updated">{pharmacy.medicines[0]?.stock_updated_at ? `Tồn kho cập nhật ${new Date(pharmacy.medicines[0].stock_updated_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : 'Tồn kho chưa có thời gian cập nhật'}</p>
          <div className="card-actions">
            <button className="primary-action" disabled={!reserveItems.length || !complete || submittingPharmacy === pharmacy.id || reservedPharmacies.includes(pharmacy.id)} onClick={() => void reservePharmacy(pharmacy)}>
              {reservedPharmacies.includes(pharmacy.id) ? <><Check size={14} /> Đã gửi yêu cầu</> : submittingPharmacy === pharmacy.id ? 'Đang gửi…' : 'Đặt giữ thuốc'}
            </button>
            {pharmacy.lat != null && pharmacy.lng != null && <a className="secondary-action" href={`https://www.google.com/maps/dir/?api=1&destination=${pharmacy.lat},${pharmacy.lng}`} target="_blank" rel="noreferrer"><Navigation size={14} /> Chỉ đường</a>}
          </div>
        </article>
      })}</div>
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
  onRequest: (medicineId: string) => Promise<void>
  onDonate: (payload: { name: string; quantity: number; expiry: string; notes: string }) => Promise<void>
  requests: ShareRequest[]
  userId: string
  onUpdateRequest: (requestId: string, status: RequestStatus) => Promise<void>
}) {
  const [tab, setTab] = useState<'find' | 'give'>('find')
  const [query, setQuery] = useState('')
  const [requested, setRequested] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [updatingRequest, setUpdatingRequest] = useState<string | null>(null)
  const [donation, setDonation] = useState({ name: '', quantity: '1', expiry: '', notes: '', safetyConfirmed: false })
  const [formError, setFormError] = useState<string | null>(null)
  const donations = useMemo(() => medicines.filter((medicine) =>
    medicine.owner_role === 'patient'
    && medicine.owner_id !== userId
    && `${medicine.name} ${medicine.form || ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [medicines, query, userId])
  const myRequests = requests.filter((request) => request.requester_id === userId)
  const incomingRequests = requests.filter((request) => request.owner_id === userId && request.requester_id !== userId)

  const updateRequest = async (requestId: string, status: RequestStatus) => {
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

  const requestDonation = async (medicineId: string) => {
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
  status: 'loading' | 'ready' | 'inaccurate' | 'unavailable'
  latitude?: number
  longitude?: number
  accuracy?: number
  address?: string
  addressStatus?: 'loading' | 'ready' | 'unavailable'
  addressError?: string
  error?: string
}

function getGeolocationError(error: unknown) {
  if (!window.isSecureContext) {
    return 'Trình duyệt chỉ cho phép lấy vị trí trên HTTPS hoặc localhost.'
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    if (error.code === 1) return 'Bạn đã chặn quyền vị trí. Hãy bật quyền Vị trí cho trang này trong cài đặt trình duyệt.'
    if (error.code === 2) return 'Thiết bị chưa xác định được vị trí. Hãy bật GPS hoặc kiểm tra kết nối mạng.'
    if (error.code === 3) return 'Yêu cầu vị trí quá thời gian. Hãy thử lại hoặc bật GPS.'
  }
  return error instanceof Error ? error.message : 'Không thể lấy vị trí từ trình duyệt.'
}

function getBrowserPosition() {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    if (!window.isSecureContext) {
      reject(new Error('Trình duyệt chỉ cho phép lấy vị trí trên HTTPS hoặc localhost.'))
      return
    }
    if (!navigator.geolocation) {
      reject(new Error('Trình duyệt hoặc thiết bị không hỗ trợ xác định vị trí.'))
      return
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 60000,
    })
  })
}

function EmergencyPanel({ onClose }: { onClose: () => void }) {
  const [stage, setStage] = useState<'home' | 'contacts' | 'firstaid' | 'triage'>('home')
  const [location, setLocation] = useState<CurrentLocation>({ status: 'loading' })
  const [manualAddress, setManualAddress] = useState('')
  const locationRequestId = useRef(0)
  const [holding, setHolding] = useState(false)
  const holdTimer = useRef<number | null>(null)
  const emergencyNumber = core.region.emergency_numbers[0].number

  const requestLocation = useCallback(async () => {
    const requestId = ++locationRequestId.current
    setLocation({ status: 'loading' })
    try {
      const { coords } = await getBrowserPosition()
      const position = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
      }
      if (coords.accuracy > MAX_PRECISE_LOCATION_ACCURACY_METERS) {
        setLocation({
          status: 'inaccurate',
          accuracy: coords.accuracy,
          error: `GPS chỉ ước tính vị trí với sai số ±${Math.round(coords.accuracy)} m; địa chỉ gần đó có thể không phải vị trí của bạn. Hãy bật GPS hoặc thử trên điện thoại.`,
        })
        return
      }
      setLocation({ status: 'ready', ...position, addressStatus: 'loading' })
      try {
        const result = await api.maps.reverseGeocode({ lat: coords.latitude, lng: coords.longitude })
        if (requestId === locationRequestId.current) {
          setLocation({ status: 'ready', ...position, address: result.address || undefined, addressStatus: result.address ? 'ready' : 'unavailable' })
        }
      } catch (error: unknown) {
        if (requestId === locationRequestId.current) {
          setLocation({ status: 'ready', ...position, addressStatus: 'unavailable', addressError: getErrorMessage(error) })
        }
      }
    } catch (error: unknown) {
      if (requestId === locationRequestId.current) {
        setLocation({ status: 'unavailable', error: getGeolocationError(error) })
      }
    }
  }, [])

  useEffect(() => {
    void requestLocation()
  }, [requestLocation])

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
          <div className="location-card-heading"><MapPin size={19} /><div><h2>Vị trí hiện tại</h2><span className={`location-status ${location.status === 'inaccurate' ? 'unavailable' : location.status}`}>{location.status === 'ready' ? `Đã xác định · sai số ±${Math.round(location.accuracy ?? 0)} m` : location.status === 'loading' ? 'Đang lấy vị trí GPS' : location.status === 'inaccurate' ? `GPS chưa đủ chính xác · sai số ±${Math.round(location.accuracy ?? 0)} m` : 'Không lấy được vị trí GPS'}</span></div></div>
          {location.status === 'ready' ? <><strong className="location-address">{location.address || (location.addressStatus === 'loading' ? 'Đang tìm địa chỉ…' : 'Chưa tìm được địa chỉ đường phố')}</strong><strong className="location-coordinates">{locationText}</strong><p className="location-address-note">{location.addressStatus === 'unavailable' ? `${location.addressError || 'Không thể tìm địa chỉ từ tọa độ.'} Vẫn có thể đọc tọa độ GPS này cho tổng đài viên.` : 'Địa chỉ được ước tính từ GPS; hãy xác nhận lại vị trí thực tế.'}</p></> : location.status === 'unavailable' || location.status === 'inaccurate' ? <><p className="location-address-note">{location.error}</p><label className="manual-location">Hoặc nhập địa chỉ để đọc cho tổng đài<input value={manualAddress} onChange={(event) => setManualAddress(event.target.value)} placeholder="Số nhà, đường, phường/xã" /></label></> : <p className="location-address-note">Hãy cho phép truy cập vị trí để lấy tọa độ và sai số GPS.</p>}
          <button type="button" className="location-retry" onClick={() => void requestLocation()} disabled={location.status === 'loading'}>{location.status === 'loading' ? 'Đang xác định…' : 'Lấy lại vị trí'}</button>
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
  const [prescription, setPrescription] = useState<PrescriptionMedicine[]>([])
  const [requests, setRequests] = useState<ShareRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([api.medicines.list('network'), api.requests.list(), api.prescription.get()])
      .then(([items, patientRequests, savedPrescription]) => {
        if (active) {
          setMedicines(items)
          setRequests(patientRequests)
          setPrescription(savedPrescription.medicines)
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

  const requestMedicine = async (medicineId: string) => {
    const request = await api.requests.create({ medicineId, quantity: 1 })
    setRequests((current) => [request, ...current])
  }

  const savePrescription = async (items: PrescriptionMedicine[]) => {
    const saved = await api.prescription.save(items)
    setPrescription(saved.medicines)
  }

  const reservePharmacy = async (
    pharmacyId: string,
    items: Array<{ medicineId: string; quantity: number; unit: string }>,
  ) => {
    const created = await api.requests.createGroup({ pharmacyId, items })
    setRequests((current) => [...created, ...current])
  }

  const updateRequest = async (requestId: string, status: RequestStatus) => {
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
      <main className="medlink-shell"><aside className="rail"><button className="brand-mark" aria-label="MedLink trang chủ" onClick={() => {setSection('search'); setEmergency(false)}}><Plus size={22} /></button><nav className="rail-nav" aria-label="Điều hướng chính">{navItems.map(({id,label,icon:Icon}) => <button key={id} title={label} aria-label={label} className={`rail-item ${section === id && !emergency ? 'active' : ''}`} onClick={() => {setSection(id); setEmergency(false)}}><Icon size={18} /><span className="rail-label">{label}</span></button>)}<span className="rail-divider" /><button title="Cấp cứu" aria-label="Cấp cứu" className={`rail-item emergency-rail ${emergency ? 'active' : ''}`} onClick={() => setEmergency(true)}><Siren size={18} /><span className="rail-label">Cấp cứu</span></button></nav><div className="rail-bottom"><button className="rail-item" title="Trợ giúp" aria-label="Trợ giúp"><CircleHelp size={18} /><span className="rail-label">Trợ giúp</span></button><UserAccountMenu user={user} onLogout={onLogout} /></div></aside><section className={`side-panel ${mobileMap ? 'mobile-map-open' : ''}`}>{emergency ? <EmergencyPanel onClose={() => setEmergency(false)} /> : section === 'search' ? <SearchPanel onEmergency={() => setEmergency(true)} medicines={medicines.filter((medicine) => medicine.owner_role !== 'patient' && medicine.quantity > 0)} prescription={prescription} onSavePrescription={savePrescription} loading={loading} error={loadError} onReservePharmacy={reservePharmacy} /> : <SharePanel medicines={medicines.filter((medicine) => medicine.quantity > 0)} loading={loading} error={loadError} onRequest={requestMedicine} onDonate={donateMedicine} requests={requests} userId={user.id} onUpdateRequest={updateRequest} />}</section><MapCanvas section={section} emergency={emergency} medicines={medicines} mobileVisible={mobileMap} /><button className="mobile-map-toggle" onClick={() => setMobileMap(!mobileMap)}>{mobileMap ? <><ArrowLeft size={15} /> Danh sách</> : <><MapIcon size={15} /> Bản đồ</>}</button></main>
      <HealthChatbot audience="patient" />
    </>
  )
}
