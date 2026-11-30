import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { issueReset } from '@/server/passwordReset';

export const PATCH = authed<{ id: string }>(['admin'], async (req, { user, params }) => {
  const { status } = await readBody(req);
  if (!['active', 'suspended', 'pending'].includes(status)) {
    throw new HttpError(400, 'Trạng thái tài khoản không hợp lệ.');
  }
  if (Number(params.id) === user.id && status !== 'active') {
    throw new HttpError(400, 'Không thể khóa tài khoản quản trị đang dùng.');
  }
  const before = await query<{ status: string }>('SELECT id, role, status, name, email, username FROM users WHERE id = $1', [params.id]);
  if (!before.rows[0]) throw new HttpError(404, 'Không tìm thấy tài khoản.');

  const saved = await query<{ id: number; name: string; email: string | null }>(
    `UPDATE users SET status = $1 WHERE id = $2
     RETURNING id, role, status, username, name, phone, email, hospital, license, bio`,
    [status, params.id],
  );
  const updated = saved.rows[0];
  if (before.rows[0].status === 'pending' && status === 'active' && updated.email) {
    await issueReset({ id: updated.id, name: updated.name, email: updated.email });
  }
  return NextResponse.json(updated);
});
