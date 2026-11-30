import { NextResponse } from 'next/server';
import { authed, hashPassword } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';
import { sendMail } from '@/server/mail';

export const POST = authed(['admin'], async (req) => {
  const { name, username, email, phone, hospital, license, password } = await readBody(req);
  if (!name || !username || !email || !hospital) {
    throw new HttpError(400, 'Cần họ tên, tên đăng nhập, email và đơn vị.');
  }
  const passwordHash = await hashPassword(password);
  try {
    const created = await query<{ name: string; username: string; email: string | null }>(
      `INSERT INTO users (role, status, username, password_hash, name, phone, email, hospital, license)
       VALUES ('staff', 'active', $1, $2, $3, $4, $5, $6, $7)
       RETURNING id, role, status, username, name, phone, email, hospital, license`,
      [String(username).trim(), passwordHash, String(name).trim(), phone || null, String(email).trim().toLowerCase(), String(hospital).trim(), license || null],
    );
    const user = created.rows[0];
    if (user.email) {
      await sendMail({
        to: user.email,
        subject: 'Tài khoản nhân viên An Mạch',
        text: `Xin chào ${user.name},\n\nTài khoản nhân viên An Mạch của bạn đã được tạo.\nTên đăng nhập: ${user.username}\nMật khẩu do quản trị viên cấp trực tiếp, không gửi trong email này.\nNếu cần đặt lại mật khẩu, mở ${process.env.APP_URL || 'http://localhost:3000'}/auth/forgot.\n`,
      });
    }
    return NextResponse.json(user, { status: 201 });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.');
    throw err;
  }
});
