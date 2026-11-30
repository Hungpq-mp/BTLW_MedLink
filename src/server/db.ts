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

async function seed(pool: pg.Pool | pg.PoolClient) {
  const existing = await pool.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM users');
  if (existing.rows[0].n > 0) return;

  const password = await bcrypt.hash('AnMach2026!', 10);
  await pool.query(
    `INSERT INTO users (role, status, username, password_hash, name, phone, email, hospital, license, bio)
     VALUES ('admin', 'active', $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    ['admin', password, 'Quản trị An Mạch', '0900 000 001', 'admin@anmach.vn', 'An Mạch', 'ADM-001', 'Tài khoản quản trị cục bộ.'],
  );
  const staff = await pool.query<{ id: number }>(
    `INSERT INTO users (role, status, username, password_hash, name, phone, email, age, address, hospital, license, bio)
     VALUES ('staff', 'active', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    ['minhanh.ds', password, 'Nguyễn Minh Anh', '0988 123 456', 'minhanh@anviet.vn', '32', 'Cầu Giấy, Hà Nội', 'Bệnh viện Đa khoa An Việt', 'HN-DS-02481', 'Phụ trách tư vấn sử dụng thuốc an toàn và điều phối nguồn thuốc.'],
  );
  const patient = await pool.query<{ id: number }>(
    `INSERT INTO users (role, status, username, password_hash, name, phone, email, age, address)
     VALUES ('patient', 'active', $1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    ['tranbinh', password, 'Trần Văn Bình', '0912 345 678', 'tranbinh@example.com', '58', 'Cầu Giấy, Hà Nội'],
  );

  const hospitals: [string, string, number, number][] = [
    ['Bệnh viện Đa khoa An Việt', '024 7300 8866', 105.8002, 21.0285],
    ['Bệnh viện Đa khoa Hà Đông', '024 3354 2145', 105.7536, 20.9712],
    ['Trung tâm Y tế Cầu Giấy', '024 3832 1122', 105.7945, 21.0368],
    ['Phòng khám An Tâm', '024 3200 4455', 105.8124, 21.0216],
  ];
  for (const [name, phone, lng, lat] of hospitals) {
    await pool.query(
      `INSERT INTO hospitals (name, phone, location) VALUES ($1, $2, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography)`,
      [name, phone, lng, lat],
    );
  }

  const meds: [string, string, number, string, string][] = [
    ['Paracetamol 500 mg', 'Viên nén', 2400, 'available', 'Paracetamol'],
    ['Amoxicillin 500 mg', 'Viên nang', 1200, 'pending', 'Amoxicillin'],
    ['Vitamin C 500 mg', 'Viên nén', 860, 'available', 'Acid ascorbic'],
    ['Omeprazole 20 mg', 'Viên nang', 420, 'available', 'Omeprazole'],
    ['Nước muối sinh lý 0,9%', 'Dung dịch', 300, 'available', 'Natri clorid'],
  ];
  const medIds: number[] = [];
  for (const [name, form, quantity, status, ingredient] of meds) {
    const medRow = await pool.query<{ id: number }>(
      `INSERT INTO medicines (owner_id, name, form, quantity, status, ingredient, expiry)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE + INTERVAL '180 days') RETURNING id`,
      [staff.rows[0].id, name, form, quantity, status, ingredient],
    );
    medIds.push(medRow.rows[0].id);
  }

  if (medIds[0]) {
    await pool.query(
      `INSERT INTO share_requests (requester_id, medicine_id, quantity, status, note)
       VALUES ($1, $2, $3, 'pending', $4)`,
      [patient.rows[0].id, medIds[0], 20, 'Cần bổ sung thuốc hạ sốt cho bệnh nhân ngoại trú'],
    );
  }

  await pool.query(
    `INSERT INTO emergencies (patient_id, patient_name, patient_phone, note, location, status)
     VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, 'open')`,
    [patient.rows[0].id, 'Trần Văn Bình', '0912 345 678', 'Tăng huyết áp kịch phát, đau thắt ngực', 105.7905, 21.0362],
  );

  console.log('Seeded demo users. Password for admin, minhanh.ds, and tranbinh: AnMach2026!');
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
