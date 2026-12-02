import { NextResponse } from 'next/server';
import { authed, hospitalInitialPasswordHash, requireHospitalAdmin } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['staff', 'hospital_admin'], async (req, { user, params }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const body = await readBody(req);
  const action = String(body.action || '');
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'Hành động không hợp lệ.');
  const initialPasswordHash = action === 'approve' ? await hospitalInitialPasswordHash() : null;

  await withTransaction(async (client) => {
    const result = await client.query(
      `SELECT * FROM core.hospital_membership_application
       WHERE id=$1 AND hospital_id=$2 AND status='pending' FOR UPDATE`,
      [params.id, hospitalId],
    );
    if (!result.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu thuộc bệnh viện này.');
    const row = result.rows[0] as Record<string, unknown>;

    if (action === 'reject') {
      await client.query(
        `UPDATE core.hospital_membership_application
         SET status='rejected', rejection_reason=$1, reviewed_by=$2,
             reviewed_at=now(), updated_at=now() WHERE id=$3`,
        [body.reason || 'Yêu cầu không được chấp thuận.', user.id, params.id],
      );
    } else {
      const position = String(row.position || '').toLowerCase();
      const role = position.includes('dược') ? 'pharmacist'
        : position.includes('điều dưỡng') ? 'nurse'
          : position.includes('bác sĩ') ? 'doctor'
            : 'staff';
      await client.query(
        `INSERT INTO core.org_member (
           org_id, user_id, role, license_no, position, department_id, active
         ) VALUES ($1,$2,$3,$4,$5,$6,true)
         ON CONFLICT (org_id, user_id, role) DO UPDATE SET
           active=true, revoked_at=NULL, license_no=EXCLUDED.license_no,
           position=EXCLUDED.position, department_id=EXCLUDED.department_id`,
        [hospitalId, row.user_id, role, row.license_no, row.position, row.department_id],
      );
      await client.query(
        `UPDATE core.app_user SET status='active', must_change_password=true WHERE id=$1`,
        [row.user_id],
      );
      await client.query(
        `UPDATE core.auth_identity SET password_hash=$1, updated_at=now() WHERE user_id=$2`,
        [initialPasswordHash, row.user_id],
      );
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1,$2,$3)
         ON CONFLICT (user_id, role_code) DO UPDATE SET revoked_at=NULL, granted_by=EXCLUDED.granted_by`,
        [row.user_id, role, user.id],
      );
      await client.query(
        `UPDATE core.hospital_membership_application
         SET status='approved', reviewed_by=$1, reviewed_at=now(), updated_at=now()
         WHERE id=$2`,
        [user.id, params.id],
      );
    }
  });
  return NextResponse.json({ ok: true });
});
