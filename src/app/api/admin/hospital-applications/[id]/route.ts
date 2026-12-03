import { NextResponse } from 'next/server';
import { authed, hospitalInitialPasswordHash, normalizePhone } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';

interface Coordinates {
  lat: number;
  lng: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function geocodeHospitalAddress(address: string): Promise<Coordinates> {
  const apiKey = process.env.VIETMAP_API_KEY?.trim();
  if (!apiKey) {
    throw new HttpError(503, 'Chưa cấu hình VIETMAP_API_KEY để xác định vị trí bệnh viện.');
  }

  const searchUrl = new URL('https://maps.vietmap.vn/api/search/v4');
  searchUrl.searchParams.set('apikey', apiKey);
  searchUrl.searchParams.set('text', address);
  searchUrl.searchParams.set('display_type', '5');

  let searchResponse: Response;
  try {
    searchResponse = await fetch(searchUrl, { cache: 'no-store' });
  } catch {
    throw new HttpError(502, 'Không thể kết nối Vietmap để xác định vị trí bệnh viện.');
  }
  if (!searchResponse.ok) {
    throw new HttpError(502, `Vietmap Geocode trả về lỗi HTTP ${searchResponse.status}.`);
  }

  let candidates: unknown;
  try {
    candidates = await searchResponse.json();
  } catch {
    throw new HttpError(502, 'Vietmap Geocode trả về dữ liệu không hợp lệ.');
  }
  const firstCandidate = Array.isArray(candidates) ? candidates[0] : null;
  if (!isRecord(firstCandidate) || typeof firstCandidate.ref_id !== 'string' || !firstCandidate.ref_id) {
    throw new HttpError(422, 'Không tìm thấy vị trí từ địa chỉ bệnh viện. Vui lòng kiểm tra địa chỉ đầy đủ.');
  }

  const placeUrl = new URL('https://maps.vietmap.vn/api/place/v4');
  placeUrl.searchParams.set('apikey', apiKey);
  placeUrl.searchParams.set('refid', firstCandidate.ref_id);

  let placeResponse: Response;
  try {
    placeResponse = await fetch(placeUrl, { cache: 'no-store' });
  } catch {
    throw new HttpError(502, 'Không thể lấy tọa độ bệnh viện từ Vietmap.');
  }
  if (!placeResponse.ok) {
    throw new HttpError(502, `Vietmap Place trả về lỗi HTTP ${placeResponse.status}.`);
  }

  let place: unknown;
  try {
    place = await placeResponse.json();
  } catch {
    throw new HttpError(502, 'Vietmap Place trả về dữ liệu không hợp lệ.');
  }
  if (
    !isRecord(place)
    || typeof place.lat !== 'number'
    || typeof place.lng !== 'number'
    || !Number.isFinite(place.lat)
    || !Number.isFinite(place.lng)
    || Math.abs(place.lat) > 90
    || Math.abs(place.lng) > 180
  ) {
    throw new HttpError(502, 'Vietmap không trả về tọa độ bệnh viện hợp lệ.');
  }

  return { lat: place.lat, lng: place.lng };
}

export const PATCH = authed<{ id: string }>(['admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  const action = String(body.action || '').trim();
  if (!['approve', 'reject', 'sync'].includes(action)) throw new HttpError(400, 'Hành động không hợp lệ.');
  const initialPasswordHash = action === 'approve' ? await hospitalInitialPasswordHash() : null;
  let coordinates: Coordinates | undefined;
  if (action === 'approve' || action === 'sync') {
    const application = await query<{
      status: string;
      address_text: string | null;
      hospital_id: string | null;
    }>(
      `SELECT status, address_text, hospital_id FROM core.hospital_application WHERE id = $1`,
      [params.id],
    );
    if (!application.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    const expectedStatus = action === 'approve' ? 'pending' : 'approved';
    if (application.rows[0].status !== expectedStatus) {
      throw new HttpError(409, 'Trạng thái hồ sơ không phù hợp với thao tác.');
    }
    if (action === 'sync' && !application.rows[0].hospital_id) {
      throw new HttpError(409, 'Hồ sơ đã duyệt chưa liên kết với bệnh viện.');
    }
    const address = application.rows[0].address_text?.trim();
    if (!address) throw new HttpError(422, 'Hồ sơ chưa có địa chỉ để xác định tọa độ bệnh viện.');
    coordinates = await geocodeHospitalAddress(address);
  }

  const saved = await withTransaction(async (client): Promise<Record<string, unknown>> => {
    const application = await client.query(
      `SELECT * FROM core.hospital_application WHERE id = $1 FOR UPDATE`,
      [params.id],
    );
    if (!application.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
    const row = application.rows[0] as Record<string, unknown>;
    const expectedStatus = action === 'sync' ? 'approved' : 'pending';
    if (row.status !== expectedStatus) throw new HttpError(409, 'Yêu cầu đã được xử lý hoặc thay đổi trạng thái.');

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

    if (action === 'sync') {
      if (!coordinates || typeof row.hospital_id !== 'string') {
        throw new HttpError(409, 'Không thể xác định bệnh viện hoặc tọa độ để đồng bộ.');
      }
      const organization = await client.query<{ id: string }>(
        `SELECT id
         FROM core.organization
         WHERE id = $1 AND type = 'hospital' AND status = 'active'
         FOR UPDATE`,
        [row.hospital_id],
      );
      if (!organization.rows[0]) throw new HttpError(409, 'Bệnh viện không còn hoạt động.');

      const existingFacility = await client.query<{ id: string; active: boolean }>(
        `SELECT id, active
         FROM emergency.facility
         WHERE org_id = $1
         ORDER BY active DESC, created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [row.hospital_id],
      );
      if (existingFacility.rows[0]?.active) {
        return { ...row, facility_id: existingFacility.rows[0].id, facility_synced: true };
      }

      const facility = existingFacility.rows[0]
        ? await client.query<{ id: string }>(
            `UPDATE emergency.facility
             SET name = $1, level = 'hospital', address_text = $2,
                 location = ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography,
                 phone = $5, source = 'hospital_application',
                 verified_at = now(), verified_by = $6, active = true
             WHERE id = $7
             RETURNING id`,
            [
              String(row.hospital_name),
              String(row.address_text || ''),
              coordinates.lat,
              coordinates.lng,
              normalizePhone(row.phone),
              user.id,
              existingFacility.rows[0].id,
            ],
          )
        : await client.query<{ id: string }>(
            `INSERT INTO emergency.facility (
               org_id, name, level, address_text, location, phone,
               source, verified_at, verified_by
             ) VALUES (
               $1, $2, 'hospital', $3, ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography,
               $6, 'hospital_application', now(), $7
             )
             RETURNING id`,
            [
              row.hospital_id,
              String(row.hospital_name),
              String(row.address_text || ''),
              coordinates.lat,
              coordinates.lng,
              normalizePhone(row.phone),
              user.id,
            ],
          );
      await client.query(
        `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
         VALUES ($1,'sync_approved_hospital_facility','hospital_application',$2,$3)`,
        [user.id, params.id, JSON.stringify({ facility_id: facility.rows[0].id })],
      );
      return { ...row, facility_id: facility.rows[0].id, facility_synced: true };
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
    if (action === 'approve') {
      if (!coordinates) throw new HttpError(502, 'Không có tọa độ để tạo cơ sở bệnh viện.');
      await client.query(
        `INSERT INTO emergency.facility (
           org_id, name, level, address_text, location, phone,
           source, verified_at, verified_by
         ) VALUES (
           $1, $2, 'hospital', $3, ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography,
           $6, 'hospital_application', now(), $7
         )`,
        [
          hospitalId,
          String(row.hospital_name),
          String(row.address_text || ''),
          coordinates.lat,
          coordinates.lng,
          phone,
          user.id,
        ],
      );
    }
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
