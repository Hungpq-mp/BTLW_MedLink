import { NextResponse } from 'next/server';
import { authed, normalizePhone, publicUser, USER_SELECT } from '@/server/auth';
import { withTransaction } from '@/server/db';
import { HttpError, isUniqueViolation, readBody } from '@/server/http';
import type { User } from '@/types';

export const GET = authed(null, async (_req, { user }) => {
  return NextResponse.json(publicUser(user));
});

export const PATCH = authed(null, async (req, { user }) => {
  const body = await readBody(req);
  try {
    const saved = await withTransaction(async (client) => {
      const updates: string[] = [];
      const values: unknown[] = [];
      const addUpdate = (column: string, value: unknown) => {
        values.push(value);
        updates.push(`${column} = $${values.length}`);
      };

      if (body.name !== undefined) addUpdate('display_name', String(body.name).trim());
      if (body.phone !== undefined) addUpdate('phone_e164', normalizePhone(body.phone));
      if (body.email !== undefined) {
        const email = body.email ? String(body.email).trim().toLowerCase() : null;
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new HttpError(400, 'Địa chỉ email không hợp lệ.');
        }
        addUpdate('email', email);
      }
      if (body.age !== undefined) {
        const age = body.age === '' || body.age === null ? null : Number(body.age);
        if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
          throw new HttpError(400, 'Tuổi không hợp lệ.');
        }
        addUpdate('birth_year', age === null ? null : new Date().getFullYear() - age);
      }
      if (body.address !== undefined) addUpdate('address_text', body.address || null);
      if (body.hospital !== undefined) addUpdate('workplace', body.hospital || null);
      if (body.bio !== undefined) addUpdate('bio', body.bio || null);

      if (updates.length) {
        values.push(user.id);
        await client.query(
          `UPDATE core.app_user SET ${updates.join(', ')} WHERE id = $${values.length}`,
          values,
        );
      }
      if (body.condition !== undefined) {
        const conditions = String(body.condition || '')
          .split(/[,\n;]/)
          .map((item) => item.trim())
          .filter(Boolean);
        await client.query(
          `INSERT INTO emergency.medical_profile (user_id, conditions)
           VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE SET conditions = EXCLUDED.conditions, updated_at = now()`,
          [user.id, conditions],
        );
      }
      if (body.bloodType !== undefined) {
        const allowedBloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Chưa biết'];
        const bloodType = body.bloodType === null || String(body.bloodType).trim() === ''
          ? null
          : String(body.bloodType).trim();
        if (bloodType && !allowedBloodTypes.includes(bloodType)) {
          throw new HttpError(400, 'Nhóm máu không hợp lệ.');
        }
        await client.query(
          `INSERT INTO emergency.medical_profile (user_id, blood_type)
           VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE SET blood_type = EXCLUDED.blood_type, updated_at = now()`,
          [user.id, bloodType],
        );
      }
      if (body.license !== undefined) {
        await client.query(
          `UPDATE core.org_member m
           SET license_no = $1
           WHERE m.id = (
             SELECT m2.id
             FROM core.org_member m2
             JOIN core.organization o ON o.id=m2.org_id
             WHERE m2.user_id=$2 AND m2.active AND m2.revoked_at IS NULL
               AND o.type='hospital'
             ORDER BY m2.created_at DESC
             LIMIT 1
           )`,
          [body.license || null, user.id],
        );
      }
      const result = await client.query<User>(`${USER_SELECT} WHERE u.id = $1`, [user.id]);
      return result.rows[0];
    });
    return NextResponse.json(publicUser(saved));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (isUniqueViolation(err)) throw new HttpError(409, 'Email hoặc số điện thoại đã được tài khoản khác sử dụng.');
    throw err;
  }
});
