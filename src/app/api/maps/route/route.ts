import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { HttpError } from '@/server/http';

function isCoordinatePair(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function parseCoordinate(value: string | null) {
  return typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
}

interface VietmapRoute {
  code?: string;
  paths?: { distance: number; time: number; points: string }[];
}

export const GET = authed(['staff', 'admin'], async (req) => {
  const apiKey = (process.env.VIETMAP_API_KEY || '').trim();
  if (!apiKey) throw new HttpError(503, 'VIETMAP_API_KEY chưa được cấu hình trong .env.local.');

  const q = req.nextUrl.searchParams;
  const originLat = parseCoordinate(q.get('originLat'));
  const originLng = parseCoordinate(q.get('originLng'));
  const destinationLat = parseCoordinate(q.get('destinationLat'));
  const destinationLng = parseCoordinate(q.get('destinationLng'));
  if (!isCoordinatePair(originLat, originLng) || !isCoordinatePair(destinationLat, destinationLng)) {
    throw new HttpError(400, 'Tọa độ điểm đi hoặc điểm đến không hợp lệ.');
  }

  const url = new URL('https://maps.vietmap.vn/api/route/v4');
  url.searchParams.set('apikey', apiKey);
  url.searchParams.append('point', `${originLat},${originLng}`);
  url.searchParams.append('point', `${destinationLat},${destinationLng}`);
  url.searchParams.set('vehicle', 'car');

  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new HttpError(502, `Vietmap Route API trả về lỗi HTTP ${response.status}.`);

  const result = (await response.json()) as VietmapRoute;
  const path = result?.paths?.[0];
  if (
    result?.code !== 'OK'
    || !path
    || !Number.isFinite(path.distance)
    || !Number.isFinite(path.time)
    || typeof path.points !== 'string'
  ) {
    throw new HttpError(502, 'Vietmap không tìm được tuyến đường hợp lệ.');
  }

  return NextResponse.json({ distance: path.distance, time: path.time, points: path.points });
});
