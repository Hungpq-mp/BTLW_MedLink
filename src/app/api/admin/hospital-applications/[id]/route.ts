import { NextResponse } from 'next/server';
import { authed, hospitalInitialPasswordHash, normalizePhone } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  const action = String(body.action || '').trim();
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'Hành động không hợp lệ.');
  const initialPasswordHash = action === 'approve' ? await hospitalInitialPasswordHash() : null;

  const saved = await withTransaction(async (client): Promise<Record<string, unknown>> => {
    const application = await client.query(
      `SELECT * FROM core.hospital_application WHERE id = $1 FOR UPDATE`,
      [params.id],
    );
    if (!application.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    const row = application.rows[0] as Record<string, unknown>;
    if (row.status !== 'pending') throw new HttpError(409, 'Yêu cầu đã được xử lý.');

    if (action === 'reject') {
      const reason = String(body.reason || '').trim();
      if (!reason) throw new HttpError(400, 'Cần lý do từ chối.');
      await client.query(
        `UPDATE core.hospital_application
         SET status = 'rejected', rejection_reason = $1, reviewed_by = $2,
             reviewed_at = now(), updated_at = now()
         WHERE id = $3`,
        [reason, user.id, params.id],
      );
      return { ...row, status: 'rejected', rejection_reason: reason };
    }

    const phone = normalizePhone(row.phone);
    const representativePhone = normalizePhone(row.representative_phone);
    const createdUser = await client.query<{ id: string }>(
      `INSERT INTO core.app_user (phone_e164, display_name, email, status, must_change_password)
       VALUES ($1,$2,$3,'active',true)
       RETURNING id`,
      [representativePhone, String(row.representative_name), String(row.contact_email).toLowerCase()],
    );
    const userId = createdUser.rows[0].id;
    await client.query(
      `INSERT INTO core.auth_identity (user_id, username, password_hash)
       VALUES ($1,$2,$3)`,
      [userId, String(row.requested_username), initialPasswordHash],
    );
    const organization = await client.query<{ id: string }>(
      `INSERT INTO core.organization (
         name, type, tax_code, address_text, phone, status, verified_at, verified_by
       ) VALUES ($1,'hospital',$2,$3,$4,'active',now(),$5)
       RETURNING id`,
      [String(row.hospital_name), String(row.license_no || ''), String(row.address_text || ''), phone, user.id],
    );
    const hospitalId = organization.rows[0].id;
    await client.query(
      `INSERT INTO core.org_member (
         org_id, user_id, role, active, license_verified_at
       ) VALUES ($1,$2,'hospital_admin',true,now())`,
      [hospitalId, userId],
    );
    await client.query(
      `INSERT INTO core.user_role (user_id, role_code, granted_by)
       VALUES ($1,'hospital_admin',$2)
       ON CONFLICT (user_id, role_code) DO UPDATE SET
         revoked_at = NULL, granted_by = EXCLUDED.granted_by, granted_at = now()`,
      [userId, user.id],
    );
    await client.query(
      `UPDATE core.hospital_application
       SET status='approved', hospital_id=$1, representative_user_id=$2,
           reviewed_by=$3, reviewed_at=now(), updated_at=now()
       WHERE id=$4`,
      [hospitalId, userId, user.id, params.id],
    );
    await client.query(
      `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,'approve_hospital_application','hospital_application',$2,$3)`,
      [user.id, params.id, JSON.stringify({ hospital_id: hospitalId, representative_user_id: userId })],
    );
    return { ...row, status: 'approved', hospital_id: hospitalId, representative_user_id: userId };
  });

  return NextResponse.json(saved);
});
