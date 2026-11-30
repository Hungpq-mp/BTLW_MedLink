import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { emergencySelect } from '@/server/emergencies';
import { HttpError, readBody } from '@/server/http';

export const GET = authed(['staff', 'admin'], async (req) => {
  const params = req.nextUrl.searchParams;
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const hasRef = params.has('lat') && params.has('lng') && Number.isFinite(lat) && Number.isFinite(lng);
  const rows = hasRef
    ? await query(`${emergencySelect(true)} ORDER BY e.created_at DESC`, [lng, lat])
    : await query(`${emergencySelect(false)} ORDER BY e.created_at DESC`);
  return NextResponse.json({
    callPhone: process.env.EMERGENCY_PHONE || '',
    emergencies: rows.rows,
  });
});

export const POST = authed(['patient', 'staff', 'admin'], async (req, { user }) => {
  const body = await readBody(req);
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new HttpError(400, 'Cần tọa độ của ca cấp cứu.');
  }
  const isPatient = user.role === 'patient';
  const patientName = isPatient ? user.name : (body.patientName || null);
  const patientPhone = isPatient ? user.phone : (body.patientPhone || null);
  const patientId = isPatient ? user.id : (body.patientId || null);
  const created = await query<{ id: number }>(
    `INSERT INTO emergencies (patient_id, patient_name, patient_phone, note, location, assignee_id)
     VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, $7)
     RETURNING id`,
    [patientId, patientName, patientPhone, body.note || null, lng, lat, user.role === 'staff' ? user.id : null],
  );
  const full = await query(`${emergencySelect(false)} WHERE e.id = $1`, [created.rows[0].id]);
  return NextResponse.json(full.rows[0], { status: 201 });
});
