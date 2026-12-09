import { NextResponse } from 'next/server';
import { authed, getDepartmentIdForUser, hospitalInitialPasswordHash, normalizePhone, requireHospitalAdmin, USER_SELECT } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';

const allowedRoles = new Set(['doctor', 'nurse', 'pharmacist', 'staff', 'department_admin']);

export const GET = authed(['hospital_admin', 'department_admin'], async (_req, { user }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const departmentId = await getDepartmentIdForUser(user);
  const result = await query(
    `SELECT u.id, u.display_name AS name, u.email, u.phone_e164 AS phone,
            u.status, m.role, m.position, m.department_id, m.active, m.license_no,
            d.name AS department_name
     FROM core.org_member m
     JOIN core.app_user u ON u.id = m.user_id
     LEFT JOIN core.hospital_department d ON d.id = m.department_id
     WHERE m.org_id = $1
       AND u.deleted_at IS NULL
       AND ($2::uuid IS NULL OR m.department_id=$2)
     ORDER BY m.created_at DESC`,
    [hospitalId, departmentId],
  );
  return NextResponse.json(result.rows);
});

export const POST = authed(['hospital_admin', 'department_admin'], async (req, { user }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const departmentId = await getDepartmentIdForUser(user);
  const body = await readBody(req);
  const name = String(body.name || '').trim();
  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const role = String(body.role || 'staff');
  if (!name || !username || !email) throw new HttpError(400, 'Cần họ tên, tên đăng nhập và email.');
  if (!allowedRoles.has(role)) throw new HttpError(400, 'Không thể cấp vai trò này.');
  if (user.role === 'department_admin') {
    if (!departmentId) throw new HttpError(403, 'Quản trị khoa/phòng chưa được liên kết với khoa/phòng.');
    if (body.departmentId && String(body.departmentId) !== departmentId) {
      throw new HttpError(403, 'Không thể thêm nhân viên ngoài khoa/phòng được giao.');
    }
  }
  const targetDepartmentId = user.role === 'department_admin'
    ? departmentId
    : typeof body.departmentId === 'string' && body.departmentId.trim() ? body.departmentId.trim() : null;
  if (targetDepartmentId) {
    const department = await query<{ id: string }>(
      `SELECT id FROM core.hospital_department
       WHERE id=$1 AND hospital_id=$2 AND active`,
      [targetDepartmentId, hospitalId],
    );
    if (!department.rows[0]) throw new HttpError(404, 'Khoa/phòng không thuộc bệnh viện này.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Email không hợp lệ.');
  const initialPasswordHash = await hospitalInitialPasswordHash();

  try {
    const created = await withTransaction(async (client) => {
      const appUser = await client.query<{ id: string }>(
      `INSERT INTO core.app_user (phone_e164, display_name, email, status, must_change_password)
       VALUES ($1,$2,$3,'active',true) RETURNING id`,
        [normalizePhone(body.phone), name, email],
      );
      const userId = appUser.rows[0].id;
      await client.query(
        `INSERT INTO core.auth_identity (user_id, username, password_hash)
         VALUES ($1,$2,$3)`,
        [userId, username, initialPasswordHash],
      );
      await client.query(
        `INSERT INTO core.org_member (
           org_id, user_id, role, license_no, position, department_id, active
         ) VALUES ($1,$2,$3,$4,$5,$6,true)`,
        [hospitalId, userId, role, body.license || null, body.position || null,
          targetDepartmentId],
      );
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id, role_code) DO UPDATE SET revoked_at=NULL, granted_by=EXCLUDED.granted_by`,
        [userId, role, user.id],
      );
      await client.query(
        `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
         VALUES ($1,'create_hospital_member','hospital_member',$2,$3)`,
        [user.id, userId, JSON.stringify({ hospital_id: hospitalId, role })],
      );
      const saved = await client.query(`${USER_SELECT} WHERE u.id = $1`, [userId]);
      return saved.rows[0];
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.');
    throw err;
  }
});
