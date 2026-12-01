import 'server-only';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { HttpError } from './http';
import { SCHEMA_SQL } from './schema';

interface DbGlobals {
  anmachPool?: pg.Pool | null;
  anmachInit?: Promise<void> | null;
  anmachSchemaReady?: boolean;
}

// Dùng globalThis để HMR của `next dev` không tạo thêm Pool mới mỗi lần reload.
const g = globalThis as typeof globalThis & DbGlobals;

function getPool(): pg.Pool | null {
  if (g.anmachPool === undefined) {
    const connectionString = process.env.DATABASE_URL?.trim();
    g.anmachPool = connectionString ? new pg.Pool({ connectionString }) : null;
  }
  return g.anmachPool;
}

export function locationSelect(column = 'location') {
  return `ST_Y(${column}::geometry) AS lat, ST_X(${column}::geometry) AS lng`;
}

async function seed(client: pg.PoolClient) {
  await client.query('BEGIN');
  try {
    await client.query(`
      INSERT INTO core.region (id, code, name, level, parent_id)
      VALUES
        ('10000000-0000-4000-8000-000000000002', 'VN-HN', 'Hà Nội', 'province', NULL),
        ('10000000-0000-4000-8000-000000000001', 'HANOI-HOANKIEM', 'Hoàn Kiếm', 'district', '10000000-0000-4000-8000-000000000002'),
        ('10000000-0000-4000-8000-000000000003', 'VN-HN-CG', 'Cầu Giấy', 'district', '10000000-0000-4000-8000-000000000002')
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name,
        level = EXCLUDED.level,
        parent_id = EXCLUDED.parent_id
    `);

    await client.query(`
      INSERT INTO core.app_user (id, phone_e164, display_name, email, locale)
      VALUES
        ('20000000-0000-4000-8000-000000000001', '+84901234567', 'Dược sĩ Mai Linh (demo)', 'mai.linh@example.test', 'vi'),
        ('20000000-0000-4000-8000-000000000002', '+84907654321', 'Dược sĩ An Nguyễn (demo)', 'an.nguyen@example.test', 'vi'),
        ('20000000-0000-4000-8000-000000000003', '+84901112233', 'Người dùng demo', 'demo.user@example.test', 'vi')
      ON CONFLICT (id) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        email = EXCLUDED.email,
        locale = EXCLUDED.locale
    `);

    const bootstrapEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
    const bootstrapUsername = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim();
    const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (bootstrapEmail || bootstrapUsername || bootstrapPassword) {
      if (!bootstrapEmail || !bootstrapUsername || !bootstrapPassword || bootstrapPassword.length < 8) {
        throw new Error('BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_USERNAME and a password of at least 8 characters are required together.');
      }
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM core.app_user WHERE lower(email) = $1',
        [bootstrapEmail],
      );
      const adminUser = existing.rows[0] ?? (await client.query<{ id: string }>(
        `INSERT INTO core.app_user (display_name, email)
         VALUES ($1, $2)
         RETURNING id`,
        [process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'System Administrator', bootstrapEmail],
      )).rows[0];
      const identity = await client.query<{ user_id: string }>(
        `SELECT user_id FROM core.auth_identity WHERE lower(username) = lower($1)`,
        [bootstrapUsername],
      );
      if (identity.rows[0] && identity.rows[0].user_id !== adminUser.id) {
        throw new Error('BOOTSTRAP_ADMIN_USERNAME is already assigned to another user.');
      }
      const ownIdentity = await client.query(
        'SELECT user_id FROM core.auth_identity WHERE user_id = $1',
        [adminUser.id],
      );
      if (!ownIdentity.rows[0]) {
        await client.query(
          `INSERT INTO core.auth_identity (user_id, username, password_hash)
           VALUES ($1, $2, $3)`,
          [adminUser.id, bootstrapUsername, await bcrypt.hash(bootstrapPassword, 10)],
        );
      }
      await client.query(
        `INSERT INTO core.user_role (user_id, role_code, granted_by)
         VALUES ($1, 'super_admin', $1)
         ON CONFLICT (user_id, role_code) DO NOTHING`,
        [adminUser.id],
      );
    }

    await client.query(`
      INSERT INTO core.organization (
        id, name, type, address_text, region_id, phone, status, verified_at, verified_by
      )
      VALUES (
        '30000000-0000-4000-8000-000000000001',
        'Hệ thống Nhà thuốc Minh Châu (demo)',
        'pharmacy_owner',
        '45 Tràng Tiền, Hoàn Kiếm, Hà Nội',
        '10000000-0000-4000-8000-000000000002',
        '02438251234',
        'active',
        now(),
        '20000000-0000-4000-8000-000000000001'
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        address_text = EXCLUDED.address_text,
        region_id = EXCLUDED.region_id,
        phone = EXCLUDED.phone,
        status = EXCLUDED.status,
        verified_at = EXCLUDED.verified_at,
        verified_by = EXCLUDED.verified_by
    `);

    await client.query(`
      INSERT INTO core.org_member (id, org_id, user_id, role, license_no, license_verified_at)
      VALUES
        ('31000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'owner', 'DEMO-DS-001', now()),
        ('31000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'pharmacist', 'DEMO-DS-002', now())
      ON CONFLICT (org_id, user_id, role) DO UPDATE SET
        license_no = EXCLUDED.license_no,
        license_verified_at = EXCLUDED.license_verified_at,
        active = true
    `);

    await client.query(`
      INSERT INTO pharmacy.pharmacy (
        id, org_id, name, license_no, gpp_certified, responsible_person_name,
        responsible_license_no, address_text, region_id, location, opening_hours,
        phone, status, verified_at, verified_by, drug_db_code
      )
      VALUES (
        '40000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        'Nhà thuốc Minh Châu (demo)',
        'DEMO-GPP-001',
        true,
        'Dược sĩ Mai Linh (demo)',
        'DEMO-DS-001',
        '45 Tràng Tiền, Hoàn Kiếm, Hà Nội',
        '10000000-0000-4000-8000-000000000002',
        ST_SetSRID(ST_MakePoint(105.8542, 21.0278), 4326)::geography,
        '{"mon_sun":"07:00-22:00"}'::jsonb,
        '02438251234',
        'active',
        now(),
        '20000000-0000-4000-8000-000000000001',
        'DEMO-PHARMACY-001'
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        license_no = EXCLUDED.license_no,
        gpp_certified = EXCLUDED.gpp_certified,
        responsible_person_name = EXCLUDED.responsible_person_name,
        responsible_license_no = EXCLUDED.responsible_license_no,
        address_text = EXCLUDED.address_text,
        region_id = EXCLUDED.region_id,
        location = EXCLUDED.location,
        opening_hours = EXCLUDED.opening_hours,
        phone = EXCLUDED.phone,
        status = EXCLUDED.status,
        verified_at = EXCLUDED.verified_at,
        verified_by = EXCLUDED.verified_by,
        drug_db_code = EXCLUDED.drug_db_code
    `);

    await client.query(`
      INSERT INTO emergency.facility (
        id, name, level, address_text, region_id, location, phone,
        emergency_24h, source, verified_at, active
      )
      VALUES
        ('90000000-0000-4000-8000-000000000001', 'Bệnh viện An Việt (demo)', 'hospital', 'Cầu Giấy, Hà Nội', '10000000-0000-4000-8000-000000000003', ST_SetSRID(ST_MakePoint(105.8002, 21.0285), 4326)::geography, '02473008866', true, 'demo_seed', now(), true),
        ('90000000-0000-4000-8000-000000000002', 'Trung tâm Y tế Cầu Giấy (demo)', 'clinic', 'Cầu Giấy, Hà Nội', '10000000-0000-4000-8000-000000000003', ST_SetSRID(ST_MakePoint(105.7945, 21.0368), 4326)::geography, '02438321122', false, 'demo_seed', now(), true)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        level = EXCLUDED.level,
        address_text = EXCLUDED.address_text,
        region_id = EXCLUDED.region_id,
        location = EXCLUDED.location,
        phone = EXCLUDED.phone,
        emergency_24h = EXCLUDED.emergency_24h,
        active = EXCLUDED.active
    `);

    await client.query(`
      INSERT INTO pharmacy.manufacturer (id, name, country)
      VALUES
        ('50000000-0000-4000-8000-000000000001', 'Nhà sản xuất mẫu A', 'Việt Nam'),
        ('50000000-0000-4000-8000-000000000002', 'Nhà sản xuất mẫu B', 'Việt Nam')
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, country = EXCLUDED.country
    `);

    await client.query(`
      INSERT INTO pharmacy.drug (
        id, registration_no, name, strength, dosage_form, route,
        manufacturer_id, rx_class, base_unit, allow_loose_sale, storage_condition
      )
      VALUES
        ('60000000-0000-4000-8000-000000000001', 'DEMO-REG-001', 'Paracetamol', '500 mg', 'Viên nén', 'Đường uống', '50000000-0000-4000-8000-000000000001', 'otc', 'vien', true, 'Bảo quản nơi khô, dưới 30°C'),
        ('60000000-0000-4000-8000-000000000002', 'DEMO-REG-002', 'Amoxicillin', '500 mg', 'Viên nang', 'Đường uống', '50000000-0000-4000-8000-000000000002', 'rx', 'vien', false, 'Bảo quản nơi khô, tránh ánh sáng'),
        ('60000000-0000-4000-8000-000000000003', 'DEMO-REG-003', 'Natri clorid', '0,9%', 'Dung dịch', 'Dùng ngoài', '50000000-0000-4000-8000-000000000001', 'otc', 'chai', false, 'Tránh ánh sáng trực tiếp'),
        ('60000000-0000-4000-8000-000000000004', 'DEMO-REG-004', 'Omeprazol', '20 mg', 'Viên nang', 'Đường uống', '50000000-0000-4000-8000-000000000002', 'otc', 'vien', true, 'Bảo quản nơi khô, dưới 30°C')
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        strength = EXCLUDED.strength,
        dosage_form = EXCLUDED.dosage_form,
        route = EXCLUDED.route,
        manufacturer_id = EXCLUDED.manufacturer_id,
        rx_class = EXCLUDED.rx_class,
        base_unit = EXCLUDED.base_unit,
        allow_loose_sale = EXCLUDED.allow_loose_sale,
        storage_condition = EXCLUDED.storage_condition
    `);

    await client.query(`
      INSERT INTO pharmacy.product (
        id, pharmacy_id, drug_id, sku, name, category, base_unit,
        allow_loose_sale, min_stock_base, active
      )
      VALUES
        ('70000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 'DEMO-PCM', 'Paracetamol 500 mg', 'drug', 'vien', true, 100, true),
        ('70000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002', 'DEMO-AMX', 'Amoxicillin 500 mg', 'drug', 'vien', false, 100, true),
        ('70000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000003', 'DEMO-NS', 'Natri clorid 0,9%', 'drug', 'chai', false, 10, true),
        ('70000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000004', 'DEMO-OME', 'Omeprazol 20 mg', 'drug', 'vien', true, 50, true)
      ON CONFLICT (id) DO UPDATE SET
        pharmacy_id = EXCLUDED.pharmacy_id,
        drug_id = EXCLUDED.drug_id,
        sku = EXCLUDED.sku,
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        base_unit = EXCLUDED.base_unit,
        allow_loose_sale = EXCLUDED.allow_loose_sale,
        min_stock_base = EXCLUDED.min_stock_base,
        active = EXCLUDED.active
    `);

    await client.query(`
      INSERT INTO pharmacy.product_unit (
        id, product_id, code, name, to_base_qty, is_base, sellable, purchasable, sort_order
      )
      VALUES
        ('71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'vien', 'Viên', 1, true, true, true, 0),
        ('71000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 'vi', 'Vỉ', 10, false, true, true, 1),
        ('71000000-0000-4000-8000-000000000003', '70000000-0000-4000-8000-000000000001', 'hop', 'Hộp', 100, false, true, true, 2),
        ('71000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000002', 'vien', 'Viên', 1, true, true, true, 0),
        ('71000000-0000-4000-8000-000000000005', '70000000-0000-4000-8000-000000000003', 'chai', 'Chai', 1, true, true, true, 0),
        ('71000000-0000-4000-8000-000000000006', '70000000-0000-4000-8000-000000000004', 'vien', 'Viên', 1, true, true, true, 0)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        to_base_qty = EXCLUDED.to_base_qty,
        is_base = EXCLUDED.is_base,
        sellable = EXCLUDED.sellable,
        purchasable = EXCLUDED.purchasable,
        sort_order = EXCLUDED.sort_order
    `);

    await client.query(`
      INSERT INTO pharmacy.batch (id, product_id, batch_no, manufacture_date, expiry_date)
      VALUES
        ('80000000-0000-4000-8000-000000000011', '70000000-0000-4000-8000-000000000001', 'DEMO-PCM-01', '2026-01-15', '2027-12-15'),
        ('80000000-0000-4000-8000-000000000012', '70000000-0000-4000-8000-000000000001', 'DEMO-PCM-02', '2026-04-30', '2028-04-30'),
        ('80000000-0000-4000-8000-000000000013', '70000000-0000-4000-8000-000000000002', 'DEMO-AMX-01', '2026-02-01', '2027-08-01'),
        ('80000000-0000-4000-8000-000000000014', '70000000-0000-4000-8000-000000000003', 'DEMO-NS-01', '2026-03-01', '2027-03-01'),
        ('80000000-0000-4000-8000-000000000015', '70000000-0000-4000-8000-000000000004', 'DEMO-OME-01', '2026-05-01', '2028-05-01')
      ON CONFLICT (id) DO UPDATE SET
        batch_no = EXCLUDED.batch_no,
        manufacture_date = EXCLUDED.manufacture_date,
        expiry_date = EXCLUDED.expiry_date
    `);

    await client.query(`
      INSERT INTO pharmacy.price (product_id, unit_id, price_vnd, valid_from)
      VALUES
        ('70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', 300, '2026-01-01 00:00:00+07'),
        ('70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000002', 3000, '2026-01-01 00:00:00+07'),
        ('70000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000003', 30000, '2026-01-01 00:00:00+07'),
        ('70000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000004', 1500, '2026-01-01 00:00:00+07'),
        ('70000000-0000-4000-8000-000000000003', '71000000-0000-4000-8000-000000000005', 18000, '2026-01-01 00:00:00+07'),
        ('70000000-0000-4000-8000-000000000004', '71000000-0000-4000-8000-000000000006', 1200, '2026-01-01 00:00:00+07')
      ON CONFLICT (unit_id, valid_from) DO UPDATE SET price_vnd = EXCLUDED.price_vnd
    `);

    await client.query(`
      INSERT INTO pharmacy.stock_movement (
        pharmacy_id, product_id, batch_id, movement_type, qty_base_delta,
        ref_type, ref_id, reason, created_by
      )
      SELECT v.pharmacy_id, v.product_id, v.batch_id, 'receipt', v.qty_base,
             'demo_seed', v.batch_id, 'Tồn kho dữ liệu mẫu', v.created_by
      FROM (VALUES
        ('40000000-0000-4000-8000-000000000001'::uuid, '70000000-0000-4000-8000-000000000001'::uuid, '80000000-0000-4000-8000-000000000011'::uuid, 600, '20000000-0000-4000-8000-000000000001'::uuid),
        ('40000000-0000-4000-8000-000000000001'::uuid, '70000000-0000-4000-8000-000000000001'::uuid, '80000000-0000-4000-8000-000000000012'::uuid, 800, '20000000-0000-4000-8000-000000000001'::uuid),
        ('40000000-0000-4000-8000-000000000001'::uuid, '70000000-0000-4000-8000-000000000002'::uuid, '80000000-0000-4000-8000-000000000013'::uuid, 500, '20000000-0000-4000-8000-000000000002'::uuid),
        ('40000000-0000-4000-8000-000000000001'::uuid, '70000000-0000-4000-8000-000000000003'::uuid, '80000000-0000-4000-8000-000000000014'::uuid, 120, '20000000-0000-4000-8000-000000000002'::uuid),
        ('40000000-0000-4000-8000-000000000001'::uuid, '70000000-0000-4000-8000-000000000004'::uuid, '80000000-0000-4000-8000-000000000015'::uuid, 300, '20000000-0000-4000-8000-000000000001'::uuid)
      ) AS v(pharmacy_id, product_id, batch_id, qty_base, created_by)
      WHERE NOT EXISTS (
        SELECT 1
        FROM pharmacy.stock_movement existing
        WHERE existing.ref_type = 'demo_seed' AND existing.ref_id = v.batch_id
      )
    `);

    await client.query('COMMIT');
    console.log('Seeded demo records for the core, pharmacy, and emergency schemas.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

const INIT_LOCK_KEY = 704_201_001;

async function initDb(pool: pg.Pool) {
  // Advisory lock tránh hai instance cùng tạo schema/seed một lúc.
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [INIT_LOCK_KEY]);
    try {
      await client.query(SCHEMA_SQL);
      await seed(client);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [INIT_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
  g.anmachSchemaReady = true;
  console.log('PostgreSQL schema is ready.');
}

/** Khởi tạo schema + seed một lần cho mỗi process (thay cho initDb() lúc khởi động Express). */
async function ensureReady(): Promise<pg.Pool> {
  const pool = getPool();
  if (!pool) {
    throw new HttpError(503, 'Chưa cấu hình DATABASE_URL. Thêm chuỗi kết nối PostgreSQL/PostGIS vào .env.local.');
  }
  if (!g.anmachInit) {
    g.anmachInit = initDb(pool).catch((err: unknown) => {
      g.anmachInit = null; // cho phép thử lại ở request sau
      g.anmachSchemaReady = false;
      console.error('PostgreSQL/PostGIS initialization failed:', err instanceof Error ? err.message : err);
      throw new HttpError(503, 'Cơ sở dữ liệu PostgreSQL/PostGIS chưa sẵn sàng.');
    });
  }
  await g.anmachInit;
  return pool;
}

export async function dbReady(): Promise<boolean> {
  try {
    await ensureReady();
    return true;
  } catch {
    return false;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  const pool = await ensureReady();
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const pool = await ensureReady();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
