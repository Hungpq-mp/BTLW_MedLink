import { pool } from "@/lib/db";

export async function getSystemRoles(authUserId: string): Promise<string[]> {
  const result = await pool.query<{ roleCode: string }>(
    `SELECT ur.role_code AS "roleCode"
     FROM core.app_user app_user
     JOIN core.user_role ur ON ur.user_id = app_user.id
     WHERE app_user.auth_user_id = $1
       AND ur.revoked_at IS NULL
       AND (ur.expires_at IS NULL OR ur.expires_at > now())
     ORDER BY ur.role_code`,
    [authUserId],
  );

  return result.rows.map(({ roleCode }) => roleCode);
}
