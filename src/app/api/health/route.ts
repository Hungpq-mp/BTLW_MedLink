import { NextResponse } from 'next/server';
import { dbReady } from '@/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, database: await dbReady() });
}
