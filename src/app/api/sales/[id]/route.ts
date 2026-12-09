import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

type Params = { id: string };

export const PATCH = authed<Params>(['staff', 'admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  if (!['confirm_vietqr', 'cancel'].includes(String(body.action))) {
    throw new HttpError(400, 'Hành động không hợp lệ.');
  }

  const allowed = await query<{ id: string }>(
    `SELECT s.id
     FROM pharmacy.sale s
     JOIN pharmacy.pharmacy ph ON ph.id = s.pharmacy_id
     JOIN core.org_member member ON member.org_id = ph.org_id
     WHERE s.id = $1 AND member.user_id = $2 AND member.active
       AND member.revoked_at IS NULL`,
    [params.id, user.id],
  );
  if (!allowed.rows[0]) throw new HttpError(404, 'Không tìm thấy hóa đơn.');

  await withTransaction(async (client) => {
    if (body.action === 'cancel') {
      const sale = await client.query<{ id: string; pharmacy_id: string; status: string }>(
        `SELECT id, pharmacy_id, status FROM pharmacy.sale WHERE id=$1 FOR UPDATE`,
        [params.id],
      );
      if (!sale.rows[0]) throw new HttpError(404, 'Không tìm thấy hóa đơn.');
      if (['void', 'refunded', 'partially_refunded'].includes(sale.rows[0].status)) {
        throw new HttpError(409, 'Hóa đơn đã được hủy hoặc hoàn tiền.');
      }
      const items = await client.query<{ product_id: string; batch_id: string; qty_base: number }>(
        `SELECT product_id, batch_id, qty_base
         FROM pharmacy.sale_item WHERE sale_id=$1
         FOR UPDATE`,
        [params.id],
      );
      const reversed = await client.query<{ id: string }>(
        `SELECT id FROM pharmacy.stock_movement
         WHERE ref_type='sale_cancel' AND ref_id=$1 LIMIT 1`,
        [params.id],
      );
      if (!reversed.rows[0]) {
        for (const item of items.rows) {
          await client.query(
            `INSERT INTO pharmacy.stock_movement (
               pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
               ref_type, ref_id, reason, created_by
             ) VALUES ($1,$2,$3,'return_in',$4,'sale_cancel',$5,'Hủy hóa đơn và hoàn kho',$6)`,
            [sale.rows[0].pharmacy_id, item.product_id, item.batch_id, item.qty_base, params.id, user.id],
          );
        }
      }
      await client.query(
        `UPDATE pharmacy.sale SET status='void', updated_at=now() WHERE id=$1`,
        [params.id],
      );
      await client.query(
        `UPDATE pharmacy.payment
         SET status=CASE WHEN status='succeeded' THEN 'refunded' ELSE 'failed' END
         WHERE sale_id=$1`,
        [params.id],
      );
      return;
    }

    const payment = await client.query<{ status: string; expires_at: string }>(
      `SELECT status, expires_at FROM pharmacy.payment
       WHERE sale_id=$1 AND method='vietqr'
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [params.id],
    );
    if (!payment.rows[0]) throw new HttpError(404, 'Không tìm thấy thanh toán VietQR.');
    if (payment.rows[0].status === 'succeeded') return;
    if (payment.rows[0].status !== 'pending') throw new HttpError(409, 'Thanh toán không còn ở trạng thái chờ.');
    if (new Date(payment.rows[0].expires_at).getTime() <= Date.now()) {
      throw new HttpError(409, 'Mã VietQR đã hết hạn.');
    }
    await client.query(
      `UPDATE pharmacy.payment SET status='succeeded', paid_at=now()
       WHERE sale_id=$1 AND method='vietqr'`,
      [params.id],
    );
    await client.query(
      `UPDATE pharmacy.sale SET status='paid', updated_at=now() WHERE id=$1`,
      [params.id],
    );
  });
  return NextResponse.json({ ok: true });
});
