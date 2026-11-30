import { NextResponse } from 'next/server';
import { hashPassword, hashToken } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, readBody } from '@/server/http';

export const POST = handler(async (req) => {
  const body = await readBody(req);
  const token = String(body.token || '');
  const passwordHash = await hashPassword(body.password);
  const found = await query<{ id: number; user_id: number }>(
    `SELECT id, user_id FROM password_resets
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [hashToken(token)],
  );
  const row = found.rows[0];
  if (!row) throw new HttpError(400, 'Liên kết đặt lại mật khẩu không còn hiệu lực.');
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, row.user_id]);
  await query('UPDATE password_resets SET used_at = now() WHERE id = $1', [row.id]);
  return NextResponse.json({ message: 'Đã đặt lại mật khẩu. Bạn có thể đăng nhập.' });
});
