import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { emergencySelect } from '@/server/emergencies';
import { HttpError, readBody } from '@/server/http';

export const GET = authed(['patient', 'staff', 'hospital_admin', 'department_admin', 'doctor', 'nurse', 'pharmacist', 'admin', 'super_admin', 'ops_admin', 'medical_reviewer'], async (req, { user }) => {
  const params = req.nextUrl.searchParams;
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const hasRef = params.has('lat') && params.has('lng') && Number.isFinite(lat) && Number.isFinite(lng);
  const patientFilter = user.role === 'patient'
    ? 'WHERE e.reporter_user_id = $1 OR e.patient_user_id = $1'
    : '';
  const staffFilter = ['staff','hospital_admin','department_admin','doctor','nurse','pharmacist'].includes(user.role)
    ? `WHERE e.assignee_id=$1
       OR e.reporter_user_id=$1
       OR e.hospital_id IN (
         SELECT f.id FROM emergency.facility f
         JOIN core.organization o ON o.id=f.org_id
         JOIN core.org_member m ON m.org_id=o.id
         WHERE m.user_id=$1 AND m.active
       )`
    : '';
  const rows = user.role === 'patient'
    ? await query(
        `${emergencySelect(false)} ${patientFilter} ORDER BY e.created_at DESC`,
        [user.id],
      )
    : user.role !== 'admin' && user.role !== 'super_admin' && user.role !== 'ops_admin' && user.role !== 'medical_reviewer'
    ? await query(`${emergencySelect(false)} ${staffFilter} ORDER BY e.created_at DESC`, [user.id])
    : hasRef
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
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;
  const ageGroup = typeof body.ageGroup === 'string' && ['child', 'adult', 'elderly'].includes(body.ageGroup)
    ? body.ageGroup
    : null;
  const triageChoice = (value: unknown) => typeof value === 'string' && ['yes', 'no', 'unknown'].includes(value)
    ? value
    : 'unknown';
  const conscious = triageChoice(body.conscious);
  const breathing = triageChoice(body.breathing);
  const heavyBleeding = triageChoice(body.heavyBleeding);
  const riskLevel = typeof body.riskLevel === 'string' && ['red', 'yellow', 'green'].includes(body.riskLevel)
    ? body.riskLevel
    : 'red';
  const reasonCode = typeof body.reasonCode === 'string' ? body.reasonCode.trim().slice(0, 80) : null;
  const locationAccuracy = Number(body.locationAccuracy);
  if (patientId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(patientId))) {
    throw new HttpError(400, 'Mã người bệnh không hợp lệ.');
  }
  const created = await withTransaction(async (client) => {
    const row = await client.query<{ id: string }>(
      `INSERT INTO emergency.sos_case (
         reporter_user_id, patient_user_id, reported_for, started_via,
         initial_location, location_accuracy_m, address_text, patient_name, patient_phone,
         note, assignee_id, age_group, conscious, breathing, heavy_bleeding,
         reason_code, risk_level, risk_source
       )
       VALUES (
         $1, $2, $3, 'app_button',
         ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography,
         $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'app'
       )
       RETURNING id`,
      [
        user.id,
        patientId,
        isPatient ? 'self' : 'other',
        lng,
        lat,
        Number.isFinite(locationAccuracy) && locationAccuracy >= 0 ? locationAccuracy : null,
        typeof body.addressText === 'string' ? body.addressText.trim().slice(0, 500) : null,
        patientName,
        patientPhone,
        note,
        user.role === 'staff' ? user.id : null,
        ageGroup,
        conscious,
        breathing,
        heavyBleeding,
        reasonCode,
        riskLevel,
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
