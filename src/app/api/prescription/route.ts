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

export const POST = authed(['patient'], async (req) => {
  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > 10 * 1024 * 1024 + 64 * 1024) {
    throw new HttpError(413, 'Ảnh đơn thuốc phải nhỏ hơn 10 MB.');
  }

  const formData = await req.formData();
  const image = formData.get('image');
  if (!(image instanceof File) || image.size === 0) {
    throw new HttpError(400, 'Vui lòng chọn ảnh đơn thuốc hợp lệ.');
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) {
    throw new HttpError(415, 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
  }
  if (image.size > 10 * 1024 * 1024) {
    throw new HttpError(413, 'Ảnh đơn thuốc phải nhỏ hơn 10 MB.');
  }

  const ocrBaseUrl = process.env.OCR_URL || `http://127.0.0.1:${process.env.OCR_PORT || '5001'}`;
  let response: Response;
  try {
    const form = new FormData();
    form.append('image', image, image.name || 'prescription-image');
    response = await fetch(`${ocrBaseUrl.replace(/\/+$/, '')}/ocr/prescription`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new HttpError(504, 'Nhận dạng ảnh mất quá nhiều thời gian. Vui lòng thử ảnh rõ hơn.');
    }
    throw new HttpError(503, 'Dịch vụ nhận dạng ảnh chưa sẵn sàng. Hãy khởi động OCR server rồi thử lại.');
  }

  if (!response.ok) {
    throw new HttpError(502, 'Dịch vụ nhận dạng không xử lý được ảnh. Vui lòng thử ảnh khác.');
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new HttpError(502, 'Dịch vụ nhận dạng trả về dữ liệu không hợp lệ.');
  }
  if (
    typeof result !== 'object'
    || result === null
    || (result as { success?: unknown }).success !== true
    || !Array.isArray((result as { items?: unknown }).items)
    || typeof (result as { rawText?: unknown }).rawText !== 'string'
  ) {
    throw new HttpError(502, 'Dịch vụ nhận dạng trả về kết quả không hợp lệ.');
  }

  const payload = result as { items: unknown[]; rawText: string };
  if (payload.items.length > 30) {
    throw new HttpError(502, 'Dịch vụ nhận dạng trả về quá nhiều kết quả.');
  }
  const items: PrescriptionMedicine[] = payload.items.map((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new HttpError(502, 'Dịch vụ nhận dạng trả về thuốc không hợp lệ.');
    }
    const row = item as Record<string, unknown>;
    if (
      typeof row.name !== 'string'
      || !row.name.trim()
      || row.name.trim().length > 120
      || typeof row.quantity !== 'number'
      || !Number.isSafeInteger(row.quantity)
      || row.quantity < 1
      || row.quantity > 10000
      || typeof row.unit !== 'string'
      || !/^[\p{L}\p{N} -]{1,24}$/u.test(row.unit)
    ) {
      throw new HttpError(502, 'Dịch vụ nhận dạng trả về thuốc không hợp lệ.');
    }
    return {
      name: row.name.trim(),
      quantity: row.quantity,
      unit: row.unit,
      prescriptionRequired: true,
    };
  });

  return NextResponse.json({ items, rawText: payload.rawText.slice(0, 4000) });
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
