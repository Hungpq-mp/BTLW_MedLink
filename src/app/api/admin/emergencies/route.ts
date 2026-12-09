import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { emergencySelect } from '@/server/emergencies';

export const GET = authed(['admin'], async () => {
  const rows = await query(`${emergencySelect(false)} ORDER BY e.created_at DESC`);
  return NextResponse.json(rows.rows);
});
