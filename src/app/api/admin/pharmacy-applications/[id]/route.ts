import { NextResponse } from 'next/server';
import { authed, hospitalInitialPasswordHash, normalizePhone } from '@/server/auth';
import { geocodeAddress } from '@/server/geocoding';
import { query, withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  const action = String(body.action || '').trim();
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'Hành động không hợp lệ.');
  const initialPasswordHash = action === 'approve' ? await hospitalInitialPasswordHash() : null;
  let coordinates: { lat: number; lng: number } | null = null;
  if (action === 'approve') {
    const application = await query<{ status: string; address_text: string }>(
      `SELECT status, address_text FROM core.pharmacy_application WHERE id = $1`,
      [params.id],
    );
    if (!application.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    if (application.rows[0].status !== 'pending') {
      throw new HttpError(409, 'Trạng thái hồ sơ không phù hợp với thao tác.');
    }
    coordinates = await geocodeAddress(application.rows[0].address_text, 'nhà thuốc');
  }

  try {
    const saved = await withTransaction(async (client): Promise<Record<string, unknown>> => {
      const application = await client.query(
        `SELECT * FROM core.pharmacy_application WHERE id = $1 FOR UPDATE`,
        [params.id],
      );
      if (!application.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
      const row = application.rows[0] as Record<string, unknown>;
      if (row.status !== 'pending') {
        throw new HttpError(409, 'Yêu cầu đã được xử lý hoặc thay đổi trạng thái.');
      }

      if (action === 'reject') {
        const reason = String(body.reason || '').trim();
        if (!reason) throw new HttpError(400, 'Cần lý do từ chối.');
        await client.query(
          `UPDATE core.pharmacy_application
           SET status = 'rejected', rejection_reason = $1, reviewed_by = $2,
               reviewed_at = now(), updated_at = now()
           WHERE id = $3`,
          [reason, user.id, params.id],
        );
        return { ...row, status: 'rejected', rejection_reason: reason };
      }

      if (!coordinates || !initialPasswordHash) {
        throw new HttpError(502, 'Thiếu dữ liệu vị trí hoặc mật khẩu ban đầu để tạo tài khoản.');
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
           name, type, address_text, phone, status, verified_at, verified_by
         ) VALUES ($1,'pharmacy_owner',$2,$3,'active',now(),$4)
         RETURNING id`,
        [String(row.pharmacy_name), String(row.address_text), phone, user.id],
      );
      const organizationId = organization.rows[0].id;
      const pharmacy = await client.query<{ id: string }>(
        `INSERT INTO pharmacy.pharmacy (
           org_id, name, license_no, responsible_person_name, responsible_license_no,
           address_text, location, phone, status, verified_at, verified_by
         ) VALUES (
           $1,$2,$3,$4,$5,$6,ST_SetSRID(ST_MakePoint($8,$7),4326)::geography,
           $9,'active',now(),$10
         )
         RETURNING id`,
        [
          organizationId,
          String(row.pharmacy_name),
          String(row.license_no),
          String(row.representative_name),
          String(row.responsible_license_no),
          String(row.address_text),
          coordinates.lat,
          coordinates.lng,
          phone,
          user.id,
        ],
      );
      await client.query(
        `INSERT INTO core.org_member (org_id, user_id, role, license_no, license_verified_at)
         VALUES ($1,$2,'owner',$3,now())`,
        [organizationId, userId, String(row.responsible_license_no)],
      );
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1,'pharmacist',$2)
         ON CONFLICT (user_id, role_code) DO UPDATE SET
           revoked_at = NULL, granted_by = EXCLUDED.granted_by, granted_at = now()`,
        [userId, user.id],
      );
      await client.query(
        `UPDATE core.pharmacy_application
         SET status='approved', pharmacy_id=$1, representative_user_id=$2,
             reviewed_by=$3, reviewed_at=now(), updated_at=now()
         WHERE id=$4`,
        [pharmacy.rows[0].id, userId, user.id, params.id],
      );
      await client.query(
        `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
         VALUES ($1,'approve_pharmacy_application','pharmacy_application',$2,$3)`,
        [user.id, params.id, JSON.stringify({ pharmacy_id: pharmacy.rows[0].id, representative_user_id: userId })],
      );
      return {
        ...row,
        status: 'approved',
        pharmacy_id: pharmacy.rows[0].id,
        representative_user_id: userId,
      };
    });
    return NextResponse.json(saved);
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new HttpError(409, 'Tên đăng nhập, email hoặc số điện thoại đã được sử dụng.');
    }
    throw err;
  }
});
