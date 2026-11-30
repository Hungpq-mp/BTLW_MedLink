const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

function loadLocalEnvironment() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "");
    }

    process.env[match[1]] = value;
  }
}

function getSuperAdminConfig() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.SUPER_ADMIN_NAME?.trim();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const values = [email, name, password];

  if (values.every((value) => !value)) return null;
  if (values.some((value) => !value)) {
    throw new Error(
      "Cần cấu hình đủ SUPER_ADMIN_EMAIL, SUPER_ADMIN_NAME và SUPER_ADMIN_PASSWORD.",
    );
  }
  if (password.trim().length < 12 || password.length > 128) {
    throw new Error("Mật khẩu Super Admin phải dài từ 12 đến 128 ký tự.");
  }

  return { email, name, password };
}

function getAuthBaseUrl() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return process.env.V0_RUNTIME_URL || "http://localhost:3000";
}

async function seedSuperAdmin(pool) {
  const config = getSuperAdminConfig();
  if (!config) {
    console.log("Bỏ qua seed Super Admin: chưa cấu hình các biến SUPER_ADMIN_*.");
    return;
  }

  const existingUser = await pool.query(
    `SELECT id, name, email
     FROM public."user"
     WHERE lower(email) = $1
     LIMIT 1`,
    [config.email],
  );
  let user = existingUser.rows[0];

  if (user) {
    const credentialAccount = await pool.query(
      `SELECT 1
       FROM public.account
       WHERE "userId" = $1 AND "providerId" = 'credential'
       LIMIT 1`,
      [user.id],
    );
    if (!credentialAccount.rows.length) {
      throw new Error(
        "Email Super Admin đã tồn tại nhưng chưa có tài khoản mật khẩu; hãy dùng email khác.",
      );
    }
  } else {
    const { betterAuth } = await import("better-auth");
    const auth = betterAuth({
      database: pool,
      baseURL: getAuthBaseUrl(),
      emailAndPassword: { enabled: true, autoSignIn: false },
    });
    const result = await auth.api.signUpEmail({
      body: {
        name: config.name,
        email: config.email,
        password: config.password,
      },
      headers: new Headers({ origin: getAuthBaseUrl() }),
    });

    const createdUser = await pool.query(
      `SELECT id, name, email
       FROM public."user"
       WHERE id = $1 AND lower(email) = $2`,
      [result.user.id, config.email],
    );
    if (!createdUser.rows.length) {
      throw new Error(
        "Không xác nhận được tài khoản Super Admin vừa tạo; hãy chạy seed lại.",
      );
    }
    user = createdUser.rows[0];
  }

  await pool.query(
    `WITH app_user AS (
       INSERT INTO core.app_user (auth_user_id, display_name, email)
       VALUES ($1, $2, $3)
       ON CONFLICT (auth_user_id)
       DO UPDATE SET
         display_name = EXCLUDED.display_name,
         email = EXCLUDED.email,
         updated_at = now()
       RETURNING id
     )
     INSERT INTO core.user_role (user_id, role_code)
     SELECT id, 'super_admin' FROM app_user
     ON CONFLICT (user_id, role_code)
     DO UPDATE SET
       granted_at = now(),
       expires_at = NULL,
       revoked_at = NULL`,
    [user.id, user.name || config.name, user.email || config.email],
  );
  console.log("Đã seed và gán vai trò Super Admin.");
}

async function main() {
  loadLocalEnvironment();
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL chưa được cấu hình trong môi trường hoặc .env.local");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    await pool.query("CREATE EXTENSION IF NOT EXISTS postgis");
    await pool.query("CREATE EXTENSION IF NOT EXISTS pg_trgm");
    await pool.query("CREATE EXTENSION IF NOT EXISTS unaccent");

    const schema = fs.readFileSync(path.join(process.cwd(), "schema.sql"), "utf8");
    await pool.query(schema);

    const seed = fs.readFileSync(
      path.join(process.cwd(), "scripts", "seed-db.sql"),
      "utf8",
    );
    await pool.query(seed);
    await seedSuperAdmin(pool);

    console.log("Seed database thành công.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Seed database thất bại:");
  console.error(error.message);
  process.exitCode = 1;
});
