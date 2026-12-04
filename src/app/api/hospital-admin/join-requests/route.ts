import { NextResponse } from 'next/server';
import { authed, getDepartmentIdForUser, requireHospitalAdmin } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['staff', 'hospital_admin', 'department_admin'], async (_req, { user }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const departmentId = await getDepartmentIdForUser(user);
  const result = await query(
    `SELECT a.id, a.status, a.position, a.license_no AS "licenseNo", a.note,
            a.created_at AS "createdAt", a.department_id AS "departmentId",
            d.name AS "departmentName", u.id AS "userId", u.display_name AS name,
            u.email, u.phone_e164 AS phone
     FROM core.hospital_membership_application a
     JOIN core.app_user u ON u.id=a.user_id
     LEFT JOIN core.hospital_department d ON d.id=a.department_id
     WHERE a.hospital_id=$1 AND a.status='pending'
       AND ($2::uuid IS NULL OR a.department_id=$2)
     ORDER BY a.created_at DESC`,
    [hospitalId, departmentId],
  );
  return NextResponse.json(result.rows);
});
