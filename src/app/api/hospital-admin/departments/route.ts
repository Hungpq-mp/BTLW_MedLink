import { NextResponse } from 'next/server';
import { authed, requireHospitalAdmin } from '@/server/auth';
import { query } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const GET = authed(['hospital_admin', 'department_admin'], async (_req, { user }) => {
  const hospitalId = await requireHospitalAdmin(user);
  const result = await query(
    `SELECT id, name, code, description, active, created_at AS "createdAt"
     FROM core.hospital_department WHERE hospital_id = $1 ORDER BY name`,
    [hospitalId],
  );
  return NextResponse.json(result.rows);
});

export const POST = authed(['hospital_admin', 'department_admin'], async (req, { user }) => {
  const hospitalId = await requireHospitalAdmin(user);
  if (user.role === 'department_admin') {
    throw new HttpError(403, 'Quản trị khoa/phòng không được tạo khoa/phòng mới.');
  }
  const body = await readBody(req);
  const name = String(body.name || '').trim();
  if (!name) throw new HttpError(400, 'Cần tên khoa/phòng.');
  if (name.length > 120) throw new HttpError(400, 'Tên khoa/phòng không được vượt quá 120 ký tự.');
  if (body.code !== undefined && (typeof body.code !== 'string' || body.code.trim().length > 30)) {
    throw new HttpError(400, 'Mã khoa/phòng không hợp lệ.');
  }
  const result = await query(
    `INSERT INTO core.hospital_department (hospital_id, name, code, description)
     VALUES ($1,$2,$3,$4)
     RETURNING id, name, code, description, active`,
    [hospitalId, name, body.code || null, body.description || null],
  );
  return NextResponse.json(result.rows[0], { status: 201 });
});
