import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { normalizePhone } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, isUniqueViolation, readBody } from '@/server/http';

export const GET = handler(async (req) => {
  const referenceCode = req.nextUrl.searchParams.get('referenceCode')?.trim();
  if (!referenceCode) throw new HttpError(400, 'Cần mã yêu cầu đăng ký.');
  const result = await query(
    `SELECT reference_code AS "referenceCode", pharmacy_name AS "pharmacyName",
            status, rejection_reason AS "rejectionReason", created_at AS "createdAt",
            reviewed_at AS "reviewedAt"
     FROM core.pharmacy_application
     WHERE upper(reference_code) = upper($1)
     LIMIT 1`,
    [referenceCode],
  );
  if (!result.rows[0]) throw new HttpError(404, 'Không tìm thấy yêu cầu.');
  return NextResponse.json(result.rows[0]);
});

export const POST = handler(async (req) => {
  const body = await readBody(req);
  const required = [
    'pharmacyName', 'licenseNo', 'address', 'phone', 'contactEmail',
    'representativeName', 'representativePhone', 'responsibleLicenseNo', 'username',
  ];
  if (required.some((key) => !String(body[key] || '').trim())) {
    throw new HttpError(400, 'Vui lòng nhập đầy đủ thông tin bắt buộc.');
  }

  const contactEmail = String(body.contactEmail).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new HttpError(400, 'Email liên hệ không hợp lệ.');
  }
  const username = String(body.username).trim();
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    throw new HttpError(400, 'Tên đăng nhập chỉ gồm chữ, số, dấu . _ - và dài 3-40 ký tự.');
  }
  const phone = normalizePhone(body.phone);
  const representativePhone = normalizePhone(body.representativePhone);
  const existing = await query(
    `SELECT 1
     FROM core.auth_identity identity
     WHERE lower(identity.username) = lower($1)
     UNION ALL
     SELECT 1 FROM core.app_user
     WHERE lower(email) = lower($2) OR phone_e164 = $3
     UNION ALL
     SELECT 1 FROM core.pharmacy_application
     WHERE status = 'pending'
       AND (lower(contact_email) = lower($2) OR representative_phone = $3)
     LIMIT 1`,
    [username, contactEmail, representativePhone],
  );
  if (existing.rows.length) {
    throw new HttpError(409, 'Tên đăng nhập, email hoặc số điện thoại đã được sử dụng.');
  }

  const referenceCode = `MLP-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  try {
    const created = await query(
      `INSERT INTO core.pharmacy_application (
         reference_code, pharmacy_name, license_no, address_text, phone,
         contact_email, representative_name, representative_phone,
         responsible_license_no, requested_username
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, reference_code AS "referenceCode", status, created_at AS "createdAt"`,
      [
        referenceCode,
        String(body.pharmacyName).trim(),
        String(body.licenseNo).trim(),
        String(body.address).trim(),
        phone,
        contactEmail,
        String(body.representativeName).trim(),
        representativePhone,
        String(body.responsibleLicenseNo).trim(),
        username,
      ],
    );
    return NextResponse.json(created.rows[0], { status: 201 });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new HttpError(409, 'Tên đăng nhập, email, số điện thoại hoặc mã yêu cầu đã tồn tại.');
    }
    throw err;
  }
});
