import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { locationSelect, query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const GET = authed(['admin'], async () => {
  const rows = await query(
    `SELECT id, name, phone, ${locationSelect('location')}
     FROM emergency.facility WHERE active ORDER BY name`,
  );
  return NextResponse.json(rows.rows);
});

export const POST = authed(['admin'], async (req) => {
  const { name, phone, lat, lng } = await readBody(req);
  if (typeof name !== 'string' || !name.trim()
      || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))
      || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) {
    throw new HttpError(400, 'Cần tên bệnh viện và tọa độ hợp lệ.');
  }
  const created = await query(
    `INSERT INTO emergency.facility (name, level, phone, location, source, verified_at)
     VALUES ($1, 'hospital', $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, 'admin', now())
     RETURNING id, name, phone, ${locationSelect('location')}`,
    [name.trim(), phone || null, Number(lng), Number(lat)],
  );
  return NextResponse.json(created.rows[0], { status: 201 });
});
