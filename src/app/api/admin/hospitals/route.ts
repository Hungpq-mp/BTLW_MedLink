import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { locationSelect, query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const GET = authed(['admin'], async () => {
  const rows = await query(`SELECT id, name, phone, ${locationSelect('location')} FROM hospitals ORDER BY name`);
  return NextResponse.json(rows.rows);
});

export const POST = authed(['admin'], async (req) => {
  const { name, phone, lat, lng } = await readBody(req);
  if (!name || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
    throw new HttpError(400, 'Cần tên bệnh viện và tọa độ.');
  }
  const created = await query(
    `INSERT INTO hospitals (name, phone, location)
     VALUES ($1, $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography)
     RETURNING id, name, phone`,
    [String(name).trim(), phone || null, Number(lng), Number(lat)],
  );
  return NextResponse.json({ ...created.rows[0], lat: Number(lat), lng: Number(lng) }, { status: 201 });
});
