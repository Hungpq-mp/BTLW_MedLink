import { NextResponse } from 'next/server';
import { authed, USER_SELECT } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';
import { issueReset } from '@/server/passwordReset';

export const PATCH = authed<{ id: string }>(['admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  const { status, role } = body;
  if (status !== undefined && !['active', 'suspended', 'pending'].includes(status)) {
    throw new HttpError(400, 'Trạng thái tài khoản không hợp lệ.');
  }
  if (role !== undefined) {
    const allowed = new Set(['patient','staff','doctor','nurse','pharmacist','hospital_admin','department_admin','ops_admin','medical_reviewer','content_moderator']);
    if (!allowed.has(String(role))) throw new HttpError(400, 'Vai trò tài khoản không hợp lệ.');
  }
  if (params.id === user.id && status !== undefined && status !== 'active') {
    throw new HttpError(400, 'Không thể khóa tài khoản quản trị đang dùng.');
  }
  const before = await query<{ status: string; role: string; id: string; name: string; email: string | null }>(
    `${USER_SELECT} WHERE u.id = $1 AND u.deleted_at IS NULL`,
    [params.id],
  );
  if (!before.rows[0]) throw new HttpError(404, 'Không tìm thấy tài khoản.');

  const updated = await withTransaction(async (client) => {
    if (status !== undefined) {
      await client.query('UPDATE core.app_user SET status = $1 WHERE id = $2', [status, params.id]);
    }
    if (role !== undefined) {
      await client.query(
        `UPDATE core.user_role SET revoked_at=now()
         WHERE user_id=$1 AND role_code NOT IN ('super_admin')`,
        [params.id],
      );
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id, role_code) DO UPDATE SET revoked_at=NULL, granted_by=EXCLUDED.granted_by`,
        [params.id, role, user.id],
      );
    }
    if (status === 'active') {
      await client.query(
        'UPDATE core.org_member SET active = true WHERE user_id = $1',
        [params.id],
      );
      await client.query(
        `UPDATE core.organization o
         SET status = 'active', verified_at = COALESCE(o.verified_at, now())
         FROM core.org_member m
         WHERE m.org_id = o.id AND m.user_id = $1 AND o.status = 'pending'`,
        [params.id],
      );
    }
    const saved = await client.query<{ id: string; name: string; email: string | null }>(
      `${USER_SELECT} WHERE u.id = $1`,
      [params.id],
    );
    return saved.rows[0];
  });
  if (before.rows[0].status === 'pending' && status === 'active' && updated.email) {
    await issueReset({ id: updated.id, name: updated.name, email: updated.email });
  }
  const refreshed = await query(`${USER_SELECT} WHERE u.id = $1`, [params.id]);
  return NextResponse.json(refreshed.rows[0]);
});
