import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import {
  AVAILABLE_MEDICINES_FILTER,
  MEDICINE_SQL,
  MEDICINE_STATUSES,
  PHARMACY_PRODUCT_OWNERSHIP,
} from '@/server/medicines';

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const GET = authed(['staff', 'admin', 'patient'], async (req, { user }) => {
  const scope = req.nextUrl.searchParams.get('scope');
  if (scope === 'network' || user.role === 'patient') {
    const rows = await query(`${MEDICINE_SQL} ${AVAILABLE_MEDICINES_FILTER} ORDER BY m.name`);
    return NextResponse.json(rows.rows);
  }
  if (user.role === 'admin' || user.role === 'super_admin') {
    const rows = await query(`${MEDICINE_SQL} ORDER BY m.created_at DESC`);
    return NextResponse.json(rows.rows);
  }
  const rows = await query(
    `${MEDICINE_SQL}
     WHERE m.owner_id = $1 OR (${PHARMACY_PRODUCT_OWNERSHIP})
     ORDER BY m.created_at DESC`,
    [user.id],
  );
  return NextResponse.json(rows.rows);
});

export const POST = authed(['staff', 'admin', 'patient'], async (req, { user }) => {
  const body = await readBody(req);
  const { name, form, quantity, expiry, ingredient, supplier, notes, status } = body;
  if (typeof name !== 'string' || !name.trim()) throw new HttpError(400, 'Cần tên thuốc.');

  const qty = Number(quantity);
  if (!Number.isSafeInteger(qty) || qty < 1) {
    throw new HttpError(400, 'Số lượng phải là số nguyên dương.');
  }

  if (user.role === 'patient') {
    if (name.trim().length > 120 || String(notes || '').length > 500) {
      throw new HttpError(400, 'Tên thuốc tối đa 120 ký tự và ghi chú tối đa 500 ký tự.');
    }
    if (body.communityDonation !== true || body.safetyConfirmed !== true) {
      throw new HttpError(400, 'Cần xác nhận thuốc không kê đơn, còn nguyên bao bì và đủ điều kiện chia sẻ.');
    }
    if (!isDate(expiry)) throw new HttpError(400, 'Cần nhập hạn sử dụng hợp lệ.');
    const expiryDate = new Date(`${expiry}T00:00:00.000Z`);
    const minimumExpiry = new Date();
    minimumExpiry.setUTCHours(0, 0, 0, 0);
    minimumExpiry.setUTCDate(minimumExpiry.getUTCDate() + 90);
    if (expiryDate < minimumExpiry) {
      throw new HttpError(400, 'Thuốc chia sẻ phải còn hạn sử dụng ít nhất 3 tháng.');
    }

    const catalog = await query<{
      id: string;
      name: string;
      strength: string | null;
      dosage_form: string | null;
      base_unit: string;
      rx_class: string;
    }>(
      `SELECT id, name, strength, dosage_form, base_unit, rx_class
       FROM pharmacy.drug
       WHERE lower(regexp_replace(core.f_unaccent(concat_ws(' ', name, strength)), '[[:space:]]', '', 'g')) =
             lower(regexp_replace(core.f_unaccent($1), '[[:space:]]', '', 'g'))
          OR lower(regexp_replace(core.f_unaccent(name), '[[:space:]]', '', 'g')) =
             lower(regexp_replace(core.f_unaccent($1), '[[:space:]]', '', 'g'))
       ORDER BY CASE WHEN rx_class = 'otc' THEN 0 ELSE 1 END
       LIMIT 1`,
      [name.trim()],
    );
    if (catalog.rows[0] && catalog.rows[0].rx_class !== 'otc') {
      throw new HttpError(400, 'Không thể chia sẻ thuốc kê đơn hoặc thuốc kiểm soát đặc biệt.');
    }

    const created = await query<{ id: string }>(
      `INSERT INTO sharing.listing (
         owner_user_id, drug_id, drug_name, strength, dosage_form, quantity_base,
         unit, expiry_date, original_packaging, opened, notes, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, false, $9, 'pending_review')
       RETURNING id`,
      [
        user.id,
        catalog.rows[0]?.id ?? null,
        catalog.rows[0]?.name ?? name.trim(),
        catalog.rows[0]?.strength ?? null,
        form || catalog.rows[0]?.dosage_form || null,
        qty,
        catalog.rows[0]?.base_unit || 'vien',
        expiry,
        notes || null,
      ],
    );
    const full = await query(`${MEDICINE_SQL} WHERE m.id = $1`, [created.rows[0].id]);
    return NextResponse.json(full.rows[0], { status: 201 });
  }

  if (status !== undefined && !MEDICINE_STATUSES.includes(status)) {
    throw new HttpError(400, 'Trạng thái thuốc không hợp lệ.');
  }
  if (!isDate(expiry)) throw new HttpError(400, 'Cần nhập hạn sử dụng hợp lệ.');

  const createdId = await withTransaction(async (client) => {
    const requestedPharmacyId = body.pharmacyId === undefined ? null : String(body.pharmacyId);
    if (requestedPharmacyId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedPharmacyId)) {
      throw new HttpError(400, 'Mã nhà thuốc không hợp lệ.');
    }
    const pharmacy = user.role === 'admin' || user.role === 'super_admin'
      ? await client.query<{ id: string }>(
          `SELECT ph.id
           FROM pharmacy.pharmacy ph
           JOIN core.organization org ON org.id = ph.org_id AND org.status = 'active'
           WHERE ph.status = 'active' AND ($1::uuid IS NULL OR ph.id = $1)
           ORDER BY ph.created_at
           LIMIT 1`,
          [requestedPharmacyId],
        )
      : await client.query<{ id: string }>(
          `SELECT ph.id
           FROM pharmacy.pharmacy ph
           JOIN core.organization org ON org.id = ph.org_id AND org.status = 'active'
           JOIN core.org_member member ON member.org_id = org.id AND member.user_id = $1 AND member.active
           WHERE ph.status = 'active'
           ORDER BY (member.role = 'owner') DESC, ph.created_at
           LIMIT 1`,
          [user.id],
        );
    if (!pharmacy.rows[0]) {
      throw new HttpError(403, 'Tài khoản chưa được liên kết với nhà thuốc đang hoạt động.');
    }

    const drug = await client.query<{ id: string }>(
      `SELECT id FROM pharmacy.drug
       WHERE lower(regexp_replace(core.f_unaccent(concat_ws(' ', name, strength)), '[[:space:]]', '', 'g')) =
             lower(regexp_replace(core.f_unaccent($1), '[[:space:]]', '', 'g'))
          OR lower(regexp_replace(core.f_unaccent(name), '[[:space:]]', '', 'g')) =
             lower(regexp_replace(core.f_unaccent($1), '[[:space:]]', '', 'g'))
       ORDER BY CASE WHEN rx_class = 'otc' THEN 0 ELSE 1 END
       LIMIT 1`,
      [name.trim()],
    );
    const baseUnit = typeof body.unit === 'string' && /^[a-z0-9_-]{1,24}$/i.test(body.unit)
      ? body.unit
      : 'vien';
    const product = await client.query<{ id: string }>(
      `INSERT INTO pharmacy.product (
         pharmacy_id, drug_id, sku, name, category, base_unit,
         metadata, allow_loose_sale, min_stock_base, active
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, false, 0, $8)
       RETURNING id`,
      [
        pharmacy.rows[0].id,
        drug.rows[0]?.id ?? null,
        `MED-${randomUUID()}`,
        name.trim(),
        drug.rows[0] ? 'drug' : 'other',
        baseUnit,
        JSON.stringify({
          form: form || null,
          ingredient: ingredient || null,
          supplier: supplier || null,
          notes: notes || null,
        }),
        status !== 'pending',
      ],
    );
    const productId = product.rows[0].id;
    const unit = await client.query<{ id: string }>(
      `INSERT INTO pharmacy.product_unit (product_id, code, name, to_base_qty, is_base)
       VALUES ($1, $2, $3, 1, true)
       RETURNING id`,
      [productId, baseUnit, form || baseUnit],
    );
    const batch = await client.query<{ id: string }>(
      `INSERT INTO pharmacy.batch (product_id, batch_no, expiry_date)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [productId, `OPEN-${randomUUID()}`, expiry],
    );
    await client.query(
      `INSERT INTO pharmacy.stock_movement (
         pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
         ref_type, ref_id, reason, created_by
       )
       VALUES ($1, $2, $3, 'receipt', $4, 'medicine_api', $2, $5, $6)`,
      [pharmacy.rows[0].id, productId, batch.rows[0].id, qty, supplier || notes || null, user.id],
    );
    return productId;
  });

  const full = await query(`${MEDICINE_SQL} WHERE m.id = $1`, [createdId]);
  return NextResponse.json(full.rows[0], { status: 201 });
});
