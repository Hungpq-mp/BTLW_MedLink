import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { HttpError } from '@/server/http';

function parseCoordinate(value: string | null) {
  return typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
}

function isCoordinatePair(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export const GET = authed(null, async (req) => {
  const apiKey = (process.env.VIETMAP_API_KEY || '').trim();
  if (!apiKey) throw new HttpError(503, 'VIETMAP_API_KEY chưa được cấu hình trong .env.local.');

  const query = req.nextUrl.searchParams;
  const lat = parseCoordinate(query.get('lat'));
  const lng = parseCoordinate(query.get('lng'));
  if (!isCoordinatePair(lat, lng)) {
    throw new HttpError(400, 'Tọa độ không hợp lệ.');
  }

  const url = new URL('https://maps.vietmap.vn/api/reverse/v3');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lng', String(lng));

  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-store' });
  } catch {
    throw new HttpError(502, 'Không thể kết nối đến dịch vụ tìm địa chỉ Vietmap.');
  }
  if (!response.ok) {
    throw new HttpError(502, `Vietmap Reverse API trả về lỗi HTTP ${response.status}.`);
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new HttpError(502, 'Vietmap trả về dữ liệu địa chỉ không hợp lệ.');
  }

  const firstResult = Array.isArray(result) ? result[0] : result;
  const address = isRecord(firstResult) && typeof firstResult.address === 'string'
    ? firstResult.address.trim()
    : '';

  return NextResponse.json({ address: address || null });
});
