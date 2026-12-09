import { NextResponse } from 'next/server';
import { authed, USER_SELECT } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['admin'], async () => {
  const rows = await query(
    `${USER_SELECT}
     WHERE u.deleted_at IS NULL
     ORDER BY u.created_at DESC`,
  );
  return NextResponse.json(rows.rows);
});
