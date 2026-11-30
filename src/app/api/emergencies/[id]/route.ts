import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { emergencySelect } from '@/server/emergencies';
import { HttpError, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['staff', 'admin'], async (req, { user, params }) => {
  const current = await query('SELECT * FROM emergencies WHERE id = $1', [params.id]);
  const row = current.rows[0];
  if (!row) throw new HttpError(404, 'Không tìm thấy ca cấp cứu.');

  const body = await readBody(req);
  const calledDoctor = body.calledDoctor === undefined ? row.called_doctor : Boolean(body.calledDoctor);
  const calledAmbulance = body.calledAmbulance === undefined ? row.called_ambulance : Boolean(body.calledAmbulance);
  const status = body.status || row.status;
  const hospitalId = body.hospitalId === undefined ? row.hospital_id : body.hospitalId;

  if (!['open', 'pending', 'completed'].includes(status)) {
    throw new HttpError(400, 'Trạng thái không hợp lệ.');
  }
  if (status === 'pending' && (!calledDoctor || !calledAmbulance)) {
    throw new HttpError(400, 'Hãy gọi bác sĩ và xe cứu thương trước khi chuyển sang đang xử lý.');
  }
  if (status === 'completed') {
    if (row.status === 'open' && status !== row.status) {
      throw new HttpError(400, 'Ca cấp cứu cần ở trạng thái đang xử lý trước khi hoàn thành.');
    }
    if (!hospitalId) throw new HttpError(400, 'Chọn bệnh viện đã tiếp nhận bệnh nhân.');
    const hospitalCheck = await query('SELECT id FROM hospitals WHERE id = $1', [hospitalId]);
    if (!hospitalCheck.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện đã chọn.');
  }

  await query(
    `UPDATE emergencies
     SET called_doctor = $1, called_ambulance = $2, status = $3, hospital_id = $4,
         assignee_id = COALESCE(assignee_id, $5), updated_at = now()
     WHERE id = $6`,
    [calledDoctor, calledAmbulance, status, hospitalId || null, user.id, params.id],
  );
  const full = await query(`${emergencySelect(false)} WHERE e.id = $1`, [params.id]);
  return NextResponse.json(full.rows[0]);
});
