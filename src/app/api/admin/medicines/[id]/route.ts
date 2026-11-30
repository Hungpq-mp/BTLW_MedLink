import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { MEDICINE_STATUSES } from '@/server/medicines';

type Params = { id: string };

export const PATCH = authed<Params>(['admin'], async (req, { params }) => {
  const { quantity, status } = await readBody(req);
  if (status && !MEDICINE_STATUSES.includes(status)) {
    throw new HttpError(400, 'Trạng thái thuốc không hợp lệ.');
  }
  if (quantity !== undefined && (!Number.isFinite(Number(quantity)) || Number(quantity) < 0)) {
    throw new HttpError(400, 'Số lượng thuốc không hợp lệ.');
  }
  const saved = await query(
    `UPDATE medicines SET
       quantity = COALESCE($1, quantity),
       status = COALESCE($2, status)
     WHERE id = $3
     RETURNING id, name, form, quantity, status`,
    [quantity === undefined ? null : Math.round(Number(quantity)), status || null, params.id],
  );
  if (!saved.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc.');
  return NextResponse.json(saved.rows[0]);
});

export const DELETE = authed<Params>(['admin'], async (_req, { params }) => {
  const removed = await query('DELETE FROM medicines WHERE id = $1 RETURNING id', [params.id]);
  if (!removed.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc.');
  return NextResponse.json({ ok: true });
});
