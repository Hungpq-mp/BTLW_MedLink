import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';
import { REQUEST_SQL } from '@/server/shareRequests';

export const GET = authed(['admin'], async () => {
  const rows = await query(`${REQUEST_SQL} ORDER BY requests.created_at DESC`);
  return NextResponse.json(rows.rows);
});
