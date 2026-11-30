import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { locationSelect, query } from '@/server/db';

export const GET = authed(['admin'], async () => {
  const rows = await query(
    `SELECT e.id, e.patient_name, e.patient_phone, e.note, e.status, e.called_doctor, e.called_ambulance,
            e.hospital_id, h.name AS hospital_name, e.created_at, ${locationSelect('e.location')}
     FROM emergencies e
     LEFT JOIN hospitals h ON h.id = e.hospital_id
     ORDER BY e.created_at DESC`,
  );
  return NextResponse.json(rows.rows);
});
