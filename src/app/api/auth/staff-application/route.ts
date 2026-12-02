import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { hashPassword, normalizePhone } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { handler, HttpError, isUniqueViolation, readBody } from '@/server/http';

async function uniqueUsername(base: string): Promise<string> {
  const cleaned = (base || 'user').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'user';
  let candidate = cleaned;
  for (let i = 0; i < 5; i += 1) {
    const found = await query('SELECT user_id FROM core.auth_identity WHERE lower(username) = lower($1)', [candidate]);
    if (!found.rows.length) return candidate;
    candidate = `${cleaned}${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return `${cleaned}${Date.now()}`;
}

export const POST = handler(async (req) => {
  const { name, roleTitle, hospitalId, unit, email, phone, license, message, departmentId, position } = await readBody(req);
  if (!name || !email || (!hospitalId && !unit)) throw new HttpError(400, 'Cần họ tên, email và bệnh viện.');
  const normalizedEmail = String(email).trim().toLowerCase();
  const username = await uniqueUsername(normalizedEmail.split('@')[0]);
  const passwordHash = await hashPassword(crypto.randomBytes(24).toString('hex'));
  const normalizedPhone = normalizePhone(phone);
  try {
    await withTransaction(async (client) => {
      let hospital = hospitalId
        ? await client.query<{ id: string }>(`SELECT id FROM core.organization WHERE id=$1 AND type='hospital' AND status='active'`, [hospitalId])
        : await client.query<{ id: string }>(`SELECT id FROM core.organization WHERE lower(name)=lower($1) AND type='hospital' AND status='active' ORDER BY created_at LIMIT 1`, [String(unit).trim()]);
      if (!hospital.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện đang hoạt động.');

      let user = await client.query<{ id: string }>(
        `SELECT id FROM core.app_user WHERE lower(email)=lower($1)`,
        [normalizedEmail],
      );
      let userId = user.rows[0]?.id;
      if (!userId) {
        const created = await client.query<{ id: string }>(
          `INSERT INTO core.app_user (phone_e164, display_name, email, workplace, bio, status)
           VALUES ($1,$2,$3,$4,$5,'pending') RETURNING id`,
          [normalizedPhone, String(name).trim(), normalizedEmail, String(unit || '').trim(), [roleTitle, message].filter(Boolean).join('\n') || null],
        );
        userId = created.rows[0].id;
        await client.query(
          `INSERT INTO core.auth_identity (user_id, username, password_hash)
           VALUES ($1,$2,$3)`,
          [userId, username, passwordHash],
        );
      }
      await client.query(
        `INSERT INTO core.hospital_membership_application (
           hospital_id, user_id, department_id, position, license_no, note, status
         ) VALUES ($1,$2,$3,$4,$5,$6,'pending')
         ON CONFLICT (hospital_id, user_id) DO UPDATE SET
           department_id=EXCLUDED.department_id, position=EXCLUDED.position,
           license_no=EXCLUDED.license_no, note=EXCLUDED.note,
           status='pending', rejection_reason=NULL, reviewed_at=NULL, updated_at=now()`,
        [hospital.rows[0].id, userId, departmentId || null, position || roleTitle || null, license || null, message || null],
      );
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Email này đã có trong hệ thống.');
    throw err;
  }
  return NextResponse.json(
    { message: 'Đã ghi nhận yêu cầu. Quản trị viên sẽ duyệt tài khoản chuyên môn.' },
    { status: 201 },
  );
});
