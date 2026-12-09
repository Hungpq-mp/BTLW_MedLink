import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { MEDICINE_SQL, MEDICINE_STATUSES } from '@/server/medicines';

type Params = { id: string };

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const PATCH = authed<Params>(['staff', 'admin', 'patient'], async (req, { user, params }) => {
  const current = await query<{ id: string; owner_id: string; owner_role: string }>(
    `${MEDICINE_SQL} WHERE m.id = $1`,
    [params.id],
  );
  const medicine = current.rows[0];
  if (!medicine) throw new HttpError(404, 'Không tìm thấy thuốc.');

  const ownsProduct = medicine.owner_role === 'staff'
    ? await query<{ allowed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM pharmacy.product p
           JOIN pharmacy.pharmacy ph ON ph.id = p.pharmacy_id
           JOIN core.org_member member ON member.org_id = ph.org_id
           WHERE p.id = $1 AND member.user_id = $2 AND member.active
         ) AS allowed`,
        [params.id, user.id],
      )
    : null;
  const ownsListing = medicine.owner_role === 'patient' && medicine.owner_id === user.id;
  if (user.role !== 'admin' && user.role !== 'super_admin' && !ownsListing && !ownsProduct?.rows[0]?.allowed) {
    throw new HttpError(403, 'Bạn chỉ sửa được thuốc thuộc tài khoản hoặc nhà thuốc của mình.');
  }

  const body = await readBody(req);
  if (body.status !== undefined && !MEDICINE_STATUSES.includes(body.status)) {
    throw new HttpError(400, 'Trạng thái thuốc không hợp lệ.');
  }
  if (body.quantity !== undefined && (!Number.isSafeInteger(Number(body.quantity)) || Number(body.quantity) < 0)) {
    throw new HttpError(400, 'Số lượng không hợp lệ.');
  }
  if (medicine.owner_role === 'patient' && body.quantity !== undefined && Number(body.quantity) < 1) {
    throw new HttpError(400, 'Số lượng tin chia sẻ phải lớn hơn 0.');
  }
  if (body.expiry !== undefined && !isDate(body.expiry)) {
    throw new HttpError(400, 'Hạn sử dụng không hợp lệ.');
  }
  if (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) {
    throw new HttpError(400, 'Tên thuốc không được để trống.');
  }
  if (body.notes !== undefined && body.notes !== null && typeof body.notes !== 'string') {
    throw new HttpError(400, 'Ghi chú không hợp lệ.');
  }
  for (const key of ['form', 'ingredient', 'supplier'] as const) {
    if (body[key] !== undefined && body[key] !== null && typeof body[key] !== 'string') {
      throw new HttpError(400, 'Thông tin thuốc không hợp lệ.');
    }
  }
  if (body.expiry !== undefined && body.expiry < new Date().toISOString().slice(0, 10)) {
    throw new HttpError(400, 'Hạn sử dụng phải từ hôm nay trở đi.');
  }

  await withTransaction(async (client) => {
    if (medicine.owner_role === 'patient') {
      if (body.status !== undefined && user.role !== 'admin' && user.role !== 'super_admin') {
        throw new HttpError(403, 'Chỉ quản trị viên mới có thể duyệt tin chia sẻ.');
      }
      const listingStatus = body.status === 'available'
        ? 'approved'
        : body.status === 'reserved'
          ? 'reserved'
          : body.status === 'pending'
            ? 'pending_review'
            : null;
      await client.query(
        `UPDATE sharing.listing
         SET drug_name = COALESCE($1, drug_name),
             quantity_base = COALESCE($2, quantity_base),
             expiry_date = COALESCE($3, expiry_date),
             notes = COALESCE($4, notes),
             dosage_form = COALESCE($5, dosage_form),
             status = COALESCE($6, status),
             updated_at = now()
         WHERE id = $7`,
        [
          body.name === undefined ? null : String(body.name).trim(),
          body.quantity === undefined ? null : Number(body.quantity),
          body.expiry ?? null,
          body.notes === undefined ? null : body.notes,
          body.form === undefined ? null : String(body.form).trim() || null,
          listingStatus,
          params.id,
        ],
      );
      return;
    }

    const metadata: Record<string, unknown> = {};
    for (const key of ['form', 'ingredient', 'supplier', 'notes'] as const) {
      if (body[key] !== undefined) metadata[key] = body[key] || null;
    }
    await client.query(
      `UPDATE pharmacy.product
       SET name = COALESCE($1, name),
           active = COALESCE($2, active),
           metadata = metadata || $3::jsonb
       WHERE id = $4`,
      [
        body.name === undefined ? null : String(body.name).trim(),
        body.status === undefined ? null : body.status !== 'pending',
        JSON.stringify(metadata),
        params.id,
      ],
    );

    if (body.expiry !== undefined) {
      const batch = await client.query<{ id: string; manufacture_date: string | null }>(
        `SELECT id, manufacture_date FROM pharmacy.batch
         WHERE product_id = $1
         ORDER BY expiry_date, created_at
         LIMIT 1
         FOR UPDATE`,
        [params.id],
      );
      if (batch.rows[0]) {
        if (batch.rows[0].manufacture_date && body.expiry <= batch.rows[0].manufacture_date) {
          throw new HttpError(400, 'Hạn dùng phải sau ngày sản xuất.');
        }
        await client.query(
          'UPDATE pharmacy.batch SET expiry_date = $1 WHERE id = $2',
          [body.expiry, batch.rows[0].id],
        );
      }
    }

    if (body.quantity !== undefined) {
      const requestedQuantity = Number(body.quantity);
      const stock = await client.query<{ pharmacy_id: string; batch_id: string; qty_base: number; expiry_date: string }>(
        `SELECT s.pharmacy_id, s.batch_id, s.qty_base, b.expiry_date
         FROM pharmacy.stock s
         JOIN pharmacy.batch b ON b.id = s.batch_id
         WHERE s.product_id = $1 AND b.expiry_date >= current_date AND s.qty_base > 0
         ORDER BY b.expiry_date, b.created_at
         FOR UPDATE OF s`,
        [params.id],
      );
      let currentQuantity = stock.rows.reduce((sum, row) => sum + row.qty_base, 0);
      if (requestedQuantity < currentQuantity) {
        let toRemove = currentQuantity - requestedQuantity;
        for (const row of stock.rows) {
          if (toRemove === 0) break;
          const delta = Math.min(row.qty_base, toRemove);
          await client.query(
            `INSERT INTO pharmacy.stock_movement (
               pharmacy_id, product_id, batch_id, movement_type, qty_base_delta, ref_type, ref_id, reason, created_by
             )
             VALUES ($1, $2, $3, 'adjust', $4, 'medicine_api', $2, 'Điều chỉnh tồn kho qua API', $5)`,
            [row.pharmacy_id, params.id, row.batch_id, -delta, user.id],
          );
          toRemove -= delta;
        }
      } else if (requestedQuantity > currentQuantity) {
        const latestExpiry = body.expiry && isDate(body.expiry)
          ? body.expiry
          : stock.rows[0]?.expiry_date;
        if (!latestExpiry) throw new HttpError(400, 'Cần nhập hạn dùng trước khi tăng tồn kho.');
        const product = await client.query<{ pharmacy_id: string }>(
          'SELECT pharmacy_id FROM pharmacy.product WHERE id = $1',
          [params.id],
        );
        const batch = await client.query<{ id: string }>(
          `INSERT INTO pharmacy.batch (product_id, batch_no, expiry_date)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [params.id, `ADJ-${randomUUID()}`, latestExpiry],
        );
        await client.query(
          `INSERT INTO pharmacy.stock_movement (
             pharmacy_id, product_id, batch_id, movement_type, qty_base_delta, ref_type, ref_id, reason, created_by
           )
           VALUES ($1, $2, $3, 'adjust', $4, 'medicine_api', $2, 'Điều chỉnh tồn kho qua API', $5)`,
          [
            product.rows[0].pharmacy_id,
            params.id,
            batch.rows[0].id,
            requestedQuantity - currentQuantity,
            user.id,
          ],
        );
      }
    }
  });

  const saved = await query(`${MEDICINE_SQL} WHERE m.id = $1`, [params.id]);
  return NextResponse.json(saved.rows[0]);
});

export const DELETE = authed<Params>(['staff', 'admin', 'patient'], async (_req, { user, params }) => {
  const current = await query<{ owner_id: string; owner_role: string }>(
    `${MEDICINE_SQL} WHERE m.id = $1`,
    [params.id],
  );
  const medicine = current.rows[0];
  if (!medicine) throw new HttpError(404, 'Không tìm thấy thuốc.');
  if (user.role !== 'admin' && user.role !== 'super_admin') {
    const ownsRecord = medicine.owner_role === 'patient'
      ? medicine.owner_id === user.id
      : medicine.owner_role === 'staff'
        ? await query<{ allowed: boolean }>(
          `SELECT EXISTS (
             SELECT 1
             FROM pharmacy.product p
             JOIN pharmacy.pharmacy ph ON ph.id = p.pharmacy_id
             JOIN core.org_member member ON member.org_id = ph.org_id
             WHERE p.id = $1 AND member.user_id = $2 AND member.active
           ) AS allowed`,
          [params.id, user.id],
        )
        : false;
    if (typeof ownsRecord === 'boolean' ? !ownsRecord : !ownsRecord.rows[0]?.allowed) {
      throw new HttpError(403, 'Bạn chỉ xóa được thuốc thuộc tài khoản hoặc nhà thuốc của mình.');
    }
  }

  if (medicine.owner_role === 'patient') {
    await query(
      `UPDATE sharing.listing SET status = 'withdrawn' WHERE id = $1`,
      [params.id],
    );
  } else {
    await query('UPDATE pharmacy.product SET active = false WHERE id = $1', [params.id]);
  }
  return NextResponse.json({ ok: true });
});
