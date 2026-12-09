import { NextResponse } from 'next/server';
import { authed, getDepartmentIdForUser, requireHospitalAdmin } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PATCH = authed<{ id: string }>(['hospital_admin', 'department_admin'], async (req, { user, params }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const departmentId = await getDepartmentIdForUser(user);
  const body = await readBody(req);
  if (!UUID_PATTERN.test(params.id)) throw new HttpError(400, 'Mã nhân viên không hợp lệ.');
  if (params.id === user.id) throw new HttpError(400, 'Không thể thay đổi tài khoản quản trị đang đăng nhập.');

  const allowedRoles = new Set(['doctor', 'nurse', 'pharmacist', 'staff', 'department_admin']);
  if (Object.prototype.hasOwnProperty.call(body, 'role')
    && (typeof body.role !== 'string' || !allowedRoles.has(body.role) || body.role === 'super_admin')) {
    throw new HttpError(403, 'Không được cấp vai trò ngoài phạm vi bệnh viện.');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'status')
    && (typeof body.status !== 'string' || !['active', 'suspended'].includes(body.status))) {
    throw new HttpError(400, 'Trạng thái không hợp lệ.');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'departmentId')) {
    if (body.departmentId !== null
      && (typeof body.departmentId !== 'string' || !UUID_PATTERN.test(body.departmentId))) {
      throw new HttpError(400, 'Mã khoa/phòng không hợp lệ.');
    }
  }
  for (const field of ['position', 'license'] as const) {
    if (Object.prototype.hasOwnProperty.call(body, field)
      && body[field] !== null
      && (typeof body[field] !== 'string' || body[field].trim() === '')) {
      throw new HttpError(400, `${field === 'position' ? 'Chức vụ' : 'Số giấy phép'} không hợp lệ.`);
    }
  }

  const saved = await withTransaction(async (client) => {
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
    if (departmentId && body.departmentId !== undefined && body.departmentId !== departmentId) {
      throw new HttpError(403, 'Không thể chuyển nhân viên sang khoa/phòng khác.');
    }
    if (body.departmentId !== undefined && body.departmentId !== null) {
      const department = await client.query<{ id: string }>(
        `SELECT id FROM core.hospital_department
         WHERE id=$1 AND hospital_id=$2 AND active`,
        [body.departmentId, hospitalId],
      );
      if (!department.rows[0]) throw new HttpError(404, 'Khoa/phòng không thuộc bệnh viện này.');
    }

    if (Object.prototype.hasOwnProperty.call(body, 'status')) {
      await client.query('UPDATE core.app_user SET status=$1, updated_at=now() WHERE id=$2', [body.status, params.id]);
      await client.query(
        `UPDATE core.org_member SET active=$1, revoked_at=$2
         WHERE org_id=$3 AND user_id=$4`,
        [body.status === 'active', body.status === 'suspended' ? new Date() : null, hospitalId, params.id],
      );
    }
    if (Object.prototype.hasOwnProperty.call(body, 'role')) {
      await client.query(
        `UPDATE core.org_member SET role=$1 WHERE org_id=$2 AND user_id=$3`,
        [body.role, hospitalId, params.id],
      );
      await client.query(
        `UPDATE core.user_role ur
         SET revoked_at=now()
         WHERE ur.user_id=$1
           AND ur.role_code NOT IN ('super_admin','hospital_admin')
           AND NOT EXISTS (
             SELECT 1 FROM core.org_member m
             WHERE m.user_id=ur.user_id
               AND m.role=ur.role_code
               AND m.active
               AND m.revoked_at IS NULL
           )`,
        [params.id],
      );
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id, role_code) DO UPDATE SET revoked_at=NULL, granted_by=EXCLUDED.granted_by`,
        [params.id, body.role, user.id],
      );
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    const addUpdate = (fragment: string, value: unknown) => {
      values.push(value);
      updates.push(`${fragment}=$${values.length}`);
    };
    if (Object.prototype.hasOwnProperty.call(body, 'departmentId')) addUpdate('department_id', body.departmentId);
    if (Object.prototype.hasOwnProperty.call(body, 'position')) addUpdate('position', body.position === null ? null : String(body.position).trim());
    if (Object.prototype.hasOwnProperty.call(body, 'license')) addUpdate('license_no', body.license === null ? null : String(body.license).trim());
    if (updates.length) {
      values.push(hospitalId, params.id);
      await client.query(
        `UPDATE core.org_member SET ${updates.join(', ')}
         WHERE org_id=$${values.length - 1} AND user_id=$${values.length}`,
        values,
      );
    }
    await client.query(
      `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,'update_hospital_member','hospital_member',$2,$3)`,
      [user.id, params.id, JSON.stringify({ hospital_id: hospitalId, changes: body })],
    );
    const result = await client.query(
      `SELECT u.id, u.display_name AS name, u.email, u.phone_e164 AS phone,
              u.status, m.role, m.position, m.department_id, m.active, m.license_no,
              d.name AS department_name
       FROM core.org_member m
       JOIN core.app_user u ON u.id=m.user_id
       LEFT JOIN core.hospital_department d ON d.id=m.department_id
       WHERE m.org_id=$1 AND m.user_id=$2`,
      [hospitalId, params.id],
    );
    return result.rows[0];
  });
  return NextResponse.json(saved);
});
