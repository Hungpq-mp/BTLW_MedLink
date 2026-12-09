import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { hashPassword, publicUser, requireUser, USER_SELECT } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { handler, HttpError, readBody } from '@/server/http';
import type { User } from '@/types';

export const POST = handler(async (req) => {
  const user = await requireUser(req);
  if (!user.mustChangePassword) {
    throw new HttpError(400, 'Tài khoản không yêu cầu đổi mật khẩu.');
  }
  const body = await readBody(req);
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  if (!currentPassword || !newPassword) {
    throw new HttpError(400, 'Cần nhập mật khẩu hiện tại và mật khẩu mới.');
  }
  if (currentPassword === newPassword) {
    throw new HttpError(400, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
  }
  const passwordHash = await hashPassword(newPassword);

  const saved = await withTransaction(async (client) => {
    const identity = await client.query<{ password_hash: string }>(
      `SELECT password_hash FROM core.auth_identity WHERE user_id=$1 FOR UPDATE`,
      [user.id],
    );
    if (!identity.rows[0] || !(await bcrypt.compare(currentPassword, identity.rows[0].password_hash))) {
      throw new HttpError(401, 'Mật khẩu hiện tại không chính xác.');
    }
    await client.query(
      `UPDATE core.auth_identity SET password_hash=$1, updated_at=now() WHERE user_id=$2`,
      [passwordHash, user.id],
    );
    await client.query(
      `UPDATE core.app_user SET must_change_password=false, updated_at=now() WHERE id=$1`,
      [user.id],
    );
    const result = await client.query<User>(
      `${USER_SELECT} WHERE u.id=$1 AND u.deleted_at IS NULL`,
      [user.id],
    );
    return result.rows[0];
  });
  return NextResponse.json(publicUser(saved));
});
