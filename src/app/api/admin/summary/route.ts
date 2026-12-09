import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query } from '@/server/db';

const count = async (sql: string) => (await query<{ n: number }>(sql)).rows[0].n;

export const GET = authed(['admin'], async () => {
  const [users, medicines, openRequests, openEmergencies] = await Promise.all([
    count(`SELECT COUNT(*)::int AS n FROM core.app_user`),
    count(`SELECT (
      (SELECT COUNT(*) FROM pharmacy.product WHERE active)
      + (SELECT COUNT(*) FROM sharing.listing WHERE status NOT IN ('rejected','withdrawn','completed'))
      )::int AS n`),
    count(`SELECT (
      (SELECT COUNT(*) FROM sharing.request WHERE status = 'pending')
      + (SELECT COUNT(*) FROM pharmacy.reservation WHERE status = 'pending')
      )::int AS n`),
    count(`SELECT COUNT(*)::int AS n FROM emergency.sos_case WHERE status NOT IN ('closed','cancelled','false_alarm')`),
  ]);
  return NextResponse.json({ users, medicines, openRequests, openEmergencies });
});
