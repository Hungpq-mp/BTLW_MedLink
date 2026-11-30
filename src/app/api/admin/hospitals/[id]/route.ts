import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { locationSelect, query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };

export const PATCH = authed<Params>(['admin'], async (req, { params }) => {
  const { name, phone, lat, lng } = await readBody(req);
  const saved = await query(
    `UPDATE hospitals SET
       name = COALESCE($1, name),
       phone = COALESCE($2, phone),
       location = CASE WHEN $3::float IS NULL OR $4::float IS NULL THEN location
                       ELSE ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography END
     WHERE id = $5
     RETURNING id, name, phone, ${locationSelect('location')}`,
    [name || null, phone || null, lat === undefined ? null : Number(lat), lng === undefined ? null : Number(lng), params.id],
  );
  if (!saved.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện.');
  return NextResponse.json(saved.rows[0]);
});

export const DELETE = authed<Params>(['admin'], async (_req, { params }) => {
  const removed = await query('DELETE FROM hospitals WHERE id = $1 RETURNING id', [params.id]);
  if (!removed.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện.');
  return NextResponse.json({ ok: true });
});
