import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import type { PrescriptionMedicine } from '@/types';

export const GET = authed(['patient'], async (_req, { user }) => {
  const saved = await query<{ medicines: PrescriptionMedicine[] }>(
    'SELECT medicines FROM core.patient_prescription WHERE user_id = $1',
    [user.id],
  );
  return NextResponse.json({ medicines: saved.rows[0]?.medicines ?? [] });
});

export const PUT = authed(['patient'], async (req, { user }) => {
  const body = await readBody(req);
  if (!Array.isArray(body.medicines) || body.medicines.length > 30) {
    throw new HttpError(400, 'Danh sách thuốc không hợp lệ (tối đa 30 thuốc).');
  }

  const medicines: PrescriptionMedicine[] = body.medicines.map((item: unknown) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new HttpError(400, 'Thông tin thuốc không hợp lệ.');
    }
    const row = item as Record<string, unknown>;
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    const quantity = Number(row.quantity);
    const unit = typeof row.unit === 'string' ? row.unit.trim() : '';
    if (!name || name.length > 120 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) {
      throw new HttpError(400, 'Tên thuốc hoặc số lượng không hợp lệ.');
    }
    if (!unit || unit.length > 24 || !/^[\p{L}\p{N} -]+$/u.test(unit)) {
      throw new HttpError(400, 'Đơn vị thuốc không hợp lệ.');
    }
    if (typeof row.prescriptionRequired !== 'boolean') {
      throw new HttpError(400, 'Cần chọn loại thuốc kê đơn hay không kê đơn.');
    }
    return { name, quantity, unit, prescriptionRequired: row.prescriptionRequired };
  });

  const saved = await query<{ medicines: PrescriptionMedicine[] }>(
    `INSERT INTO core.patient_prescription (user_id, medicines)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (user_id) DO UPDATE
       SET medicines = EXCLUDED.medicines, updated_at = now()
     RETURNING medicines`,
    [user.id, JSON.stringify(medicines)],
  );
  return NextResponse.json({ medicines: saved.rows[0].medicines });
});
