import { NextResponse } from 'next/server';
import { hashPassword, newToken } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, isUniqueViolation, readBody } from '@/server/http';

async function uniqueUsername(base: string): Promise<string> {
  const cleaned = (base || 'user').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'user';
  let candidate = cleaned;
  for (let i = 0; i < 5; i += 1) {
    const found = await query('SELECT id FROM users WHERE username = $1', [candidate]);
    if (!found.rows.length) return candidate;
    candidate = `${cleaned}${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return `${cleaned}${Date.now()}`;
}

export const POST = handler(async (req) => {
  const { name, roleTitle, unit, email, phone, license, message } = await readBody(req);
  if (!name || !email || !unit) throw new HttpError(400, 'Cần họ tên, email và đơn vị công tác.');
  const username = await uniqueUsername(String(email).split('@')[0]);
  const passwordHash = await hashPassword(newToken());
  try {
    await query(
      `INSERT INTO users (role, status, username, password_hash, name, phone, email, hospital, license, bio)
       VALUES ('staff', 'pending', $1, $2, $3, $4, $5, $6, $7, $8)`,
      [username, passwordHash, String(name).trim(), phone || null, String(email).trim().toLowerCase(), String(unit).trim(), license || null, [roleTitle, message].filter(Boolean).join('\n')],
    );
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Email này đã có trong hệ thống.');
    throw err;
  }
  return NextResponse.json(
    { message: 'Đã ghi nhận yêu cầu. Quản trị viên sẽ duyệt tài khoản chuyên môn.' },
    { status: 201 },
  );
});
