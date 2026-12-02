import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['admin'], async (req) => {
  const status = req.nextUrl.searchParams.get('status');
  const rows = status
    ? await query(
        `SELECT * FROM core.hospital_application WHERE status = $1 ORDER BY created_at DESC`,
        [status],
      )
    : await query(`SELECT * FROM core.hospital_application ORDER BY created_at DESC`);
  return NextResponse.json(rows.rows);
});
