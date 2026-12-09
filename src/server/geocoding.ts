import { HttpError } from '@/server/http';

interface Coordinates {
  lat: number;
  lng: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function geocodeAddress(address: string, placeLabel: string): Promise<Coordinates> {
  const apiKey = process.env.VIETMAP_API_KEY?.trim();
  if (!apiKey) {
    throw new HttpError(503, `Chưa cấu hình VIETMAP_API_KEY để xác định vị trí ${placeLabel}.`);
  }

  const searchUrl = new URL('https://maps.vietmap.vn/api/search/v4');
  searchUrl.searchParams.set('apikey', apiKey);
  searchUrl.searchParams.set('text', address);
  searchUrl.searchParams.set('display_type', '5');

  let searchResponse: Response;
  try {
    searchResponse = await fetch(searchUrl, { cache: 'no-store' });
  } catch {
    throw new HttpError(502, `Không thể kết nối Vietmap để xác định vị trí ${placeLabel}.`);
  }
  if (!searchResponse.ok) {
    throw new HttpError(502, `Vietmap Geocode trả về lỗi HTTP ${searchResponse.status}.`);
  }

  let candidates: unknown;
  try {
    candidates = await searchResponse.json();
  } catch {
    throw new HttpError(502, 'Vietmap Geocode trả về dữ liệu không hợp lệ.');
  }
  const firstCandidate = Array.isArray(candidates) ? candidates[0] : null;
  if (!isRecord(firstCandidate) || typeof firstCandidate.ref_id !== 'string' || !firstCandidate.ref_id) {
    throw new HttpError(422, `Không tìm thấy vị trí từ địa chỉ ${placeLabel}. Vui lòng kiểm tra địa chỉ đầy đủ.`);
  }

  const placeUrl = new URL('https://maps.vietmap.vn/api/place/v4');
  placeUrl.searchParams.set('apikey', apiKey);
  placeUrl.searchParams.set('refid', firstCandidate.ref_id);

  let placeResponse: Response;
  try {
    placeResponse = await fetch(placeUrl, { cache: 'no-store' });
  } catch {
    throw new HttpError(502, `Không thể lấy tọa độ ${placeLabel} từ Vietmap.`);
  }
  if (!placeResponse.ok) {
    throw new HttpError(502, `Vietmap Place trả về lỗi HTTP ${placeResponse.status}.`);
  }

  let place: unknown;
  try {
    place = await placeResponse.json();
  } catch {
    throw new HttpError(502, 'Vietmap Place trả về dữ liệu không hợp lệ.');
  }
  if (
    !isRecord(place)
    || typeof place.lat !== 'number'
    || typeof place.lng !== 'number'
    || !Number.isFinite(place.lat)
    || !Number.isFinite(place.lng)
    || Math.abs(place.lat) > 90
    || Math.abs(place.lng) > 180
  ) {
    throw new HttpError(502, `Vietmap không trả về tọa độ ${placeLabel} hợp lệ.`);
  }

  return { lat: place.lat, lng: place.lng };
}
