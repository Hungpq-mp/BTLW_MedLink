import 'server-only';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextRequest, NextResponse } from 'next/server';
import type { User, UserRole } from '@/types';
import { query } from './db';
import { handler, HttpError } from './http';

export const AUTH_COOKIE = 'anmach_token';
const WEEK_SECONDS = 7 * 24 * 60 * 60;

/** Cột trả về cho người dùng đang đăng nhập (không có password_hash). */
export const USER_COLUMNS = 'id, role, status, username, name, phone, email, age, address, condition, hospital, license, bio';

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Thiếu JWT_SECRET trong môi trường production.');
  }
  return 'anmach-local-dev-secret';
}

export function signUser(user: Pick<User, 'id' | 'role'>): string {
  return jwt.sign({ id: user.id, role: user.role }, secret(), { expiresIn: '7d' });
}

export function setAuthCookie<R extends NextResponse>(res: R, user: Pick<User, 'id' | 'role'>): R {
  res.cookies.set(AUTH_COOKIE, signUser(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: WEEK_SECONDS,
    path: '/',
  });
  return res;
}

export function clearAuthCookie<R extends NextResponse>(res: R): R {
  res.cookies.set(AUTH_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}

/** Đọc cookie, xác thực JWT và nạp người dùng từ DB (tương đương middleware requireUser). */
export async function requireUser(req: NextRequest): Promise<User> {
  const token = req.cookies.get(AUTH_COOKIE)?.value;
  if (!token) throw new HttpError(401, 'Bạn cần đăng nhập.');

  let payload: { id: number };
  try {
    payload = jwt.verify(token, secret()) as unknown as { id: number };
  } catch {
    throw new HttpError(401, 'Phiên đăng nhập không hợp lệ.');
  }

  const result = await query<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [payload.id]);
  const user = result.rows[0];
  if (!user || user.status === 'suspended') {
    throw new HttpError(401, 'Tài khoản không còn hiệu lực.');
  }
  return user;
}

export function assertRole(user: User, roles: UserRole[]): void {
  if (!roles.includes(user.role)) {
    throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này.');
  }
  if (user.role !== 'admin' && user.status !== 'active') {
    throw new HttpError(403, 'Tài khoản đang chờ duyệt hoặc đã bị khóa.');
  }
}

interface AuthedContext<P> {
  user: User;
  params: P;
}

/**
 * Route Handler yêu cầu đăng nhập.
 * - roles = null  → chỉ cần đăng nhập (requireUser)
 * - roles = [...] → thêm kiểm tra vai trò (requireUser + requireRole)
 */
export function authed<P = Record<string, never>>(
  roles: UserRole[] | null,
  fn: (req: NextRequest, ctx: AuthedContext<P>) => Promise<Response>,
) {
  return handler<P>(async (req, ctx) => {
    const user = await requireUser(req);
    if (roles) assertRole(user, roles);
    return fn(req, { user, params: await ctx.params });
  });
}

export async function hashPassword(password: unknown): Promise<string> {
  if (!password || String(password).length < 8) {
    throw new HttpError(400, 'Mật khẩu cần tối thiểu 8 ký tự.');
  }
  return bcrypt.hash(String(password), 10);
}

export function publicUser<T extends object>(row: T): Omit<T, 'password_hash'> {
  const { password_hash: _omit, ...user } = row as T & { password_hash?: string };
  return user;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
  return crypto.randomBytes(32).toString('hex');
}
