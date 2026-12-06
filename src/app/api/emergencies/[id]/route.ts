import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { emergencySelect } from '@/server/emergencies';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SOS_STATUS: Record<string, string> = {
  open: 'sent',
  pending: 'acknowledged',
  completed: 'closed',
};

export const PATCH = authed<Params>(['staff', 'hospital_admin', 'department_admin', 'doctor', 'nurse', 'pharmacist', 'admin', 'super_admin', 'ops_admin', 'medical_reviewer'], async (req, { user, params }) => {
  const body = await readBody(req);
  await withTransaction(async (client) => {
    const current = await client.query<{
      status: string;
      called_doctor: boolean;
      called_ambulance: boolean;
      hospital_id: string | null;
    }>(
      `SELECT status, called_doctor, called_ambulance, hospital_id
       FROM emergency.sos_case WHERE id = $1 FOR UPDATE`,
      [params.id],
    );
    const row = current.rows[0];
    if (!row) throw new HttpError(404, 'Không tìm thấy ca cấp cứu.');
    if (row.status === 'closed') {
      throw new HttpError(409, 'Ca cấp cứu đã đóng, không thể cập nhật.');
    }
    const privileged = ['admin','super_admin','ops_admin','medical_reviewer'].includes(user.role);
    if (!privileged) {
      const scoped = await client.query<{ allowed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM emergency.sos_case e
           LEFT JOIN emergency.facility f ON f.id=e.hospital_id
           LEFT JOIN core.organization o ON o.id=f.org_id
           LEFT JOIN core.org_member m ON m.org_id=o.id AND m.user_id=$2 AND m.active
           WHERE e.id=$1
             AND (e.assignee_id=$2 OR e.reporter_user_id=$2 OR m.user_id IS NOT NULL)
         ) AS allowed`,
        [params.id, user.id],
      );
      if (!scoped.rows[0]?.allowed) {
        throw new HttpError(403, 'Bạn không có quyền xử lý ca cấp cứu này.');
      }
    }
    const previousStatus = Object.entries(SOS_STATUS).find(([, value]) => value === row.status)?.[0] ?? 'open';
    const calledDoctor = body.calledDoctor === undefined ? row.called_doctor : body.calledDoctor;
    const calledAmbulance = body.calledAmbulance === undefined ? row.called_ambulance : body.calledAmbulance;
    const status = body.status === undefined ? previousStatus : body.status;
    const hospitalId = body.hospitalId === undefined ? row.hospital_id : body.hospitalId || null;

    if (typeof calledDoctor !== 'boolean' || typeof calledAmbulance !== 'boolean') {
      throw new HttpError(400, 'Trạng thái cuộc gọi không hợp lệ.');
    }
    if (typeof status !== 'string' || !Object.prototype.hasOwnProperty.call(SOS_STATUS, status)) {
      throw new HttpError(400, 'Trạng thái không hợp lệ.');
    }
    if (status === 'pending' && (!calledDoctor || !calledAmbulance)) {
      throw new HttpError(400, 'Hãy gọi bác sĩ và xe cứu thương trước khi chuyển sang đang xử lý.');
    }
    if (status === 'completed' && previousStatus === 'open') {
      throw new HttpError(400, 'Ca cấp cứu cần ở trạng thái đang xử lý trước khi hoàn thành.');
    }
    if (hospitalId !== null && (typeof hospitalId !== 'string' || !UUID_PATTERN.test(hospitalId))) {
      throw new HttpError(400, 'Mã bệnh viện không hợp lệ.');
    }
    if (status === 'completed' && !hospitalId) {
      throw new HttpError(400, 'Chọn bệnh viện đã tiếp nhận bệnh nhân.');
    }
    if (hospitalId) {
      const hospital = await client.query(
        'SELECT id FROM emergency.facility WHERE id = $1 AND active',
        [hospitalId],
      );
      if (!hospital.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện đã chọn.');
    }

    await client.query(
      `UPDATE emergency.sos_case
       SET called_doctor = $1,
           called_ambulance = $2,
           status = $3,
           hospital_id = $4,
           assignee_id = COALESCE(assignee_id, $5),
           updated_at = now()
       WHERE id = $6`,
      [calledDoctor, calledAmbulance, SOS_STATUS[status], hospitalId, user.id, params.id],
    );

    if (calledDoctor && !row.called_doctor) {
      await client.query(
        `INSERT INTO emergency.sos_event (case_id, event_type, actor_user_id)
         VALUES ($1, 'doctor_called', $2)`,
        [params.id, user.id],
      );
    }
    if (calledAmbulance && !row.called_ambulance) {
      await client.query(
        `INSERT INTO emergency.sos_event (case_id, event_type, actor_user_id)
         VALUES ($1, 'ambulance_called', $2)`,
        [params.id, user.id],
      );
    }
    if (status !== previousStatus) {
      await client.query(
        `INSERT INTO emergency.sos_event (case_id, event_type, actor_user_id, payload)
         VALUES ($1, 'status_changed', $2, $3::jsonb)`,
        [params.id, user.id, JSON.stringify({ from: previousStatus, to: status, hospitalId })],
      );
    }
  });
  const full = await query(`${emergencySelect(false)} WHERE e.id = $1`, [params.id]);
  return NextResponse.json(full.rows[0]);
});
