import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['admin'], async (req, { params }) => {
  const { status, hospitalId, calledDoctor, calledAmbulance } = await readBody(req);
  if (status && !['open', 'pending', 'completed'].includes(status)) {
    throw new HttpError(400, 'Trạng thái cấp cứu không hợp lệ.');
  }
  const hasHospital = hospitalId !== undefined;
  const saved = await query(
    `UPDATE emergencies SET
       status = COALESCE($1, status),
       hospital_id = CASE WHEN $2::boolean THEN $3 ELSE hospital_id END,
       called_doctor = COALESCE($4, called_doctor),
       called_ambulance = COALESCE($5, called_ambulance),
       updated_at = now()
     WHERE id = $6
     RETURNING id, status, hospital_id, called_doctor, called_ambulance`,
    [
      status || null,
      hasHospital,
      hospitalId || null,
      calledDoctor === undefined ? null : Boolean(calledDoctor),
      calledAmbulance === undefined ? null : Boolean(calledAmbulance),
      params.id,
    ],
  );
  if (!saved.rows[0]) throw new HttpError(404, 'Không tìm thấy ca cấp cứu.');
  return NextResponse.json(saved.rows[0]);
});
