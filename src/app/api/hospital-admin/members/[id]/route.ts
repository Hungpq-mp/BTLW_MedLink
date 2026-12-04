import { NextResponse } from 'next/server';
import { authed, getDepartmentIdForUser, requireHospitalAdmin } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['staff', 'hospital_admin', 'department_admin'], async (req, { user, params }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const departmentId = await getDepartmentIdForUser(user);
  const body = await readBody(req);
  if (params.id === user.id) throw new HttpError(400, 'Không thể thay đổi tài khoản quản trị đang đăng nhập.');

  const allowedRoles = new Set(['doctor', 'nurse', 'pharmacist', 'staff', 'department_admin']);
  if (body.role && (!allowedRoles.has(String(body.role)) || String(body.role) === 'super_admin')) {
    throw new HttpError(403, 'Không được cấp vai trò ngoài phạm vi bệnh viện.');
  }

  await withTransaction(async (client) => {
    const member = await client.query(
      `SELECT m.*, u.status AS user_status
       FROM core.org_member m JOIN core.app_user u ON u.id = m.user_id
       WHERE m.org_id=$1 AND m.user_id=$2 FOR UPDATE`,
      [hospitalId, params.id],
    );
    if (!member.rows[0]) throw new HttpError(404, 'Nhân viên không thuộc bệnh viện này.');
    if (departmentId && member.rows[0].department_id !== departmentId) {
      throw new HttpError(403, 'Nhân viên không thuộc khoa/phòng được quản lý.');
    }
    if (departmentId && body.departmentId !== undefined && String(body.departmentId || '') !== departmentId) {
      throw new HttpError(403, 'Không thể chuyển nhân viên sang khoa/phòng khác.');
    }

    if (body.status) {
      if (!['active', 'suspended'].includes(String(body.status))) throw new HttpError(400, 'Trạng thái không hợp lệ.');
      await client.query('UPDATE core.app_user SET status=$1 WHERE id=$2', [body.status, params.id]);
      await client.query(
        `UPDATE core.org_member SET active=$1, revoked_at=$2
         WHERE org_id=$3 AND user_id=$4`,
        [body.status === 'active', body.status === 'suspended' ? new Date() : null, hospitalId, params.id],
      );
    }
    if (body.role) {
      await client.query(
        `UPDATE core.org_member SET role=$1 WHERE org_id=$2 AND user_id=$3`,
        [body.role, hospitalId, params.id],
      );
      await client.query(
        `UPDATE core.user_role SET revoked_at=now()
         WHERE user_id=$1 AND role_code NOT IN ('super_admin','hospital_admin')`,
        [params.id],
      );
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id, role_code) DO UPDATE SET revoked_at=NULL, granted_by=EXCLUDED.granted_by`,
        [params.id, body.role, user.id],
      );
    }
    if (body.departmentId !== undefined || body.position !== undefined || body.license !== undefined) {
      await client.query(
        `UPDATE core.org_member
         SET department_id=$1, position=$2, license_no=$3
         WHERE org_id=$4 AND user_id=$5`,
        [body.departmentId || null, body.position || null, body.license || null, hospitalId, params.id],
      );
    }
    await client.query(
      `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,'update_hospital_member','hospital_member',$2,$3)`,
      [user.id, params.id, JSON.stringify({ hospital_id: hospitalId, changes: body })],
    );
  });
  return NextResponse.json({ ok: true });
});
