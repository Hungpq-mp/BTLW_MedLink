import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { emergencySelect } from '@/server/emergencies';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOS_STATUS: Record<string, string> = { open: 'sent', pending: 'acknowledged', completed: 'closed' };

export const PATCH = authed<Params>(['admin'], async (req, { user, params }) => {
  const { status, hospitalId, calledDoctor, calledAmbulance } = await readBody(req);
  if (status !== undefined && (typeof status !== 'string' || !Object.prototype.hasOwnProperty.call(SOS_STATUS, status))) {
    throw new HttpError(400, 'Trạng thái cấp cứu không hợp lệ.');
  }
  if (hospitalId !== undefined && hospitalId !== null && (
    typeof hospitalId !== 'string' || !UUID_PATTERN.test(hospitalId)
  )) {
    throw new HttpError(400, 'Mã bệnh viện không hợp lệ.');
  }
  if (calledDoctor !== undefined && typeof calledDoctor !== 'boolean') {
    throw new HttpError(400, 'Trạng thái cuộc gọi bác sĩ không hợp lệ.');
  }
  if (calledAmbulance !== undefined && typeof calledAmbulance !== 'boolean') {
    throw new HttpError(400, 'Trạng thái cuộc gọi xe cứu thương không hợp lệ.');
  }

  await withTransaction(async (client) => {
    const current = await client.query<{ status: string }>(
      'SELECT status FROM emergency.sos_case WHERE id = $1 FOR UPDATE',
      [params.id],
    );
    if (!current.rows[0]) throw new HttpError(404, 'Không tìm thấy ca cấp cứu.');
    const saved = await client.query(
      `UPDATE emergency.sos_case SET
         status = COALESCE($1, status),
         hospital_id = CASE WHEN $2::boolean THEN $3 ELSE hospital_id END,
         called_doctor = COALESCE($4, called_doctor),
         called_ambulance = COALESCE($5, called_ambulance),
         assignee_id = COALESCE(assignee_id, $6),
         updated_at = now()
       WHERE id = $7
       RETURNING id`,
      [
        status === undefined ? null : SOS_STATUS[status],
        hospitalId !== undefined,
        hospitalId || null,
        calledDoctor === undefined ? null : calledDoctor,
        calledAmbulance === undefined ? null : calledAmbulance,
        user.id,
        params.id,
      ],
    );
    if (hospitalId) {
      const hospital = await client.query(
        'SELECT id FROM emergency.facility WHERE id = $1 AND active',
        [hospitalId],
      );
      if (!hospital.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện đã chọn.');
    }
    if (status !== undefined) {
      await client.query(
        `INSERT INTO emergency.sos_event (case_id, event_type, actor_user_id, payload)
         VALUES ($1, 'status_changed', $2, $3::jsonb)`,
        [params.id, user.id, JSON.stringify({ status })],
      );
    }
    return saved;
  });
  const full = await query(`${emergencySelect(false)} WHERE e.id = $1`, [params.id]);
  return NextResponse.json(full.rows[0]);
});
