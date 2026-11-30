import 'server-only';
import type { RequestStatus } from '@/types';
import { query, withTransaction } from './db';
import { HttpError } from './http';

export const REQUEST_SQL = `
  SELECT r.id, r.requester_id, r.medicine_id, r.quantity, r.status, r.note, r.created_at,
         m.name AS medicine_name, m.form, m.owner_id, m.quantity AS medicine_quantity, u.hospital AS owner_hospital,
         ru.name AS requester_name, ru.hospital AS requester_hospital
  FROM share_requests r
  JOIN medicines m ON m.id = r.medicine_id
  JOIN users u ON u.id = m.owner_id
  JOIN users ru ON ru.id = r.requester_id
`;

export async function findRequest(id: string | number) {
  const full = await query(`${REQUEST_SQL} WHERE r.id = $1`, [id]);
  return full.rows[0];
}

interface TransitionOptions {
  /** Nếu có, chỉ chủ sở hữu thuốc này mới được xử lý (dùng cho nhân viên/bệnh nhân; admin bỏ qua). */
  onlyOwnerId?: number;
  stockErrorMessage: string;
}

/**
 * Đổi trạng thái yêu cầu chia sẻ và điều chỉnh tồn kho trong một transaction.
 * Khóa dòng FOR UPDATE để tránh duyệt trùng.
 */
export async function transitionRequest(
  id: string | number,
  status: RequestStatus,
  { onlyOwnerId, stockErrorMessage }: TransitionOptions,
) {
  return withTransaction(async (client) => {
    const current = await client.query<{
      id: number; status: RequestStatus; quantity: number;
      medicine_id: number; owner_id: number; stock: number; med_status: string;
    }>(
      `SELECT r.id, r.status, r.quantity, m.id AS medicine_id, m.owner_id, m.quantity AS stock, m.status AS med_status
       FROM share_requests r JOIN medicines m ON m.id = r.medicine_id WHERE r.id = $1 FOR UPDATE`,
      [id],
    );
    const row = current.rows[0];
    if (!row) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    if (onlyOwnerId !== undefined && row.owner_id !== onlyOwnerId) {
      throw new HttpError(403, 'Chỉ chủ sở hữu nguồn thuốc mới xử lý yêu cầu này.');
    }

    if (status === 'accepted' && row.status !== 'accepted') {
      if (row.stock < row.quantity) throw new HttpError(400, stockErrorMessage);
      const left = row.stock - row.quantity;
      await client.query(
        `UPDATE medicines SET quantity = $1, status = $2 WHERE id = $3`,
        [left, left === 0 ? 'reserved' : 'available', row.medicine_id],
      );
    } else if (row.status === 'accepted' && status !== 'accepted') {
      const restored = row.stock + row.quantity;
      await client.query(
        `UPDATE medicines SET quantity = $1, status = $2 WHERE id = $3`,
        [restored, row.med_status === 'reserved' && restored > 0 ? 'available' : row.med_status, row.medicine_id],
      );
    }

    const saved = await client.query<{ id: number; status: RequestStatus; quantity: number }>(
      `UPDATE share_requests SET status = $1 WHERE id = $2 RETURNING id, status, quantity`,
      [status, id],
    );
    return saved.rows[0];
  });
}
