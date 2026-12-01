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

export const USER_SELECT = `
  SELECT
    u.id,
    CASE
      WHEN EXISTS (
        SELECT 1
        FROM core.user_role ur
        WHERE ur.user_id = u.id
          AND ur.role_code IN ('super_admin','ops_admin','medical_reviewer','content_moderator')
          AND ur.revoked_at IS NULL
          AND (ur.expires_at IS NULL OR ur.expires_at > now())
      ) THEN 'admin'
      WHEN member.user_id IS NOT NULL THEN 'staff'
      ELSE 'patient'
    END AS role,
    CASE
      WHEN u.status IN ('suspended','deleted') THEN 'suspended'
      WHEN u.status = 'pending' THEN 'pending'
      WHEN member.user_id IS NOT NULL
        AND (NOT member.active OR member.organization_status <> 'active') THEN 'pending'
      ELSE 'active'
    END AS status,
    COALESCE(identity.username, split_part(u.email, '@', 1), u.phone_e164, u.id::text) AS username,
    u.display_name AS name,
    u.phone_e164 AS phone,
    u.email,
    CASE WHEN u.birth_year IS NULL THEN NULL
         ELSE extract(year FROM current_date)::integer - u.birth_year END AS age,
    u.address_text AS address,
    profile.blood_type AS "bloodType",
    array_to_string(profile.conditions, ', ') AS condition,
    COALESCE(member.organization_name, u.workplace) AS hospital,
    member.license_no AS license,
    u.bio
  FROM core.app_user u
  LEFT JOIN core.auth_identity identity ON identity.user_id = u.id
  LEFT JOIN emergency.medical_profile profile ON profile.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT m.user_id, m.active, m.license_no, o.name AS organization_name,
           o.status AS organization_status
    FROM core.org_member m
    JOIN core.organization o ON o.id = m.org_id
    WHERE m.user_id = u.id
    ORDER BY (m.active AND o.status = 'active') DESC, m.created_at
    LIMIT 1
  ) member ON true
`;

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Thiếu JWT_SECRET trong môi trường production.');
  }
  return 'anmach-local-dev-secret';
}

export function signUser(user: Pick<User, 'id' | 'role'>): string {
  return jwt.sign({ id: user.id }, secret(), { expiresIn: '7d' });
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

  let userId: string;
  try {
    const payload = jwt.verify(token, secret()) as jwt.JwtPayload;
    if (typeof payload.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.id)) {
      throw new Error('Invalid user identifier');
    }
    userId = payload.id;
  } catch {
    throw new HttpError(401, 'Phiên đăng nhập không hợp lệ.');
  }

  const result = await query<User>(`${USER_SELECT} WHERE u.id = $1 AND u.deleted_at IS NULL`, [userId]);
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

export function normalizePhone(value: unknown): string | null {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const raw = String(value).trim();
  const digits = raw.replace(/[^\d]/g, '');
  const normalized = raw.startsWith('+')
    ? `+${digits}`
    : digits.startsWith('0')
      ? `+84${digits.slice(1)}`
      : `+${digits}`;
  if (!/^\+[1-9][0-9]{7,14}$/.test(normalized)) {
    throw new HttpError(400, 'Số điện thoại không hợp lệ.');
  }
  return normalized;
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
