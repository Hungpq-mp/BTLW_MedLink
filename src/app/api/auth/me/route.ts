import { NextResponse } from 'next/server';
import { authed, publicUser, USER_COLUMNS } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';
import type { User } from '@/types';

export const GET = authed(null, async (_req, { user }) => {
  return NextResponse.json(publicUser(user));
});

const EDITABLE_FIELDS = ['name', 'phone', 'email', 'age', 'address', 'condition', 'hospital', 'license', 'bio'] as const;

export const PATCH = authed(null, async (req, { user }) => {
  const body = await readBody(req);
  const updates: string[] = [];
  const values: unknown[] = [];
  for (const key of EDITABLE_FIELDS) {
    if (body[key] !== undefined) {
      values.push(key === 'email' && body[key] ? String(body[key]).trim().toLowerCase() : body[key]);
      updates.push(`${key} = $${values.length}`);
    }
  }
  if (!updates.length) return NextResponse.json(publicUser(user));

  values.push(user.id);
  try {
    const saved = await query<User>(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}
       RETURNING ${USER_COLUMNS}`,
      values,
    );
    return NextResponse.json(publicUser(saved.rows[0]));
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Email đã được tài khoản khác sử dụng.');
    throw err;
  }
});
