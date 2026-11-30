import { NextResponse } from 'next/server';
import { hashPassword, publicUser, setAuthCookie, USER_COLUMNS } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, isUniqueViolation, readBody } from '@/server/http';
import type { User } from '@/types';

export const POST = handler(async (req) => {
  const { username, name, phone, email, age, address, condition, password } = await readBody(req);
  if (!username || !name || !email) {
    throw new HttpError(400, 'Cần tên đăng nhập, họ tên và email.');
  }
  const passwordHash = await hashPassword(password);
  try {
    const created = await query<User>(
      `INSERT INTO users (role, status, username, password_hash, name, phone, email, age, address, condition)
       VALUES ('patient', 'active', $1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${USER_COLUMNS}`,
      [String(username).trim(), passwordHash, String(name).trim(), phone || null, String(email).trim().toLowerCase(), age || null, address || null, condition || null],
    );
    const user = created.rows[0];
    return setAuthCookie(NextResponse.json(publicUser(user), { status: 201 }), user);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.');
    throw err;
  }
});
