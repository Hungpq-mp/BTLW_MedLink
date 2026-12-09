import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { query, withTransaction } from '@/server/db';
import { HttpError, readBody } from '@/server/http';

export const PATCH = authed<{ id: string }>(['admin'], async (req, { user, params }) => {
  const body = await readBody(req);
  if (!['active', 'pending', 'suspended'].includes(String(body.status))) {
    throw new HttpError(400, 'Trạng thái tổ chức không hợp lệ.');
  }
  await withTransaction(async (client) => {
    const result = await client.query(
      `UPDATE core.organization SET status=$1, updated_at=now()
       WHERE id=$2 AND type='hospital'
       RETURNING id, name, status`,
      [body.status, params.id],
    );
    if (!result.rows[0]) throw new HttpError(404, 'Không tìm thấy bệnh viện.');
    await client.query(
      `INSERT INTO core.audit_log (actor_user_id, action, entity_type, entity_id, details)
       VALUES ($1,'change_hospital_status','organization',$2,$3)`,
      [user.id, params.id, JSON.stringify({ status: body.status })],
    );
  });
  const result = await query(
    `SELECT id,name,status,address_text AS "address",phone,tax_code AS "licenseNo"
     FROM core.organization WHERE id=$1`,
    [params.id],
  );
  return NextResponse.json(result.rows[0]);
});
