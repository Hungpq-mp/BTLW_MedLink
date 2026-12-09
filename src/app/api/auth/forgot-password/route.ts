import { NextResponse } from 'next/server';
import { USER_SELECT } from '@/server/auth';
import { query } from '@/server/db';
import { handler, HttpError, readBody } from '@/server/http';
import { issueReset } from '@/server/passwordReset';

export const POST = handler(async (req) => {
  const body = await readBody(req);
  const email = String(body.email || '').trim().toLowerCase();
  const generic = { message: 'Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu.' };
  if (!email) throw new HttpError(400, 'Cần địa chỉ email.');

  const found = await query<{ id: string; name: string; email: string }>(
    `SELECT account.id, account.name, account.email
     FROM (${USER_SELECT}) account
     WHERE lower(account.email) = $1 AND account.status <> 'suspended'`,
    [email],
  );
  if (found.rows[0]?.email) await issueReset(found.rows[0]);
  return NextResponse.json(generic);
});
