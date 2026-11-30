import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['admin'], async () => {
  const rows = await query(
    `SELECT m.id, m.name, m.form, m.quantity, m.expiry, m.ingredient, m.status, m.owner_id,
            u.name AS owner_name, u.hospital
     FROM medicines m JOIN users u ON u.id = m.owner_id
     ORDER BY m.created_at DESC`,
  );
  return NextResponse.json(rows.rows);
});
