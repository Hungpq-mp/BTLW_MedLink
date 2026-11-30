import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { findRequest, REQUEST_SQL } from '@/server/shareRequests';

export const GET = authed(['staff', 'admin', 'patient'], async (_req, { user }) => {
  if (user.role === 'admin') {
    const rows = await query(`${REQUEST_SQL} ORDER BY r.created_at DESC`);
    return NextResponse.json(rows.rows);
  }
  // patient và staff: yêu cầu do mình gửi hoặc thuốc thuộc về mình
  const rows = await query(
    `${REQUEST_SQL} WHERE ${user.role === 'patient' ? 'r.requester_id = $1 OR m.owner_id = $1' : 'm.owner_id = $1 OR r.requester_id = $1'} ORDER BY r.created_at DESC`,
    [user.id],
  );
  return NextResponse.json(rows.rows);
});

export const POST = authed(['staff', 'patient'], async (req, { user }) => {
  const body = await readBody(req);
  const medicineId = Number(body.medicineId);
  const quantity = Math.round(Number(body.quantity));
  if (!medicineId || !quantity || quantity < 1) throw new HttpError(400, 'Cần chọn thuốc và số lượng.');

  const med = await query<{ id: number; owner_id: number; quantity: number; status: string }>(
    'SELECT id, owner_id, quantity, status FROM medicines WHERE id = $1',
    [medicineId],
  );
  if (!med.rows[0] || med.rows[0].status !== 'available') {
    throw new HttpError(404, 'Nguồn thuốc không còn để chia sẻ.');
  }
  if (med.rows[0].owner_id === user.id) {
    throw new HttpError(400, 'Không thể yêu cầu thuốc của chính đơn vị mình.');
  }
  if (quantity > med.rows[0].quantity) {
    throw new HttpError(400, 'Số lượng yêu cầu vượt quá tồn kho.');
  }
  const created = await query<{ id: number }>(
    `INSERT INTO share_requests (requester_id, medicine_id, quantity, note) VALUES ($1, $2, $3, $4) RETURNING id`,
    [user.id, medicineId, quantity, body.note || null],
  );
  return NextResponse.json(await findRequest(created.rows[0].id), { status: 201 });
});
