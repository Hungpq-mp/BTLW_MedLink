import { NextResponse } from 'next/server';
import { hashPassword, newToken, normalizePhone } from '@/server/auth';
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
  const { name, roleTitle, unit, email, phone, license, message } = await readBody(req);
  if (!name || !email || !unit) throw new HttpError(400, 'Cần họ tên, email và đơn vị công tác.');
  const normalizedEmail = String(email).trim().toLowerCase();
  const username = await uniqueUsername(normalizedEmail.split('@')[0]);
  const passwordHash = await hashPassword(newToken());
  const normalizedPhone = normalizePhone(phone);
  const organizationType = String(roleTitle || '').toLowerCase().includes('dược')
    ? 'pharmacy_owner'
    : 'hospital';
  const memberRole = organizationType === 'pharmacy_owner' ? 'pharmacist' : 'hospital_staff';
  try {
    await withTransaction(async (client) => {
      const created = await client.query<{ id: string }>(
        `INSERT INTO core.app_user (phone_e164, display_name, email, workplace, bio)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [normalizedPhone, String(name).trim(), normalizedEmail, String(unit).trim(), [roleTitle, message].filter(Boolean).join('\n') || null],
      );
      const userId = created.rows[0].id;
      await client.query(
        `INSERT INTO core.auth_identity (user_id, username, password_hash)
         VALUES ($1, $2, $3)`,
        [userId, username, passwordHash],
      );
      const organization = await client.query<{ id: string }>(
        `INSERT INTO core.organization (name, type, status, phone)
         VALUES ($1, $2, 'pending', $3)
         RETURNING id`,
        [String(unit).trim(), organizationType, normalizedPhone],
      );
      await client.query(
        `INSERT INTO core.org_member (org_id, user_id, role, license_no)
         VALUES ($1, $2, $3, $4)`,
        [organization.rows[0].id, userId, memberRole, license || null],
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
