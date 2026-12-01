import { NextResponse } from 'next/server';
import { hashPassword, normalizePhone, publicUser, setAuthCookie, USER_SELECT } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { handler, HttpError, isUniqueViolation, readBody } from '@/server/http';
import type { User } from '@/types';

export const POST = handler(async (req) => {
  const { username, name, phone, email, birthYear, age, address, bloodType, condition, password } = await readBody(req);
  const normalizedUsername = String(username || '').trim();
  const normalizedName = String(name || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedUsername || !normalizedName || !normalizedEmail) {
    throw new HttpError(400, 'Cần tên đăng nhập, họ tên và email.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new HttpError(400, 'Địa chỉ email không hợp lệ.');
  }
  if (normalizedUsername.length < 3 || normalizedUsername.length > 40) {
    throw new HttpError(400, 'Tên đăng nhập cần từ 3 đến 40 ký tự.');
  }
  const passwordHash = await hashPassword(password);
  const normalizedPhone = normalizePhone(phone);
  const currentYear = new Date().getFullYear();
  let birthYearValue: number | null = null;
  if (birthYear !== undefined && birthYear !== null && birthYear !== '') {
    birthYearValue = Number(birthYear);
  } else if (age !== undefined && age !== null && age !== '') {
    const ageValue = Number(age);
    if (Number.isInteger(ageValue) && ageValue >= 1 && ageValue <= 120) {
      birthYearValue = currentYear - ageValue;
    }
  }
  if (birthYearValue !== null && (
    !Number.isInteger(birthYearValue)
    || birthYearValue < 1900
    || birthYearValue > currentYear
  )) {
    throw new HttpError(400, 'Năm sinh không hợp lệ.');
  }
  const allowedBloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Chưa biết'];
  const normalizedBloodType = bloodType === undefined || bloodType === null || String(bloodType).trim() === ''
    ? null
    : String(bloodType).trim();
  if (normalizedBloodType && !allowedBloodTypes.includes(normalizedBloodType)) {
    throw new HttpError(400, 'Nhóm máu không hợp lệ.');
  }
  const conditions = String(condition || '')
    .split(/[,\n;]/)
    .map((item) => item.trim())
    .filter(Boolean);
  try {
    const user = await withTransaction(async (client) => {
      const created = await client.query<{ id: string }>(
        `INSERT INTO core.app_user (phone_e164, display_name, email, birth_year, address_text)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [normalizedPhone, normalizedName, normalizedEmail, birthYearValue, address || null],
      );
      const userId = created.rows[0].id;
      await client.query(
        `INSERT INTO core.auth_identity (user_id, username, password_hash)
         VALUES ($1, $2, $3)`,
        [userId, normalizedUsername, passwordHash],
      );
      if (conditions.length || normalizedBloodType) {
        await client.query(
          `INSERT INTO emergency.medical_profile (user_id, blood_type, conditions)
           VALUES ($1, $2, $3)`,
          [userId, normalizedBloodType, conditions],
        );
      }
      const saved = await client.query<User>(`${USER_SELECT} WHERE u.id = $1`, [userId]);
      return saved.rows[0];
    });
    return setAuthCookie(NextResponse.json(publicUser(user), { status: 201 }), user);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.');
    throw err;
  }
});
