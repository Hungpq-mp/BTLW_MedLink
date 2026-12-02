import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';
import { MEDICINE_SQL } from '@/server/medicines';
import { findRequest, REQUEST_SQL } from '@/server/shareRequests';

export const GET = authed(['staff', 'admin', 'patient'], async (_req, { user }) => {
  if (user.role === 'admin' || user.role === 'super_admin') {
    const rows = await query(`${REQUEST_SQL} ORDER BY requests.created_at DESC`);
    return NextResponse.json(rows.rows);
  }
  const rows = await query(
    `${REQUEST_SQL}
     WHERE requests.requester_id = $1
        OR requests.owner_id = $1
        OR (
          requests.source = 'pharmacy'
          AND EXISTS (
            SELECT 1
            FROM pharmacy.product p
            JOIN pharmacy.pharmacy ph ON ph.id = p.pharmacy_id
            JOIN core.org_member member ON member.org_id = ph.org_id
            WHERE p.id = requests.medicine_id AND member.user_id = $1 AND member.active
          )
        )
     ORDER BY requests.created_at DESC`,
    [user.id],
  );
  return NextResponse.json(rows.rows);
});

export const POST = authed(['staff', 'patient'], async (req, { user }) => {
  const body = await readBody(req);
  if (body.items !== undefined) {
    if (user.role !== 'patient') throw new HttpError(403, 'Chỉ tài khoản người bệnh mới đặt thuốc từ nhà thuốc.');
    const pharmacyId = typeof body.pharmacyId === 'string' ? body.pharmacyId : '';
    const items = body.items;
    const isUuid = (value: unknown): value is string =>
      typeof value === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    if (!isUuid(pharmacyId) || !Array.isArray(items) || items.length < 1 || items.length > 30) {
      throw new HttpError(400, 'Thông tin nhà thuốc hoặc danh sách thuốc không hợp lệ.');
    }
    const requestedItems: Array<{ medicineId: string; quantity: number; unit: string }> = [];
    for (const item of items as unknown[]) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        throw new HttpError(400, 'Thông tin thuốc không hợp lệ.');
      }
      const row = item as Record<string, unknown>;
      const quantity = Number(row.quantity);
      const unit = typeof row.unit === 'string' ? row.unit.trim() : '';
      if (!isUuid(row.medicineId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000
          || !unit || unit.length > 24 || !/^[\p{L}\p{N} -]+$/u.test(unit)) {
        throw new HttpError(400, 'Tên thuốc hoặc số lượng đặt không hợp lệ.');
      }
      requestedItems.push({ medicineId: row.medicineId, quantity, unit });
    }
    if (new Set(requestedItems.map((item) => item.medicineId)).size !== requestedItems.length) {
      throw new HttpError(400, 'Danh sách thuốc bị trùng mặt hàng.');
    }

    const createdIds = await withTransaction(async (client) => {
      const products = await client.query<{ id: string; pharmacy_id: string; unit_id: string; base_unit: string }>(
        `SELECT p.id, p.pharmacy_id, unit.id AS unit_id, unit.name AS base_unit
         FROM pharmacy.product p
         JOIN pharmacy.pharmacy ph ON ph.id = p.pharmacy_id AND ph.status = 'active'
         JOIN core.organization org ON org.id = ph.org_id AND org.status = 'active'
         JOIN pharmacy.product_unit unit ON unit.product_id = p.id AND unit.is_base
         WHERE p.id = ANY($1::uuid[]) AND p.active AND p.pharmacy_id = $2
         ORDER BY p.id
         FOR UPDATE OF p, unit`,
        [requestedItems.map((item) => item.medicineId), pharmacyId],
      );
      if (products.rowCount !== requestedItems.length) {
        throw new HttpError(404, 'Một số thuốc không còn thuộc nhà thuốc đang hoạt động.');
      }
      const normalizeUnit = (value: string) => value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      for (const item of requestedItems) {
        const product = products.rows.find((row) => row.id === item.medicineId);
        if (!product || normalizeUnit(product.base_unit) !== normalizeUnit(item.unit)) {
          throw new HttpError(400, `Đơn vị của ${item.unit} không trùng đơn vị tính trong kho.`);
        }
      }

      const isMember = await client.query<{ allowed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM pharmacy.pharmacy ph
           JOIN core.org_member member ON member.org_id = ph.org_id
           WHERE ph.id = $1 AND member.user_id = $2 AND member.active
         ) AS allowed`,
        [pharmacyId, user.id],
      );
      if (isMember.rows[0]?.allowed) {
        throw new HttpError(400, 'Không thể đặt thuốc thuộc nhà thuốc của bạn.');
      }

      const ids: string[] = [];
      for (const item of requestedItems) {
        const stock = await client.query<{ quantity: number; reserved: number }>(
          `SELECT
             COALESCE((
               SELECT SUM(s.qty_base)
               FROM pharmacy.stock s
               JOIN pharmacy.batch b ON b.id = s.batch_id
               WHERE s.product_id = $1 AND s.pharmacy_id = $2
                 AND b.expiry_date >= current_date AND s.qty_base > 0
             ), 0)::integer AS quantity,
             COALESCE((
               SELECT SUM(r.qty_base)
               FROM pharmacy.reservation r
               WHERE r.product_id = $1 AND r.pharmacy_id = $2
                 AND r.status IN ('pending','confirmed') AND r.expires_at > now()
             ), 0)::integer AS reserved
           FROM pharmacy.product p WHERE p.id = $1`,
          [item.medicineId, pharmacyId],
        );
        if (stock.rows[0].quantity - stock.rows[0].reserved < item.quantity) {
          throw new HttpError(400, 'Kho không còn đủ số lượng cho toàn bộ đơn.');
        }
        const product = products.rows.find((row) => row.id === item.medicineId);
        if (!product) throw new HttpError(404, 'Không tìm thấy thuốc trong nhà thuốc.');
        const created = await client.query<{ id: string }>(
          `INSERT INTO pharmacy.reservation (
             user_id, pharmacy_id, product_id, unit_id, qty_base, expires_at
           )
           VALUES ($1, $2, $3, $4, $5, now() + interval '24 hours')
           RETURNING id`,
          [user.id, pharmacyId, item.medicineId, product.unit_id, item.quantity],
        );
        ids.push(`pharmacy:${created.rows[0].id}`);
      }
      return ids;
    });

    const created = await Promise.all(createdIds.map((id) => findRequest(id)));
    return NextResponse.json(created, { status: 201 });
  }

  const medicineId = typeof body.medicineId === 'string' ? body.medicineId : '';
  const quantity = Number(body.quantity);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(medicineId)
      || !Number.isSafeInteger(quantity) || quantity < 1) {
    throw new HttpError(400, 'Cần chọn thuốc và nhập số lượng nguyên dương.');
  }

  const medicine = await query<{ id: string; owner_id: string; owner_role: string; quantity: number; status: string }>(
    `${MEDICINE_SQL} WHERE m.id = $1`,
    [medicineId],
  );
  const med = medicine.rows[0];
  if (!med || med.status !== 'available' || med.quantity < quantity) {
    throw new HttpError(404, 'Nguồn thuốc không còn đủ số lượng để yêu cầu.');
  }
  if (med.owner_role === 'patient' && med.owner_id === user.id) {
    throw new HttpError(400, 'Không thể yêu cầu thuốc do chính bạn chia sẻ.');
  }
  if (med.owner_role === 'staff') {
    const member = await query<{ allowed: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM pharmacy.product p
         JOIN pharmacy.pharmacy ph ON ph.id = p.pharmacy_id
         JOIN core.org_member member ON member.org_id = ph.org_id
         WHERE p.id = $1 AND member.user_id = $2 AND member.active
       ) AS allowed`,
      [medicineId, user.id],
    );
    if (member.rows[0]?.allowed) {
      throw new HttpError(400, 'Không thể yêu cầu thuốc thuộc nhà thuốc của bạn.');
    }
  }

  try {
    const requestId = await withTransaction(async (client) => {
      if (med.owner_role === 'patient') {
        const listing = await client.query<{ quantity_base: number; status: string }>(
          `SELECT quantity_base, status
           FROM sharing.listing
           WHERE id = $1
           FOR UPDATE`,
          [medicineId],
        );
        if (!listing.rows[0] || listing.rows[0].status !== 'approved' || listing.rows[0].quantity_base < quantity) {
          throw new HttpError(400, 'Nguồn thuốc không còn đủ số lượng để yêu cầu.');
        }
        const created = await client.query<{ id: string }>(
          `INSERT INTO sharing.request (listing_id, requester_user_id, quantity_base, message)
           VALUES ($1, $2, $3, $4)
           RETURNING id`,
          [medicineId, user.id, quantity, typeof body.note === 'string' ? body.note : null],
        );
        return `sharing:${created.rows[0].id}`;
      }

      const product = await client.query<{ pharmacy_id: string; unit_id: string }>(
        `SELECT p.pharmacy_id, unit.id AS unit_id
         FROM pharmacy.product p
         JOIN pharmacy.product_unit unit ON unit.product_id = p.id AND unit.is_base
         WHERE p.id = $1 AND p.active
         FOR UPDATE OF p, unit`,
        [medicineId],
      );
      if (!product.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc trong kho.');
      const stock = await client.query<{ qty_base: number; expiry_date: string }>(
        `SELECT s.qty_base, b.expiry_date
         FROM pharmacy.stock s
         JOIN pharmacy.batch b ON b.id = s.batch_id
         WHERE s.product_id = $1 AND s.pharmacy_id = $2 AND s.qty_base > 0
         FOR UPDATE OF s`,
        [medicineId, product.rows[0].pharmacy_id],
      );
      const available = stock.rows
        .filter((row) => row.expiry_date >= new Date().toISOString().slice(0, 10))
        .reduce((sum, row) => sum + row.qty_base, 0);
      const reserved = await client.query<{ quantity: number }>(
        `SELECT COALESCE(SUM(qty_base), 0)::integer AS quantity
         FROM pharmacy.reservation
         WHERE product_id = $1 AND pharmacy_id = $2
           AND status IN ('pending','confirmed') AND expires_at > now()`,
        [medicineId, product.rows[0].pharmacy_id],
      );
      if (available - reserved.rows[0].quantity < quantity) {
        throw new HttpError(400, 'Nguồn thuốc không còn đủ số lượng để yêu cầu.');
      }
      const created = await client.query<{ id: string }>(
        `INSERT INTO pharmacy.reservation (
           user_id, pharmacy_id, product_id, unit_id, qty_base, expires_at
         )
         VALUES ($1, $2, $3, $4, $5, now() + interval '24 hours')
         RETURNING id`,
        [user.id, product.rows[0].pharmacy_id, medicineId, product.rows[0].unit_id, quantity],
      );
      return `pharmacy:${created.rows[0].id}`;
    });
    return NextResponse.json(await findRequest(requestId), { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'Bạn đã gửi yêu cầu cho mặt hàng này trước đó.');
    }
    throw error;
  }
});
