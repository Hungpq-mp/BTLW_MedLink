import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['admin'], async () => {
  const rows = await query(
    `SELECT id, role, status, username, name, phone, email, age, address, hospital, license, bio, created_at
     FROM users ORDER BY created_at DESC`,
  );
  return NextResponse.json(rows.rows);
});
