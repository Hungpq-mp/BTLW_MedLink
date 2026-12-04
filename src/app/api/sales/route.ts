import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

interface SaleRow {
  id: string;
  sale_no: string;
  status: 'draft' | 'paid';
  subtotal_vnd: number;
  discount_vnd: number;
  vat_vnd: number;
  total_vnd: number;
  customer_name: string | null;
  sold_at: string;
  payment_method: 'cash' | 'vietqr';
  payment_status: 'pending' | 'succeeded';
  qr_payload: string | null;
  qr_image_url: string | null;
}

async function getPharmacyId(userId: string): Promise<string> {
  const result = await query<{ id: string }>(
    `SELECT ph.id
     FROM pharmacy.pharmacy ph
     JOIN core.organization org ON org.id = ph.org_id
     JOIN core.org_member member ON member.org_id = org.id AND member.user_id = $1
       AND member.active AND member.revoked_at IS NULL
     WHERE ph.status = 'active' AND org.status = 'active'
     ORDER BY (member.role = 'owner') DESC, ph.created_at
     LIMIT 1`,
    [userId],
  );
  if (!result.rows[0]) throw new HttpError(403, 'Tài khoản chưa được liên kết với nhà thuốc đang hoạt động.');
  return result.rows[0].id;
}

export const GET = authed(['staff', 'admin'], async (_req, { user }) => {
  const pharmacyId = await getPharmacyId(user.id);
  const result = await query<SaleRow>(
    `SELECT s.id, s.sale_no, s.status, s.subtotal_vnd, s.discount_vnd, s.vat_vnd, s.total_vnd,
            s.sold_at, c.name AS customer_name,
            COALESCE(p.method, 'cash') AS payment_method,
            COALESCE(p.status, 'pending') AS payment_status,
            p.qr_payload,
            NULL::text AS qr_image_url
     FROM pharmacy.sale s
     LEFT JOIN pharmacy.customer c ON c.id = s.customer_id
     LEFT JOIN LATERAL (
       SELECT method, status, qr_payload
       FROM pharmacy.payment
       WHERE sale_id = s.id
       ORDER BY created_at DESC
       LIMIT 1
     ) p ON true
     WHERE s.pharmacy_id = $1
     ORDER BY s.sold_at DESC
     LIMIT 100`,
    [pharmacyId],
  );
  return NextResponse.json(result.rows.map(row => ({
    id: row.id,
    saleNo: row.sale_no,
    status: row.status === 'paid' ? 'paid' : 'draft',
    subtotal: Number(row.subtotal_vnd),
    discount: Number(row.discount_vnd),
    vat: Number(row.vat_vnd),
    total: Number(row.total_vnd),
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    qrPayload: row.qr_payload,
    qrImageUrl: null,
    customerName: row.customer_name,
    soldAt: row.sold_at,
    items: [],
  })));
});

export const POST = authed(['staff', 'admin'], async (req, { user }) => {
  const body = await readBody(req);
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new HttpError(400, 'Hóa đơn cần ít nhất một loại thuốc.');
  if (body.paymentMethod !== 'cash' && body.paymentMethod !== 'vietqr') {
    throw new HttpError(400, 'Phương thức thanh toán không hợp lệ.');
  }
  const discount = Number(body.discount || 0);
  if (!Number.isSafeInteger(discount) || discount < 0) {
    throw new HttpError(400, 'Giảm giá không hợp lệ.');
  }

  const pharmacyId = await getPharmacyId(user.id);
  const invoice = await withTransaction(async (client) => {
    let subtotal = 0;
    const saleNo = `HD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 6).toUpperCase()}`;
    let customerId: string | null = null;
    if (typeof body.customerName === 'string' && body.customerName.trim()) {
      const customer = await client.query<{ id: string }>(
        `INSERT INTO pharmacy.customer (pharmacy_id, name)
         VALUES ($1, $2)
         RETURNING id`,
        [pharmacyId, body.customerName.trim()],
      );
      customerId = customer.rows[0].id;
    }
    const sale = await client.query<{ id: string }>(
      `INSERT INTO pharmacy.sale (
         pharmacy_id, sale_no, cashier_id, customer_id,
         subtotal_vnd, discount_vnd, vat_vnd, total_vnd, status, note
       )
       VALUES ($1, $2, $3, $4, 0, $5, 0, 0, 'draft', NULL)
       RETURNING id`,
      [pharmacyId, saleNo, user.id, customerId, discount],
    );
    const saleId = sale.rows[0].id;
    const preparedItems: Array<{
      medicineId: string;
      name: string;
      quantity: number;
      unitId: string;
      unitName: string;
      unitPrice: number;
      lineTotal: number;
    }> = [];

    for (const rawItem of items) {
      if (typeof rawItem !== 'object' || rawItem === null) throw new HttpError(400, 'Dòng thuốc không hợp lệ.');
      const medicineId = String((rawItem as Record<string, unknown>).medicineId || '');
      const unitId = String((rawItem as Record<string, unknown>).unitId || '');
      const quantity = Number((rawItem as Record<string, unknown>).quantity);
      if (!medicineId || !unitId) {
        throw new HttpError(400, 'Thuốc hoặc đơn vị bán không hợp lệ.');
      }
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new HttpError(400, 'Số lượng bán phải là số nguyên dương.');
      }
      const product = await client.query<{
        id: string;
        name: string;
        unit_id: string;
        unit_name: string;
        to_base_qty: number;
        unit_price_vnd: number | null;
      }>(
        `SELECT p.id, p.name, u.id AS unit_id, u.name AS unit_name, u.to_base_qty,
                (SELECT price.price_vnd::double precision
                 FROM pharmacy.price price
                 WHERE price.product_id = p.id AND price.unit_id = u.id
                   AND price.valid_from <= now()
                   AND (price.valid_to IS NULL OR price.valid_to > now())
                 ORDER BY price.valid_from DESC LIMIT 1) AS unit_price_vnd
         FROM pharmacy.product p
         JOIN pharmacy.product_unit u
           ON u.product_id = p.id AND u.id = $2 AND u.sellable
         WHERE p.id = $1 AND p.pharmacy_id = $3 AND p.active`,
        [medicineId, unitId, pharmacyId],
      );
      if (!product.rows[0]) throw new HttpError(404, 'Không tìm thấy thuốc trong kho nhà thuốc.');
      if (product.rows[0].unit_price_vnd === null) {
        throw new HttpError(400, `Chưa cấu hình giá bán cho đơn vị ${product.rows[0].unit_name} của thuốc "${product.rows[0].name}".`);
      }
      const unitPrice = Math.max(0, Math.round(Number(product.rows[0].unit_price_vnd)));
      const toBaseQty = Number(product.rows[0].to_base_qty);
      const quantityBase = quantity * toBaseQty;
      if (!Number.isSafeInteger(quantityBase)) throw new HttpError(400, 'Số lượng quy đổi vượt giới hạn.');
      const lineTotal = unitPrice * quantity;
      if (!Number.isSafeInteger(lineTotal)) throw new HttpError(400, 'Thành tiền vượt giới hạn cho phép.');

      let remaining = quantity;
      const batches = await client.query<{ batch_id: string; qty_base: number }>(
        `SELECT s.batch_id, s.qty_base
         FROM pharmacy.stock s
         JOIN pharmacy.batch b ON b.id = s.batch_id
         WHERE s.pharmacy_id = $1 AND s.product_id = $2
           AND b.expiry_date >= current_date AND s.qty_base > 0
         ORDER BY b.expiry_date, b.created_at
         FOR UPDATE OF s`,
        [pharmacyId, medicineId],
      );
      const reserved = await client.query<{ quantity: number }>(
        `SELECT COALESCE(SUM(qty_base),0)::integer AS quantity
         FROM pharmacy.reservation
         WHERE pharmacy_id=$1 AND product_id=$2
           AND status IN ('pending','confirmed') AND expires_at>now()`,
        [pharmacyId, medicineId],
      );
      const physicalUnits = batches.rows.reduce((sum, row) => sum + row.qty_base, 0);
      const available = Math.floor((physicalUnits - reserved.rows[0].quantity) / toBaseQty);
      if (available < quantity) throw new HttpError(400, `Thuốc "${product.rows[0].name}" không đủ tồn kho.`);

      for (const batch of batches.rows) {
        if (remaining <= 0) break;
        const sold = Math.min(Math.floor(batch.qty_base / toBaseQty), remaining);
        if (sold <= 0) continue;
        const soldBase = sold * toBaseQty;
        const batchTotal = unitPrice * sold;
        await client.query(
          `INSERT INTO pharmacy.sale_item (
             sale_id, product_id, unit_id, batch_id, qty_entered, qty_base,
             unit_price_vnd, line_total_vnd
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [saleId, medicineId, product.rows[0].unit_id, batch.batch_id, sold, soldBase, unitPrice, batchTotal],
        );
        await client.query(
          `INSERT INTO pharmacy.stock_movement (
             pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
             ref_type, ref_id, reason, created_by
           )
           VALUES ($1, $2, $3, 'sale', $4, 'sale', $5, 'Bán hàng qua hóa đơn', $6)`,
          [pharmacyId, medicineId, batch.batch_id, -soldBase, saleId, user.id],
        );
        remaining -= sold;
      }

      subtotal += lineTotal;
      if (!Number.isSafeInteger(subtotal)) throw new HttpError(400, 'Tổng hóa đơn vượt giới hạn cho phép.');
      preparedItems.push({
        medicineId,
        name: product.rows[0].name,
        quantity,
        unitId,
        unitName: product.rows[0].unit_name,
        unitPrice,
        lineTotal,
      });
    }

    if (discount > subtotal) throw new HttpError(400, 'Giảm giá không được lớn hơn tạm tính.');
    const total = subtotal - discount;
    if (total <= 0) throw new HttpError(400, 'Tổng hóa đơn phải lớn hơn 0.');
    await client.query(
      `UPDATE pharmacy.sale
       SET subtotal_vnd = $1, discount_vnd = $2, total_vnd = $3,
           status = $4, sold_at = now(), updated_at = now()
       WHERE id = $5`,
      [subtotal, discount, total, body.paymentMethod === 'cash' ? 'paid' : 'draft', saleId],
    );

    let qrPayload: string | null = null;
    let qrImageUrl: string | null = null;
    if (body.paymentMethod === 'vietqr') {
      const bank = process.env.VIETQR_BANK_ID;
      const account = process.env.VIETQR_ACCOUNT_NO;
      if (bank && account) {
        const addInfo = encodeURIComponent(`MedLink ${saleNo}`);
        qrPayload = `VietQR:${bank}:${account}:${total}:${saleNo}`;
        qrImageUrl = `https://img.vietqr.io/image/${encodeURIComponent(bank)}-${encodeURIComponent(account)}-compact2.png?amount=${total}&addInfo=${addInfo}`;
      } else {
        qrPayload = `MedLink demo VietQR ${saleNo}`;
      }
    }

    await client.query(
      `INSERT INTO pharmacy.payment (
         sale_id, method, amount_vnd, status, provider,
         qr_payload, expires_at, paid_at
       )
       VALUES ($1, $2, $3, $4, 'vietqr', $5, now() + interval '15 minutes', $6)`,
      [
        saleId,
        body.paymentMethod,
        total,
        body.paymentMethod === 'cash' ? 'succeeded' : 'pending',
        qrPayload,
        body.paymentMethod === 'cash' ? new Date() : null,
      ],
    );

    return {
      id: saleId,
      saleNo,
      status: body.paymentMethod === 'cash' ? 'paid' : 'draft',
      subtotal,
      discount,
      vat: 0,
      total,
      paymentMethod: body.paymentMethod,
      paymentStatus: body.paymentMethod === 'cash' ? 'succeeded' : 'pending',
      qrPayload,
      qrImageUrl,
      customerName: typeof body.customerName === 'string' ? body.customerName.trim() || null : null,
      soldAt: new Date().toISOString(),
      items: preparedItems,
    };
  });

  return NextResponse.json(invoice, { status: 201 });
});
