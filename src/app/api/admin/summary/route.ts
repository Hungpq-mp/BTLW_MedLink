import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

const count = async (sql: string) => (await query<{ n: number }>(sql)).rows[0].n;

export const GET = authed(['admin'], async () => {
  const [users, medicines, openRequests, openEmergencies] = await Promise.all([
    count(`SELECT COUNT(*)::int AS n FROM users`),
    count(`SELECT COUNT(*)::int AS n FROM medicines`),
    count(`SELECT COUNT(*)::int AS n FROM share_requests WHERE status = 'pending'`),
    count(`SELECT COUNT(*)::int AS n FROM emergencies WHERE status = 'open'`),
  ]);
  return NextResponse.json({ users, medicines, openRequests, openEmergencies });
});
