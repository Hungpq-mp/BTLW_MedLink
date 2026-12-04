import 'server-only';
import type { RequestStatus } from '@/types';
import { query, withTransaction } from './db';
import { HttpError } from './http';

export const REQUEST_SQL = `
  SELECT *
  FROM (
    SELECT
      'sharing:' || r.id::text AS id,
      'sharing'::text AS source,
      r.requester_user_id AS requester_id,
      l.id AS medicine_id,
      r.quantity_base AS quantity,
      r.status,
      r.message AS note,
      r.created_at,
      concat_ws(' ', l.drug_name, l.strength) AS medicine_name,
      l.dosage_form AS form,
      l.owner_user_id AS owner_id,
      l.quantity_base AS medicine_quantity,
      owner.workplace AS owner_hospital,
      requester.display_name AS requester_name,
      requester.workplace AS requester_hospital
    FROM sharing.request r
    JOIN sharing.listing l ON l.id = r.listing_id
    JOIN core.app_user owner ON owner.id = l.owner_user_id
    JOIN core.app_user requester ON requester.id = r.requester_user_id

    UNION ALL

    SELECT
      'pharmacy:' || r.id::text AS id,
      'pharmacy'::text AS source,
      r.user_id AS requester_id,
      p.id AS medicine_id,
      r.qty_base AS quantity,
      CASE
        WHEN r.status IN ('confirmed','picked_up') THEN 'accepted'
        WHEN r.status IN ('cancelled','expired') THEN 'declined'
        ELSE 'pending'
      END AS status,
      NULL::text AS note,
      r.created_at,
      p.name AS medicine_name,
      d.dosage_form AS form,
      owner.user_id AS owner_id,
      inventory.quantity AS medicine_quantity,
      org.name AS owner_hospital,
      requester.display_name AS requester_name,
      requester.workplace AS requester_hospital
    FROM pharmacy.reservation r
    JOIN pharmacy.product p ON p.id = r.product_id
    JOIN pharmacy.pharmacy ph ON ph.id = r.pharmacy_id
    JOIN core.organization org ON org.id = ph.org_id
    JOIN core.app_user requester ON requester.id = r.user_id
    LEFT JOIN pharmacy.drug d ON d.id = p.drug_id
    LEFT JOIN LATERAL (
      SELECT member.user_id
      FROM core.org_member member
      WHERE member.org_id = org.id AND member.active
      ORDER BY (member.role = 'owner') DESC, member.created_at
      LIMIT 1
    ) owner ON true
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(s.qty_base) FILTER (WHERE b.expiry_date >= current_date), 0)::integer AS quantity
      FROM pharmacy.stock s
      JOIN pharmacy.batch b ON b.id = s.batch_id
      WHERE s.product_id = p.id AND s.pharmacy_id = ph.id
    ) inventory ON true
  ) requests
`;

const REQUEST_ID_PATTERN = /^(sharing|pharmacy):([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

function parseRequestId(id: string) {
  const match = REQUEST_ID_PATTERN.exec(id);
  if (!match) throw new HttpError(400, 'Mã yêu cầu không hợp lệ.');
  return { source: match[1].toLowerCase(), id: match[2] };
}

export async function findRequest(id: string) {
  parseRequestId(id);
  const full = await query(`${REQUEST_SQL} WHERE requests.id = $1`, [id]);
  return full.rows[0];
}

interface TransitionOptions {
  onlyOwnerId?: string;
  stockErrorMessage: string;
}

export async function transitionRequest(
  requestKey: string,
  status: RequestStatus,
  { onlyOwnerId, stockErrorMessage }: TransitionOptions,
) {
  const { source, id } = parseRequestId(requestKey);
  return withTransaction(async (client) => {
    if (source === 'sharing') {
      const current = await client.query<{
        id: string;
        status: RequestStatus;
        quantity_base: number;
        listing_id: string;
        owner_user_id: string;
        listing_quantity: number;
        listing_status: string;
      }>(
        `SELECT r.id, r.status, r.quantity_base, l.id AS listing_id, l.owner_user_id,
                l.quantity_base AS listing_quantity, l.status AS listing_status
         FROM sharing.request r
         JOIN sharing.listing l ON l.id = r.listing_id
         WHERE r.id = $1
         FOR UPDATE OF r, l`,
        [id],
      );
      const row = current.rows[0];
      if (!row) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
      if (onlyOwnerId !== undefined && row.owner_user_id !== onlyOwnerId) {
        throw new HttpError(403, 'Chỉ chủ sở hữu nguồn thuốc mới xử lý yêu cầu này.');
      }

      if (status === 'accepted' && row.status !== 'accepted') {
        if (row.listing_status !== 'approved' || row.listing_quantity < row.quantity_base) {
          throw new HttpError(400, stockErrorMessage);
        }
        const remaining = row.listing_quantity - row.quantity_base;
        await client.query(
          `UPDATE sharing.listing
           SET quantity_base = CASE WHEN $2 = 'completed' THEN quantity_base ELSE $1 END,
               status = $2,
               updated_at = now()
           WHERE id = $3`,
          [remaining, remaining === 0 ? 'completed' : 'approved', row.listing_id],
        );
      } else if (row.status === 'accepted' && status !== 'accepted') {
        await client.query(
          `UPDATE sharing.listing
           SET quantity_base = CASE WHEN status = 'completed' THEN $1 ELSE quantity_base + $1 END,
               status = CASE WHEN status = 'completed' THEN 'approved' ELSE status END,
               updated_at = now()
           WHERE id = $2`,
          [row.quantity_base, row.listing_id],
        );
      }

      const saved = await client.query<{ status: RequestStatus }>(
        'UPDATE sharing.request SET status = $1 WHERE id = $2 RETURNING status',
        [status, id],
      );
      return { id: requestKey, status: saved.rows[0].status };
    }

    const current = await client.query<{
      id: string;
      status: string;
      product_id: string;
      pharmacy_id: string;
      user_id: string;
      qty_base: number;
    }>(
      `SELECT id, status, product_id, pharmacy_id, user_id, qty_base
       FROM pharmacy.reservation
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );
    const row = current.rows[0];
    if (!row) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    if (onlyOwnerId !== undefined) {
      const isMember = await client.query<{ allowed: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM pharmacy.pharmacy ph
           JOIN core.org_member member ON member.org_id = ph.org_id
           WHERE ph.id = $1 AND member.user_id = $2 AND member.active
         ) AS allowed`,
        [row.pharmacy_id, onlyOwnerId],
      );
      if (!isMember.rows[0]?.allowed) {
        throw new HttpError(403, 'Chỉ nhân viên nhà thuốc sở hữu mới xử lý yêu cầu này.');
      }
    }

    if (status === 'accepted' && row.status !== 'confirmed') {
      if (row.status === 'picked_up' || row.status === 'cancelled' || row.status === 'expired') {
        throw new HttpError(409, 'Phiếu giữ hàng đã kết thúc.');
      }
      const stock = await client.query<{ qty_base: number }>(
        `SELECT s.qty_base
         FROM pharmacy.stock s
         JOIN pharmacy.batch b ON b.id = s.batch_id
         WHERE s.product_id = $1 AND s.pharmacy_id = $2
           AND b.expiry_date >= current_date AND s.qty_base > 0
         FOR UPDATE OF s`,
        [row.product_id, row.pharmacy_id],
      );
      const quantityAvailable = stock.rows
        .reduce((sum, stockRow) => sum + stockRow.qty_base, 0);
      const reservations = await client.query<{ quantity: number }>(
        `SELECT COALESCE(SUM(qty_base), 0)::integer AS quantity
         FROM pharmacy.reservation
         WHERE product_id = $1 AND pharmacy_id = $2
           AND status IN ('pending','confirmed') AND expires_at > now() AND id <> $3`,
        [row.product_id, row.pharmacy_id, row.id],
      );
      if (quantityAvailable - reservations.rows[0].quantity < row.qty_base) {
        throw new HttpError(400, stockErrorMessage);
      }
    }
    if (status === 'picked_up') {
      const pickup = await client.query<{ status: string; expires_at: string }>(
        `SELECT status, expires_at FROM pharmacy.reservation WHERE id=$1 FOR UPDATE`,
        [id],
      );
      if (pickup.rows[0]?.status !== 'confirmed') {
        throw new HttpError(409, 'Chỉ phiếu đã xác nhận mới có thể ghi nhận nhận thuốc.');
      }
      if (new Date(pickup.rows[0].expires_at).getTime() <= Date.now()) {
        await client.query(`UPDATE pharmacy.reservation SET status='expired' WHERE id=$1`, [id]);
        throw new HttpError(409, 'Phiếu giữ hàng đã hết hạn.');
      }
      const stock = await client.query<{ pharmacy_id: string; batch_id: string; qty_base: number }>(
        `SELECT s.pharmacy_id, s.batch_id, s.qty_base
         FROM pharmacy.stock s
         JOIN pharmacy.batch b ON b.id=s.batch_id
         WHERE s.product_id=$1 AND s.pharmacy_id=$2
           AND b.expiry_date>=current_date AND s.qty_base>0
         ORDER BY b.expiry_date, b.created_at
         FOR UPDATE OF s`,
        [row.product_id, row.pharmacy_id],
      );
      let remaining = row.qty_base;
      for (const batch of stock.rows) {
        if (remaining <= 0) break;
        const sold = Math.min(batch.qty_base, remaining);
        await client.query(
          `INSERT INTO pharmacy.stock_movement (
             pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
             ref_type, ref_id, reason, created_by
           ) VALUES ($1,$2,$3,'sale',$4,'reservation',$5,'Nhận thuốc theo phiếu giữ hàng',$6)`,
          [row.pharmacy_id, row.product_id, batch.batch_id, -sold, id, onlyOwnerId ?? row.user_id],
        );
        remaining -= sold;
      }
      if (remaining > 0) throw new HttpError(400, stockErrorMessage);
      await client.query(
        `UPDATE pharmacy.reservation SET status='picked_up' WHERE id=$1`,
        [id],
      );
      return { id: `pharmacy:${id}`, status: 'picked_up' };
    }
    if (status === 'expired') {
      await client.query(
        `UPDATE pharmacy.reservation SET status='expired' WHERE id=$1 AND status IN ('pending','confirmed')`,
        [id],
      );
      return { id: `pharmacy:${id}`, status: 'expired' };
    }
    const pharmacyStatus = status === 'accepted'
      ? 'confirmed'
      : status === 'declined' || status === 'cancelled'
        ? 'cancelled'
        : 'pending';
    const saved = await client.query(
      'UPDATE pharmacy.reservation SET status = $1 WHERE id = $2 RETURNING id',
      [pharmacyStatus, id],
    );
    return { id: `pharmacy:${saved.rows[0].id}`, status };
  });
}
