import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { MEDICINE_SQL, MEDICINE_STATUSES } from '@/server/medicines';

const AVAILABLE_FILTER = `WHERE m.status = 'available' AND m.quantity > 0
       AND (m.expiry IS NULL OR m.expiry >= CURRENT_DATE) ORDER BY m.name`;

export const GET = authed(['staff', 'admin', 'patient'], async (req, { user }) => {
  const scope = req.nextUrl.searchParams.get('scope');
  if (scope === 'network' || user.role === 'patient') {
    const rows = await query(`${MEDICINE_SQL} ${AVAILABLE_FILTER}`);
    return NextResponse.json(rows.rows);
  }
  if (user.role === 'admin') {
    const rows = await query(`${MEDICINE_SQL} ORDER BY m.created_at DESC`);
    return NextResponse.json(rows.rows);
  }
  const rows = await query(`${MEDICINE_SQL} WHERE m.owner_id = $1 ORDER BY m.created_at DESC`, [user.id]);
  return NextResponse.json(rows.rows);
});

export const POST = authed(['staff', 'admin', 'patient'], async (req, { user }) => {
  const body = await readBody(req);
  const { name, form, quantity, expiry, ingredient, supplier, notes, status } = body;
  if (typeof name !== 'string' || !name.trim()) throw new HttpError(400, 'Cần tên thuốc.');
  if (user.role === 'patient' && (name.trim().length > 120 || String(notes || '').length > 500)) {
    throw new HttpError(400, 'Tên thuốc tối đa 120 ký tự và ghi chú tối đa 500 ký tự.');
  }
  const qty = Number(quantity);
  if (
    !Number.isSafeInteger(Math.round(qty))
    || !Number.isFinite(qty)
    || qty < 0
    || (user.role === 'patient' && (!Number.isInteger(qty) || qty < 1))
  ) {
    throw new HttpError(400, 'Số lượng không hợp lệ.');
  }
  if (user.role === 'patient') {
    const expiryDate = typeof expiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expiry)
      ? new Date(`${expiry}T00:00:00.000Z`)
      : null;
    const minimumExpiry = new Date();
    minimumExpiry.setUTCHours(0, 0, 0, 0);
    minimumExpiry.setUTCDate(minimumExpiry.getUTCDate() + 90);
    if (body.communityDonation !== true || body.safetyConfirmed !== true) {
      throw new HttpError(400, 'Cần xác nhận thuốc không kê đơn, còn nguyên bao bì và đủ điều kiện chia sẻ.');
    }
    if (
      !expiryDate
      || Number.isNaN(expiryDate.getTime())
      || expiryDate.toISOString().slice(0, 10) !== expiry
      || expiryDate < minimumExpiry
    ) {
      throw new HttpError(400, 'Thuốc chia sẻ phải còn hạn sử dụng ít nhất 3 tháng.');
    }
  }
  const nextStatus = user.role === 'patient'
    ? 'available'
    : MEDICINE_STATUSES.includes(status) ? status : 'available';
  const ownerId = user.role === 'admin' && body.ownerId ? body.ownerId : user.id;
  const created = await query<{ id: number }>(
    `INSERT INTO medicines (owner_id, name, form, quantity, expiry, ingredient, supplier, notes, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [ownerId, name.trim(), form || null, Math.round(qty), expiry || null, ingredient || null, supplier || null, notes || null, nextStatus],
  );
  const full = await query(`${MEDICINE_SQL} WHERE m.id = $1`, [created.rows[0].id]);
  return NextResponse.json(full.rows[0], { status: 201 });
});
