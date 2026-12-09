import { NextResponse } from 'next/server';
import { authed, hashPassword, normalizePhone, USER_SELECT } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';
import { sendMail } from '@/server/mail';

export const POST = authed(['admin'], async (req, { user }) => {
  const { name, username, email, phone, hospital, license, password } = await readBody(req);
  if (!name || !username || !email || !hospital) {
    throw new HttpError(400, 'Cần họ tên, tên đăng nhập, email và đơn vị.');
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new HttpError(400, 'Địa chỉ email không hợp lệ.');
  }
  const passwordHash = await hashPassword(password);
  const normalizedPhone = normalizePhone(phone);
  try {
    const user = await withTransaction(async (client) => {
      const created = await client.query<{ id: string }>(
        `INSERT INTO core.app_user (phone_e164, display_name, email, workplace, must_change_password)
         VALUES ($1, $2, $3, $4, true)
         RETURNING id`,
        [normalizedPhone, String(name).trim(), normalizedEmail, String(hospital).trim()],
      );
      const userId = created.rows[0].id;
      await client.query(
        `INSERT INTO core.auth_identity (user_id, username, password_hash)
         VALUES ($1, $2, $3)`,
        [userId, String(username).trim(), passwordHash],
      );
      let organization = await client.query<{ id: string }>(
        `SELECT id FROM core.organization
         WHERE lower(name) = lower($1) AND type = 'hospital' AND status = 'active'
         ORDER BY created_at LIMIT 1`,
        [String(hospital).trim()],
      );
      if (!organization.rows[0]) {
        organization = await client.query<{ id: string }>(
          `INSERT INTO core.organization (name, type, status, phone, verified_at, verified_by)
           VALUES ($1, 'hospital', 'active', $2, now(), $3)
           RETURNING id`,
          [String(hospital).trim(), normalizedPhone, user.id],
        );
      }
      await client.query(
        `INSERT INTO core.org_member (org_id, user_id, role, license_no, license_verified_at)
         VALUES ($1, $2, 'hospital_staff', $3, CASE WHEN $3::text IS NULL THEN NULL ELSE now() END)`,
        [organization.rows[0].id, userId, license || null],
      );
      const saved = await client.query<{ id: string; name: string; username: string; email: string | null }>(
        `${USER_SELECT} WHERE u.id = $1`,
        [userId],
      );
      return saved.rows[0];
    });
    if (user.email) {
      await sendMail({
        to: user.email,
        subject: 'Tài khoản nhân viên MedLink',
        text: `Xin chào ${user.name},\n\nTài khoản nhân viên MedLink của bạn đã được tạo.\nTên đăng nhập: ${user.username}\nMật khẩu do quản trị viên cấp trực tiếp, không gửi trong email này.\nNếu cần đặt lại mật khẩu, mở ${process.env.APP_URL || 'http://localhost:3000'}/auth/forgot.\n`,
      });
    }
    return NextResponse.json(user, { status: 201 });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.');
    throw err;
  }
});
