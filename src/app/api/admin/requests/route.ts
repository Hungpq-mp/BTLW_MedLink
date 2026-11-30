import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

export const GET = authed(['admin'], async () => {
  const rows = await query(
    `SELECT r.id, r.quantity, r.status, r.note, r.created_at, m.name AS medicine_name,
            ru.name AS requester_name, u.hospital AS owner_hospital
     FROM share_requests r
     JOIN medicines m ON m.id = r.medicine_id
     JOIN users u ON u.id = m.owner_id
     JOIN users ru ON ru.id = r.requester_id
     ORDER BY r.created_at DESC`,
  );
  return NextResponse.json(rows.rows);
});
