import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { locationSelect, query } from '@/server/db';

export const GET = authed(null, async (req) => {
  const params = req.nextUrl.searchParams;
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const hasCoordinates = params.has('lat') && params.has('lng')
    && Number.isFinite(lat) && Number.isFinite(lng);
  const radius = Number(params.get('radius')) || 50000;
  const rows = hasCoordinates
    ? await query(
        `SELECT id, name, phone, ${locationSelect('location')},
                ST_Distance(location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_m
         FROM emergency.facility
         WHERE active
           AND ST_DWithin(location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
         ORDER BY distance_m`,
        [lng, lat, radius],
      )
    : await query(
        `SELECT id, name, phone, ${locationSelect('location')}
         FROM emergency.facility WHERE active ORDER BY name`,
      );
  return NextResponse.json(rows.rows);
});
