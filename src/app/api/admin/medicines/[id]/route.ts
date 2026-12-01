import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { MEDICINE_SQL, MEDICINE_STATUSES } from '@/server/medicines';

type Params = { id: string };

export const PATCH = authed<Params>(['admin'], async (req, { user, params }) => {
  const { quantity, status } = await readBody(req);
  if (status !== undefined && !MEDICINE_STATUSES.includes(status)) {
    throw new HttpError(400, 'Trạng thái thuốc không hợp lệ.');
  }
  if (quantity !== undefined && (!Number.isSafeInteger(Number(quantity)) || Number(quantity) < 0)) {
    throw new HttpError(400, 'Số lượng thuốc không hợp lệ.');
  }
  const current = await query<{ id: string; owner_role: string; quantity: number; expiry: string | null }>(
    `${MEDICINE_SQL} WHERE m.id = $1`,
    [params.id],
  );
  const medicine = current.rows[0];
  if (!medicine) throw new HttpError(404, 'Không tìm thấy thuốc.');
  const requestedQuantity = quantity === undefined ? undefined : Number(quantity);

  await withTransaction(async (client) => {
    if (medicine.owner_role === 'patient') {
      if (requestedQuantity !== undefined && requestedQuantity > 0) {
        await client.query(
          'UPDATE sharing.listing SET quantity_base = $1 WHERE id = $2',
          [requestedQuantity, params.id],
        );
      }
      const listingStatus = requestedQuantity === 0
        ? 'completed'
        : status === 'available'
          ? 'approved'
          : status === 'pending'
            ? 'pending_review'
            : status === 'reserved'
              ? 'reserved'
              : null;
      if (listingStatus) {
        await client.query(
          'UPDATE sharing.listing SET status = $1, updated_at = now() WHERE id = $2',
          [listingStatus, params.id],
        );
      }
      return;
    }

    await client.query(
      'UPDATE pharmacy.product SET active = COALESCE($1, active) WHERE id = $2',
      [status === undefined ? null : status !== 'pending', params.id],
    );
    if (requestedQuantity === undefined) return;

    const stock = await client.query<{
      pharmacy_id: string;
      batch_id: string;
      qty_base: number;
      expiry_date: string;
    }>(
      `SELECT s.pharmacy_id, s.batch_id, s.qty_base, b.expiry_date
       FROM pharmacy.stock s
       JOIN pharmacy.batch b ON b.id = s.batch_id
       WHERE s.product_id = $1 AND b.expiry_date >= current_date AND s.qty_base > 0
       ORDER BY b.expiry_date, b.created_at
       FOR UPDATE OF s`,
      [params.id],
    );
    const currentQuantity = stock.rows.reduce((sum, row) => sum + row.qty_base, 0);
    if (requestedQuantity < currentQuantity) {
      let toRemove = currentQuantity - requestedQuantity;
      for (const row of stock.rows) {
        if (toRemove === 0) break;
        const delta = Math.min(row.qty_base, toRemove);
        await client.query(
          `INSERT INTO pharmacy.stock_movement (
             pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
             ref_type, ref_id, reason, created_by
           )
           VALUES ($1, $2, $3, 'adjust', $4, 'admin_api', $2, 'Điều chỉnh tồn kho bởi quản trị viên', $5)`,
          [row.pharmacy_id, params.id, row.batch_id, -delta, user.id],
        );
        toRemove -= delta;
      }
    } else if (requestedQuantity > currentQuantity) {
      const expiry = medicine.expiry ?? stock.rows[0]?.expiry_date;
      if (!expiry) throw new HttpError(400, 'Cần có hạn dùng trước khi tăng tồn kho.');
      const product = await client.query<{ pharmacy_id: string }>(
        'SELECT pharmacy_id FROM pharmacy.product WHERE id = $1',
        [params.id],
      );
      const batch = await client.query<{ id: string }>(
        `INSERT INTO pharmacy.batch (product_id, batch_no, expiry_date)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [params.id, `ADJ-${randomUUID()}`, expiry],
      );
      await client.query(
        `INSERT INTO pharmacy.stock_movement (
           pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
           ref_type, ref_id, reason, created_by
         )
         VALUES ($1, $2, $3, 'adjust', $4, 'admin_api', $2, 'Điều chỉnh tồn kho bởi quản trị viên', $5)`,
        [
          product.rows[0].pharmacy_id,
          params.id,
          batch.rows[0].id,
          requestedQuantity - currentQuantity,
          user.id,
        ],
      );
    }
  });

  const saved = await query(`${MEDICINE_SQL} WHERE m.id = $1`, [params.id]);
  return NextResponse.json(saved.rows[0]);
});

export const DELETE = authed<Params>(['admin'], async (_req, { params }) => {
  const current = await query<{ owner_role: string }>(
    `${MEDICINE_SQL} WHERE m.id = $1`,
    [params.id],
  );
  if (!current.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc.');
  if (current.rows[0].owner_role === 'patient') {
    await query("UPDATE sharing.listing SET status = 'withdrawn', updated_at = now() WHERE id = $1", [params.id]);
  } else {
    await query('UPDATE pharmacy.product SET active = false, updated_at = now() WHERE id = $1', [params.id]);
  }
  return NextResponse.json({ ok: true });
});
