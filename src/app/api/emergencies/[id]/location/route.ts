import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const POST = authed<Params>(['patient', 'staff', 'admin'], async (req, { user, params }) => {
  if (!UUID_PATTERN.test(params.id)) throw new HttpError(400, 'Mã ca cấp cứu không hợp lệ.');
  const body = await readBody(req);
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const accuracy = Number(body.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new HttpError(400, 'Tọa độ vị trí không hợp lệ.');
  }
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000) {
    throw new HttpError(400, 'Sai số vị trí không hợp lệ.');
  }

  await withTransaction(async (client) => {
    const allowed = await client.query<{ id: string }>(
      `SELECT id FROM emergency.sos_case
       WHERE id = $1
         AND ($2::boolean OR reporter_user_id = $3 OR patient_user_id = $3)
       FOR UPDATE`,
      [params.id, user.role === 'staff' || user.role === 'admin', user.id],
    );
    if (!allowed.rows[0]) throw new HttpError(404, 'Không tìm thấy ca cấp cứu hoặc bạn không có quyền cập nhật.');
    await client.query(
      `INSERT INTO emergency.location_track (
         case_id, recorded_at, location, accuracy_m
       )
       VALUES (
         $1, now(),
         ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
         $4
       )
       ON CONFLICT (case_id, recorded_at) DO NOTHING`,
      [params.id, lng, lat, accuracy],
    );
    await client.query(
      `UPDATE emergency.sos_case
       SET location_accuracy_m = $1,
           address_details = jsonb_set(address_details, '{latest_accuracy_m}', to_jsonb($1::numeric)),
           updated_at = now()
       WHERE id = $2`,
      [accuracy, params.id],
    );
  });

  return NextResponse.json({ ok: true, lat, lng, accuracy });
});
