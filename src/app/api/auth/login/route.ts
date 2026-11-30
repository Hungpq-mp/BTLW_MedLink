import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { publicUser, setAuthCookie, USER_COLUMNS } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, readBody } from '@/server/http';
import type { User } from '@/types';

export const POST = handler(async (req) => {
  const body = await readBody(req);
  const identity = String(body.identity || '').trim();
  const password = String(body.password || '');
  if (!identity || !password) throw new HttpError(400, 'Cần thông tin đăng nhập và mật khẩu.');

  const found = await query<User & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash
     FROM users
     WHERE lower(username) = lower($1) OR lower(email) = lower($1) OR phone = $1 OR lower(name) = lower($1)
     ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END
     LIMIT 1`,
    [identity],
  );
  const user = found.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'Thông tin đăng nhập không đúng.');
  }
  if (user.status === 'pending') throw new HttpError(403, 'Tài khoản chuyên môn đang chờ quản trị viên duyệt.');
  if (user.status === 'suspended') throw new HttpError(403, 'Tài khoản đã bị tạm khóa.');
  return setAuthCookie(NextResponse.json(publicUser(user)), user);
});
