import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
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
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new HttpError(400, 'Cần tọa độ của ca cấp cứu.');
  }
  const isPatient = user.role === 'patient';
  const patientName = isPatient ? user.name : (body.patientName || null);
  const patientPhone = isPatient ? user.phone : (body.patientPhone || null);
  const patientId = isPatient ? user.id : (body.patientId || null);
  if (patientId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(patientId))) {
    throw new HttpError(400, 'Mã người bệnh không hợp lệ.');
  }
  const created = await withTransaction(async (client) => {
    const row = await client.query<{ id: string }>(
      `INSERT INTO emergency.sos_case (
         reporter_user_id, patient_user_id, reported_for, started_via,
         initial_location, patient_name, patient_phone, note, assignee_id
       )
       VALUES (
         $1, $2, $3, 'app_button',
         ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, $6, $7, $8, $9
       )
       RETURNING id`,
      [
        user.id,
        patientId,
        isPatient ? 'self' : 'other',
        lng,
        lat,
        patientName,
        patientPhone,
        body.note || null,
        user.role === 'staff' ? user.id : null,
      ],
    );
    await client.query(
      `INSERT INTO emergency.sos_event (case_id, event_type, actor_user_id, payload)
       VALUES ($1, 'case_created', $2, $3::jsonb)`,
      [row.rows[0].id, user.id, JSON.stringify({ reportedFor: isPatient ? 'self' : 'other' })],
    );
    return row;
  });
  const full = await query(`${emergencySelect(false)} WHERE e.id = $1`, [created.rows[0].id]);
  return NextResponse.json(full.rows[0], { status: 201 });
});
