import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };

export const PATCH = authed<Params>(['staff', 'admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  if (body.action !== 'confirm_vietqr') throw new HttpError(400, 'Hành động không hợp lệ.');

  const allowed = await query<{ id: string }>(
    `SELECT s.id
     FROM pharmacy.sale s
     JOIN pharmacy.pharmacy ph ON ph.id = s.pharmacy_id
     JOIN core.org_member member ON member.org_id = ph.org_id
     WHERE s.id = $1 AND member.user_id = $2 AND member.active`,
    [params.id, user.id],
  );
  if (!allowed.rows[0]) throw new HttpError(404, 'Không tìm thấy hóa đơn.');

  await query(
    `UPDATE pharmacy.payment
     SET status = 'succeeded', paid_at = now()
     WHERE sale_id = $1 AND method = 'vietqr'`,
    [params.id],
  );
  await query(
    `UPDATE pharmacy.sale SET status = 'paid', updated_at = now() WHERE id = $1`,
    [params.id],
  );
  return NextResponse.json({ ok: true });
});
