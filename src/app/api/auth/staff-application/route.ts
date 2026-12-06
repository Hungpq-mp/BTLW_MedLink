import { NextResponse } from 'next/server';
import { authed, normalizePhone } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const POST = authed(null, async (req, { user }) => {
  const { name, roleTitle, hospitalId, unit, email, phone, license, message, departmentId, position } = await readBody(req);
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    throw new HttpError(400, 'Họ tên không hợp lệ.');
  }
  if (typeof email !== 'string' || typeof hospitalId !== 'string' || !UUID_PATTERN.test(hospitalId)) {
    throw new HttpError(400, 'Email và mã bệnh viện không hợp lệ.');
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new HttpError(400, 'Email không hợp lệ.');
  }
  if (!user.email || normalizedEmail !== String(user.email).trim().toLowerCase()) {
    throw new HttpError(403, 'Email phải trùng với tài khoản đang đăng nhập.');
  }
  const normalizedPhone = normalizePhone(phone);
  await withTransaction(async (client) => {
    const hospital = await client.query<{ id: string }>(
      `SELECT id FROM core.organization
       WHERE id=$1 AND type='hospital' AND status='active'`,
      [hospitalId],
    );
    if (!hospital.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện đang hoạt động.');

    let targetDepartmentId: string | null = null;
    if (departmentId !== undefined && departmentId !== null) {
      if (typeof departmentId !== 'string' || !UUID_PATTERN.test(departmentId)) {
        throw new HttpError(400, 'Mã khoa/phòng không hợp lệ.');
      }
      const department = await client.query<{ id: string }>(
        `SELECT id FROM core.hospital_department
         WHERE id=$1 AND hospital_id=$2 AND active`,
        [departmentId, hospitalId],
      );
      if (!department.rows[0]) throw new HttpError(404, 'Khoa/phòng không thuộc bệnh viện này.');
      targetDepartmentId = department.rows[0].id;
    }

    const existing = await client.query<{ id: string; status: string }>(
      `SELECT id, status FROM core.hospital_membership_application
       WHERE hospital_id=$1 AND user_id=$2
       FOR UPDATE`,
      [hospitalId, user.id],
    );
    if (existing.rows[0]) {
      throw new HttpError(409, 'Bạn đã gửi yêu cầu tham gia bệnh viện này.');
    }

    await client.query(
      `UPDATE core.app_user
       SET phone_e164=COALESCE($1, phone_e164),
           display_name=$2,
           updated_at=now()
       WHERE id=$3`,
      [normalizedPhone, name.trim(), user.id],
    );
    await client.query(
      `INSERT INTO core.hospital_membership_application (
         hospital_id, user_id, department_id, position, license_no, note, status
       ) VALUES ($1,$2,$3,$4,$5,$6,'pending')`,
      [
        hospital.rows[0].id,
        user.id,
        targetDepartmentId,
        typeof position === 'string' && position.trim()
          ? position.trim()
          : typeof roleTitle === 'string' ? roleTitle.trim() : null,
        typeof license === 'string' ? license.trim() || null : null,
        typeof message === 'string' ? message.trim().slice(0, 1000) || null : null,
      ],
    );
  });
  return NextResponse.json(
    { message: 'Đã ghi nhận yêu cầu. Quản trị viên sẽ duyệt tài khoản chuyên môn.' },
    { status: 201 },
  );
});
