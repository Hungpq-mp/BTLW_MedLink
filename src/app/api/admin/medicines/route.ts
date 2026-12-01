import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { MEDICINE_SQL } from '@/server/medicines';

export const GET = authed(['admin'], async () => {
  const rows = await query(`${MEDICINE_SQL} ORDER BY m.created_at DESC`);
  return NextResponse.json(rows.rows);
});
