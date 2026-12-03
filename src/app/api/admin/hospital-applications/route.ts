import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['admin'], async (req) => {
  const status = req.nextUrl.searchParams.get('status');
  const rows = status === 'missing_facility'
    ? await query(
        `SELECT application.*
         FROM core.hospital_application application
         WHERE application.status = 'approved'
           AND application.hospital_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1
             FROM emergency.facility facility
             WHERE facility.org_id = application.hospital_id AND facility.active
           )
         ORDER BY application.created_at DESC`,
      )
    : status
      ? await query(
          `SELECT * FROM core.hospital_application WHERE status = $1 ORDER BY created_at DESC`,
          [status],
        )
      : await query(`SELECT * FROM core.hospital_application ORDER BY created_at DESC`);
  return NextResponse.json(rows.rows);
});
