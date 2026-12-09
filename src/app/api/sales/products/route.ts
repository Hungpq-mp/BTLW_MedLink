import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError } from '@/server/http';
import type { SaleProduct } from '@/types';

interface ProductUnitRow {
  product_id: string;
  product_name: string;
  base_unit: string;
  unit_id: string;
  unit_name: string;
  to_base_qty: number;
  available_quantity: number;
  unit_price_vnd: number;
}

export const GET = authed(['staff', 'admin'], async (_req, { user }) => {
  const pharmacy = await query<{ id: string }>(
    `SELECT ph.id
     FROM pharmacy.pharmacy ph
     JOIN core.organization org ON org.id = ph.org_id
     JOIN core.org_member member ON member.org_id = org.id AND member.user_id = $1
       AND member.active AND member.revoked_at IS NULL
     WHERE ph.status = 'active' AND org.status = 'active'
     ORDER BY (member.role = 'owner') DESC, ph.created_at
     LIMIT 1`,
    [user.id],
  );
  if (!pharmacy.rows[0]) {
    throw new HttpError(403, 'Tài khoản chưa được liên kết với nhà thuốc đang hoạt động.');
  }

  const result = await query<ProductUnitRow>(
    `SELECT p.id AS product_id, p.name AS product_name, p.base_unit,
            u.id AS unit_id, u.name AS unit_name, u.to_base_qty,
            GREATEST(
              COALESCE(SUM(FLOOR(
                CASE WHEN b.id IS NOT NULL THEN s.qty_base::numeric ELSE 0 END / u.to_base_qty
              )), 0)
              - COALESCE((
                SELECT SUM(r.qty_base)::integer
                FROM pharmacy.reservation r
                WHERE r.pharmacy_id=p.pharmacy_id AND r.product_id=p.id
                  AND r.status IN ('pending','confirmed') AND r.expires_at>now()
              ), 0) / u.to_base_qty,
              0
            )::integer AS available_quantity,
            price.price_vnd::double precision AS unit_price_vnd
     FROM pharmacy.product p
     JOIN pharmacy.product_unit u ON u.product_id = p.id AND u.sellable
     LEFT JOIN pharmacy.stock s
       ON s.product_id = p.id
       AND s.pharmacy_id = p.pharmacy_id
       AND s.qty_base > 0
     LEFT JOIN pharmacy.batch b
       ON b.id = s.batch_id AND b.expiry_date >= current_date
     LEFT JOIN LATERAL (
       SELECT current_price.price_vnd
       FROM pharmacy.price current_price
       WHERE current_price.product_id = p.id
         AND current_price.unit_id = u.id
         AND current_price.valid_from <= now()
         AND (current_price.valid_to IS NULL OR current_price.valid_to > now())
       ORDER BY current_price.valid_from DESC
       LIMIT 1
     ) price ON true
     WHERE p.pharmacy_id = $1 AND p.active AND price.price_vnd IS NOT NULL
     GROUP BY p.id, p.name, p.base_unit, u.id, u.name, u.to_base_qty, u.sort_order, price.price_vnd
     HAVING COALESCE(SUM(FLOOR(
       CASE WHEN b.id IS NOT NULL THEN s.qty_base::numeric ELSE 0 END / u.to_base_qty
     )), 0) > 0
     ORDER BY p.name, u.sort_order`,
    [pharmacy.rows[0].id],
  );

  const products = new Map<string, SaleProduct>();
  for (const row of result.rows) {
    let product = products.get(row.product_id);
    if (!product) {
      product = {
        id: row.product_id,
        name: row.product_name,
        baseUnit: row.base_unit,
        units: [],
      };
      products.set(row.product_id, product);
    }
    product.units.push({
      id: row.unit_id,
      name: row.unit_name,
      toBaseQty: Number(row.to_base_qty),
      availableQuantity: Number(row.available_quantity),
      unitPrice: Number(row.unit_price_vnd),
    });
  }
  return NextResponse.json(Array.from(products.values()));
});
