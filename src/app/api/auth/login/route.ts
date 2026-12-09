import bcrypt from 'bcryptjs';
import { NextResponse, type NextRequest } from 'next/server';
import { publicUser, setAuthCookie, USER_SELECT } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, readBody } from '@/server/http';
import type { User } from '@/types';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function loginKey(req: NextRequest, identity: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')
    || 'local';
  return `${ip}:${identity.toLowerCase()}`;
}

export const POST = handler(async (req) => {
  const body = await readBody(req);
  const identity = String(body.identity || '').trim();
  const password = String(body.password || '');
  if (!identity || !password) throw new HttpError(400, 'Cần thông tin đăng nhập và mật khẩu.');
  const attemptKey = loginKey(req as NextRequest, identity);
  const now = Date.now();
  const attempt = loginAttempts.get(attemptKey);
  if (attempt && attempt.resetAt > now && attempt.count >= LOGIN_MAX_ATTEMPTS) {
    throw new HttpError(429, 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau.');
  }
  if (!attempt || attempt.resetAt <= now) {
    loginAttempts.set(attemptKey, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
  }

  const found = await query<User & { password_hash: string }>(
    `SELECT account.*, identity.password_hash
     FROM (${USER_SELECT}) account
     JOIN core.auth_identity identity ON identity.user_id = account.id
     WHERE lower(account.username) = lower($1)
        OR lower(account.email) = lower($1)
        OR account.phone = $1
     ORDER BY CASE WHEN account.status = 'active' THEN 0 ELSE 1 END
     LIMIT 1`,
    [identity],
  );
  const user = found.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    const current = loginAttempts.get(attemptKey);
    if (current) current.count += 1;
    throw new HttpError(401, 'Thông tin đăng nhập không đúng.');
  }
  if (user.status === 'pending') {
    const current = loginAttempts.get(attemptKey);
    if (current) current.count += 1;
    throw new HttpError(403, 'Tài khoản chuyên môn đang chờ quản trị viên duyệt.');
  }
  if (user.status === 'suspended') {
    const current = loginAttempts.get(attemptKey);
    if (current) current.count += 1;
    throw new HttpError(403, 'Tài khoản đã bị tạm khóa.');
  }
  loginAttempts.delete(attemptKey);
  return setAuthCookie(NextResponse.json(publicUser(user)), user);
});
