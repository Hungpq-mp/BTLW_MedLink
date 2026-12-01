import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { locationSelect, query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };

export const PATCH = authed<Params>(['admin'], async (req, { params }) => {
  const { name, phone, lat, lng } = await readBody(req);
  if ((lat === undefined) !== (lng === undefined)) {
    throw new HttpError(400, 'Cần cung cấp đủ vĩ độ và kinh độ.');
  }
  if (lat !== undefined && (
    !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))
    || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180
  )) {
    throw new HttpError(400, 'Tọa độ không hợp lệ.');
  }
  if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
    throw new HttpError(400, 'Tên bệnh viện không được để trống.');
  }
  const saved = await query(
    `UPDATE emergency.facility SET
       name = COALESCE($1, name),
       phone = COALESCE($2, phone),
       location = CASE WHEN $3::float IS NULL THEN location
                       ELSE ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography END,
       updated_at = now()
     WHERE id = $5 AND active
     RETURNING id, name, phone, ${locationSelect('location')}`,
    [
      name === undefined ? null : name.trim(),
      phone === undefined ? null : phone,
      lat === undefined ? null : Number(lat),
      lng === undefined ? null : Number(lng),
      params.id,
    ],
  );
  if (!saved.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện.');
  return NextResponse.json(saved.rows[0]);
});

export const DELETE = authed<Params>(['admin'], async (_req, { params }) => {
  const removed = await query(
    `UPDATE emergency.facility SET active = false, updated_at = now()
     WHERE id = $1 AND active RETURNING id`,
    [params.id],
  );
  if (!removed.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện.');
  return NextResponse.json({ ok: true });
});
