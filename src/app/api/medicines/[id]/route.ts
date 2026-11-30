import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { MEDICINE_SQL, MEDICINE_STATUSES } from '@/server/medicines';

type Params = { id: string };

const FIELDS = ['name', 'form', 'quantity', 'expiry', 'ingredient', 'supplier', 'notes', 'status'] as const;

export const PATCH = authed<Params>(['staff', 'admin', 'patient'], async (req, { user, params }) => {
  const current = await query<{ owner_id: number }>('SELECT owner_id FROM medicines WHERE id = $1', [params.id]);
  if (!current.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc.');
  if (user.role !== 'admin' && current.rows[0].owner_id !== user.id) {
    throw new HttpError(403, 'Bạn chỉ sửa được thuốc của đơn vị mình.');
  }

  const body = await readBody(req);
  const updates: string[] = [];
  const values: unknown[] = [];
  for (const key of FIELDS) {
    if (body[key] === undefined) continue;
    if (key === 'status' && !MEDICINE_STATUSES.includes(body[key])) {
      throw new HttpError(400, 'Trạng thái thuốc không hợp lệ.');
    }
    if (key === 'quantity') {
      const qty = Number(body[key]);
      if (!Number.isFinite(qty) || qty < 0) throw new HttpError(400, 'Số lượng không hợp lệ.');
      values.push(Math.round(qty));
    } else {
      values.push(body[key] === '' ? null : body[key]);
    }
    updates.push(`${key} = $${values.length}`);
  }
  if (!updates.length) throw new HttpError(400, 'Không có dữ liệu cần cập nhật.');

  values.push(params.id);
  await query(`UPDATE medicines SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
  const full = await query(`${MEDICINE_SQL} WHERE m.id = $1`, [params.id]);
  return NextResponse.json(full.rows[0]);
});

export const DELETE = authed<Params>(['staff', 'admin'], async (_req, { user, params }) => {
  const current = await query<{ owner_id: number }>('SELECT owner_id FROM medicines WHERE id = $1', [params.id]);
  if (!current.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc.');
  if (user.role !== 'admin' && current.rows[0].owner_id !== user.id) {
    throw new HttpError(403, 'Bạn chỉ xóa được thuốc của đơn vị mình.');
  }
  await query('DELETE FROM medicines WHERE id = $1', [params.id]);
  return NextResponse.json({ ok: true });
});
