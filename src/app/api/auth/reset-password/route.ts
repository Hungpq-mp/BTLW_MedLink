import { NextResponse } from 'next/server';
import { hashPassword, hashToken } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { handler, HttpError, readBody } from '@/server/http';

export const POST = handler(async (req) => {
  const body = await readBody(req);
  const token = String(body.token || '');
  const passwordHash = await hashPassword(body.password);
  await withTransaction(async (client) => {
    const found = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM core.password_reset
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       FOR UPDATE`,
      [hashToken(token)],
    );
    const row = found.rows[0];
    if (!row) throw new HttpError(400, 'Liên kết đặt lại mật khẩu không còn hiệu lực.');
    await client.query(
      'UPDATE core.auth_identity SET password_hash = $1, updated_at = now() WHERE user_id = $2',
      [passwordHash, row.user_id],
    );
    await client.query(
      'UPDATE core.app_user SET must_change_password = false WHERE id = $1',
      [row.user_id],
    );
    await client.query('UPDATE core.password_reset SET used_at = now() WHERE id = $1', [row.id]);
  });
  return NextResponse.json({ message: 'Đã đặt lại mật khẩu. Bạn có thể đăng nhập.' });
});
